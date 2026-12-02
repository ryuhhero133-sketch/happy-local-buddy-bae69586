-- Additive Main Quest campaign. Does not replace the NPC saga, old capture
-- quests, RLS policies, checkpoint validation, farm or Phase 2 triggers.
-- Existing combat is client-side. This validates fresh saved capture evidence;
-- it is NOT a new server-authoritative combat/anti-cheat engine.
create table private.shiny_main_quest_defs (
  id text primary key, ordinal smallint not null unique check (ordinal between 0 and 19),
  species text not null, map_id text not null,
  chest_kind text not null check (chest_kind in ('green','epic'))
);
insert into private.shiny_main_quest_defs(id,ordinal,species,map_id,chest_kind) values
 ('shiny_01',0,'pikachu_shiny','rota1','green'),
 ('shiny_02',1,'bulbasaur_shiny','rota1','green'),
 ('shiny_03',2,'abra_shiny','bobo_rota2','green'),
 ('shiny_04',3,'squirtle_shiny','bobo_rota2','epic'),
 ('shiny_05',4,'tauros_shiny','bobo_uuid','green'),
 ('shiny_06',5,'scyther_shiny','bobo_uuid','green'),
 ('shiny_07',6,'pinsir_shiny','bobo_uuid','green'),
 ('shiny_08',7,'kangaskhan_shiny','bobo_uuid','epic'),
 ('shiny_09',8,'ditto_shiny','bobo_transicao','green'),
 ('shiny_10',9,'gengar_shiny','bobo_transicao','green'),
 ('shiny_11',10,'alakazam_shiny','bobo_transicao','green'),
 ('shiny_12',11,'arcanine_shiny','bobo_g11ds','epic'),
 ('shiny_13',12,'dratini_shiny','bobo_g11ds','green'),
 ('shiny_14',13,'snorlax_shiny','bobo_g11ds','green'),
 ('shiny_15',14,'dragonair_shiny','bobo_g11ds','green'),
 ('shiny_16',15,'vaporeon_shiny','bobo_rota_gelo','epic'),
 ('shiny_17',16,'lapras_shiny','bobo_rota_gelo','green'),
 ('shiny_18',17,'gyarados_shiny','bobo_transicao_gelo','green'),
 ('shiny_19',18,'charizard_shiny','bobo_transicao_gelo','green'),
 ('shiny_20',19,'dragonite_shiny','bobo_transicao_gelo','epic');

create table private.shiny_main_quest_runs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  stage smallint not null default 0 check (stage between 0 and 20),
  started_at bigint not null, step_started_at bigint not null,
  baseline_uids jsonb not null check (jsonb_typeof(baseline_uids)='array')
);
create table private.shiny_main_quest_rewards (
  user_id uuid not null references private.shiny_main_quest_runs(user_id) on delete cascade,
  quest_id text not null references private.shiny_main_quest_defs(id),
  capture_uid text not null, bonus smallint not null check (bonus in (25,200)),
  completed_at timestamptz not null default now(), opened_at timestamptz,
  reward jsonb, primary key(user_id,quest_id), unique(user_id,capture_uid)
);
create index shiny_main_quest_rewards_quest_idx on private.shiny_main_quest_rewards(quest_id);
alter table private.shiny_main_quest_defs enable row level security;
alter table private.shiny_main_quest_runs enable row level security;
alter table private.shiny_main_quest_rewards enable row level security;
revoke all on private.shiny_main_quest_defs,private.shiny_main_quest_runs,
  private.shiny_main_quest_rewards from public,anon,authenticated;

create function private.shiny_main_saved_pets(p_data jsonb) returns jsonb
language sql immutable set search_path = '' as $$
 select (case when jsonb_typeof(p_data #> '{idle,collection}')='array' then p_data #> '{idle,collection}' else '[]'::jsonb end)
   || (case when jsonb_typeof(p_data->'team')='array' then p_data->'team' else '[]'::jsonb end)
   || (case when jsonb_typeof(p_data->'restingBench')='array' then p_data->'restingBench' else '[]'::jsonb end);
$$;
create function private.shiny_main_state(p_uid uuid) returns jsonb
language sql stable set search_path = '' as $$
 select jsonb_build_object('stage',r.stage,'startedAt',r.started_at,'stepStartedAt',r.step_started_at,
   'completed',coalesce((select jsonb_object_agg(q.quest_id,jsonb_build_object(
     'captureUid',q.capture_uid,'bonus',q.bonus,'opened',q.opened_at is not null,
     'reward',case when q.opened_at is not null then q.reward else null end))
     from private.shiny_main_quest_rewards q where q.user_id=p_uid),'{}'::jsonb))
 from private.shiny_main_quest_runs r where r.user_id=p_uid;
$$;
create function private.shiny_main_init(p_uid uuid,p_data jsonb) returns void
language sql set search_path = '' as $$
 insert into private.shiny_main_quest_runs(user_id,started_at,step_started_at,baseline_uids)
 select p_uid,floor(extract(epoch from clock_timestamp())*1000)::bigint,
   floor(extract(epoch from clock_timestamp())*1000)::bigint,
   coalesce((select jsonb_agg(distinct e->>'uid') from jsonb_array_elements(private.shiny_main_saved_pets(p_data)) e
     where e->>'uid' is not null),'[]'::jsonb)
 on conflict(user_id) do nothing;
$$;
create function private.shiny_main_roll_chest(p_kind text) returns jsonb
language plpgsql volatile set search_path = '' as $$
declare
 v_roll double precision := random()*100; v_epic boolean := p_kind='epic';
 v_item text; v_qty integer := 1; v_label text; v_species text := null;
begin
 -- Both chests: exactly 3% Master Ball, the strictly rarest prize category.
 if v_roll<3 then v_item:='masterball'; v_label:='1 Master Ball';
 elsif v_roll<28 then v_item:='ultraball'; v_qty:=20; v_label:='20 Ultra Balls';
 elsif v_roll < (case when v_epic then 48 else 43 end) then
   v_item:=case when v_epic then 'orb_xp_major' else 'orb_xp_minor' end;
   v_label:=case when v_epic then '1 Orb de XP Maior' else '1 Orb de XP Menor' end;
 elsif v_roll < (case when v_epic then 65 else 53 end) then
   v_item:=case when v_epic then 'book_atk_purple' else 'book_atk' end;
   v_label:=case when v_epic then '1 Livro de Ataque Arcano' else '1 Livro de Ataque' end;
 elsif v_roll < (case when v_epic then 73 else 58 end) then
   v_item:='carta_montaria_30'; v_label:='1 Montaria (30 dias)';
 elsif v_roll < (case when v_epic then 80 else 62 end) then
   v_species:=(array['bulbasaur','charmander','squirtle','eevee'])[1+floor(random()*4)::integer];
   v_label:=initcap(v_species)||' normal · nível 1 · sem estrelas extras';
 else
   v_item:=(array['stone_grass','stone_fire','stone_water','stone_electric','stone_dark','stone_dragon'])[1+floor(random()*6)::integer];
   v_label:='1 Stone Elemental ('||case v_item when 'stone_grass' then 'Planta' when 'stone_fire' then 'Fogo'
     when 'stone_water' then 'Água' when 'stone_electric' then 'Elétrica' when 'stone_dark' then 'Sombria' else 'Dragão' end||')';
 end if;
 return jsonb_build_object('chestKind',p_kind,'itemId',v_item,'qty',v_qty,'label',v_label,'species',v_species);
end;
$$;

-- Privileged RPCs are necessary to maintain the private reward ledger and
-- atomically update only auth.uid()'s versioned save. Empty search paths,
-- explicit account gate and explicit EXECUTE grants; no client-selected VIP/RNG.
create function public.shiny_main_quest_status() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_uid uuid:=auth.uid(); v_data jsonb; v_stamp bigint:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
begin
 if v_uid is null then return jsonb_build_object('ok',false,'reason','unauthenticated'); end if;
 if v_uid<>'16d47359-8fbb-4a81-9596-918b2d53b75b'::uuid then
   return jsonb_build_object('ok',false,'reason','preview_only');
 end if;
 select data into v_data from public.game_saves where user_id=v_uid;
 if not found or jsonb_typeof(v_data->'idle') is distinct from 'object' then
   return jsonb_build_object('ok',false,'reason','save_incomplete');
 end if;
 perform private.shiny_main_init(v_uid,v_data);
 return jsonb_build_object('ok',true,'state',private.shiny_main_state(v_uid),
   'vip',coalesce(private.red_crystal_cash_nonnegative_int(v_data #> '{idle,buffs,goldMultUntil}',9000000000000),0)>v_stamp);
end;
$$;

create function public.shiny_main_quest_action(p_action text,p_quest_id text,p_expected_version bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
 v_uid uuid:=auth.uid(); v_save public.game_saves%rowtype;
 v_run private.shiny_main_quest_runs%rowtype; v_def private.shiny_main_quest_defs%rowtype;
 v_claim private.shiny_main_quest_rewards%rowtype;
 v_stamp bigint:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 v_idle jsonb; v_items jsonb; v_pet jsonb; v_entry jsonb:=null; v_reward jsonb:=null;
 v_bonus integer:=0; v_item text; v_qty bigint; v_red bigint; v_collection jsonb;
 v_patched_items jsonb:='{}'::jsonb; v_species text; v_key text;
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
   v_bonus:=case when coalesce(private.red_crystal_cash_nonnegative_int(v_idle #> '{buffs,goldMultUntil}',9000000000000),0)>v_stamp then 200 else 25 end;
   if v_red+v_bonus>999999 then return jsonb_build_object('ok',false,'reason','inventory_cap'); end if;
   v_red:=v_red+v_bonus;
   v_items:=v_items||jsonb_build_object('cr_red',v_red);
   v_patched_items:=jsonb_build_object('cr_red',v_red);
   insert into private.shiny_main_quest_rewards(user_id,quest_id,capture_uid,bonus)
     values(v_uid,p_quest_id,v_pet->>'uid',v_bonus);
   update private.shiny_main_quest_runs set stage=stage+1,step_started_at=v_stamp where user_id=v_uid;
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
   'items',v_patched_items,'entry',v_entry,'receipt',v_reward,'bonus',v_bonus,'state',private.shiny_main_state(v_uid));
end;
$$;
revoke all on function private.shiny_main_saved_pets(jsonb),private.shiny_main_state(uuid),
  private.shiny_main_init(uuid,jsonb),private.shiny_main_roll_chest(text) from public,anon,authenticated;
revoke all on function public.shiny_main_quest_status(),public.shiny_main_quest_action(text,text,bigint) from public,anon;
grant execute on function public.shiny_main_quest_status(),public.shiny_main_quest_action(text,text,bigint) to authenticated;
