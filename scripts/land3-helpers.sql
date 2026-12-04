
-- ============================================================
-- 3.0 — numeric storage, class and XP helpers
-- ============================================================
create or replace function private.land_num(v jsonb,cap numeric default 1000000000)
returns numeric language sql immutable set search_path='' as $$
  select case when jsonb_typeof(v)='number'
    then least(cap,greatest(0,(v#>>'{}')::numeric))
    else 0 end;
$$;
create or replace function private.land_num_add(v jsonb,k text,n numeric)
returns jsonb language sql immutable set search_path='' as $$
  select jsonb_set(v,array[k],to_jsonb(private.land_num(v->k,1000000000000)+n),true);
$$;
-- Gold and normal crystals are secondary rewards and do not consume the
-- high-value Land warehouse slots. Red crystals, fruits and loot do.
create function private.land_core_used(v jsonb) returns numeric
language sql immutable set search_path='' as $$
  select coalesce(sum(greatest(0,(value#>>'{}')::numeric)),0)
  from jsonb_each(coalesce(v,'{}'::jsonb))
  where key not in ('gold','crystals') and jsonb_typeof(value)='number';
$$;

create function private.land_pet_class(p jsonb) returns text
language plpgsql immutable set search_path='' as $$
declare
  ev text:=coalesce(p->>'event','');
  rarity text:=coalesce(p->>'rarity','');
  sp text:=coalesce(p->>'species','');
  trait_count integer:=case when jsonb_typeof(p->'traits')='array' then jsonb_array_length(p->'traits') else 0 end;
begin
  if ev='ancestral'
     or (rarity='mythic_shiny' and trait_count>=13 and exists(select 1 from private.land_ancestral_species a where a.species=sp)) then
    return 'ancestral';
  end if;
  if ev like 'black_mitic_plus%' or ev like '%:plus%' or ev like '%governante%' or ev like '%brilhant%' then
    return 'black_plus';
  end if;
  if ev like 'black_mitic%' or ev='safari:black_mitic' then
    return 'black';
  end if;
  if rarity='epic' then return 'epic'; end if;
  if rarity in ('mythic','mythic_shiny') then return 'mythic'; end if;
  return null;
end;
$$;

create function private.land_pet_shiny(p jsonb) returns boolean
language sql stable set search_path='' as $$
  select coalesce((select c.shiny from private.land_species_catalog c where c.species=p->>'species'),false)
    or (coalesce(p->>'rarity','')='mythic_shiny'
        and private.land_pet_class(p) not in ('ancestral','black','black_plus'));
$$;

create function private.land_pet_allowed(p jsonb) returns boolean
language sql stable set search_path='' as $$
  select private.land_pet_class(p) is not null
    and exists(select 1 from private.land_species_catalog c where c.species=p->>'species');
$$;

-- Official systems.tsx: xpToNext = 20 + 16*l².
create function private.land_xp_pet_levels(p jsonb,levels numeric) returns bigint
language plpgsql immutable set search_path='' as $$
declare lv integer:=greatest(1,private.land_int(p->'level',1000000));
  rem numeric:=greatest(0,coalesce(levels,0)); need numeric; total numeric:=0;
begin
  while rem>0 and lv<1000000 loop
    need:=20+16*lv::numeric*lv;
    if rem>=1 then total:=total+need; rem:=rem-1; lv:=lv+1;
    else total:=total+floor(need*rem); rem:=0; end if;
  end loop;
  return floor(total)::bigint;
end;
$$;
-- Official trainer: 150 + 80*level.
create function private.land_xp_trainer_levels(level integer,levels numeric) returns bigint
language plpgsql immutable set search_path='' as $$
declare lv integer:=greatest(1,coalesce(level,1));
  rem numeric:=greatest(0,coalesce(levels,0)); need numeric; total numeric:=0;
begin
  while rem>0 and lv<1000000 loop
    need:=150+80*lv;
    if rem>=1 then total:=total+need; rem:=rem-1; lv:=lv+1;
    else total:=total+floor(need*rem); rem:=0; end if;
  end loop;
  return floor(total)::bigint;
end;
$$;

revoke all on function private.land_num(jsonb,numeric),private.land_num_add(jsonb,text,numeric),
 private.land_core_used(jsonb),private.land_pet_class(jsonb),private.land_pet_shiny(jsonb),
 private.land_pet_allowed(jsonb),private.land_xp_pet_levels(jsonb,numeric),
 private.land_xp_trainer_levels(integer,numeric)
 from public,anon,authenticated;
