
-- ============================================================
-- 3.0 — complete elapsed cycles, on demand, server clock only
-- ============================================================
create or replace function private.land3_reconcile(p_uid uuid,p_id text,p_now timestamptz)
returns void language plpgsql set search_path='' as $$
declare
  l private.land_properties%rowtype;
  cr private.land_category_rules%rowtype;
  lr private.land_rules%rowtype;
  w private.land_workers%rowtype;
  visitor private.land_visitors%rowtype;
  report jsonb; work jsonb; ev text; event_text text; visits jsonb; stock jsonb;
  total_weight integer; roll numeric; ball text; chance_v numeric; outcome text; entry jsonb; pet_id text; appeared timestamptz; i integer;
  used numeric; red_remaining numeric; red_add numeric; red_cycle numeric; gold_add numeric; crys_add numeric;
  points numeric; generated numeric; whole integer; normal_new integer; superior_new integer;
  chance numeric; t_levels numeric; pet_xp bigint; total_xp bigint; trainer_lv numeric;
  loot_id text; loot_total integer; loot_pick integer; loot_roll integer; loot_done boolean;
  batch integer;
begin
  for batch in 1..42 loop
    select * into l from private.land_properties where user_id=p_uid and land_id=p_id for update;
    exit when l.cycle_ends_at is null or l.cycle_ends_at>p_now;
    select * into strict cr from private.land_category_rules where category=l.category;
    select * into strict lr from private.land_rules where level=l.level;
    used:=private.land_core_used(l.storage);
    red_remaining:=greatest(0,cr.mining_cap-l.red_today);
    gold_add:=0; crys_add:=0; points:=0; red_add:=0; red_cycle:=0; total_xp:=0; trainer_lv:=0;
    normal_new:=0; superior_new:=0; loot_done:=false; visits:='[]'::jsonb; stock:=l.ball_stock;
    ev:=coalesce(l.last_event,'none');
    event_text:=case ev when 'insects' then 'Horda de insetos' when 'drought' then 'Seca'
      when 'collapse' then 'Desmoronamento da mina' when 'storm' then 'Tempestade'
      when 'injury' then 'Ferimento de trabalhador' when 'visitors' then 'Visitantes selvagens'
      when 'discovery' then 'Descoberta de materiais raros' when 'rain' then 'Chuva favorável'
      when 'defended' then 'Invasão defendida' else 'Ciclo estável' end;

    for w in select * from private.land_workers where user_id=p_uid and land_id=p_id order by slot loop
      work:=coalesce(w.work,'{}');
      if work->>'activity'='mining' then
        red_add:=private.land_num(work->'red',100000);
        if red_add>red_remaining then red_add:=red_remaining; end if;
        red_add:=least(red_add,greatest(0,cr.capacity-used));
        red_cycle:=red_cycle+red_add;
        if red_add>0 then
          l.storage:=private.land_num_add(l.storage,'red_crystals',red_add);
          used:=used+red_add; l.red_today:=l.red_today+red_add; red_remaining:=red_remaining-red_add;
        end if;
        l.storage:=private.land_num_add(l.storage,'gold',private.land_num(work->'gold',100000));
        l.storage:=private.land_num_add(l.storage,'crystals',private.land_num(work->'normalCrystals',100000));
        gold_add:=gold_add+private.land_num(work->'gold',100000);
        crys_add:=crys_add+private.land_num(work->'normalCrystals',100000);
        if not loot_done and coalesce((work->>'rareChance')::numeric,0)>0 and used<cr.capacity then
          loot_done:=true;
          if random()<coalesce((work->>'rareChance')::numeric,0) then
            select sum(weight) into loot_total from private.land_rare_loot;
            if coalesce(loot_total,0)>0 then
              loot_roll:=1+floor(random()*loot_total)::int;
              select item_id into loot_id from (
                select item_id,sum(weight) over(order by item_id) cumulative from private.land_rare_loot
              ) q where cumulative>=loot_roll order by cumulative limit 1;
              if loot_id is not null and used+1<=cr.capacity then
                l.storage:=private.land_num_add(l.storage,loot_id,1);
                used:=used+1;
              end if;
            end if;
          end if;
        end if;
      elsif work->>'activity'='cultivation' then
        points:=points+private.land_num(work->'points',100000);
        chance:=greatest(chance,coalesce((work->>'superiorChance')::numeric,0));
      elsif work->>'activity'='training' then
        t_levels:=coalesce((work->>'trainingLevels')::numeric,0);
        if t_levels>0 then
          pet_xp:=private.land_xp_pet_levels(w.pet,t_levels);
          if pet_xp>0 then
            update private.land_workers set pet=private.land_gain_xp(w.pet,pet_xp::int)
              where user_id=p_uid and pet_uid=w.pet_uid;
            total_xp:=total_xp+pet_xp;
          end if;
          trainer_lv:=trainer_lv+t_levels;
        end if;
      end if;
    end loop;

    if points>0 and l.agri_capacity is not null then
      generated:=least(l.agri_capacity,l.agri_generated+points*l.agri_capacity/8.0);
      whole:=greatest(0,floor(generated)::int-l.agri_fruit_units);
      if whole>0 and used+whole>cr.capacity then whole:=greatest(0,floor(cr.capacity-used)::int); end if;
      for i in 1..whole loop
        if random()<chance then superior_new:=superior_new+1;
        else normal_new:=normal_new+1; end if;
      end loop;
      if normal_new>0 then l.storage:=private.land_num_add(l.storage,'knowledge_fruit',normal_new); end if;
      if superior_new>0 then l.storage:=private.land_num_add(l.storage,'knowledge_fruit_superior',superior_new); end if;
      l.agri_generated:=generated;
      l.agri_fruit_units:=l.agri_fruit_units+whole;
      l.agri_normal:=l.agri_normal+normal_new;
      l.agri_superior:=l.agri_superior+superior_new;
      l.agri_points:=l.agri_points+points;
    end if;

    l.storage:=jsonb_set(l.storage,'{gold}',to_jsonb(round(private.land_num(l.storage->'gold',1000000000),4)),true);
    l.storage:=jsonb_set(l.storage,'{crystals}',to_jsonb(round(private.land_num(l.storage->'crystals',1000000000),4)),true);

    -- Preserve the original capture station from 2.0: visitors are generated
    -- at the cycle boundary from the server allowlist and consume real balls.
    for i in 1..lr.visitor_count loop
      continue when random()*100>=least(100,lr.attractiveness+coalesce((l.active_rules->>'attractiveness_bonus')::numeric,0));
      select sum(weight) into total_weight from private.land_visitors where min_land<=l.level and biome=l.biome;
      exit when coalesce(total_weight,0)=0;
      roll:=random()*total_weight;
      select v.species,v.rarity,v.min_land,v.level,v.weight,v.biome into visitor from (
        select v.*,sum(weight) over(order by species) cumulative from private.land_visitors v
        where min_land<=l.level and biome=l.biome
      ) v where cumulative>roll order by cumulative limit 1;
      appeared:=l.cycle_ends_at; outcome:='visited'; ball:=null; chance_v:=0;
      if l.level>=2 and l.capture_config->>'enabled'='true'
        and (case visitor.rarity when 'common' then 0 when 'uncommon' then 1 else 2 end)>=
          (case l.capture_config->>'minRarity' when 'rare' then 2 when 'uncommon' then 1 else 0 end)
        and (jsonb_array_length(l.capture_config->'targets')=0 or l.capture_config->'targets' ? visitor.species) then
        if (select count(*) from private.land_rescue where user_id=p_uid and land_id=p_id)>=(lr.rescue_capacity) then outcome:='rescue_full';
        else
          select b into ball from jsonb_array_elements_text(l.capture_config->'priority') b
            where b=any(lr.allowed_balls) and private.land_int(stock->b)>0 limit 1;
          if ball is null then outcome:='no_balls';
          else
            stock:=private.land_add(stock,ball,-1);
            chance_v:=private.land_capture_chance(ball,visitor.rarity);
            if random()<chance_v then
              outcome:='captured'; pet_id:=gen_random_uuid()::text;
              entry:=jsonb_build_object('uid',pet_id,'species',visitor.species,'level',1,'xp',0,'rarity',visitor.rarity,
                'traits',private.land_roll_traits(visitor.rarity),'capturedAt',floor(extract(epoch from appeared)*1000),
                'captureSource','land','captureMap','land_revo','statBoost',case when visitor.rarity='rare' and random()<0.05 then 1.05 else 1 end,
                'fome',100,'lealdade',1);
              insert into private.land_rescue values(p_uid,pet_id,p_id,entry,appeared);
            else outcome:='escaped'; end if;
          end if;
        end if;
      end if;
      visits:=visits||jsonb_build_array(jsonb_build_object('species',visitor.species,'level',visitor.level,
        'rarity',visitor.rarity,'at',appeared,'outcome',outcome,'ball',ball,'chance',chance_v));
    end loop;
    l.ball_stock:=stock;
    report:=jsonb_build_object(
      'cycle',l.cycle_number+1,'endedAt',l.cycle_ends_at,'event',ev,'eventText',event_text,
      'red',round(red_cycle,4),'gold',round(gold_add,4),'crystals',round(red_cycle,4),'normalCrystals',round(crys_add,4),
      'fruit',normal_new+superior_new,'normalFruit',normal_new,'superiorFruit',superior_new,
      'xp',total_xp,'trainerLevels',round(trainer_lv,4),'synergy',coalesce((select sum((w2.work->>'synergy')::numeric)
        from private.land_workers w2 where w2.user_id=p_uid and w2.land_id=p_id and w2.work->>'activity'='mining'),1),
      'visitors',visits,'events',jsonb_build_array(jsonb_build_object('kind',ev,'text',event_text)),
      'integrity',l.integrity,'defended',ev='defended','storageFull',used>=cr.capacity
    );
    insert into private.land_cycles(user_id,land_id,cycle_number,ended_at,report)
      values(p_uid,p_id,l.cycle_number+1,l.cycle_ends_at,report)
      on conflict(user_id,land_id,cycle_number) do nothing;
    update private.land_properties set storage=l.storage,ball_stock=l.ball_stock,red_today=l.red_today,
      agri_points=l.agri_points,agri_generated=l.agri_generated,agri_fruit_units=l.agri_fruit_units,
      agri_normal=l.agri_normal,agri_superior=l.agri_superior,
      trainer_levels_pending=l.trainer_levels_pending+trainer_lv,
      cycle_number=l.cycle_number+1,last_processed_at=l.cycle_ends_at,
      cycle_started_at=null,cycle_ends_at=null
      where user_id=p_uid and land_id=p_id;
    select * into l from private.land_properties where user_id=p_uid and land_id=p_id;
    if l.enabled and exists(select 1 from private.land_workers where user_id=p_uid and land_id=p_id) then
      perform private.land3_start(p_uid,p_id,l.last_processed_at);
    else
      update private.land_properties set enabled=false where user_id=p_uid and land_id=p_id;
    end if;
  end loop;
end;
$$;
