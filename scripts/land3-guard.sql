
-- ============================================================
-- 3.0 — checkpoint guard, legacy worker rescue and privileges
-- ============================================================
create or replace function private.guard_land_production_save()
returns trigger language plpgsql security definer set search_path='' as $$
declare
  k text; arr jsonb; official jsonb; permitted boolean; old_buffs jsonb; new_buffs jsonb;
  old_pet jsonb; new_col jsonb;
begin
  if jsonb_typeof(new.data->'idle') is distinct from 'object' then return new; end if;
  select exists(select 1 from private.land_write_permits where user_id=new.user_id and transaction_id=txid_current()) into permitted;
  select coalesce(jsonb_agg(property||jsonb_build_object('serverManaged',true) order by land_id),'[]') into official
    from private.land_properties where user_id=new.user_id;
  new.data:=jsonb_set(new.data,'{idle,lands}',official,true);
  if not permitted then
    if tg_op='UPDATE' and old.data#>>'{idle,landCheckpoint}' is not null
      and new.data#>>'{idle,landCheckpoint}' is distinct from old.data#>>'{idle,landCheckpoint}' then
      raise exception 'land_checkpoint_conflict' using errcode='40001';
    end if;
    new.data:=jsonb_set(new.data,'{idle,items}',coalesce(new.data#>'{idle,items}','{}')||
      jsonb_build_object(
        'knowledge_fruit',case when tg_op='UPDATE' then private.land_int(old.data#>'{idle,items,knowledge_fruit}') else 0 end,
        'knowledge_fruit_superior',case when tg_op='UPDATE' then private.land_int(old.data#>'{idle,items,knowledge_fruit_superior}') else 0 end),true);
    -- Fruit timers are issued only by the authenticated RPC.
    old_buffs:=coalesce(old.data#>'{idle,buffs}','{}'::jsonb);
    new_buffs:=coalesce(new.data#>'{idle,buffs}','{}'::jsonb);
    if tg_op='UPDATE' and old_buffs ? 'fruitXpUntil' then
      new_buffs:=new_buffs||jsonb_build_object('fruitXpUntil',old_buffs->'fruitXpUntil',
        'fruitXpMult',old_buffs->'fruitXpMult');
    else
      new_buffs:=new_buffs-'fruitXpUntil'-'fruitXpMult';
    end if;
    new.data:=jsonb_set(new.data,'{idle,buffs}',new_buffs,true);
    if jsonb_typeof(new.data#>'{idle,collection}')='array' then
      select coalesce(jsonb_agg(case when op.old_pet is not null and op.old_pet ? 'fruitXpUntil'
        then e||jsonb_build_object('fruitXpUntil',op.old_pet->'fruitXpUntil','fruitXpMult',op.old_pet->'fruitXpMult')
        else e-'fruitXpUntil'-'fruitXpMult' end order by ord),'[]'::jsonb) into new_col
      from jsonb_array_elements(new.data#>'{idle,collection}') with ordinality t(e,ord)
      left join lateral (
        select o as old_pet from jsonb_array_elements(
          case when tg_op='UPDATE' then coalesce(old.data#>'{idle,collection}','[]') else '[]' end) o
        where o->>'uid'=e->>'uid' limit 1
      ) op on true;
      new.data:=jsonb_set(new.data,'{idle,collection}',new_col,true);
    end if;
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

-- Old 2.0 workers outside the new rarity contract are moved to safe rescue,
-- preserving the same object (species, XP, traits and attributes).
do $migrate$
declare w record;
begin
  for w in select * from private.land_workers loop
    if not private.land_pet_allowed(w.pet) then
      insert into private.land_rescue(user_id,pet_uid,land_id,pet,created_at)
        values(w.user_id,w.pet_uid,w.land_id,private.land_return_pet(w.pet,w.energy,w.assigned_at,now()),now())
        on conflict(user_id,pet_uid) do nothing;
      insert into private.land_pet_care(user_id,pet_uid,energy,injured,released_at)
        values(w.user_id,w.pet_uid,w.energy,w.injured,now())
        on conflict(user_id,pet_uid) do update set energy=excluded.energy,injured=excluded.injured,released_at=excluded.released_at;
      delete from private.land_workers where user_id=w.user_id and pet_uid=w.pet_uid;
    end if;
  end loop;
end;
$migrate$;
