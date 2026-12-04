
-- ============================================================
-- 3.0 — start one 4h cycle
-- ============================================================
create or replace function private.land3_start(p_uid uuid,p_id text,p_at timestamptz)
returns void
language plpgsql set search_path='' as $$
declare
  l private.land_properties%rowtype;
  cr private.land_category_rules%rowtype;
  lr private.land_rules%rowtype;
  w private.land_workers%rowtype;
  lim private.land_pet_limits%rowtype;
  sl private.land_slot_limits%rowtype;
  tr private.land_trainer_limits%rowtype;
  my private.land_mining_yields%rowtype;
  ty private.land_training_yields%rowtype;
  ac private.land_activity_costs%rowtype;
  srec private.land_species_catalog%rowtype;
  day timestamptz;
  planned text; cls text; ev text:='none'; event_text text:='';
  water numeric:=0; plant_eff numeric:=0; earth_disc numeric:=0;
  fire_def numeric:=0; electric_eff numeric:=0; ghost_inv numeric:=0;
  flying_attr numeric:=0; insect_growth numeric:=0; growth numeric:=0;
  rain numeric:=0; agri_penalty numeric:=0; mining_penalty numeric:=0;
  black_count integer:=0; ancestral_count integer:=0; synergy numeric:=1;
  defender_count integer:=0; shiny_planter boolean:=false;
  red_remaining numeric; red_planned numeric:=0; used numeric;
  out_red numeric; out_gold numeric; out_crys numeric; cost_gold numeric; cost_crys numeric;
  points numeric; chance numeric; tlev numeric; trainer_remaining numeric;
  rare_chance numeric; target_uid text; injury_done boolean:=false;
begin
  select * into l from private.land_properties where user_id=p_uid and land_id=p_id for update;
  if not found then return; end if;
  select * into strict cr from private.land_category_rules where category=l.category;
  select * into strict lr from private.land_rules where level=l.level;

  -- One server-defined 24h window. It never follows the browser clock or a
  -- team swap; only complete elapsed windows reset the counters.
  if l.day_window_started_at is null then
    day:=p_at;
    update private.land_properties set day_window_started_at=day,red_today=0,gold_today=0,crystal_today=0,
      agri_capacity=null,agri_points=0,agri_generated=0,agri_fruit_units=0,agri_normal=0,agri_superior=0,
      last_event=null where user_id=p_uid and land_id=p_id;
  elsif p_at >= l.day_window_started_at + interval '24 hours' then
    day:=l.day_window_started_at + (floor(extract(epoch from (p_at-l.day_window_started_at))/86400)::int * interval '1 day');
    update private.land_properties set day_window_started_at=day,red_today=0,gold_today=0,crystal_today=0,
      agri_capacity=null,agri_points=0,agri_generated=0,agri_fruit_units=0,agri_normal=0,agri_superior=0,
      last_event=null where user_id=p_uid and land_id=p_id;
  else
    day:=l.day_window_started_at;
  end if;
  select * into l from private.land_properties where user_id=p_uid and land_id=p_id;
  update private.land_slot_limits set window_started_at=day,productive_cycles=0
    where user_id=p_uid and land_id=p_id and window_started_at<day;

  -- First pass: eligibility, energy and the four-productive-cycle limits.
  for w in select * from private.land_workers where user_id=p_uid and land_id=p_id order by slot loop
    select * into srec from private.land_species_catalog where species=w.pet->>'species';
    cls:=private.land_pet_class(w.pet);
    update private.land_workers set pet_class=cls,pet_rarity=coalesce(w.pet->>'rarity',''),
      pet_species=coalesce(w.pet->>'species',''),pet_elements=coalesce(srec.elements,'{}'),
      pet_shiny=private.land_pet_shiny(w.pet) where user_id=p_uid and pet_uid=w.pet_uid;
    select * into lim from private.land_pet_limits where user_id=p_uid and pet_uid=w.pet_uid;
    if not found then
      insert into private.land_pet_limits(user_id,pet_uid,window_started_at) values(p_uid,w.pet_uid,p_at);
      select * into lim from private.land_pet_limits where user_id=p_uid and pet_uid=w.pet_uid;
    elsif p_at >= lim.window_started_at + interval '24 hours' then
      update private.land_pet_limits set window_started_at=p_at,productive_cycles=0,mining_cycles=0,training_levels=0
        where user_id=p_uid and pet_uid=w.pet_uid;
      select * into lim from private.land_pet_limits where user_id=p_uid and pet_uid=w.pet_uid;
    end if;
    select * into sl from private.land_slot_limits where user_id=p_uid and land_id=p_id and slot=w.slot;
    if not found then
      insert into private.land_slot_limits(user_id,land_id,slot,window_started_at) values(p_uid,p_id,w.slot,day);
      select * into sl from private.land_slot_limits where user_id=p_uid and land_id=p_id and slot=w.slot;
    end if;

    planned:=coalesce(w.next_activity,w.activity);
    if cls is null or not private.land_pet_allowed(w.pet) then
      planned:='rest';
    elsif w.energy<20 or w.injured then
      planned:='rest';
    elsif planned not in ('mining','training','cultivation','irrigation','defense','rest') then
      planned:='rest';
    elsif lim.productive_cycles>=4 or sl.productive_cycles>=4 then
      planned:='rest';
    end if;

    if planned='rest' then
      update private.land_workers set activity=coalesce(w.next_activity,w.activity),next_activity=null,
        energy=least(100,w.energy+40),
        work=jsonb_build_object('activity','rest','planned',coalesce(w.next_activity,w.activity),
          'restReason',case when cls is null then 'ineligible' when w.injured then 'injured'
            when lim.productive_cycles>=4 or sl.productive_cycles>=4 then 'daily_limit' else 'rest' end,
          'energyBefore',w.energy)
        where user_id=p_uid and pet_uid=w.pet_uid;
    else
      update private.land_workers set activity=planned,next_activity=null,
        work=jsonb_build_object('activity',planned,'energyBefore',w.energy) where user_id=p_uid and pet_uid=w.pet_uid;
    end if;
  end loop;

  -- Server event, selected once per cycle. It affects this cycle only.
  if random()<cr.event_chance then
    ev:=case
      when random()<0.22 then 'insects'
      when random()<0.42 then 'drought'
      when random()<0.60 then 'collapse'
      when random()<0.76 then 'storm'
      when random()<0.88 then 'injury'
      when random()<0.94 then 'visitors'
      when random()<0.98 then 'discovery'
      else 'rain' end;
  end if;
  event_text:=case ev when 'insects' then 'Horda de insetos' when 'drought' then 'Seca'
    when 'collapse' then 'Desmoronamento da mina' when 'storm' then 'Tempestade'
    when 'injury' then 'Ferimento de trabalhador' when 'visitors' then 'Visitantes selvagens'
    when 'discovery' then 'Descoberta de materiais raros' when 'rain' then 'Chuva favorável'
    else 'Ciclo estável' end;
  agri_penalty:=case ev when 'insects' then 0.25 when 'drought' then 0.30 when 'storm' then 0.15 else 0 end;
  mining_penalty:=case ev when 'collapse' then 0.30 when 'storm' then 0.15 else 0 end;
  rain:=case when ev='rain' then 0.15 else 0 end;

  -- Support is counted only while the worker is actually active in this cycle.
  for w in select * from private.land_workers where user_id=p_uid and land_id=p_id loop
    if (w.work->>'activity')<>'rest' then
      if w.work->>'activity' in ('irrigation','cultivation') and 'agua'=any(w.pet_elements) then
        water:=greatest(water,case when w.pet_shiny then 0.25 else 0.15 end);
      elsif w.work->>'activity'='cultivation' and 'planta'=any(w.pet_elements) then
        plant_eff:=greatest(plant_eff,0.10);
        if w.pet_shiny then shiny_planter:=true; end if;
      elsif w.work->>'activity'='mining' and 'pedra'=any(w.pet_elements) then
        earth_disc:=greatest(earth_disc,case when w.pet_shiny then 0.15 else 0.10 end);
      elsif w.work->>'activity'='training' and 'eletrico'=any(w.pet_elements) then
        electric_eff:=greatest(electric_eff,case when w.pet_shiny then 0.15 else 0.10 end);
      elsif w.work->>'activity'='defense' then
        defender_count:=defender_count+1;
        if 'fogo'=any(w.pet_elements) then fire_def:=greatest(fire_def,case when w.pet_shiny then 0.30 else 0.25 end); end if;
        if 'fantasma'=any(w.pet_elements) then ghost_inv:=greatest(ghost_inv,case when w.pet_shiny then 0.25 else 0.20 end); end if;
        if 'voador'=any(w.pet_elements) then flying_attr:=greatest(flying_attr,case when w.pet_shiny then 0.20 else 0.15 end); end if;
      elsif w.work->>'activity'='cultivation' and 'inseto'=any(w.pet_elements) then
        insect_growth:=greatest(insect_growth,case when w.pet_shiny then 0.15 else 0.10 end);
      end if;
    end if;
    if w.work->>'activity'='mining' and w.pet_class in ('black','black_plus') then black_count:=black_count+1; end if;
    if w.work->>'activity'='mining' and w.pet_class='ancestral' then ancestral_count:=ancestral_count+1; end if;
  end loop;
  if ghost_inv>0 and ev in ('insects','injury','visitors') and random()<ghost_inv then
    ev:='defended'; event_text:='Invasão defendida'; agri_penalty:=0; mining_penalty:=0;
  end if;
  growth:=least(0.45,water+insect_growth+rain);
  if agri_penalty>0 and defender_count>0 then agri_penalty:=agri_penalty*(1-fire_def); end if;
  if mining_penalty>0 and defender_count>0 then mining_penalty:=mining_penalty*(1-fire_def); end if;
  if ev='drought' and water>0 then agri_penalty:=agri_penalty*(1-water); end if;
  if black_count>=6 then synergy:=1.5625;
  elsif black_count=5 then synergy:=1.35;
  elsif black_count=4 then synergy:=1.25;
  elsif black_count=3 then synergy:=1.15;
  elsif black_count>=1 then synergy:=1.05; end if;
  if ancestral_count>=6 then synergy:=5.0/3.0; end if;

  select * into tr from private.land_trainer_limits where user_id=p_uid;
  if not found then
    insert into private.land_trainer_limits(user_id,window_started_at) values(p_uid,p_at);
    select * into tr from private.land_trainer_limits where user_id=p_uid;
  elsif p_at>=tr.window_started_at+interval '24 hours' then
    update private.land_trainer_limits set window_started_at=p_at,levels_used=0 where user_id=p_uid;
    select * into tr from private.land_trainer_limits where user_id=p_uid;
  end if;
  trainer_remaining:=greatest(0,cr.trainer_xp_cap_levels-tr.levels_used);
  red_remaining:=greatest(0,cr.mining_cap-l.red_today);
  used:=private.land_core_used(l.storage);

  -- Second pass: costs, storage, caps and the concrete work plan.
  for w in select * from private.land_workers where user_id=p_uid and land_id=p_id order by slot loop
    if (w.work->>'activity')='rest' then continue; end if;
    select * into lim from private.land_pet_limits where user_id=p_uid and pet_uid=w.pet_uid;
    select * into sl from private.land_slot_limits where user_id=p_uid and land_id=p_id and slot=w.slot;
    planned:=w.work->>'activity';
    out_red:=0; out_gold:=0; out_crys:=0; cost_gold:=0; cost_crys:=0;
    points:=0; chance:=0; tlev:=0;

    if planned='mining' then
      select * into my from private.land_mining_yields where pet_class=w.pet_class;
      if my is null or red_remaining<=0 then
        update private.land_workers set energy=least(100,w.energy+40),
          work=jsonb_build_object('activity','rest','planned',planned,'restReason','yield_cap','energyBefore',w.energy)
          where user_id=p_uid and pet_uid=w.pet_uid;
        continue;
      end if;
      out_red:=round((my.red_per_day/4.0)*synergy*cr.efficiency*(1-mining_penalty),8);
      out_gold:=round((my.gold_per_day/4.0)*cr.efficiency*(1-mining_penalty),8);
      out_crys:=round((my.crystals_per_day/4.0)*cr.efficiency*(1-mining_penalty),8);
      if out_red>red_remaining then out_red:=red_remaining; end if;
      cost_gold:=my.gold_cost_day/4.0*(1-cr.cost_reduction)*(1-earth_disc);
      cost_crys:=my.crystal_cost_day/4.0*(1-cr.cost_reduction)*(1-earth_disc);
      if used+out_red>cr.capacity then
        update private.land_workers set energy=least(100,w.energy+40),
          work=jsonb_build_object('activity','rest','planned',planned,'restReason','storage','energyBefore',w.energy)
          where user_id=p_uid and pet_uid=w.pet_uid;
        continue;
      end if;
    elsif planned='cultivation' then
      if l.agri_capacity is null then
        l.agri_capacity:=floor(random()*(cr.crop_max-cr.crop_min+1))::int+cr.crop_min;
        update private.land_properties set agri_capacity=l.agri_capacity where user_id=p_uid and land_id=p_id;
      end if;
      if l.agri_fruit_units>=l.agri_capacity or used>=cr.capacity then
        update private.land_workers set energy=least(100,w.energy+40),
          work=jsonb_build_object('activity','rest','planned',planned,'restReason','yield_cap','energyBefore',w.energy)
          where user_id=p_uid and pet_uid=w.pet_uid;
        continue;
      end if;
      points:=round((1+growth)*(1+plant_eff)*(1-agri_penalty),4);
      chance:=case when shiny_planter and water>0 then (case when water>=0.25 then 0.25 else 0.20 end)
        when shiny_planter then 0.15 else 0 end;
      select * into ac from private.land_activity_costs where activity='cultivation';
      cost_gold:=ac.gold_cycle*(1-cr.cost_reduction);
      if 'agua'=any(w.pet_elements) then
        cost_gold:=cost_gold+200*(1-cr.cost_reduction);
      end if;
    elsif planned='training' then
      select * into ty from private.land_training_yields where pet_class=w.pet_class;
      tlev:=least(ty.pet_levels_day*cr.efficiency*(1+electric_eff)/4.0,greatest(0,cr.pet_xp_cap_levels-lim.training_levels));
      if tlev<=0 then
        update private.land_workers set energy=least(100,w.energy+40),
          work=jsonb_build_object('activity','rest','planned',planned,'restReason','xp_cap','energyBefore',w.energy)
          where user_id=p_uid and pet_uid=w.pet_uid;
        continue;
      end if;
      tlev:=least(tlev,trainer_remaining);
      trainer_remaining:=trainer_remaining-tlev;
      select * into ac from private.land_activity_costs where activity='training';
      cost_gold:=ac.gold_cycle*(1-cr.cost_reduction);
    elsif planned in ('irrigation','defense') then
      select * into ac from private.land_activity_costs where activity=planned;
      cost_gold:=ac.gold_cycle*(1-cr.cost_reduction);
    else
      planned:='rest';
    end if;

    if planned<>'rest' then
      if private.land_num(l.fuel->'gold',1000000000)<cost_gold
        or private.land_num(l.fuel->'crystals',100000000)<cost_crys then
        update private.land_workers set energy=least(100,w.energy+40),
          work=jsonb_build_object('activity','rest','planned',planned,'restReason','fuel','energyBefore',w.energy)
          where user_id=p_uid and pet_uid=w.pet_uid;
        continue;
      end if;
      l.fuel:=private.land_num_add(l.fuel,'gold',-cost_gold);
      l.fuel:=private.land_num_add(l.fuel,'crystals',-cost_crys);
      if planned='mining' then
        red_planned:=red_planned+out_red;
        red_remaining:=greatest(0,red_remaining-out_red);
        used:=used+out_red;
      elsif planned='cultivation' then
        used:=used+1;
      end if;
      update private.land_workers set energy=greatest(0,w.energy-20),
        work=jsonb_build_object('activity',planned,'planned',planned,'efficiency',cr.efficiency,
          'energyBefore',w.energy,'red',out_red,'gold',out_gold,'crystals',out_red,'normalCrystals',out_crys,
          'points',points,'superiorChance',chance,'trainingLevels',tlev,
          'event',ev,'synergy',synergy,'costGold',cost_gold,'costCrystals',cost_crys,
          'restReason',null)
        where user_id=p_uid and pet_uid=w.pet_uid;
      update private.land_pet_limits set productive_cycles=productive_cycles+1,
        mining_cycles=mining_cycles+case when planned='mining' then 1 else 0 end,
        training_levels=training_levels+tlev
        where user_id=p_uid and pet_uid=w.pet_uid;
      update private.land_slot_limits set productive_cycles=productive_cycles+1
        where user_id=p_uid and land_id=p_id and slot=w.slot;
      select * into lim from private.land_pet_limits where user_id=p_uid and pet_uid=w.pet_uid;
      if planned='mining' and lim.mining_cycles=4 then
        select my2.rare_chance into rare_chance from private.land_mining_yields my2 where my2.pet_class=w.pet_class;
        update private.land_workers set work=work||jsonb_build_object('rareChance',rare_chance)
          where user_id=p_uid and pet_uid=w.pet_uid;
      end if;
    end if;
  end loop;

  update private.land_trainer_limits
    set levels_used=tr.levels_used+greatest(0,(cr.trainer_xp_cap_levels-tr.levels_used)-trainer_remaining)
    where user_id=p_uid;
  if ev='injury' and defender_count=0 and not injury_done then
    select pet_uid into target_uid from private.land_workers where user_id=p_uid and land_id=p_id
      and (work->>'activity')<>'rest' order by slot limit 1;
    if target_uid is not null then
      update private.land_workers set injured=true where user_id=p_uid and pet_uid=target_uid;
    end if;
  elsif ev='injury' and defender_count>0 then
    ev:='defended'; event_text:='Invasão defendida';
  end if;
  update private.land_properties set cycle_started_at=p_at,cycle_ends_at=p_at+make_interval(secs=>lr.cycle_seconds),
    active_rules=to_jsonb(lr)||jsonb_build_object('category',l.category,'attractiveness',(select attractiveness from private.land_rules where level=l.level),'attractiveness_bonus',flying_attr,'ghost_reduction',ghost_inv),
    fuel=l.fuel,last_event=ev,integrity=greatest(90,least(100,integrity+case when ev='defended' then 1 else 0 end))
    where user_id=p_uid and land_id=p_id;
end;
$$;
