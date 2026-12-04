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
