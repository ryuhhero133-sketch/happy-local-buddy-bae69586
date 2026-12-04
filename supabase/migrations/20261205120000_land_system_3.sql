-- LAND SYSTEM 3.0 — additive over 20261204142411_land_production_centre.sql.
-- Existing properties stay; no certificate is charged again. All economy is
-- server-side. Client payloads never select yields, chances, timestamps or RNG.
-- This migration is intentionally not applied remotely until approval.

alter table private.land_properties
  add column if not exists category text not null default 'superior'
    check (category in ('common','superior')),
  add column if not exists fuel jsonb not null default '{"gold":0,"crystals":0}',
  add column if not exists day_window_started_at timestamptz,
  add column if not exists red_today numeric(18,4) not null default 0,
  add column if not exists gold_today numeric(18,4) not null default 0,
  add column if not exists crystal_today numeric(18,4) not null default 0,
  add column if not exists agri_capacity numeric(18,4),
  add column if not exists agri_points numeric(18,4) not null default 0,
  add column if not exists agri_generated numeric(18,4) not null default 0,
  add column if not exists agri_fruit_units integer not null default 0,
  add column if not exists agri_normal integer not null default 0,
  add column if not exists agri_superior integer not null default 0,
  add column if not exists trainer_xp_pending bigint not null default 0,
  add column if not exists trainer_levels_pending numeric(18,4) not null default 0,
  add column if not exists last_event text;

alter table private.land_workers
  add column if not exists pet_class text,
  add column if not exists pet_rarity text,
  add column if not exists pet_species text,
  add column if not exists pet_elements text[] not null default '{}',
  add column if not exists pet_shiny boolean not null default false;

alter table private.land_team_plans
  add column if not exists pet_class text,
  add column if not exists pet_rarity text,
  add column if not exists pet_species text,
  add column if not exists pet_elements text[] not null default '{}',
  add column if not exists pet_shiny boolean not null default false;

alter table private.land_workers drop constraint if exists land_workers_activity_check;
alter table private.land_workers drop constraint if exists land_workers_next_activity_check;
alter table private.land_workers
  add constraint land_workers_activity_check check (activity in ('mining','training','cultivation','irrigation','defense','rest')),
  add constraint land_workers_next_activity_check check (next_activity is null or next_activity in ('mining','training','cultivation','irrigation','defense','rest'));
alter table private.land_team_plans drop constraint if exists land_team_plans_activity_check;
alter table private.land_team_plans
  add constraint land_team_plans_activity_check check (activity in ('mining','training','cultivation','irrigation','defense','rest'));

update private.land_properties
  set category = coalesce(category, 'superior'),
      property = property || jsonb_build_object('category', coalesce(category, 'superior'))
where category is null or property->>'category' is null;

create table private.land_category_rules (
  category text primary key check (category in ('common','superior')),
  price_red integer not null check (price_red between 0 and 100000000),
  efficiency numeric(8,4) not null check (efficiency between 0.1 and 1),
  capacity integer not null check (capacity between 1 and 100000),
  fruit_cap integer not null check (fruit_cap between 0 and 100),
  cost_reduction numeric(8,4) not null check (cost_reduction between 0 and 1),
  mining_cap integer not null check (mining_cap between 0 and 100000),
  event_chance numeric(8,4) not null default 0.10 check (event_chance between 0 and 1),
  fuel_gold_cap bigint not null check (fuel_gold_cap between 0 and 1000000000),
  fuel_crystal_cap bigint not null check (fuel_crystal_cap between 0 and 100000000),
  max_lands smallint not null default 3 check (max_lands between 1 and 10),
  pet_xp_cap_levels numeric(8,4) not null default 5 check (pet_xp_cap_levels between 0 and 20),
  trainer_xp_cap_levels numeric(8,4) not null default 4 check (trainer_xp_cap_levels between 0 and 20),
  crop_min integer not null check (crop_min between 0 and 100),
  crop_max integer not null check (crop_max between 0 and 100)
);
insert into private.land_category_rules(
  category,price_red,efficiency,capacity,fruit_cap,cost_reduction,mining_cap,
  fuel_gold_cap,fuel_crystal_cap,max_lands,pet_xp_cap_levels,trainer_xp_cap_levels,crop_min,crop_max
) values
  ('common',3000,0.80,1500,5,0.00,320,1000000,100000,3,5,4,3,5),
  ('superior',10000,1.00,3000,10,0.20,400,1000000,100000,3,5,4,5,10);

create table private.land_species_catalog (
  species text primary key check (length(species) between 1 and 80),
  base_rarity text not null,
  elements text[] not null default '{}',
  shiny boolean not null default false
);

create table private.land_ancestral_species (
  species text primary key
);
insert into private.land_ancestral_species(species) values
 ('darkrai'),('dragonite_mg'),('dragonite_ancestral'),('mewtwo_ancestral'),
 ('giratina'),('groudon_shiny'),('cresselia'),('kyurem'),('latias_ancestral'),
 ('latios_ancestral'),('lugia_m_shiny'),('lugia_shiny_ancestral'),
 ('mega_charizard'),('mega_lugia_ancestral'),('charizard_mega_x'),
 ('rayquaza_shiny'),('rayquaza'),('reshiram'),('zekrom');

create table private.land_element_rules (
  element text primary key check (element in ('agua','planta','pedra','fogo','eletrico','fantasma','voador','inseto')),
  activity text not null check (activity in ('mining','training','cultivation','irrigation','defense')),
  base_bonus numeric(8,4) not null check (base_bonus between 0 and 1),
  shiny_bonus numeric(8,4) not null check (shiny_bonus between 0 and 1),
  effect text not null check (effect in ('growth','efficiency','cost','defense','invasion','attraction','training'))
);
insert into private.land_element_rules values
 ('agua','irrigation',0.15,0.25,'growth'),
 ('planta','cultivation',0.10,0.10,'efficiency'),
 ('pedra','mining',0.10,0.15,'cost'),
 ('fogo','defense',0.25,0.30,'defense'),
 ('eletrico','training',0.10,0.15,'training'),
 ('fantasma','defense',0.20,0.25,'invasion'),
 ('voador','defense',0.15,0.20,'attraction'),
 ('inseto','cultivation',0.10,0.15,'growth');

create table private.land_mining_yields (
  pet_class text primary key check (pet_class in ('epic','mythic','black','black_plus','ancestral')),
  red_per_day numeric(18,4) not null,
  gold_per_day numeric(18,4) not null,
  crystals_per_day numeric(18,4) not null,
  gold_cost_day numeric(18,4) not null,
  crystal_cost_day numeric(18,4) not null,
  rare_chance numeric(8,4) not null
);
insert into private.land_mining_yields values
 ('epic',2,200,4,500,8,0.02),
 ('mythic',6,400,8,1000,15,0.04),
 ('black',16,800,12,2000,25,0.08),
 ('black_plus',16.8,840,12.6,2000,25,0.08),
 ('ancestral',40,2000,25,5000,60,0.15);

create table private.land_training_yields (
  pet_class text primary key check (pet_class in ('epic','mythic','black','black_plus','ancestral')),
  pet_levels_day numeric(8,4) not null,
  trainer_levels_day numeric(8,4) not null
);
insert into private.land_training_yields values
 ('epic',1,1),('mythic',2,2),('black',3,3),
 ('black_plus',3.15,3.15),('ancestral',5,4);

create table private.land_activity_costs (
  activity text primary key check (activity in ('mining','training','cultivation','irrigation','defense')),
  gold_cycle numeric(18,4) not null default 0,
  crystal_cycle numeric(18,4) not null default 0
);
insert into private.land_activity_costs values
 ('mining',0,0),('training',500,0),('cultivation',300,0),
 ('irrigation',200,0),('defense',200,0);

create table private.land_rare_loot (
  item_id text primary key,
  weight integer not null check (weight between 1 and 1000)
);
insert into private.land_rare_loot values
 ('stone_grass',10),('stone_fire',10),('stone_water',10),
 ('stone_electric',10),('stone_dark',10),('stone_dragon',10),
 ('cr_prisma',2),('greatball',5),('ultraball',2);

create table private.land_pet_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  pet_uid text not null,
  window_started_at timestamptz not null,
  productive_cycles integer not null default 0 check (productive_cycles between 0 and 100),
  mining_cycles integer not null default 0 check (mining_cycles between 0 and 100),
  training_levels numeric(8,4) not null default 0 check (training_levels between 0 and 100),
  primary key(user_id,pet_uid)
);
create table private.land_slot_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  land_id text not null,
  slot smallint not null check (slot between 0 and 5),
  window_started_at timestamptz not null,
  productive_cycles integer not null default 0 check (productive_cycles between 0 and 100),
  primary key(user_id,land_id,slot),
  foreign key(user_id,land_id) references private.land_properties on delete cascade
);
create table private.land_trainer_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_started_at timestamptz not null,
  levels_used numeric(18,4) not null default 0 check (levels_used between 0 and 100)
);

alter table private.land_category_rules enable row level security;
alter table private.land_species_catalog enable row level security;
alter table private.land_ancestral_species enable row level security;
alter table private.land_element_rules enable row level security;
alter table private.land_mining_yields enable row level security;
alter table private.land_training_yields enable row level security;
alter table private.land_activity_costs enable row level security;
alter table private.land_rare_loot enable row level security;
alter table private.land_pet_limits enable row level security;
alter table private.land_slot_limits enable row level security;
alter table private.land_trainer_limits enable row level security;
revoke all on private.land_category_rules,private.land_species_catalog,private.land_ancestral_species,
 private.land_element_rules,private.land_mining_yields,private.land_training_yields,
 private.land_activity_costs,private.land_rare_loot,private.land_pet_limits,
 private.land_slot_limits,private.land_trainer_limits from public,anon,authenticated;
-- Generated from systems.tsx, synergies.ts, movesets.ts and the explicit overrides in generateLandCatalog.mjs.
insert into private.land_species_catalog(species,base_rarity,elements,shiny) values
 ('abomasnow','mythic_shiny','{planta,gelo}',false),
 ('aerodactyl','epic','{pedra,voador}',false),
 ('alakazam','epic','{psiquico}',false),
 ('arbok_shiny','epic','{veneno}',true),
 ('arcanine','epic','{fogo}',false),
 ('arcanine_shiny','epic','{fogo}',true),
 ('arcanine_shiny_plus','epic','{fogo}',true),
 ('articuno','mythic','{gelo,voador}',false),
 ('beedrill_shiny','epic','{inseto,veneno}',true),
 ('blastoise','epic','{agua}',false),
 ('blastoise_shiny','mythic','{agua}',true),
 ('blaziken','epic','{fogo,lutador}',false),
 ('butterfree_shiny','mythic','{inseto,voador}',true),
 ('butterfree_shiny_plus','epic','{inseto,voador}',true),
 ('charizard','epic','{fogo,voador}',false),
 ('charizard_alt','mythic','{fogo,voador}',false),
 ('charizard_mega_x','mythic_shiny','{fogo,dragao}',false),
 ('charizard_shiny','mythic','{fogo,voador}',true),
 ('clefable','epic','{fada}',false),
 ('cloyster','mythic_shiny','{agua,gelo}',false),
 ('cloyster_shiny','mythic_shiny','{agua,gelo}',true),
 ('cresselia','mythic_shiny','{psiquico}',false),
 ('darkrai','mythic_shiny','{fantasma,psiquico}',false),
 ('deoxys','mythic_shiny','{psiquico}',false),
 ('dialga','mythic_shiny','{dragao}',false),
 ('ditto_shiny','mythic_shiny','{normal}',true),
 ('dragonair','epic','{dragao}',false),
 ('dragonite','mythic','{dragao,voador}',false),
 ('dragonite_ancestral','mythic_shiny','{dragao,voador}',false),
 ('dragonite_mg','mythic_shiny','{dragao,voador}',false),
 ('dragonite_primitive','mythic','{dragao,voador}',false),
 ('dragonite_shiny','mythic_shiny','{dragao,voador}',true),
 ('dratini_shiny','epic','{dragao}',true),
 ('electrode_shiny','epic','{eletrico}',true),
 ('exeggutor','mythic_shiny','{planta,psiquico}',false),
 ('exeggutor_alola','epic','{planta,dragao}',false),
 ('exeggutor_alola_shiny','epic','{planta,dragao}',true),
 ('exeggutor_shiny','mythic_shiny','{planta,psiquico}',true),
 ('fearow_shiny','epic','{voador,normal}',true),
 ('feraligatr','mythic_shiny','{agua}',false),
 ('flareon','epic','{fogo}',false),
 ('flareon_shiny','mythic','{fogo}',true),
 ('gengar','epic','{fantasma,veneno}',false),
 ('giratina','mythic_shiny','{fantasma,dragao}',false),
 ('gloom_shiny','epic','{planta,veneno}',true),
 ('golbat_shiny','epic','{veneno,voador}',true),
 ('golem','epic','{pedra}',false),
 ('golem_plus','epic','{pedra}',false),
 ('golem_shiny','epic','{pedra}',true),
 ('graveler_shiny','epic','{pedra}',true),
 ('groudon','mythic_shiny','{pedra,fogo}',false),
 ('groudon_shiny','mythic_shiny','{pedra,fogo}',true),
 ('gyarados','epic','{agua,voador}',false),
 ('haunter_shiny','epic','{veneno,fantasma}',true),
 ('heracross','mythic_shiny','{inseto,lutador}',false),
 ('heracross_shiny','mythic_shiny','{inseto,lutador}',true),
 ('hitmonchan_shiny','mythic_shiny','{lutador}',true),
 ('infernape','epic','{fogo,lutador}',false),
 ('ivysaur_shiny','epic','{planta,veneno}',true),
 ('jolteon','epic','{eletrico}',false),
 ('jolteon_shiny','mythic','{eletrico}',true),
 ('kabutops','epic','{pedra,agua}',false),
 ('kabutops_shiny','mythic','{pedra,agua}',true),
 ('kadabra_shiny','epic','{psiquico}',true),
 ('kangaskhan','mythic_shiny','{normal}',false),
 ('kangaskhan_shiny','epic','{normal}',true),
 ('kyurem','mythic_shiny','{dragao,gelo}',false),
 ('lapras','epic','{agua,gelo}',false),
 ('lapras_shiny','mythic_shiny','{agua,gelo}',true),
 ('latias_ancestral','mythic_shiny','{dragao,psiquico}',false),
 ('latios_ancestral','mythic_shiny','{dragao,psiquico}',false),
 ('lickitung','epic','{normal}',false),
 ('lucario','mythic','{lutador}',false),
 ('lugia','mythic_shiny','{psiquico,voador}',false),
 ('lugia_m_shiny','mythic_shiny','{psiquico,voador}',true),
 ('lugia_shiny_ancestral','mythic_shiny','{psiquico,voador}',true),
 ('luxray_f','epic','{eletrico}',false),
 ('machamp','epic','{lutador}',false),
 ('machoke_shiny','epic','{lutador}',true),
 ('magmar_shiny','epic','{fogo}',true),
 ('magmortar','epic','{fogo}',false),
 ('magneton','epic','{eletrico,normal}',false),
 ('marowak_plus','epic','{pedra}',false),
 ('mega_charizard','mythic_shiny','{fogo,dragao}',false),
 ('mega_lugia_ancestral','mythic_shiny','{psiquico,voador}',false),
 ('meganium','mythic_shiny','{planta}',false),
 ('meganium_shiny','mythic_shiny','{planta}',true),
 ('mew','mythic','{psiquico}',false),
 ('mew_alt','mythic_shiny','{psiquico}',false),
 ('mewtwo','mythic','{psiquico}',false),
 ('mewtwo_ancestral','mythic_shiny','{psiquico}',false),
 ('mewtwo_event','mythic_shiny','{psiquico}',false),
 ('moltres','mythic','{fogo,voador}',false),
 ('moltres_shiny','mythic_shiny','{fogo,voador}',true),
 ('muk_shiny','epic','{veneno}',true),
 ('nidoking','epic','{veneno,pedra}',false),
 ('nidoking_shiny','mythic_shiny','{veneno,pedra}',true),
 ('nidorina_shiny','epic','{veneno}',true),
 ('ninetales','epic','{fogo}',false),
 ('onix_shiny','mythic_shiny','{pedra}',true),
 ('parasect_shiny','epic','{inseto,planta}',true),
 ('pidgeot','epic','{voador,normal}',false),
 ('pidgeot_shiny','epic','{voador,normal}',true),
 ('pinsir','epic','{inseto}',false),
 ('poliwrath','epic','{agua,lutador}',false),
 ('primeape','epic','{lutador}',false),
 ('raichu','epic','{eletrico}',false),
 ('raikou','epic','{eletrico}',false),
 ('rapidash','epic','{fogo}',false),
 ('rayquaza','mythic_shiny','{dragao,voador}',false),
 ('rayquaza_shiny','mythic_shiny','{dragao,voador}',true),
 ('reshiram','mythic_shiny','{dragao,fogo}',false),
 ('rhydon_shiny','epic','{pedra}',true),
 ('riolu','mythic_shiny','{lutador}',false),
 ('sandslash_shiny','mythic','{pedra}',true),
 ('scizor','epic','{inseto,lutador,normal}',false),
 ('scyther_shiny','epic','{inseto,voador}',true),
 ('snolax','epic','{agua}',false),
 ('snorlax','epic','{normal}',false),
 ('snorlax_mythic','mythic_shiny','{normal}',false),
 ('starmie_shiny','epic','{agua,psiquico}',true),
 ('suicune','mythic','{agua}',false),
 ('suicune_shiny','mythic_shiny','{agua}',true),
 ('swalot_shiny','epic','{veneno}',true),
 ('tyranitar','mythic','{pedra}',false),
 ('umbreon','epic','{psiquico,normal}',false),
 ('ursaring','mythic','{normal}',false),
 ('vaporeon','epic','{agua}',false),
 ('vaporeon_shiny','mythic','{agua}',true),
 ('venomoth_shiny','epic','{inseto,veneno}',true),
 ('venusaur','epic','{planta,veneno}',false),
 ('venusaur_shiny','epic','{planta,veneno}',true),
 ('victreebel','epic','{planta,veneno}',false),
 ('victreebel_shiny','epic','{planta,veneno}',true),
 ('vileplume','epic','{planta,veneno}',false),
 ('vileplume_shiny','epic','{planta,veneno}',true),
 ('virizion','epic','{planta,lutador}',false),
 ('wartortle_shiny','epic','{agua}',true),
 ('weepinbell_shiny','epic','{planta,veneno}',true),
 ('zapdos','mythic','{eletrico,voador}',false),
 ('zekrom','mythic_shiny','{dragao,eletrico}',false)
on conflict (species) do update set base_rarity=excluded.base_rarity,elements=excluded.elements,shiny=excluded.shiny;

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

-- ============================================================
-- 3.0 — apply account-wide trainer Land XP and public RPC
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
begin
  if u is null then return jsonb_build_object('ok',false,'reason','unauthenticated'); end if;
  if p_request_id is null or jsonb_typeof(p_payload) is distinct from 'object' or octet_length(p_payload::text)>12000 then
    return jsonb_build_object('ok',false,'reason','invalid_request'); end if;
  if p_action is null or p_action not in ('status','buy','create','assign','release','plan','plan_team','cancel_team',
    'start','stop','capture','deposit','withdraw_balls','collect','fruit','evolve','plant','harvest_start','harvest','supply') then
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

  if p_action='buy' or p_action='create' then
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

  if p_action not in ('buy','create') then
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
        if private.land_int(pet->'fome',100)=0 or pet->>'needFeeding'='true' then
          raise exception 'land_pokemon_needs_care'; end if;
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
revoke all on function private.land3_start(uuid,text,timestamptz) from public,anon,authenticated;
revoke all on function private.land3_reconcile(uuid,text,timestamptz) from public,anon,authenticated;
revoke all on function private.land3_apply_trainer_pending(uuid,jsonb) from public,anon,authenticated;
