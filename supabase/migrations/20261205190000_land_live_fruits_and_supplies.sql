-- Land: improvements to the existing production engine; no resets or new saves.
-- Approved: fruit 20%/30% for 1h, 3 normal + 5,000 gold fusion,
-- and explicitly purchased supply packs (2,000 / 5,000 / 10,000 gold).
alter table private.land_mining_yields drop constraint land_mining_yields_pet_class_check;
alter table private.land_mining_yields add constraint land_mining_yields_pet_class_check
  check (pet_class in ('rare','epic','mythic','black','black_plus','ancestral'));
insert into private.land_mining_yields values ('rare',0,400,0,100,0,0)
  on conflict (pet_class) do nothing;

create or replace function private.land_pet_class(p jsonb) returns text
language plpgsql stable set search_path='' as $$
declare
  ev text:=coalesce(p->>'event',''); rarity text:=coalesce(p->>'rarity','');
  sp text:=coalesce(p->>'species','');
  traits integer:=case when jsonb_typeof(p->'traits')='array' then jsonb_array_length(p->'traits') else 0 end;
begin
  if ev='ancestral' or (rarity='mythic_shiny' and traits>=13 and
    exists(select 1 from private.land_ancestral_species a where a.species=sp)) then return 'ancestral'; end if;
  if ev like 'black_mitic_plus%' or ev like '%:plus%' or ev like '%governante%' or ev like '%brilhant%' then return 'black_plus'; end if;
  if ev like 'black_mitic%' or ev='safari:black_mitic' then return 'black'; end if;
  if rarity='epic' then return 'epic'; end if;
  if rarity in ('mythic','mythic_shiny') then return 'mythic'; end if;
  if rarity='rare' then return 'rare'; end if;
  return null;
end;
$$;

-- Same fruit inventory and timers; usable even by a buyer who owns no Land.
create or replace function private.land_knowledge_mutation(
  u uuid, d jsonb, action text, payload jsonb, ms bigint
) returns jsonb language plpgsql set search_path='' as $$
declare
  items jsonb:=d#>'{idle,items}'; bank jsonb:=d#>'{idle,bank}';
  fruit text:=coalesce(payload->>'fruit','knowledge_fruit');
  target text:=payload->>'target'; mult numeric; pet jsonb; arr jsonb;
  path text[]; key text; found_target boolean:=false;
begin
  if action='fuse' then
    if private.land_int(items->'knowledge_fruit')<3 then raise exception 'land_insufficient_fruit'; end if;
    if private.land_int(bank->'gold',50000000)<5000 then raise exception 'land_fusion_gold_required'; end if;
    if private.land_int(items->'knowledge_fruit_superior')>=999999 then raise exception 'land_inventory_full'; end if;
    items:=private.land_add(items,'knowledge_fruit',-3);
    items:=private.land_add(items,'knowledge_fruit_superior',1);
    bank:=private.land_add(bank,'gold',-5000);
    return jsonb_set(jsonb_set(d,'{idle,items}',items),'{idle,bank}',bank);
  end if;
  if action<>'fruit' or fruit not in ('knowledge_fruit','knowledge_fruit_superior')
    or target is null or length(target)>100
    or (payload ? 'qty' and payload->>'qty'<>'1') then raise exception 'land_invalid_request'; end if;
  if private.land_int(items->fruit)<1 then raise exception 'land_insufficient_fruit'; end if;
  mult:=case fruit when 'knowledge_fruit_superior' then 0.30 else 0.20 end;
  if target='trainer' then
    if private.land_num(d#>'{idle,buffs,fruitXpUntil}',9999999999999)>ms then raise exception 'fruit_effect_active'; end if;
    d:=jsonb_set(d,'{idle,buffs}',coalesce(d#>'{idle,buffs}','{}')||
      jsonb_build_object('fruitXpMult',mult,'fruitXpUntil',ms+3600000),true);
  else
    foreach key in array array['collection','team','restingBench'] loop
      path:=case when key='collection' then array['idle','collection'] else array[key] end;
      arr:=coalesce(d#>path,'[]');
      if jsonb_typeof(arr)<>'array' then continue; end if;
      select e into pet from jsonb_array_elements(arr) e where e->>'uid'=target;
      if pet is null then continue; end if;
      if found_target then raise exception 'land_duplicate_pet'; end if;
      if private.land_num(pet->'fruitXpUntil',9999999999999)>ms then raise exception 'fruit_effect_active'; end if;
      found_target:=true;
      pet:=pet||jsonb_build_object('fruitXpMult',mult,'fruitXpUntil',ms+3600000);
      d:=jsonb_set(d,path,(select jsonb_agg(case when e->>'uid'=target then pet else e end order by ord)
        from jsonb_array_elements(arr) with ordinality t(e,ord)),true);
    end loop;
    if not found_target then raise exception 'land_pokemon_unavailable'; end if;
  end if;
  return jsonb_set(d,'{idle,items}',private.land_add(items,fruit,-1));
end;
$$;
revoke all on function private.land_knowledge_mutation(uuid,jsonb,text,jsonb,bigint) from public,anon,authenticated;

-- Patch only reviewed, exact fragments of the existing engine. Abort rather
-- than overwrite a newer implementation if any of these anchors has changed.
do $upgrade$
declare code text; p record;
begin
  code:=pg_get_functiondef('private.land3_start(uuid,text,timestamptz)'::regprocedure);
  for p in select * from (values
    ($old$elsif w.energy<20 or w.injured then$old$,
     $new$elsif cls='rare' and planned not in ('mining','rest') then
      planned:='rest';
    elsif w.energy<20 or w.injured then$new$),
    ($old$if (w.work->>'activity')<>'rest' then$old$,
     $new$if (w.work->>'activity')<>'rest' and w.pet_class<>'rare' then
      if w.work->>'activity'='cultivation' and w.pet_shiny then shiny_planter:=true; end if;$new$),
    ($old$if my is null or red_remaining<=0 then$old$,
     $new$if my is null or (w.pet_class<>'rare' and red_remaining<=0) then$new$),
    ($old$chance:=case when shiny_planter and water>0 then$old$,
     $new$chance:=case when w.pet_shiny and water>0 then$new$),
    ($old$when shiny_planter then 0.15 else 0 end;$old$,
     $new$when w.pet_shiny then 0.15 else 0 end;$new$),
    ($old$'restReason','fuel','energyBefore',w.energy)$old$,
     $new$'restReason','fuel','energyBefore',w.energy,'requiredGold',cost_gold,'requiredCrystals',cost_crys)$new$)
  ) t(before,after) loop
    if position(p.before in code)=0 then raise exception 'land_start_upgrade_anchor_missing: %',p.before; end if;
    code:=replace(code,p.before,p.after);
  end loop;
  execute code;
end;
$upgrade$;

do $upgrade$
declare code text; p record; first_at integer; last_at integer;
begin
  code:=pg_get_functiondef('public.land_production_action(text,text,bigint,uuid,jsonb)'::regprocedure);
  for p in select * from (values
    ($old$'harvest_start','harvest','supply') then$old$, $new$'harvest_start','harvest','supply','shop','fuse') then$new$),
    ($old$ms:=floor(extract(epoch from stamp)*1000);$old$,
     $new$ms:=floor(extract(epoch from stamp)*1000);
  if p_action in ('fruit','fuse') then
    d:=private.land_knowledge_mutation(u,d,p_action,p_payload,ms);
    items:=d#>'{idle,items}'; bank:=d#>'{idle,bank}';
  end if;$new$),
    ($old$if p_action not in ('buy','create','ticket') then$old$,
     $new$if p_action not in ('buy','create','ticket','fruit','fuse') then$new$),
    ($old$if not private.land_pet_allowed(pet) then raise exception 'land_pokemon_tier'; end if;$old$,
     $new$if not private.land_pet_allowed(pet) then raise exception 'land_pokemon_tier'; end if;
        if private.land_pet_class(pet)='rare' and a not in ('mining','rest') then raise exception 'land_rare_gold_only'; end if;$new$),
    ($old$update private.land_workers set next_activity=case$old$,
     $new$if exists(select 1 from private.land_workers where user_id=u and land_id=id and pet_uid=k and pet_class='rare')
          and a not in ('mining','rest') then raise exception 'land_rare_gold_only'; end if;
        update private.land_workers set next_activity=case$new$),
    ($old$elsif p_action='supply' then$old$,
     $new$elsif p_action='shop' then
      price:=case p_payload->>'product' when 'tools' then 2000 when 'rations' then 5000 when 'maintenance' then 10000 else 0 end;
      if price=0 then raise exception 'land_invalid_request'; end if;
      if private.land_int(bank->'gold',50000000)<price then raise exception 'land_insufficient_fuel_resources'; end if;
      if private.land_num(l.fuel->'gold',1000000000)+price>cr.fuel_gold_cap then raise exception 'land_fuel_capacity'; end if;
      bank:=private.land_add(bank,'gold',-price);
      update private.land_properties set fuel=private.land_num_add(fuel,'gold',price) where user_id=u and land_id=id;
    elsif p_action='supply' then$new$),
    ($old$select * into l from private.land_properties where user_id=u and land_id=id;
  select * into strict cr$old$,
     $new$if coalesce(id,'')='' and p_action in ('fruit','fuse') then
    return jsonb_build_object('ok',true,'server_version',version,'saved_at',ms,'snapshot',d,'state',null);
  end if;
  select * into l from private.land_properties where user_id=u and land_id=id;
  select * into strict cr$new$),
    ($old$'knowledge_fruit',coalesce(l.storage->'knowledge_fruit','0')::numeric+coalesce(l.storage->'knowledge_fruit_superior','0')::numeric,$old$,
     $new$'gold',coalesce(l.storage->'gold','0'),
        'normalCrystals',coalesce(l.storage->'crystals','0'),
        'knowledge_fruit',coalesce(l.storage->'knowledge_fruit','0'),
        'knowledge_fruit_superior',coalesce(l.storage->'knowledge_fruit_superior','0'),$new$)
  ) t(before,after) loop
    if position(p.before in code)=0 then raise exception 'land_rpc_upgrade_anchor_missing: %',p.before; end if;
    code:=replace(code,p.before,p.after);
  end loop;
  -- Explicit shop/supply replaces the old, invisible 20k/200 auto-debit.
  first_at:=position('      -- The existing HUD intentionally has no separate fuel screen.' in code);
  last_at:=position('      update private.land_properties set enabled=true' in code);
  if first_at=0 or last_at<=first_at then raise exception 'land_autofuel_upgrade_anchor_missing'; end if;
  code:=substr(code,1,first_at-1)||'      -- Supplies are bought/deposited explicitly; no hidden bank debit.'||chr(10)||substr(code,last_at);
  -- Remove the obsolete +10%/+20% fruit path; all fruit uses the helper above.
  first_at:=position('    elsif p_action=''fruit'' then' in code);
  last_at:=position('    elsif p_action=''evolve'' then' in code);
  if first_at=0 or last_at<=first_at then raise exception 'land_fruit_upgrade_anchor_missing'; end if;
  code:=substr(code,1,first_at-1)||substr(code,last_at);
  execute code;
end;
$upgrade$;

-- Protect fruit inventory and timers even when a Pokémon moves between the
-- team, resting bench and collection. A client cannot mint, extend or copy buffs.
create or replace function private.guard_land_production_save()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  k text; arr jsonb; official jsonb; permitted boolean; old_buffs jsonb; new_buffs jsonb;
  previous_pets jsonb; guarded jsonb;
begin
  if jsonb_typeof(new.data->'idle') is distinct from 'object' then return new; end if;
  select exists(select 1 from private.land_write_permits where user_id=new.user_id and transaction_id=txid_current()) into permitted;
  select coalesce(jsonb_agg(property||jsonb_build_object('serverManaged',true) order by land_id),'[]') into official
    from private.land_properties where user_id=new.user_id;
  new.data:=jsonb_set(new.data,'{idle,lands}',official,true);
  if not permitted then
    if tg_op='UPDATE' and old.data#>>'{idle,landCheckpoint}' is not null
      and new.data#>>'{idle,landCheckpoint}' is distinct from old.data#>>'{idle,landCheckpoint}' then
      raise exception 'land_checkpoint_conflict' using errcode='40001'; end if;
    new.data:=jsonb_set(new.data,'{idle,items}',coalesce(new.data#>'{idle,items}','{}')||jsonb_build_object(
      'knowledge_fruit',case when tg_op='UPDATE' then private.land_int(old.data#>'{idle,items,knowledge_fruit}') else 0 end,
      'knowledge_fruit_superior',case when tg_op='UPDATE' then private.land_int(old.data#>'{idle,items,knowledge_fruit_superior}') else 0 end),true);
    old_buffs:=case when tg_op='UPDATE' then coalesce(old.data#>'{idle,buffs}','{}') else '{}' end;
    new_buffs:=coalesce(new.data#>'{idle,buffs}','{}')-'fruitXpUntil'-'fruitXpMult';
    if old_buffs ? 'fruitXpUntil' then new_buffs:=new_buffs||jsonb_build_object(
      'fruitXpUntil',old_buffs->'fruitXpUntil','fruitXpMult',old_buffs->'fruitXpMult'); end if;
    new.data:=jsonb_set(new.data,'{idle,buffs}',new_buffs,true);
    previous_pets:=case when tg_op='UPDATE' then coalesce(old.data#>'{idle,collection}','[]')||
      coalesce(old.data->'team','[]')||coalesce(old.data->'restingBench','[]') else '[]' end;
    foreach k in array array['collection','team','restingBench'] loop
      arr:=case when k='collection' then new.data#>'{idle,collection}' else new.data->k end;
      if jsonb_typeof(arr) is distinct from 'array' then continue; end if;
      select coalesce(jsonb_agg(case when op.pet ? 'fruitXpUntil' then
        (e-'fruitXpUntil'-'fruitXpMult')||jsonb_build_object('fruitXpUntil',op.pet->'fruitXpUntil','fruitXpMult',op.pet->'fruitXpMult')
        else e-'fruitXpUntil'-'fruitXpMult' end order by ord),'[]') into guarded
      from jsonb_array_elements(arr) with ordinality t(e,ord)
      left join lateral (select o as pet from jsonb_array_elements(previous_pets) o where o->>'uid'=e->>'uid' limit 1) op on true;
      new.data:=jsonb_set(new.data,case when k='collection' then array['idle','collection'] else array[k] end,guarded,true);
    end loop;
  end if;
  foreach k in array array['collection','team','restingBench','party','activeTeam'] loop
    arr:=case when k='collection' then new.data#>'{idle,collection}' else new.data->k end;
    if jsonb_typeof(arr) is distinct from 'array' then continue; end if;
    select coalesce(jsonb_agg(e order by ord),'[]') into arr from jsonb_array_elements(arr) with ordinality t(e,ord)
    where not exists(select 1 from private.land_workers w where w.user_id=new.user_id and w.pet_uid=e->>'uid')
      and not exists(select 1 from private.land_team_plans q where q.user_id=new.user_id and q.pet_uid=e->>'uid')
      and not exists(select 1 from private.land_rescue c where c.user_id=new.user_id and c.pet_uid=e->>'uid');
    new.data:=jsonb_set(new.data,case when k='collection' then array['idle','collection'] else array[k] end,arr,true);
  end loop;
  return new;
end;
$$;

-- Extend the existing market allowlist; do not create a second marketplace.
do $market$
declare code text; fn regprocedure; item_expr text; before text;
begin
  code:=pg_get_functiondef('private.market_item_ids()'::regprocedure);
  if position('select array[' in code)=0 then raise exception 'market_allowlist_upgrade_anchor_missing'; end if;
  execute replace(code,'select array[','select array[''knowledge_fruit'',''knowledge_fruit_superior'',');
  foreach fn in array array[
    'public.market_list_item(text,integer,bigint,text,bigint)'::regprocedure,
    'public.market_buy_item(uuid,bigint)'::regprocedure,
    'public.market_cancel_listing(uuid,bigint)'::regprocedure
  ] loop
    code:=pg_get_functiondef(fn);
    item_expr:=case when fn='public.market_list_item(text,integer,bigint,text,bigint)'::regprocedure
      then 'p_item_id' else 'v_listing.item_id' end;
    before:=code;
    code:=replace(code,'  update public.game_saves',
      '  if '||item_expr||' in (''knowledge_fruit'',''knowledge_fruit_superior'') then
    insert into private.land_write_permits values(v_uid,txid_current())
      on conflict(user_id) do update set transaction_id=excluded.transaction_id;
  end if;
  update public.game_saves');
    if code=before then raise exception 'market_fruit_save_upgrade_anchor_missing: %',fn; end if;
    before:=code;
    code:=replace(code,chr(10)||'  return jsonb_build_object(',
      chr(10)||'  delete from private.land_write_permits where user_id=v_uid;'||chr(10)||'  return jsonb_build_object(');
    if code=before then raise exception 'market_fruit_return_upgrade_anchor_missing: %',fn; end if;
    execute code;
  end loop;
end;
$market$;

revoke all on function private.land_pet_class(jsonb),private.guard_land_production_save() from public,anon,authenticated;
revoke all on function public.land_production_action(text,text,bigint,uuid,jsonb) from public,anon;
grant execute on function public.land_production_action(text,text,bigint,uuid,jsonb) to authenticated;
