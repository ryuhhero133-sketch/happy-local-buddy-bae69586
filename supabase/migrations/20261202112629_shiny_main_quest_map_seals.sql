-- Selos dos matos GBA: cada mapa libera suas etapas uma vez.
-- O item cai no chão e também entra na mochila; o contador de progresso
-- fica em idle.mainQuestSeals[mapa]. O servidor consome esse contador.
alter table private.shiny_main_quest_runs
  add column if not exists seals jsonb not null default '{}'::jsonb;

do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'shiny_main_quest_runs_seals_object'
      and conrelid = 'private.shiny_main_quest_runs'::regclass
  ) then
    alter table private.shiny_main_quest_runs
      add constraint shiny_main_quest_runs_seals_object
      check (jsonb_typeof(seals) = 'object');
  end if;
end $$;

create or replace function private.shiny_main_state(p_uid uuid) returns jsonb
language sql stable set search_path = '' as $$
 select jsonb_build_object(
   'stage',r.stage,
   'startedAt',r.started_at,
   'stepStartedAt',r.step_started_at,
   'seals',coalesce(r.seals,'{}'::jsonb),
   'completed',coalesce((select jsonb_object_agg(q.quest_id,jsonb_build_object(
     'captureUid',q.capture_uid,'bonus',q.bonus,'opened',q.opened_at is not null,
     'reward',case when q.opened_at is not null then q.reward else null end))
     from private.shiny_main_quest_rewards q where q.user_id=p_uid),'{}'::jsonb))
 from private.shiny_main_quest_runs r where r.user_id=p_uid;
$$;
revoke all on function private.shiny_main_state(uuid) from public,anon,authenticated;

create or replace function public.shiny_main_quest_action(p_action text,p_quest_id text,p_expected_version bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
 v_uid uuid:=auth.uid(); v_save public.game_saves%rowtype;
 v_run private.shiny_main_quest_runs%rowtype; v_def private.shiny_main_quest_defs%rowtype;
 v_claim private.shiny_main_quest_rewards%rowtype;
 v_stamp bigint:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 v_idle jsonb; v_items jsonb; v_pet jsonb; v_entry jsonb:=null; v_reward jsonb:=null;
 v_bonus integer:=0; v_item text; v_qty bigint; v_red bigint; v_collection jsonb;
 v_patched_items jsonb:='{}'::jsonb; v_species text; v_key text;
 v_seals jsonb; v_seal_count bigint; v_seal_balance bigint:=0; v_seal_used text:=null;
begin
 if v_uid is null then return jsonb_build_object('ok',false,'reason','unauthenticated'); end if;
 if v_uid<>'16d47359-8fbb-4a81-9596-918b2d53b75b'::uuid then
   return jsonb_build_object('ok',false,'reason','preview_only');
 end if;
 if p_action is null or p_action not in ('complete','open_chest') then
   return jsonb_build_object('ok',false,'reason','invalid_action');
 end if;
 -- All actions lock the save BEFORE the per-user campaign row.
 select * into v_save from public.game_saves where user_id=v_uid for update;
 if not found or jsonb_typeof(v_save.data->'idle') is distinct from 'object' then
   return jsonb_build_object('ok',false,'reason','save_incomplete');
 end if;
 if p_expected_version is null or v_save.save_version<>p_expected_version then
   return jsonb_build_object('ok',false,'reason','stale');
 end if;
 perform private.shiny_main_init(v_uid,v_save.data);
 select * into v_run from private.shiny_main_quest_runs where user_id=v_uid for update;
 select * into v_def from private.shiny_main_quest_defs where id=p_quest_id;
 if not found then return jsonb_build_object('ok',false,'reason','invalid_quest'); end if;
 v_idle:=v_save.data->'idle'; v_items:=v_idle->'items';
 if jsonb_typeof(v_items) is distinct from 'object' then v_items:='{}'; end if;
 v_red:=coalesce(private.red_crystal_cash_nonnegative_int(v_items->'cr_red',999999),0);
 select * into v_claim from private.shiny_main_quest_rewards where user_id=v_uid and quest_id=p_quest_id;
 if p_action='complete' then
   if found then return jsonb_build_object('ok',false,'reason','already_completed'); end if;
   if v_def.ordinal<>v_run.stage then return jsonb_build_object('ok',false,'reason','quest_locked'); end if;
   -- Fresh wild GBA capture from the expected map, saved before this RPC.
   -- Old collection, trades, eggs, codes, previous stages and reused UIDs do not count.
   select e into v_pet from jsonb_array_elements(private.shiny_main_saved_pets(v_save.data)) e
   where e->>'species'=v_def.species and e->>'captureMap'=v_def.map_id
     and e->>'captureSource'='gba_grass'
     and nullif(e->>'event','') is null and coalesce(e->>'purchasedAt','0')='0'
     and e->>'uid' ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
     and not (v_run.baseline_uids ? (e->>'uid'))
     and coalesce(private.red_crystal_cash_nonnegative_int(e->'capturedAt',9000000000000),0) between v_run.step_started_at and v_stamp
     and not exists (select 1 from private.shiny_main_quest_rewards q where q.user_id=v_uid and q.capture_uid=e->>'uid')
   order by private.red_crystal_cash_nonnegative_int(e->'capturedAt',9000000000000) limit 1;
   if v_pet is null then return jsonb_build_object('ok',false,'reason','capture_required'); end if;
   -- First mission of each map needs the map seal. Later missions on the same
   -- map reuse the unlocked seal and do not consume another item.
   if not (coalesce(v_run.seals,'{}'::jsonb) ? v_def.map_id) then
     v_seals:=coalesce(v_idle->'mainQuestSeals','{}');
     if jsonb_typeof(v_seals) is distinct from 'object' then v_seals:='{}'; end if;
     v_seal_count:=coalesce(private.red_crystal_cash_nonnegative_int(v_seals->v_def.map_id,99),0);
     if v_seal_count<1 then
       return jsonb_build_object('ok',false,'reason','seal_required','map',v_def.map_id);
     end if;
     v_seal_balance:=v_seal_count-1;
     v_seals:=jsonb_set(v_seals,array[v_def.map_id],to_jsonb(v_seal_balance),true);
     v_idle:=jsonb_set(v_idle,'{mainQuestSeals}',v_seals,true);
     v_seal_used:=v_def.map_id;
     v_run.seals:=coalesce(v_run.seals,'{}'::jsonb)||jsonb_build_object(v_def.map_id,true);
   end if;
   v_bonus:=case when coalesce(private.red_crystal_cash_nonnegative_int(v_idle #> '{buffs,goldMultUntil}',9000000000000),0)>v_stamp then 200 else 25 end;
   if v_red+v_bonus>999999 then return jsonb_build_object('ok',false,'reason','inventory_cap'); end if;
   v_red:=v_red+v_bonus;
   v_items:=v_items||jsonb_build_object('cr_red',v_red);
   v_patched_items:=jsonb_build_object('cr_red',v_red);
   insert into private.shiny_main_quest_rewards(user_id,quest_id,capture_uid,bonus)
     values(v_uid,p_quest_id,v_pet->>'uid',v_bonus);
   update private.shiny_main_quest_runs set stage=stage+1,step_started_at=v_stamp,seals=v_run.seals where user_id=v_uid;
 else
   if v_claim.quest_id is null then return jsonb_build_object('ok',false,'reason','quest_incomplete'); end if;
   if v_claim.opened_at is not null then return jsonb_build_object('ok',false,'reason','already_opened'); end if;
   v_reward:=v_claim.reward;
   if v_reward is null then
     v_reward:=private.shiny_main_roll_chest(v_def.chest_kind);
     -- Persist the roll even when inventory is full: retry cannot reroll a prize.
     update private.shiny_main_quest_rewards set reward=v_reward where user_id=v_uid and quest_id=p_quest_id;
   end if;
   v_item:=v_reward->>'itemId';
   if v_item is not null then
     v_qty:=coalesce(private.red_crystal_cash_nonnegative_int(v_items->v_item,999999),0)+(v_reward->>'qty')::integer;
     if v_qty>999999 then return jsonb_build_object('ok',false,'reason','inventory_cap'); end if;
     v_items:=v_items||jsonb_build_object(v_item,v_qty);
     v_patched_items:=jsonb_build_object(v_item,v_qty);
   else
     v_collection:=v_idle->'collection';
     if jsonb_typeof(v_collection) is distinct from 'array' then v_collection:='[]'; end if;
     if jsonb_array_length(v_collection)>=500 then return jsonb_build_object('ok',false,'reason','collection_full'); end if;
     v_species:=v_reward->>'species';
     if v_species is null or v_species not in ('bulbasaur','charmander','squirtle','eevee') then
       raise exception 'invalid shiny quest reward catalog';
     end if;
     v_entry:=jsonb_build_object('uid',gen_random_uuid(),'species',v_species,'level',1,'xp',0,
       'stars',0,'rarity','uncommon','traits','[]'::jsonb,'capturedAt',v_stamp,'event','shiny_main_quest_reward','captureSource','reward');
     v_idle:=jsonb_set(v_idle,'{collection}',v_collection||jsonb_build_array(v_entry));
     foreach v_key in array array['seenSpecies','caughtSpecies'] loop
       v_collection:=v_idle->v_key;
       if jsonb_typeof(v_collection) is distinct from 'array' then v_collection:='[]'; end if;
       if not (v_collection @> jsonb_build_array(v_species)) then
         v_idle:=jsonb_set(v_idle,array[v_key],v_collection||jsonb_build_array(v_species),true);
       end if;
     end loop;
   end if;
   update private.shiny_main_quest_rewards set opened_at=clock_timestamp() where user_id=v_uid and quest_id=p_quest_id;
 end if;
 v_idle:=jsonb_set(v_idle,'{items}',v_items,true);
 v_idle:=jsonb_set(v_idle,'{savedAt}',to_jsonb(v_stamp),true);
 v_save.data:=jsonb_set(v_save.data,'{idle}',v_idle);
 v_save.data:=jsonb_set(v_save.data,'{savedAt}',to_jsonb(v_stamp),true);
 update public.game_saves set data=v_save.data,save_version=save_version+1,updated_at=clock_timestamp()
   where user_id=v_uid returning save_version into v_save.save_version;
 return jsonb_build_object('ok',true,'server_version',v_save.save_version,'saved_at',v_stamp,
   'items',v_patched_items,'entry',v_entry,'receipt',v_reward,'bonus',v_bonus,
   'seal_used',v_seal_used,'seal_balance',v_seal_balance,
   'state',private.shiny_main_state(v_uid));
end;
$$;
revoke all on function public.shiny_main_quest_action(text,text,bigint) from public,anon;
grant execute on function public.shiny_main_quest_action(text,text,bigint) to authenticated;
