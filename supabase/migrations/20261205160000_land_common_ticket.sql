-- ============================================================
-- Ticket unico de Land Comum (LANDCOMUM...)
-- Tabela privada de codigos com hash; uso controlado no servidor.
-- ============================================================
create table if not exists private.land_ticket_codes (
  code_hash text primary key,
  category text not null default 'common' references private.land_category_rules(category),
  max_uses integer not null default 1 check (max_uses between 1 and 1000),
  used_count integer not null default 0 check (used_count >= 0),
  note text,
  created_at timestamptz not null default clock_timestamp(),
  last_used_at timestamptz,
  last_used_by uuid
);
revoke all on private.land_ticket_codes from public, anon, authenticated;

-- ============================================================
-- 3.0 - apply account-wide trainer Land XP and public RPC
-- ============================================================
create or replace function private.land3_apply_trainer_pending(p_uid uuid,d jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare pending numeric:=0; xp bigint; t jsonb; lv integer; curxp bigint;
begin
  select coalesce(sum(trainer_levels_pending),0) into pending from private.land_properties where user_id=p_uid;
  if pending<=0 then return d; end if;
  lv:=greatest(1,private.land_int(d#>'{idle,trainerLevel}',1000000));
  curxp:=private.land_int(d#>'{idle,trainerXp}',1000000000000);
  xp:=private.land_xp_trainer_levels(lv,pending);
  t:=private.land_gain_xp(jsonb_build_object('level',lv,'xp',curxp),xp::int,true);
  d:=jsonb_set(d,'{idle,trainerLevel}',t->'level',true);
  d:=jsonb_set(d,'{idle,trainerXp}',t->'xp',true);
  update private.land_properties set trainer_levels_pending=0 where user_id=p_uid;
  return d;
end;
$$;
revoke all on function private.land3_apply_trainer_pending(uuid,jsonb) from public,anon,authenticated;

create or replace function public.land_production_action(
  p_land_id text,p_action text,p_expected_version bigint,p_request_id uuid,p_payload jsonb default '{}'
) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  u uuid:=auth.uid();
  s public.game_saves%rowtype; l private.land_properties%rowtype;
  cr private.land_category_rules%rowtype; lr private.land_rules%rowtype;
  w private.land_workers%rowtype; lim private.land_pet_limits%rowtype;
  sl private.land_slot_limits%rowtype; care private.land_pet_care%rowtype;
  d jsonb; items jsonb; bank jsonb; arr jsonb; pet jsonb; result jsonb; workers jsonb; history jsonb;
  captures jsonb; plans jsonb; stock jsonb; store jsonb; id text:=p_land_id; a text; k text; n integer; idx integer;
  cat text; price integer; x numeric; y numeric; version bigint; ms bigint:=floor(extract(epoch from clock_timestamp())*1000);
  stamp timestamptz:=clock_timestamp(); total integer; qty numeric; added integer; got integer;
  target text; fruit_id text; fruit_mult numeric; fruit_until bigint; effective integer; class text;
  material jsonb; need integer; body jsonb; available integer; used numeric; red numeric; train jsonb;
  ticket private.land_ticket_codes%rowtype; ticket_code text; ticket_hash text; free_x numeric; free_y numeric;
begin
  if u is null then return jsonb_build_object('ok',false,'reason','unauthenticated'); end if;
  if p_request_id is null or jsonb_typeof(p_payload) is distinct from 'object' or octet_length(p_payload::text)>12000 then
    return jsonb_build_object('ok',false,'reason','invalid_request'); end if;
  if p_action is null or p_action not in ('status','buy','create','ticket','assign','release','plan','plan_team','cancel_team',
    'feed','start','stop','capture','deposit','withdraw_balls','collect','fruit','evolve','plant','harvest_start','harvest','supply') then
    return jsonb_build_object('ok',false,'reason','invalid_request'); end if;
  select * into s from public.game_saves where user_id=u for update;
  if not found or jsonb_typeof(s.data#>'{idle,items}') is distinct from 'object'
    or jsonb_typeof(s.data#>'{idle,bank}') is distinct from 'object' then
    return jsonb_build_object('ok',false,'reason','save_not_ready'); end if;
  if exists(select 1 from private.land_requests where user_id=u and request_id=p_request_id) then
    return jsonb_build_object('ok',false,'reason','already_applied'); end if;
  if p_expected_version is distinct from s.save_version then return jsonb_build_object('ok',false,'reason','stale'); end if;
  d:=s.data; items:=d#>'{idle,items}'; bank:=coalesce(d#>'{idle,bank}','{}'::jsonb); stamp:=clock_timestamp();
  ms:=floor(extract(epoch from stamp)*1000);

  if p_action in ('buy','create','ticket') then
    if p_action='ticket' then
      ticket_code:=upper(regexp_replace(coalesce(p_payload->>'code',''),'[^a-zA-Z0-9]','','g'));
      if ticket_code !~ '^LANDCOMUM[A-Z2-9]{20}$' then
        return jsonb_build_object('ok',false,'reason','invalid_ticket'); end if;
      ticket_hash:=encode(sha256(convert_to(ticket_code,'UTF8')),'hex');
      select * into ticket from private.land_ticket_codes where code_hash=ticket_hash for update;
      if not found or ticket.used_count>=ticket.max_uses then
        return jsonb_build_object('ok',false,'reason','invalid_ticket'); end if;
      cat:=ticket.category;
      select * into strict cr from private.land_category_rules where category=cat;
      -- Ticket promocional: garante a propriedade mesmo se a conta já estiver
      -- no limite da categoria. O código é de uso único e controlado no servidor.
      free_x:=null; free_y:=null;
      for idx in 0..24 loop
        free_x:=400+((idx%5)*400);
        free_y:=400+(floor(idx/5)*400);
        exit when not exists(select 1 from private.land_properties where user_id=u and
          sqrt(power((property->>'x')::numeric-free_x,2)+power((property->>'y')::numeric-free_y,2))<250);
      end loop;
      if free_x is null then return jsonb_build_object('ok',false,'reason','invalid_position'); end if;
      id:=gen_random_uuid()::text;
      pet:=jsonb_build_object('id',id,'level',1,'x',free_x,'y',free_y,'status','ready','category',cat,
        'startedAt',ms,'readyAt',ms,'plants','[]'::jsonb,'totalCollected',0,'serverManaged',true);
      insert into private.land_properties(user_id,land_id,property,level,category)
        values(u,id,pet,1,cat);
      update private.land_ticket_codes
        set used_count=used_count+1,last_used_at=stamp,last_used_by=u
        where code_hash=ticket_hash and used_count<max_uses;
      if not found then raise exception 'land_ticket_race'; end if;
    else
      if d#>>'{idle,currentMap}'<>'land_revo' then return jsonb_build_object('ok',false,'reason','land_map_required'); end if;
      cat:=coalesce(p_payload->>'category','superior');
      select * into strict cr from private.land_category_rules where category=cat;
      if (select count(*) from private.land_properties where user_id=u)>=cr.max_lands then
        return jsonb_build_object('ok',false,'reason','land_limit'); end if;
      if private.land_int(items->'cr_red')<cr.price_red then
        return jsonb_build_object('ok',false,'reason','land_red_crystals_required'); end if;
      x:=(p_payload->>'x')::numeric; y:=(p_payload->>'y')::numeric;
      if x is null or y is null or x not between 0 and 4000 or y not between 0 and 4000 or
        exists(select 1 from private.land_properties where user_id=u and
          sqrt(power((property->>'x')::numeric-x,2)+power((property->>'y')::numeric-y,2))<250) then
        return jsonb_build_object('ok',false,'reason','invalid_position'); end if;
      id:=gen_random_uuid()::text;
      pet:=jsonb_build_object('id',id,'level',1,'x',x,'y',y,'status','building','category',cat,
        'startedAt',ms,'readyAt',ms+60000,'plants','[]'::jsonb,'totalCollected',0,'serverManaged',true);
      insert into private.land_properties(user_id,land_id,property,level,category)
        values(u,id,pet,1,cat);
      items:=private.land_add(items,'cr_red',-cr.price_red);
      d:=jsonb_set(d,'{idle,items}',items);
    end if;
  end if;

  if p_action not in ('buy','create','ticket') then
    select * into l from private.land_properties where user_id=u and land_id=id for update;
    if not found then return jsonb_build_object('ok',false,'reason','not_owner'); end if;
    select * into strict cr from private.land_category_rules where category=l.category;
    select * into strict lr from private.land_rules where level=l.level;
    if l.property->>'status'='building' and private.land_int(l.property->'readyAt',9999999999999)<=ms then
      update private.land_properties set property=jsonb_set(property,'{status}','"ready"') where user_id=u and land_id=id;
      select * into l from private.land_properties where user_id=u and land_id=id;
    end if;
    perform private.land3_reconcile(u,id,stamp);
    select * into l from private.land_properties where user_id=u and land_id=id;
    select * into strict cr from private.land_category_rules where category=l.category;
    select * into strict lr from private.land_rules where level=l.level;
    if l.cycle_ends_at is not null and l.cycle_ends_at<=stamp and p_action not in ('status','collect') then
      raise exception 'reconcile_required'; end if;

    if p_action='assign' or p_action='plan_team' then
      idx:=(p_payload->>'slot')::integer; a:=p_payload->>'activity'; k:=p_payload->>'uid';
      if idx is null or idx<0 or idx>=lr.slots or a is null or
        a not in ('mining','training','cultivation','irrigation','defense','rest') or
        (p_action='assign' and l.cycle_ends_at is not null) or
        (p_action='plan_team' and l.cycle_ends_at is null) then
        raise exception 'land_team_locked'; end if;
      if exists(select 1 from private.land_team_plans where user_id=u and land_id=id and slot=idx) then
        raise exception 'land_plan_occupied'; end if;
      if p_action='plan_team' and k is null then
        insert into private.land_team_plans(user_id,land_id,slot,activity,energy,queued_at)
          values(u,id,idx,a,0,stamp);
      else
        select e into pet from jsonb_array_elements(coalesce(d#>'{idle,collection}','[]')) e where e->>'uid'=k;
        if pet is null or length(k)>100 then raise exception 'land_pokemon_unavailable'; end if;
        if not private.land_pet_allowed(pet) then raise exception 'land_pokemon_tier'; end if;
        if exists(select 1 from private.land_workers where user_id=u and pet_uid=k)
          or exists(select 1 from private.land_team_plans where user_id=u and pet_uid=k)
          or exists(select 1 from private.land_rescue where user_id=u and pet_uid=k) then
          raise exception 'land_pokemon_unavailable'; end if;
        if exists(select 1 from jsonb_array_elements(coalesce(d->'team','[]')||coalesce(d->'restingBench','[]')) e where e->>'uid'=k) then
          raise exception 'land_pokemon_in_team'; end if;
        select * into care from private.land_pet_care where user_id=u and pet_uid=k;
        arr:=jsonb_set(d,'{idle,collection}',coalesce((select jsonb_agg(e) from jsonb_array_elements(d#>'{idle,collection}') e where e->>'uid'<>k),'[]'::jsonb),true);
        if p_action='assign' then
          insert into private.land_workers(user_id,pet_uid,land_id,slot,pet,energy,activity,pet_class,pet_rarity,pet_species,pet_elements,pet_shiny)
            values(u,k,id,idx,pet,coalesce(care.energy,100),a,private.land_pet_class(pet),pet->>'rarity',pet->>'species',
              (select elements from private.land_species_catalog where species=pet->>'species'),private.land_pet_shiny(pet));
          insert into private.land_pet_care values(u,k,coalesce(care.energy,100),coalesce(care.injured,false),null)
            on conflict(user_id,pet_uid) do update set released_at=null;
        else
          insert into private.land_team_plans(user_id,land_id,slot,pet_uid,pet,activity,energy,queued_at,pet_class,pet_rarity,pet_species,pet_elements,pet_shiny)
            values(u,id,idx,k,pet,a,coalesce(care.energy,100),stamp,private.land_pet_class(pet),pet->>'rarity',pet->>'species',
              (select elements from private.land_species_catalog where species=pet->>'species'),private.land_pet_shiny(pet));
          update private.land_pet_care set released_at=null where user_id=u and pet_uid=k;
        end if;
        d:=arr;
      end if;
    elsif p_action='feed' then
      k:=p_payload->>'uid'; a:=p_payload->>'food';
      if k is null or a is null or a not in ('morango','limao') then raise exception 'land_invalid_request'; end if;
      select * into w from private.land_workers where user_id=u and land_id=id and pet_uid=k for update;
      if not found then raise exception 'land_pokemon_unavailable'; end if;
      if private.land_int(items->a)<1 then raise exception 'land_insufficient_food'; end if;
      items:=private.land_add(items,a,-1);
      body:=w.pet;
      n:=case a when 'morango' then 30 else 20 end;
      body:=jsonb_set(body,'{fome}',to_jsonb(least(100,private.land_num(body->'fome',100)+n)),true);
      n:=case a when 'morango' then 10 else 5 end;
      body:=jsonb_set(body,'{lealdade}',to_jsonb(least(100,private.land_num(body->'lealdade',100)+n)),true);
      body:=jsonb_set(body,'{lastFedAt}',to_jsonb(ms),true);
      if private.land_num(body->'fome',100)>=30 and private.land_num(body->'lealdade',100)>0 then
        body:=jsonb_set(body,'{needFeeding}','false'::jsonb,true);
      end if;
      update private.land_workers set pet=body where user_id=u and pet_uid=w.pet_uid;
      d:=jsonb_set(d,'{idle,items}',items);
    elsif p_action='release' then
      if l.cycle_ends_at is not null then raise exception 'land_team_locked'; end if;
      select * into w from private.land_workers where user_id=u and land_id=id and pet_uid=p_payload->>'uid';
      if not found then raise exception 'land_pokemon_unavailable'; end if;
      arr:=coalesce(d#>'{idle,collection}','[]');
      if jsonb_array_length(arr)>=500 then raise exception 'land_collection_full'; end if;
      delete from private.land_workers where user_id=u and pet_uid=w.pet_uid;
      insert into private.land_pet_care values(u,w.pet_uid,w.energy,w.injured,stamp)
        on conflict(user_id,pet_uid) do update set energy=excluded.energy,injured=excluded.injured,released_at=excluded.released_at;
      d:=jsonb_set(d,'{idle,collection}',arr||jsonb_build_array(private.land_return_pet(w.pet,w.energy,w.assigned_at,stamp)));
    elsif p_action='cancel_team' then
      idx:=(p_payload->>'slot')::integer;
      select pet into pet from private.land_team_plans where user_id=u and land_id=id and slot=idx;
      if not found then raise exception 'land_plan_missing'; end if;
      if pet is not null then
        insert into private.land_rescue values(u,pet->>'uid',id,pet,stamp)
          on conflict(user_id,pet_uid) do nothing;
      end if;
      delete from private.land_team_plans where user_id=u and land_id=id and slot=idx;
    elsif p_action='plan' then
      plans:=p_payload->'assignments';
      if jsonb_typeof(plans) is distinct from 'array' or jsonb_array_length(plans)>6 then raise exception 'land_invalid_plan'; end if;
      for pet in select * from jsonb_array_elements(plans) loop
        a:=pet->>'activity'; k:=pet->>'uid';
        if a is null or a not in ('mining','training','cultivation','irrigation','defense','rest') then raise exception 'land_invalid_activity'; end if;
        update private.land_workers set next_activity=case when l.cycle_ends_at is null or a=activity then null else a end,
          activity=case when l.cycle_ends_at is null then a else activity end
          where user_id=u and land_id=id and pet_uid=k;
        if not found then raise exception 'land_pokemon_unavailable'; end if;
      end loop;
    elsif p_action='start' then
      if l.property->>'status'<>'ready' or not exists(select 1 from private.land_workers where user_id=u and land_id=id) then
        raise exception 'land_not_ready'; end if;
      -- The existing HUD intentionally has no separate fuel screen. When the
      -- owner activates production, reserve a small operating float from the
      -- bank once; it is still real gold/normal-crystal consumption, never a
      -- gift, and the explicit supply action remains available for the future.
      if private.land_num(l.fuel->'gold',1000000000)<5000
        or private.land_num(l.fuel->'crystals',100000000)<50 then
        n:=least(private.land_int(bank->'gold',50000000),greatest(0,20000-floor(private.land_num(l.fuel->'gold',1000000000))::int));
        idx:=least(private.land_int(bank->'crystals',1000000),greatest(0,200-floor(private.land_num(l.fuel->'crystals',100000000))::int));
        if n>0 or idx>0 then
          bank:=private.land_add(bank,'gold',-n);
          bank:=private.land_add(bank,'crystals',-idx);
          l.fuel:=private.land_num_add(l.fuel,'gold',n);
          l.fuel:=private.land_num_add(l.fuel,'crystals',idx);
          update private.land_properties set fuel=l.fuel where user_id=u and land_id=id;
        end if;
      end if;
      update private.land_properties set enabled=true where user_id=u and land_id=id;
      if l.cycle_ends_at is null then perform private.land3_start(u,id,stamp); end if;
    elsif p_action='stop' then
      update private.land_properties set enabled=false where user_id=u and land_id=id;
    elsif p_action='supply' then
      n:=private.land_int(p_payload->'gold',1000000);
      idx:=private.land_int(p_payload->'crystals',100000);
      if n<1 and idx<1 then raise exception 'land_invalid_request'; end if;
      if private.land_int(bank->'gold',50000000)<n or private.land_int(bank->'crystals',1000000)<idx then
        raise exception 'land_insufficient_fuel_resources'; end if;
      if private.land_num(l.fuel->'gold',1000000000)+n>cr.fuel_gold_cap
        or private.land_num(l.fuel->'crystals',100000000)+idx>cr.fuel_crystal_cap then
        raise exception 'land_fuel_capacity'; end if;
      bank:=private.land_add(bank,'gold',-n); bank:=private.land_add(bank,'crystals',-idx);
      l.fuel:=private.land_num_add(l.fuel,'gold',n); l.fuel:=private.land_num_add(l.fuel,'crystals',idx);
      update private.land_properties set fuel=l.fuel where user_id=u and land_id=id;
      d:=jsonb_set(d,'{idle,bank}',bank);
    elsif p_action='collect' then
      store:=coalesce(l.storage,'{}'::jsonb);
      red:=private.land_num(store->'red_crystals',1000000);
      n:=least(floor(red+0.01)::int,999999-private.land_int(items->'cr_red')); if n>0 then
        items:=private.land_add(items,'cr_red',n); store:=private.land_num_add(store,'red_crystals',-n); end if;
      for k in select unnest(array['knowledge_fruit','knowledge_fruit_superior']) loop
        n:=least(floor(private.land_num(store->k,1000000))::int,999999-private.land_int(items->k));
        if n>0 then items:=private.land_add(items,k,n); store:=private.land_num_add(store,k,-n); end if;
      end loop;
      n:=least(floor(private.land_num(store->'gold',50000000))::int,50000000-private.land_int(bank->'gold'));
      if n>0 then bank:=private.land_add(bank,'gold',n); store:=private.land_num_add(store,'gold',-n); end if;
      n:=least(floor(private.land_num(store->'crystals',1000000))::int,1000000-private.land_int(bank->'crystals'));
      if n>0 then bank:=private.land_add(bank,'crystals',n); store:=private.land_num_add(store,'crystals',-n); end if;
      for k in select jsonb_object_keys(store) loop
        if k not in ('red_crystals','knowledge_fruit','knowledge_fruit_superior','gold','crystals') then
          n:=least(floor(private.land_num(store->k,1000000))::int,999999-private.land_int(items->k));
          if n>0 then items:=private.land_add(items,k,n); store:=private.land_num_add(store,k,-n); end if;
        end if;
      end loop;
      update private.land_properties set storage=store where user_id=u and land_id=id;
      arr:=coalesce(d#>'{idle,collection}','[]');
      for pet in select c.pet from private.land_rescue c where user_id=u and land_id=id order by created_at,pet_uid loop
        exit when jsonb_array_length(arr)>=500;
        arr:=arr||jsonb_build_array(private.land_return_pet(pet,coalesce(private.land_int(pet->'energy',100),100),stamp,stamp));
        delete from private.land_rescue where user_id=u and pet_uid=pet->>'uid';
      end loop;
      d:=jsonb_set(d,'{idle,collection}',arr); d:=jsonb_set(d,'{idle,items}',items); d:=jsonb_set(d,'{idle,bank}',bank);
    elsif p_action='fruit' then
      target:=p_payload->>'target'; fruit_id:=coalesce(p_payload->>'fruit','knowledge_fruit');
      if fruit_id='knowledge_fruit' then fruit_mult:=0.10; else fruit_mult:=0.20; end if;
      if fruit_id not in ('knowledge_fruit','knowledge_fruit_superior') or private.land_int(items->fruit_id)<1 then
        raise exception 'land_insufficient_fruit'; end if;
      fruit_until:=ms+3600000;
      if target='trainer' then
        if private.land_int(d#>'{idle,buffs,fruitXpUntil}',9999999999999)>ms then raise exception 'fruit_effect_active'; end if;
        d:=jsonb_set(d,'{idle,buffs}',coalesce(d#>'{idle,buffs}','{}')||jsonb_build_object('fruitXpMult',fruit_mult,'fruitXpUntil',fruit_until),true);
      else
        select e into pet from jsonb_array_elements(coalesce(d#>'{idle,collection}','[]')) e where e->>'uid'=target;
        if pet is null then raise exception 'land_pokemon_unavailable'; end if;
        if private.land_int(pet->'fruitXpUntil',9999999999999)>ms then raise exception 'fruit_effect_active'; end if;
        pet:=pet||jsonb_build_object('fruitXpMult',fruit_mult,'fruitXpUntil',fruit_until);
        d:=jsonb_set(d,'{idle,collection}',(select jsonb_agg(case when e->>'uid'=target then pet else e end order by ord)
          from jsonb_array_elements(d#>'{idle,collection}') with ordinality t(e,ord)),true);
      end if;
      items:=private.land_add(items,fruit_id,-1); d:=jsonb_set(d,'{idle,items}',items);
    elsif p_action='evolve' then
      if l.level>=3 or l.cycle_ends_at is not null or l.property->>'status'<>'ready' then raise exception 'land_team_locked'; end if;
      total:=l.level+1;
      material:=case when total=2 then '{"lenha":15,"fibra":8}'::jsonb else '{"lenha":30,"pedra":12,"ferro":6,"fibra":10}'::jsonb end;
      if not coalesce(d#>'{idle,caughtSpecies}','[]') ? 'pinsir' then raise exception 'land_pinsir_required'; end if;
      select count(distinct e) into total from jsonb_array_elements_text(coalesce(d#>'{idle,caughtSpecies}','[]')) e
        where e in ('caterpie','metapod','butterfree','weedle','kakuna','beedrill','paras','parasect','venonat','venomoth','pinsir',
          'caterpie_shiny','metapod_shiny','butterfree_shiny','butterfree_shiny_plus','weedle_shiny','kakuna_shiny','pinsir_shiny',
          'paras_shiny','parasect_shiny','scizor');
      if total<(case when l.level=1 then 3 else 6 end) then raise exception 'land_bugs_required'; end if;
      total:=l.level+1;
      for k,n in select key,(value#>>'{}')::integer from jsonb_each(material) loop
        if private.land_int(items->k)<n then raise exception 'land_materials_required'; end if;
        items:=private.land_add(items,k,-n);
      end loop;
      update private.land_properties set level=total,property=jsonb_set(property,'{level}',to_jsonb(total)) where user_id=u and land_id=id;
    elsif p_action='plant' then
      idx:=(p_payload->>'slot')::integer; k:=p_payload->>'kind';
      if idx is null or idx not between 0 and 2 or k is null or k not in ('laranja','morango','banana')
        or l.property->>'status'<>'ready' or exists(select 1 from jsonb_array_elements(l.property->'plants') e where (e->>'slot')::integer=idx) then
        raise exception 'land_invalid_plant'; end if;
      l.property:=jsonb_set(l.property,'{plants}',coalesce(l.property->'plants','[]')||jsonb_build_array(
        jsonb_build_object('id',gen_random_uuid(),'kind',k,'slot',idx,'plantedAt',ms)));
      update private.land_properties set property=l.property where user_id=u and land_id=id;
    elsif p_action in ('harvest_start','harvest') then
      select e into pet from jsonb_array_elements(l.property->'plants') e where e->>'id'=p_payload->>'plant';
      if pet is null or private.land_int(pet->'plantedAt',9999999999999)+1800000>ms then raise exception 'land_fruit_not_ready'; end if;
      k:=pet->>'kind';
      if p_action='harvest_start' then
        pet:=pet||jsonb_build_object('collectingUntil',ms+2000);
      else
        if not pet ? 'collectingUntil' or private.land_int(pet->'collectingUntil',9999999999999)>ms then raise exception 'land_harvest_in_progress'; end if;
        if private.land_int(items->k)+l.level>999999 then raise exception 'land_inventory_full'; end if;
        items:=private.land_add(items,k,l.level); pet:=(pet-'collectingUntil')||jsonb_build_object('plantedAt',ms);
        l.property:=private.land_add(l.property,'totalCollected',1);
      end if;
      update private.land_properties set property=jsonb_set(l.property,'{plants}',
        (select jsonb_agg(case when e->>'id'=pet->>'id' then pet else e end order by ord) from jsonb_array_elements(l.property->'plants') with ordinality t(e,ord)))
        where user_id=u and land_id=id;
    elsif p_action='capture' then
      if jsonb_typeof(p_payload->'enabled') is distinct from 'boolean' or p_payload->>'minRarity' not in ('common','uncommon','rare')
        or jsonb_typeof(p_payload->'targets') is distinct from 'array' or jsonb_array_length(p_payload->'targets')>30
        or jsonb_typeof(p_payload->'priority') is distinct from 'array' or jsonb_array_length(p_payload->'priority') not between 1 and 3 then
        raise exception 'land_invalid_capture'; end if;
      update private.land_properties set capture_config=p_payload where user_id=u and land_id=id;
    elsif p_action in ('deposit','withdraw_balls') then
      k:=p_payload->>'ball'; n:=private.land_int(p_payload->'qty',1000);
      if n<1 or k is null or not k=any(lr.allowed_balls) then raise exception 'land_ball_not_allowed'; end if;
      if p_action='deposit' then
        if private.land_int(items->k)<n then raise exception 'land_insufficient_balls'; end if;
        if private.land_sum(l.ball_stock)+n>lr.ball_capacity then raise exception 'land_ball_capacity'; end if;
        items:=private.land_add(items,k,-n); l.ball_stock:=private.land_add(l.ball_stock,k,n);
      else
        if private.land_int(l.ball_stock->k)<n then raise exception 'land_insufficient_balls'; end if;
        items:=private.land_add(items,k,n); l.ball_stock:=private.land_add(l.ball_stock,k,-n);
      end if;
      update private.land_properties set ball_stock=l.ball_stock where user_id=u and land_id=id;
    elsif p_action='status' then
      -- Reconciliation already happened before the action switch.
      null;
    else
      raise exception 'land_unknown_action';
    end if;
  end if;

  -- Apply pending trainer XP and finalize the v3 save transaction.
  d:=private.land3_apply_trainer_pending(u,d);
  d:=jsonb_set(d,'{idle,items}',items); d:=jsonb_set(d,'{idle,bank}',bank);
  d:=jsonb_set(d,'{idle,landCheckpoint}',to_jsonb(gen_random_uuid()::text),true);
  d:=jsonb_set(d,'{savedAt}',to_jsonb(ms)); d:=jsonb_set(d,'{idle,savedAt}',to_jsonb(ms));
  insert into private.land_write_permits values(u,txid_current()) on conflict(user_id) do update set transaction_id=excluded.transaction_id;
  update public.game_saves set data=d,save_version=s.save_version+1,updated_at=stamp where user_id=u returning data,save_version into d,version;
  delete from private.land_write_permits where user_id=u;
  insert into private.land_requests(user_id,request_id) values(u,p_request_id);
  select * into l from private.land_properties where user_id=u and land_id=id;
  select * into strict cr from private.land_category_rules where category=l.category;
  select * into strict lr from private.land_rules where level=l.level;
  select coalesce(jsonb_agg(to_jsonb(t) order by slot),'[]') into workers from
    (select wr.pet_uid,wr.slot,wr.pet,wr.energy,wr.activity,wr.next_activity,wr.work,wr.injured,
       wr.pet_class,wr.pet_rarity,wr.pet_elements,wr.pet_shiny from private.land_workers wr
      where wr.user_id=u and wr.land_id=id) t;
  select coalesce(jsonb_agg(report order by cycle_number desc),'[]') into history from
    (select report,cycle_number from private.land_cycles where user_id=u and land_id=id order by cycle_number desc limit 30) t;
  select coalesce(jsonb_agg(c.pet order by c.created_at),'[]') into captures from private.land_rescue c where c.user_id=u and c.land_id=id;
  select coalesce(jsonb_agg(to_jsonb(q)-'user_id' order by slot),'[]') into plans from private.land_team_plans q where q.user_id=u and q.land_id=id;
  result:=jsonb_build_object('ok',true,'server_version',version,'saved_at',ms,'snapshot',d,
    'state',to_jsonb(l)-'user_id'||jsonb_build_object(
      'storage',jsonb_build_object(
        'crystals',coalesce(l.storage->'red_crystals','0'),
        'knowledge_fruit',coalesce(l.storage->'knowledge_fruit','0')::numeric+coalesce(l.storage->'knowledge_fruit_superior','0')::numeric,
        'cr_prisma',coalesce(l.storage->'cr_prisma','0')),
      'rules',jsonb_build_object('level',l.level,'slots',lr.slots,'capacity',cr.capacity,'mining',0,'training',0,'fruit',cr.fruit_cap,
        'cycle_seconds',lr.cycle_seconds,'energy_cost',lr.energy_cost,'rest_gain',lr.rest_gain,
        'ball_capacity',lr.ball_capacity,'rescue_capacity',lr.rescue_capacity,'allowed_balls',lr.allowed_balls,
        'attractiveness',lr.attractiveness,'event_chance',cr.event_chance,'knowledge_pet_xp',0,'knowledge_trainer_xp',0,
        'category',l.category,'efficiency',cr.efficiency,'fruit_cap',cr.fruit_cap,'mining_cap',cr.mining_cap,
        'cost_reduction',cr.cost_reduction,'fuel_gold_cap',cr.fuel_gold_cap,'fuel_crystal_cap',cr.fuel_crystal_cap,
        'pet_xp_cap_levels',cr.pet_xp_cap_levels,'trainer_xp_cap_levels',cr.trainer_xp_cap_levels),
      'workers',workers,'history',history,'rescue',captures,'team_plan',plans,'server_now',stamp,
      'has_more',coalesce(l.cycle_ends_at<=stamp,false),
      'category_rules',(select jsonb_agg(to_jsonb(c)) from private.land_category_rules c),
      'visitors',(select coalesce(jsonb_agg(to_jsonb(v)),'[]'::jsonb) from private.land_visitors v where v.min_land<=l.level and v.biome=l.biome),
      'has_secondary',(private.land_num(l.storage->'gold',1000000000)+private.land_num(l.storage->'crystals',1000000000)>0)));
  return result;
exception when others then
  -- SQLSTATE/errors are safe to show to the owner; no reward was committed.
  return jsonb_build_object('ok',false,'reason',sqlerrm);
end;
$$;
revoke all on function public.land_production_action(text,text,bigint,uuid,jsonb) from public,anon;
grant execute on function public.land_production_action(text,text,bigint,uuid,jsonb) to authenticated;

