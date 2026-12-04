-- LAND: additive, server-authoritative production. Rates approved 2026-12-04.
-- No cron, heartbeat or client-selected timestamp/RNG/yield.
create table private.land_rules (
  level smallint primary key check (level between 1 and 3),
  slots smallint not null check (slots between 1 and 6),
  capacity integer not null check (capacity between 1 and 100000),
  mining integer not null check (mining between 0 and 1000),
  training integer not null check (training between 0 and 100000),
  fruit integer not null check (fruit between 0 and 100),
  cycle_seconds integer not null default 14400 check (cycle_seconds = 14400),
  energy_cost integer not null default 20 check (energy_cost between 1 and 100),
  rest_gain integer not null default 40 check (rest_gain between 1 and 100),
  ball_capacity integer not null default 100 check (ball_capacity between 1 and 1000),
  rescue_capacity integer not null default 20 check (rescue_capacity between 1 and 100),
  visitor_count integer not null check (visitor_count between 0 and 10),
  allowed_balls text[] not null check (allowed_balls <@ array['pokeball','greatball','ultraball']::text[]),
  attractiveness smallint not null default 100 check (attractiveness between 0 and 100),
  event_chance numeric not null default 0.10 check (event_chance between 0 and 1),
  -- Additional rare-crystal emissions require a separately approved rate.
  special_chance numeric not null default 0 check (special_chance between 0 and 1),
  knowledge_pet_xp integer not null default 100 check (knowledge_pet_xp between 0 and 100000),
  knowledge_trainer_xp integer not null default 50 check (knowledge_trainer_xp between 0 and 100000)
);
insert into private.land_rules(level,slots,capacity,mining,training,fruit,visitor_count,allowed_balls) values
 (1,2,500,20,400,1,1,'{}'),
 (2,4,1000,40,800,2,2,'{pokeball}'),
 (3,6,1500,60,1200,3,3,'{pokeball,greatball,ultraball}');

-- Explicit allowlist: never roll global rarity (which includes mythics).
create table private.land_visitors (
  species text primary key check (species !~ '(shiny|ancestral|mitic|mythic)'),
  rarity text not null check (rarity in ('common','uncommon','rare')),
  min_land smallint not null check (min_land between 1 and 3),
  level integer not null check (level between 1 and 200),
  weight integer not null check (weight between 1 and 1000),
  biome text not null default 'forest'
);
insert into private.land_visitors values
 ('caterpie','common',1,1,50,'forest'),
 ('pidgey','common',1,2,50,'forest'),
 ('oddish','uncommon',2,4,25,'forest'),
 ('pikachu','uncommon',2,4,25,'forest'),
 ('scyther','rare',3,1,3,'forest');

create table private.land_properties (
  user_id uuid not null references auth.users(id) on delete cascade,
  land_id text not null check (length(land_id) between 1 and 100),
  property jsonb not null check (jsonb_typeof(property)='object'),
  level smallint not null check (level between 1 and 3),
  biome text not null default 'forest',
  enabled boolean not null default false,
  cycle_started_at timestamptz,
  cycle_ends_at timestamptz,
  last_processed_at timestamptz not null default now(),
  cycle_number bigint not null default 0,
  active_rules jsonb not null default '{}',
  production_buffs jsonb not null default '{}',
  storage jsonb not null default '{}',
  ball_stock jsonb not null default '{}',
  capture_config jsonb not null default '{"enabled":false,"minRarity":"common","targets":[],"priority":["pokeball"]}',
  integrity integer not null default 100 check (integrity between 90 and 100),
  primary key(user_id,land_id)
);
create table private.land_workers (
  user_id uuid not null,
  pet_uid text not null check (length(pet_uid) between 1 and 100),
  land_id text not null,
  slot smallint not null check (slot between 0 and 5),
  pet jsonb not null,
  energy integer not null check (energy between 0 and 100),
  activity text not null default 'rest' check (activity in ('mining','training','cultivation','defense','rest')),
  next_activity text check (next_activity in ('mining','training','cultivation','defense','rest')),
  work jsonb not null default '{}',
  injured boolean not null default false,
  assigned_at timestamptz not null default clock_timestamp(),
  primary key(user_id,pet_uid),
  unique(user_id,land_id,slot),
  foreign key(user_id,land_id) references private.land_properties on delete cascade
);
-- Dedicated Land energy, independent from removed legacy combat energy.
create table private.land_pet_care (
  user_id uuid not null references auth.users(id) on delete cascade,
  pet_uid text not null,
  energy integer not null check (energy between 0 and 100),
  injured boolean not null default false,
  released_at timestamptz,
  primary key(user_id,pet_uid)
);
create table private.land_team_plans (
  user_id uuid not null,
  land_id text not null,
  slot smallint not null check (slot between 0 and 5),
  pet_uid text,
  pet jsonb,
  activity text not null check (activity in ('mining','training','cultivation','defense','rest')),
  energy integer not null check (energy between 0 and 100),
  injured boolean not null default false,
  queued_at timestamptz not null,
  primary key(user_id,land_id,slot),
  unique(user_id,pet_uid),
  foreign key(user_id,land_id) references private.land_properties on delete cascade,
  check ((pet_uid is null and pet is null) or (pet_uid is not null and jsonb_typeof(pet)='object'))
);
create table private.land_cycles (
  user_id uuid not null,
  land_id text not null,
  cycle_number bigint not null,
  ended_at timestamptz not null,
  report jsonb not null,
  primary key(user_id,land_id,cycle_number),
  foreign key(user_id,land_id) references private.land_properties on delete cascade
);
create table private.land_rescue (
  user_id uuid not null,
  pet_uid text not null,
  land_id text not null,
  pet jsonb not null,
  created_at timestamptz not null,
  primary key(user_id,pet_uid),
  foreign key(user_id,land_id) references private.land_properties on delete cascade
);
create index land_rescue_land_idx on private.land_rescue(user_id,land_id);
create table private.land_requests (
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  created_at timestamptz not null default now(),
  primary key(user_id,request_id)
);
-- A private transaction permit, not a caller-settable GUC.
create table private.land_write_permits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  transaction_id bigint not null
);

alter table private.land_rules enable row level security;
alter table private.land_visitors enable row level security;
alter table private.land_properties enable row level security;
alter table private.land_workers enable row level security;
alter table private.land_pet_care enable row level security;
alter table private.land_team_plans enable row level security;
alter table private.land_cycles enable row level security;
alter table private.land_rescue enable row level security;
alter table private.land_requests enable row level security;
alter table private.land_write_permits enable row level security;
revoke all on private.land_rules,private.land_visitors,private.land_properties,private.land_workers,
 private.land_cycles,private.land_rescue,private.land_requests,private.land_write_permits,private.land_pet_care,
 private.land_team_plans from public,anon,authenticated;

create function private.land_int(v jsonb, cap bigint default 999999) returns bigint
language sql immutable set search_path='' as $$
 select case when jsonb_typeof(v)='number' then least(cap,greatest(0,floor((v#>>'{}')::numeric)))::bigint else 0 end;
$$;
create function private.land_sum(v jsonb) returns integer
language sql immutable set search_path='' as $$
 select coalesce(sum(private.land_int(value,1000000)),0)::integer from jsonb_each(v);
$$;
create function private.land_add(v jsonb,k text,n integer) returns jsonb
language sql immutable set search_path='' as $$
 select jsonb_set(v,array[k],to_jsonb(private.land_int(v->k,100000000)+n),true);
$$;
-- Official systems.tsx xpToNext: 2*(10+8*level²), not the old offline-farm curve.
create function private.land_gain_xp(p jsonb,amount integer,trainer boolean default false) returns jsonb
language plpgsql immutable set search_path='' as $$
declare lv integer:=greatest(1,private.land_int(p->'level',1000000)); xp bigint:=private.land_int(p->'xp',1000000000000)+amount; need bigint;
begin
 for i in 1..10000 loop
   need:=case when trainer then 150+lv::bigint*80 else 20+16*lv::bigint*lv end;
   exit when xp<need or lv>=1000000;
   xp:=xp-need; lv:=lv+1;
 end loop;
 return p||jsonb_build_object('level',lv,'xp',xp);
end;
$$;
-- Normal full-HP visitor: manual capture rule from idle.tsx, including -30%.
-- Station never damages visitors and only the three allowlisted balls are used.
create function private.land_capture_chance(ball text,rarity text) returns numeric
language sql immutable set search_path='' as $$
 select case when ball not in ('pokeball','greatball','ultraball') or rarity not in ('common','uncommon','rare') then 0
 else least(0.85,0.030*(case ball when 'pokeball' then 1 when 'greatball' then 2 else 3.5 end)*
 (case rarity when 'common' then 1.6 when 'uncommon' then 1.8 else 2.2 end)*0.9)*0.7 end;
$$;

-- Same slot odds and normal-tier weights as game/traits.ts; never purple/gold.
create function private.land_roll_traits(rarity text) returns jsonb
language plpgsql volatile set search_path='' as $$
declare chances numeric[]; weights integer[]; chance numeric; roll numeric; tier integer;
 pool text[]; picked text; result jsonb:='[]';
begin
 chances:=case rarity when 'common' then array[0.25] when 'uncommon' then array[0.45] when 'rare' then array[0.65,0.15] else array[]::numeric[] end;
 weights:=case rarity when 'common' then array[70,92,99] when 'uncommon' then array[55,83,96] else array[40,72,92] end;
 foreach chance in array chances loop
   continue when random()>chance;
   roll:=random()*100;
   tier:=case when roll<weights[1] then 1 when roll<weights[2] then 2 when roll<weights[3] then 3 else 4 end;
   pool:=case tier
     when 1 then array['feroz','resistente','agil','sortudo']
     when 2 then array['sabio','curador','venenoso','brutal','guardiao']
     when 3 then array['eletrizado','precioso','prodigio','mistico','esquivo','vampirico','colosso']
     else array['alpha','prismatico','ceifador','eterno','dourado'] end;
   select array_agg(t) into pool from unnest(pool) t where not result ? t;
   if coalesce(array_length(pool,1),0)>0 then
     picked:=pool[1+floor(random()*array_length(pool,1))::integer];
     result:=result||jsonb_build_array(picked);
   end if;
 end loop;
 return result;
end;
$$;
-- Existing hunger/loyalty timers pause while an individual is in escrow.
-- This does not feed it or increase its care values.
create function private.land_return_pet(p jsonb,p_energy integer,p_from timestamptz,p_now timestamptz) returns jsonb
language plpgsql immutable set search_path='' as $$
declare k text; delta bigint:=greatest(0,floor(extract(epoch from (p_now-p_from))*1000));
begin
 foreach k in array array['lastFedAt','hungerUpdatedAt'] loop
   if jsonb_typeof(p->k)='number' then p:=jsonb_set(p,array[k],to_jsonb(private.land_int(p->k,9999999999999)+delta)); end if;
 end loop;
 return p;
end;
$$;

-- Import existing properties once, keeping their IDs, coordinates and plants.
insert into private.land_properties(user_id,land_id,property,level)
select s.user_id,p->>'id',p||jsonb_build_object(
  'plants',case when jsonb_typeof(p->'plants')='array' then p->'plants' else '[]'::jsonb end,
  'serverManaged',true),
 greatest(1,least(3,private.land_int(p->'level',3)))
from public.game_saves s cross join lateral jsonb_array_elements(
 case when jsonb_typeof(s.data#>'{idle,lands}')='array' then s.data#>'{idle,lands}' else '[]'::jsonb end) p
where length(p->>'id') between 1 and 100
on conflict do nothing;

create function private.land_start(p_uid uuid,p_id text,p_at timestamptz,p_data jsonb) returns void
language plpgsql set search_path='' as $$
declare l private.land_properties%rowtype; r private.land_rules%rowtype; w private.land_workers%rowtype;
 a text; efficiency numeric; xp_mult numeric; until_ms bigint; start_ms bigint:=floor(extract(epoch from p_at)*1000);
 available integer; needed integer; rest_reason text; trait_bonus numeric;
begin
 select * into l from private.land_properties where user_id=p_uid and land_id=p_id;
 select * into strict r from private.land_rules where level=l.level;
 available:=greatest(0,r.capacity-private.land_sum(l.storage));
 for w in select * from private.land_workers where user_id=p_uid and land_id=p_id order by slot loop
   a:=coalesce(w.next_activity,w.activity);
   rest_reason:=null;
   if w.energy<r.energy_cost or w.injured then
     a:='rest'; rest_reason:=case when w.injured then 'injured' else 'energy' end;
   end if;
   needed:=case a when 'mining' then r.mining when 'cultivation' then r.fruit else 0 end;
   if needed>available then a:='rest'; rest_reason:='storage'; else available:=available-needed; end if;
   efficiency:=1; -- Approved baseline. No invented rarity/affinity multipliers.
   xp_mult:=1;
   -- Existing timed XP bonuses only for the fraction overlapping this cycle.
   until_ms:=private.land_int(l.production_buffs->'expMultUntil',9999999999999);
   xp_mult:=xp_mult+least(1,greatest(0,(until_ms-start_ms)/14400000.0))*
     (private.land_int(to_jsonb(coalesce((l.production_buffs->>'expMult')::numeric,0)*100),100)/100.0);
   until_ms:=private.land_int(l.production_buffs->'orbUntil',9999999999999);
   xp_mult:=xp_mult+least(1,greatest(0,(until_ms-start_ms)/14400000.0))*
     (private.land_int(to_jsonb(coalesce((l.production_buffs->>'orbMult')::numeric,0)*100),100)/100.0);
   select coalesce(sum(case t when 'sabio' then .10 when 'prodigio' then .15 when 'alpha' then .12
     when 'dourado' then .10 when 'arcane' then .20 when 'soberano' then .20 when 'temporal' then .35
     when 'ourobranco' then .25 when 'divino' then .25 else 0 end),0)
     into trait_bonus from (
       select distinct jsonb_array_elements_text(
         case when jsonb_typeof(w.pet->'traits')='array' then w.pet->'traits' else '[]'::jsonb end) t
     ) traits;
   xp_mult:=xp_mult*(1+trait_bonus);
   update private.land_workers set
     activity=coalesce(next_activity,activity), next_activity=null,
     work=jsonb_build_object('activity',a,'efficiency',efficiency,'energyBefore',w.energy,'restReason',rest_reason,
       'crystals',case when a='mining' then r.mining else 0 end,
       'knowledge_fruit',case when a='cultivation' then r.fruit else 0 end,
       'xp',case when a='training' then floor(r.training*xp_mult) else 0 end),
     energy=case when a='rest' then energy else greatest(0,energy-r.energy_cost) end
     where user_id=p_uid and pet_uid=w.pet_uid;
 end loop;
 update private.land_properties set cycle_started_at=p_at,cycle_ends_at=p_at+make_interval(secs=>r.cycle_seconds),
   active_rules=to_jsonb(r) where user_id=p_uid and land_id=p_id;
end;
$$;

create function private.land_reconcile(p_uid uuid,p_id text,p_now timestamptz) returns void
language plpgsql set search_path='' as $$
declare l private.land_properties%rowtype; w private.land_workers%rowtype; visitor private.land_visitors%rowtype;
 r jsonb; report jsonb; events jsonb; visits jsonb; stock jsonb; store jsonb;
 k text; qty integer; gain integer; used integer; xp integer; defenders integer; defended boolean; injured_uid text;
 ball text; chance numeric; outcome text; entry jsonb; pet_id text; appeared timestamptz; total_weight integer; roll numeric;
 plan private.land_team_plans%rowtype;
begin
 select * into l from private.land_properties where user_id=p_uid and land_id=p_id;
 if l.property->>'status'='building' and private.land_int(l.property->'readyAt',9999999999999)<=extract(epoch from p_now)*1000 then
   update private.land_properties set property=jsonb_set(property,'{status}','"ready"') where user_id=p_uid and land_id=p_id;
 end if;
 -- Hard work bound per request. UI exposes another on-demand batch if needed.
 for batch in 1..42 loop
   select * into l from private.land_properties where user_id=p_uid and land_id=p_id;
   exit when l.cycle_ends_at is null or l.cycle_ends_at>p_now;
   r:=l.active_rules; store:=l.storage; stock:=l.ball_stock; xp:=0;
   events:='[]'; visits:='[]'; used:=private.land_sum(store);
   select count(*) into defenders from private.land_workers where user_id=p_uid and land_id=p_id and work->>'activity'='defense';
   for w in select * from private.land_workers where user_id=p_uid and land_id=p_id order by slot loop
     if w.work->>'activity'='rest' then
       update private.land_workers set energy=least(100,energy+(r->>'rest_gain')::integer),injured=false
       where user_id=p_uid and pet_uid=w.pet_uid;
     else
       for k in select unnest(array['crystals','knowledge_fruit']) loop
         qty:=private.land_int(w.work->k,100000);
         gain:=least(qty,greatest(0,(r->>'capacity')::integer-used));
         if gain<>qty then raise exception 'land_storage_reservation_mismatch'; end if;
         store:=private.land_add(store,k,gain); used:=used+gain;
       end loop;
       gain:=private.land_int(w.work->'xp',1000000);
       if gain>0 then
         update private.land_workers set pet=private.land_gain_xp(pet,gain) where user_id=p_uid and pet_uid=w.pet_uid;
         xp:=xp+gain;
       end if;
     end if;
   end loop;
   -- Harmless automatic events: never destroy already-produced resources.
   if random()<(r->>'event_chance')::numeric then
     defended:=defenders>0;
     events:=events||jsonb_build_array(jsonb_build_object('kind',case when defended then 'defended' else 'plant_attack' end,
       'text',case when defended then 'Os protetores repeliram uma horda de insetos.' else 'A plantação foi atacada; os recursos armazenados foram preservados.' end));
     l.integrity:=case when defended then least(100,l.integrity+1) else greatest(90,l.integrity-1) end;
     if not defended then
       select pet_uid into injured_uid from private.land_workers where user_id=p_uid and land_id=p_id and work->>'activity'<>'rest' order by slot limit 1;
       update private.land_workers set injured=true where user_id=p_uid and pet_uid=injured_uid;
     end if;
   else l.integrity:=least(100,l.integrity+1);
   end if;
   if random()<(r->>'special_chance')::numeric and used<(r->>'capacity')::integer then
     store:=private.land_add(store,'cr_prisma',1); used:=used+1;
     events:=events||'[{"kind":"discovery","text":"Um cristal raro foi encontrado e guardado no armazém."}]'::jsonb;
   end if;
   for visit in 1..(r->>'visitor_count')::integer loop
     continue when random()*100>=(r->>'attractiveness')::integer;
     select sum(weight) into total_weight from private.land_visitors where min_land<=l.level and biome=l.biome;
     exit when coalesce(total_weight,0)=0;
     roll:=random()*total_weight;
     select v.species,v.rarity,v.min_land,v.level,v.weight,v.biome into visitor from (
       select v.*,sum(weight) over(order by species) cumulative from private.land_visitors v
       where min_land<=l.level and biome=l.biome
     ) v where cumulative>roll order by cumulative limit 1;
     -- Visits are resolved at the cycle boundary, never backdated before a
     -- deposit/configuration that was made during the running cycle.
     appeared:=l.cycle_ends_at;
     outcome:='visited'; ball:=null; chance:=0;
     if l.level>=2 and l.capture_config->>'enabled'='true'
       and (case visitor.rarity when 'common' then 0 when 'uncommon' then 1 else 2 end)>=
         (case l.capture_config->>'minRarity' when 'rare' then 2 when 'uncommon' then 1 else 0 end)
       and (jsonb_array_length(l.capture_config->'targets')=0 or l.capture_config->'targets' ? visitor.species) then
       if (select count(*) from private.land_rescue where user_id=p_uid and land_id=p_id)>=(r->>'rescue_capacity')::integer then outcome:='rescue_full';
       else
         select b into ball from jsonb_array_elements_text(l.capture_config->'priority') b
         where (r->'allowed_balls') ? b and private.land_int(stock->b)>0 limit 1;
         if ball is null then outcome:='no_balls';
         else
           stock:=private.land_add(stock,ball,-1);
           chance:=private.land_capture_chance(ball,visitor.rarity);
           if random()<chance then
             outcome:='captured'; pet_id:=gen_random_uuid()::text;
             entry:=jsonb_build_object('uid',pet_id,'species',visitor.species,'level',1,'xp',0,'rarity',visitor.rarity,
               'traits',private.land_roll_traits(visitor.rarity),'capturedAt',floor(extract(epoch from appeared)*1000),'captureSource','land',
               'captureMap','land_revo','statBoost',case when visitor.rarity='rare' and random()<0.05 then 1.05 else 1 end,
               'fome',100,'lealdade',1);
             insert into private.land_rescue values(p_uid,pet_id,p_id,entry,appeared);
           else outcome:='escaped';
           end if;
         end if;
       end if;
     end if;
     visits:=visits||jsonb_build_array(jsonb_build_object('species',visitor.species,'level',visitor.level,'rarity',visitor.rarity,
       'at',appeared,'outcome',outcome,'ball',ball,'chance',chance));
   end loop;
   report:=jsonb_build_object('cycle',l.cycle_number+1,'endedAt',l.cycle_ends_at,
     'crystals',private.land_int(store->'crystals')-private.land_int(l.storage->'crystals'),
     'fruit',private.land_int(store->'knowledge_fruit')-private.land_int(l.storage->'knowledge_fruit'),
     'xp',xp,'visitors',visits,'events',events,'integrity',l.integrity,'defended',defenders>0,
     'storageFull',used>=(r->>'capacity')::integer);
   insert into private.land_cycles values(p_uid,p_id,l.cycle_number+1,l.cycle_ends_at,report);
   update private.land_properties set storage=store,ball_stock=stock,cycle_number=l.cycle_number+1,
     integrity=l.integrity,last_processed_at=l.cycle_ends_at,
     cycle_started_at=null,cycle_ends_at=null
     where user_id=p_uid and land_id=p_id;
   insert into private.land_pet_care(user_id,pet_uid,energy,injured)
     select user_id,pet_uid,energy,injured from private.land_workers where user_id=p_uid and land_id=p_id
     on conflict(user_id,pet_uid) do update set energy=excluded.energy,injured=excluded.injured;
   -- Apply escrowed next-cycle substitutions only after finishing current work.
   -- Departing workers go to safe rescue even if the collection is now full.
   for plan in select * from private.land_team_plans where user_id=p_uid and land_id=p_id order by slot loop
     select * into w from private.land_workers where user_id=p_uid and land_id=p_id and slot=plan.slot;
     if found then
       insert into private.land_rescue values(p_uid,w.pet_uid,p_id,
         private.land_return_pet(w.pet,w.energy,w.assigned_at,l.cycle_ends_at),l.cycle_ends_at);
       delete from private.land_workers where user_id=p_uid and pet_uid=w.pet_uid;
       update private.land_pet_care set released_at=l.cycle_ends_at where user_id=p_uid and pet_uid=w.pet_uid;
     end if;
     delete from private.land_team_plans where user_id=p_uid and land_id=p_id and slot=plan.slot;
     if plan.pet_uid is not null then
       insert into private.land_workers(user_id,pet_uid,land_id,slot,pet,energy,activity,injured,assigned_at)
         values(p_uid,plan.pet_uid,p_id,plan.slot,plan.pet,plan.energy,plan.activity,plan.injured,plan.queued_at);
     end if;
   end loop;
   if not exists(select 1 from private.land_workers where user_id=p_uid and land_id=p_id) then
     update private.land_properties set enabled=false where user_id=p_uid and land_id=p_id;
     l.enabled:=false;
   end if;
   if l.enabled then
     perform private.land_start(p_uid,p_id,l.cycle_ends_at,(select data from public.game_saves where user_id=p_uid));
   end if;
 end loop;
end;
$$;

-- Every ordinary checkpoint gets the official properties and cannot restore an
-- escrowed worker/capture or mint Fruta do Conhecimento. No localStorage trust.
create function private.guard_land_production_save() returns trigger
language plpgsql security definer set search_path='' as $$
declare k text; arr jsonb; official jsonb; permitted boolean;
begin
 if jsonb_typeof(new.data->'idle') is distinct from 'object' then return new; end if;
 select exists(select 1 from private.land_write_permits where user_id=new.user_id and transaction_id=txid_current()) into permitted;
 select coalesce(jsonb_agg(property||jsonb_build_object('serverManaged',true) order by land_id),'[]') into official
 from private.land_properties where user_id=new.user_id;
 new.data:=jsonb_set(new.data,'{idle,lands}',official,true);
 if not permitted then
   -- A timestamp-based legacy rebase cannot replay a pre-Land inventory.
   if tg_op='UPDATE' and old.data#>>'{idle,landCheckpoint}' is not null
     and new.data#>>'{idle,landCheckpoint}' is distinct from old.data#>>'{idle,landCheckpoint}' then
     raise exception 'land_checkpoint_conflict' using errcode='40001';
   end if;
   new.data:=jsonb_set(new.data,'{idle,items}',coalesce(new.data#>'{idle,items}','{}')||
     jsonb_build_object('knowledge_fruit',case when tg_op='UPDATE' then private.land_int(old.data#>'{idle,items,knowledge_fruit}') else 0 end),true);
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
create trigger zz_land_production_guard before insert or update on public.game_saves
for each row execute function private.guard_land_production_save();

create function public.land_production_action(p_land_id text,p_action text,p_expected_version bigint,
 p_request_id uuid,p_payload jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); s public.game_saves%rowtype; l private.land_properties%rowtype;
 r private.land_rules%rowtype; w private.land_workers%rowtype;
 stamp timestamptz:=clock_timestamp(); ms bigint:=floor(extract(epoch from stamp)*1000);
 d jsonb; items jsonb; arr jsonb; pet jsonb; result jsonb; history jsonb; workers jsonb; captures jsonb;
 id text:=p_land_id; a text; k text; n integer; idx integer; stock integer; gained integer; taken integer; used integer;
 target integer; materials jsonb; b text; x numeric; y numeric; plans jsonb; v_version bigint; total integer;
 care private.land_pet_care%rowtype; restored integer; queued_stamp timestamptz;
begin
 if u is null then return jsonb_build_object('ok',false,'reason','unauthenticated'); end if;
 if p_request_id is null or jsonb_typeof(p_payload) is distinct from 'object' or octet_length(p_payload::text)>12000 then
   return jsonb_build_object('ok',false,'reason','invalid_request'); end if;
 if p_action is null or p_action not in ('create','status','assign','release','plan','start','stop','capture',
   'deposit','withdraw_balls','collect','fruit','plant','harvest_start','harvest','evolve','plan_team','cancel_team') then
   return jsonb_build_object('ok',false,'reason','invalid_request'); end if;
 select * into s from public.game_saves where user_id=u for update;
 if not found or jsonb_typeof(s.data#>'{idle,items}') is distinct from 'object'
   or jsonb_typeof(s.data#>'{idle,bank}') is distinct from 'object'
   or (s.data#>'{idle,bank,crystals}' is not null and jsonb_typeof(s.data#>'{idle,bank,crystals}') is distinct from 'number') then
   return jsonb_build_object('ok',false,'reason','save_not_ready'); end if;
 if exists(select 1 from private.land_requests where user_id=u and request_id=p_request_id) then
   return jsonb_build_object('ok',false,'reason','already_applied'); end if;
 if p_expected_version is distinct from s.save_version then return jsonb_build_object('ok',false,'reason','stale'); end if;
 stamp:=clock_timestamp(); ms:=floor(extract(epoch from stamp)*1000);
 d:=s.data; items:=d#>'{idle,items}';
 if p_action='create' then
   if d#>>'{idle,currentMap}'<>'land_revo' or private.land_int(items->'certificado')<1 then
     return jsonb_build_object('ok',false,'reason','certificate_required'); end if;
   if (select count(*) from private.land_properties where user_id=u)>=3 then
     return jsonb_build_object('ok',false,'reason','land_limit'); end if;
   x:=(p_payload->>'x')::numeric; y:=(p_payload->>'y')::numeric;
   if x is null or y is null or x not between 0 and 4000 or y not between 0 and 4000 or
      exists(select 1 from private.land_properties where user_id=u and
        sqrt(power((property->>'x')::numeric-x,2)+power((property->>'y')::numeric-y,2))<250) then
     return jsonb_build_object('ok',false,'reason','invalid_position'); end if;
   id:=gen_random_uuid()::text;
   pet:=jsonb_build_object('id',id,'level',1,'x',x,'y',y,'status','building',
     'startedAt',ms,'readyAt',ms+60000,'plants','[]'::jsonb,'totalCollected',0,'serverManaged',true);
   insert into private.land_properties(user_id,land_id,property,level) values(u,id,pet,1);
   items:=private.land_add(items,'certificado',-1);
 end if;
 select * into l from private.land_properties where user_id=u and land_id=id for update;
 if not found then return jsonb_build_object('ok',false,'reason','not_owner'); end if;
 perform private.land_reconcile(u,id,stamp);
 select * into l from private.land_properties where user_id=u and land_id=id;
 select * into strict r from private.land_rules where level=l.level;
 if l.cycle_ends_at<=stamp and p_action not in ('status','collect') then
   return jsonb_build_object('ok',false,'reason','reconcile_required');
 end if;
 if p_action in ('assign','plan_team') then
   idx:=(p_payload->>'slot')::integer; a:=p_payload->>'activity'; k:=p_payload->>'uid';
   if idx is null or idx<0 or idx>=r.slots or a is null or a not in ('mining','training','cultivation','defense','rest')
     or (p_action='assign' and l.cycle_ends_at is not null)
     or (p_action='plan_team' and l.cycle_ends_at is null) then
     raise exception 'land_team_locked'; end if;
   if exists(select 1 from private.land_team_plans where user_id=u and land_id=id and slot=idx) then
     raise exception 'land_plan_occupied'; end if;
   if p_action='plan_team' and k is null then
     insert into private.land_team_plans values(u,id,idx,null,null,a,0,false,stamp);
   else
   select e into pet from jsonb_array_elements(coalesce(d#>'{idle,collection}','[]')) e where e->>'uid'=k;
   if pet is null or length(k)>100 then raise exception 'land_pokemon_unavailable'; end if;
   if pet->>'needFeeding'='true' or (pet ? 'fome' and private.land_int(pet->'fome',100)=0)
     or (pet ? 'hp' and private.land_int(pet->'hp',100000000)=0)
     or private.land_int(pet->'faintedAt',9999999999999)>0 then raise exception 'land_pokemon_needs_care'; end if;
   if exists(select 1 from jsonb_array_elements(coalesce(d->'team','[]')||coalesce(d->'restingBench','[]')) e where e->>'uid'=k) then
     raise exception 'land_pokemon_in_team'; end if;
   if private.land_int(pet->'azulRestUntil',9999999999999)>ms then raise exception 'land_pokemon_resting'; end if;
   if exists(select 1 from private.land_workers where user_id=u and pet_uid=k)
     or exists(select 1 from private.land_team_plans where user_id=u and pet_uid=k)
     or exists(select 1 from private.land_rescue where user_id=u and pet_uid=k) then raise exception 'land_pokemon_unavailable'; end if;
   select coalesce(jsonb_agg(e),'[]') into arr from jsonb_array_elements(d#>'{idle,collection}') e where e->>'uid'<>k;
   d:=jsonb_set(d,'{idle,collection}',arr);
   select * into care from private.land_pet_care where user_id=u and pet_uid=k;
   restored:=case when care.released_at is null then 0 else
     greatest(0,least(100,floor(extract(epoch from (stamp-care.released_at))/14400)*r.rest_gain))::integer end;
   if p_action='assign' then
     insert into private.land_workers(user_id,pet_uid,land_id,slot,pet,energy,activity,injured)
       values(u,k,id,idx,pet,least(100,coalesce(care.energy,100)+restored),a,
         coalesce(care.injured,false) and restored=0);
   else
     insert into private.land_team_plans values(u,id,idx,k,pet,a,
       least(100,coalesce(care.energy,100)+restored),coalesce(care.injured,false) and restored=0,stamp);
   end if;
   insert into private.land_pet_care values(u,k,least(100,coalesce(care.energy,100)+restored),
     coalesce(care.injured,false) and restored=0,null)
     on conflict(user_id,pet_uid) do update set energy=excluded.energy,injured=excluded.injured,released_at=null;
   end if;
 elsif p_action='cancel_team' then
   idx:=(p_payload->>'slot')::integer;
   select q.pet,q.queued_at,q.energy into pet,queued_stamp,restored from private.land_team_plans q where q.user_id=u and q.land_id=id and q.slot=idx;
   if not found then raise exception 'land_plan_missing'; end if;
   if pet is not null then
     insert into private.land_rescue values(u,pet->>'uid',id,private.land_return_pet(pet,restored,queued_stamp,stamp),stamp);
     update private.land_pet_care set released_at=stamp where user_id=u and pet_uid=pet->>'uid';
   end if;
   delete from private.land_team_plans where user_id=u and land_id=id and slot=idx;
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
 elsif p_action='plan' then
   plans:=p_payload->'assignments';
   if jsonb_typeof(plans) is distinct from 'array' or jsonb_array_length(plans)>6 then raise exception 'land_invalid_plan'; end if;
   for pet in select * from jsonb_array_elements(plans) loop
     a:=pet->>'activity';
     k:=pet->>'uid';
     if a is null or a not in ('mining','training','cultivation','defense','rest') then raise exception 'land_invalid_activity'; end if;
     update private.land_workers set next_activity=case when l.cycle_ends_at is null or a=activity then null else a end,
       activity=case when l.cycle_ends_at is null then a else activity end
       where user_id=u and land_id=id and pet_uid=k;
     if not found then raise exception 'land_pokemon_unavailable'; end if;
   end loop;
 elsif p_action='start' then
   if l.property->>'status'<>'ready' or not exists(select 1 from private.land_workers where user_id=u and land_id=id) then
     raise exception 'land_not_ready'; end if;
   update private.land_properties set enabled=true,
     production_buffs=coalesce(d#>'{idle,buffs}','{}') where user_id=u and land_id=id;
   if l.cycle_ends_at is null then perform private.land_start(u,id,stamp,d); end if;
 elsif p_action='stop' then
   -- Current cycle completes; no interruption/restart exploit.
   update private.land_properties set enabled=false where user_id=u and land_id=id;
 elsif p_action='capture' then
   if l.level<2 then raise exception 'land_station_locked'; end if;
   if jsonb_typeof(p_payload->'enabled') is distinct from 'boolean' or p_payload->>'minRarity' is null or p_payload->>'minRarity' not in ('common','uncommon','rare')
     or jsonb_typeof(p_payload->'targets') is distinct from 'array' or jsonb_array_length(p_payload->'targets')>30
     or jsonb_typeof(p_payload->'priority') is distinct from 'array' or jsonb_array_length(p_payload->'priority') not between 1 and 3 then
       raise exception 'land_invalid_capture'; end if;
   for b in select jsonb_array_elements_text(p_payload->'priority') loop
     if not b=any(r.allowed_balls) then raise exception 'land_ball_not_allowed'; end if;
   end loop;
   for b in select jsonb_array_elements_text(p_payload->'targets') loop
     if not exists(select 1 from private.land_visitors where species=b and min_land<=l.level) then raise exception 'land_species_not_allowed'; end if;
   end loop;
   update private.land_properties set capture_config=p_payload where user_id=u and land_id=id;
 elsif p_action in ('deposit','withdraw_balls') then
   b:=p_payload->>'ball'; n:=private.land_int(p_payload->'qty',1000);
   if n<1 or b is null or not b=any(r.allowed_balls) then raise exception 'land_ball_not_allowed'; end if;
   if p_action='deposit' then
     if private.land_int(items->b)<n then raise exception 'land_insufficient_balls'; end if;
     if private.land_sum(l.ball_stock)+n>r.ball_capacity then raise exception 'land_ball_capacity'; end if;
     items:=private.land_add(items,b,-n);
     l.ball_stock:=private.land_add(l.ball_stock,b,n);
   else
     if private.land_int(l.ball_stock->b)<n or private.land_int(items->b)+n>999999 then raise exception 'land_insufficient_balls'; end if;
     items:=private.land_add(items,b,n);
     l.ball_stock:=private.land_add(l.ball_stock,b,-n);
   end if;
   update private.land_properties set ball_stock=l.ball_stock where user_id=u and land_id=id;
 elsif p_action='collect' then
   stock:=private.land_int(d#>'{idle,bank,crystals}',1000000);
   n:=least(private.land_int(l.storage->'crystals'),1000000-stock);
   d:=jsonb_set(d,'{idle,bank,crystals}',to_jsonb(stock+n));
   l.storage:=private.land_add(l.storage,'crystals',-n);
   for k in select unnest(array['knowledge_fruit','cr_prisma']) loop
     n:=least(private.land_int(l.storage->k),999999-private.land_int(items->k));
     items:=private.land_add(items,k,n); l.storage:=private.land_add(l.storage,k,-n);
   end loop;
   -- Safe rescue: leave all overflow captures reserved, never truncate.
   arr:=coalesce(d#>'{idle,collection}','[]');
   for pet in select private.land_return_pet(c.pet,
     (case when c.pet ? 'energy' then private.land_int(c.pet->'energy',100) else 100 end)::integer,c.created_at,stamp)
     from private.land_rescue c where user_id=u and land_id=id order by created_at,pet_uid loop
     exit when jsonb_array_length(arr)>=500;
     arr:=arr||jsonb_build_array(pet);
     k:=pet->>'uid';
     delete from private.land_rescue where user_id=u and pet_uid=k;
     if not coalesce(d#>'{idle,caughtSpecies}','[]') ? (pet->>'species') then
       d:=jsonb_set(d,'{idle,caughtSpecies}',coalesce(d#>'{idle,caughtSpecies}','[]')||jsonb_build_array(pet->>'species'),true);
     end if;
   end loop;
   d:=jsonb_set(d,'{idle,collection}',arr);
   update private.land_properties set storage=l.storage where user_id=u and land_id=id;
 elsif p_action='fruit' then
   n:=private.land_int(p_payload->'qty',999);
   if n<1 or private.land_int(items->'knowledge_fruit')<n then raise exception 'land_insufficient_fruit'; end if;
   if p_payload->>'target'='trainer' then
     pet:=private.land_gain_xp(jsonb_build_object('level',d#>'{idle,trainerLevel}','xp',d#>'{idle,trainerXp}'),r.knowledge_trainer_xp*n,true);
     d:=jsonb_set(d,'{idle,trainerLevel}',pet->'level'); d:=jsonb_set(d,'{idle,trainerXp}',pet->'xp');
   else
     select e into pet from jsonb_array_elements(coalesce(d#>'{idle,collection}','[]')) e where e->>'uid'=p_payload->>'target';
     if pet is null then raise exception 'land_pokemon_unavailable'; end if;
     pet:=private.land_gain_xp(pet,r.knowledge_pet_xp*n);
     select jsonb_agg(case when e->>'uid'=pet->>'uid' then pet else e end order by ord) into arr
       from jsonb_array_elements(d#>'{idle,collection}') with ordinality t(e,ord);
     d:=jsonb_set(d,'{idle,collection}',arr);
   end if;
   items:=private.land_add(items,'knowledge_fruit',-n);
 elsif p_action='plant' then
   idx:=(p_payload->>'slot')::integer; k:=p_payload->>'kind';
   if idx is null or idx not between 0 and 2 or k is null or k not in ('laranja','morango','banana')
     or l.property->>'status'<>'ready' or exists(select 1 from jsonb_array_elements(l.property->'plants') e where (e->>'slot')::integer=idx) then
     raise exception 'land_invalid_plant'; end if;
   l.property:=jsonb_set(l.property,'{plants}',coalesce(l.property->'plants','[]')||
     jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'kind',k,'slot',idx,'plantedAt',ms)));
   update private.land_properties set property=l.property where user_id=u and land_id=id;
 elsif p_action in ('harvest_start','harvest') then
   select e into pet from jsonb_array_elements(l.property->'plants') e where e->>'id'=p_payload->>'plant';
   if pet is null or private.land_int(pet->'plantedAt',9999999999999)+1800000>ms then raise exception 'land_fruit_not_ready'; end if;
   k:=pet->>'kind';
   if private.land_int(items->k)+l.level>999999 then raise exception 'land_inventory_full'; end if;
   if p_action='harvest_start' then
     if private.land_int(pet->'collectingUntil',9999999999999)>ms then raise exception 'land_harvest_in_progress'; end if;
     pet:=pet||jsonb_build_object('collectingUntil',ms+2000);
   else
     if not pet ? 'collectingUntil' or private.land_int(pet->'collectingUntil',9999999999999)>ms then
       raise exception 'land_harvest_in_progress'; end if;
     items:=private.land_add(items,k,l.level);
     pet:=(pet-'collectingUntil')||jsonb_build_object('plantedAt',ms);
     l.property:=private.land_add(l.property,'totalCollected',1);
   end if;
   select jsonb_agg(case when e->>'id'=pet->>'id' then pet else e end order by ord)
     into arr from jsonb_array_elements(l.property->'plants') with ordinality t(e,ord);
   update private.land_properties set property=jsonb_set(l.property,'{plants}',arr) where user_id=u and land_id=id;
 elsif p_action='evolve' then
   if l.level>=3 or l.cycle_ends_at is not null or l.property->>'status'<>'ready' then
     raise exception 'land_team_locked'; end if;
   target:=l.level+1;
   materials:=case when target=2 then '{"lenha":15,"fibra":8}'::jsonb else '{"lenha":30,"pedra":12,"ferro":6,"fibra":10}'::jsonb end;
   -- Same caught-species requirements as lands.ts, read from the official save.
   if not coalesce(d#>'{idle,caughtSpecies}','[]') ? 'pinsir' then raise exception 'land_pinsir_required'; end if;
   select count(distinct e) into total from jsonb_array_elements_text(coalesce(d#>'{idle,caughtSpecies}','[]')) e
     where e in ('caterpie','metapod','butterfree','weedle','kakuna','beedrill','paras','parasect','venonat','venomoth','pinsir',
       'caterpie_shiny','metapod_shiny','butterfree_shiny','butterfree_shiny_plus','weedle_shiny','kakuna_shiny','pinsir_shiny',
       'paras_shiny','parasect_shiny','scizor');
   if total<(case when target=2 then 3 else 6 end) then raise exception 'land_bugs_required'; end if;
   for k,n in select key,(value#>>'{}')::integer from jsonb_each(materials) loop
     if private.land_int(items->k)<n then raise exception 'land_materials_required'; end if;
     items:=private.land_add(items,k,-n);
   end loop;
   update private.land_properties set level=target,property=jsonb_set(property,'{level}',to_jsonb(target)) where user_id=u and land_id=id;
 elsif p_action not in ('create','status') then raise exception 'land_unknown_action';
 end if;
 -- Successful action commit: single save-version bump and private receipt.
 -- Refresh bonuses only AFTER past cycles were reconciled. Current work is
 -- frozen at its start; newly observed bonuses apply to the next cycle.
 update private.land_properties set production_buffs=coalesce(d#>'{idle,buffs}','{}') where user_id=u and land_id=id;
 d:=jsonb_set(d,'{idle,items}',items);
 d:=jsonb_set(d,'{idle,landCheckpoint}',to_jsonb(gen_random_uuid()::text),true);
 d:=jsonb_set(d,'{savedAt}',to_jsonb(ms)); d:=jsonb_set(d,'{idle,savedAt}',to_jsonb(ms));
 insert into private.land_write_permits values(u,txid_current())
 on conflict(user_id) do update set transaction_id=excluded.transaction_id;
 update public.game_saves set data=d,save_version=s.save_version+1,updated_at=stamp where user_id=u
 returning data,save_version into d,v_version;
 delete from private.land_write_permits where user_id=u;
 insert into private.land_requests(user_id,request_id) values(u,p_request_id);
 select * into l from private.land_properties where user_id=u and land_id=id;
 select * into strict r from private.land_rules where level=l.level;
 select coalesce(jsonb_agg(to_jsonb(t) order by slot),'[]') into workers from
   (select wr.pet_uid,wr.slot,wr.pet,wr.energy,wr.activity,wr.next_activity,wr.work,wr.injured from private.land_workers wr where wr.user_id=u and wr.land_id=id) t;
 select coalesce(jsonb_agg(report order by cycle_number desc),'[]') into history from
   (select report,cycle_number from private.land_cycles where user_id=u and land_id=id order by cycle_number desc limit 30) t;
 select coalesce(jsonb_agg(c.pet order by c.created_at),'[]') into captures from private.land_rescue c where c.user_id=u and c.land_id=id;
 return jsonb_build_object('ok',true,'server_version',v_version,'saved_at',ms,'snapshot',d,
   'state',to_jsonb(l)-'user_id'||jsonb_build_object('rules',to_jsonb(r),'workers',workers,'history',history,
     'team_plan',(select coalesce(jsonb_agg(to_jsonb(q)-'user_id' order by slot),'[]') from private.land_team_plans q where user_id=u and land_id=id),
     'rescue',captures,'server_now',stamp,'has_more',coalesce(l.cycle_ends_at<=stamp,false),
     'visitors',(select coalesce(jsonb_agg(to_jsonb(v)),'[]') from private.land_visitors v where min_land<=l.level and biome=l.biome)));
end;
$$;

-- Private helpers have no API execution rights. The sole public entry point
-- authenticates and locks the owner's save before touching any property.
revoke all on function private.land_int(jsonb,bigint), private.land_sum(jsonb),
 private.land_add(jsonb,text,integer),private.land_gain_xp(jsonb,integer,boolean),
 private.land_capture_chance(text,text),private.land_start(uuid,text,timestamptz,jsonb),
 private.land_roll_traits(text),
 private.land_return_pet(jsonb,integer,timestamptz,timestamptz),
 private.land_reconcile(uuid,text,timestamptz),private.guard_land_production_save()
 from public,anon,authenticated;
revoke all on function public.land_production_action(text,text,bigint,uuid,jsonb) from public,anon;
grant execute on function public.land_production_action(text,text,bigint,uuid,jsonb) to authenticated;
