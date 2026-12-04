begin;
do $test$
declare u uuid:=gen_random_uuid(); other_id uuid:=gen_random_uuid(); state jsonb; response jsonb;
  id text; req uuid; version bigint; crystal_count integer; count_before integer; cycle_count integer;
begin
 update private.land_rules set event_chance=0,special_chance=0;
 insert into auth.users values(u),(other_id);
 perform set_config('request.jwt.claim.sub',u::text,true);
 state:=jsonb_build_object('idle',jsonb_build_object('currentMap','land_revo','trainerLevel',1,'trainerXp',0,
 'items',jsonb_build_object('certificado',3,'pokeball',50,'greatball',30,'ultraball',10,
   'lenha',45,'fibra',18,'pedra',12,'ferro',6),
 'bank',jsonb_build_object('crystals',0,'gold',0),'buffs','{}'::jsonb,
 'caughtSpecies','["pinsir","caterpie","metapod","butterfree","weedle","kakuna"]'::jsonb,
 'collection',jsonb_build_array(
   jsonb_build_object('uid','miner','species','pikachu','level',1,'xp',0,'rarity','common','capturedAt',1),
   jsonb_build_object('uid','farmer','species','bulbasaur','level',1,'xp',0,'rarity','uncommon','capturedAt',1),
   jsonb_build_object('uid','trainer','species','pidgey','level',1,'xp',0,'rarity','common','capturedAt',1),
   jsonb_build_object('uid','guard','species','onix','level',1,'xp',0,'rarity','uncommon','capturedAt',1))),
 'team','[]'::jsonb,'restingBench','[]'::jsonb);
 insert into public.game_saves values(u,state,1,now());
 execute 'set local role authenticated';
 response:=public.land_production_action('', 'create',1,gen_random_uuid(),'{"x":500,"y":500}');
 execute 'reset role';
 if response->>'ok'<>'true' then raise exception 'create: %',response; end if;
 id:=response#>>'{state,land_id}';
 if (response#>>'{snapshot,idle,items,certificado}')::integer<>2 then raise exception 'certificate not consumed'; end if;
 -- Fixture ages construction, never a client-provided time.
 update private.land_properties set property=property||'{"status":"ready","readyAt":1}' where user_id=u;
 select save_version into version from public.game_saves where user_id=u;
 execute 'set local role authenticated';
 response:=public.land_production_action(id,'evolve',version,gen_random_uuid());
 execute 'reset role';
 if response#>>'{state,level}'<>'2' then raise exception 'evolve 2: %',response; end if;
 select save_version into version from public.game_saves where user_id=u;
 execute 'set local role authenticated';
 response:=public.land_production_action(id,'assign',version,gen_random_uuid(),'{"uid":"miner","slot":0,"activity":"mining"}');
 execute 'reset role';
 if response#>>'{state,workers,0,pet_uid}'<>'miner' then raise exception 'assign: %',response; end if;
 if exists(select 1 from public.game_saves s,jsonb_array_elements(s.data#>'{idle,collection}') p where s.user_id=u and p->>'uid'='miner') then raise exception 'escrow duplicate'; end if;
 -- Cannot restore escrow or forge land level / knowledge fruit by checkpoint.
 update public.game_saves set data=jsonb_set(jsonb_set(data,'{idle,collection}',state#>'{idle,collection}'),'{idle,items,knowledge_fruit}','999') where user_id=u;
 if exists(select 1 from public.game_saves s,jsonb_array_elements(s.data#>'{idle,collection}') p where s.user_id=u and p->>'uid'='miner') then raise exception 'checkpoint restored worker'; end if;
 if (select data#>>'{idle,items,knowledge_fruit}' from public.game_saves where user_id=u)<>'0' then raise exception 'fruit forged'; end if;
 select save_version into version from public.game_saves where user_id=u;
 execute 'set local role authenticated';
 response:=public.land_production_action(id,'assign',version,gen_random_uuid(),'{"uid":"farmer","slot":1,"activity":"cultivation"}');
 execute 'reset role';
 select save_version into version from public.game_saves where user_id=u;
 execute 'set local role authenticated';
 response:=public.land_production_action(id,'assign',version,gen_random_uuid(),'{"uid":"trainer","slot":2,"activity":"training"}');
 execute 'reset role';
 select save_version into version from public.game_saves where user_id=u;
 execute 'set local role authenticated';
 response:=public.land_production_action(id,'start',version,gen_random_uuid());
 execute 'reset role';
 if response#>>'{state,enabled}'<>'true' then raise exception 'start: %',response; end if;
 -- 3 offline cycles, timestamp reconciliation (no heartbeat).
 update private.land_properties set cycle_started_at=now()-interval '12 hours',cycle_ends_at=now()-interval '8 hours' where user_id=u;
 select save_version into version from public.game_saves where user_id=u;
 execute 'set local role authenticated';
 response:=public.land_production_action(id,'status',version,gen_random_uuid());
 execute 'reset role';
 if (response#>>'{state,cycle_number}')::integer<>3 or (response#>>'{state,storage,crystals}')::integer<>120
   or (response#>>'{state,storage,knowledge_fruit}')::integer<>6 then raise exception 'offline: %',response->'state'; end if;
 if not exists(select 1 from private.land_workers where user_id=u and pet_uid='trainer' and (pet->>'level')::integer>1) then raise exception 'XP not applied'; end if;
 -- Idempotent status, no rerolled events/visits.
 select count(*) into cycle_count from private.land_cycles where user_id=u;
 select save_version into version from public.game_saves where user_id=u;
 req:=gen_random_uuid();
 execute 'set local role authenticated';
 response:=public.land_production_action(id,'status',version,req);
 response:=public.land_production_action(id,'status',version,req);
 execute 'reset role';
 if response->>'reason'<>'already_applied' or cycle_count<>(select count(*) from private.land_cycles where user_id=u) then raise exception 'replay'; end if;
 select save_version into version from public.game_saves where user_id=u;
 req:=gen_random_uuid();
 execute 'set local role authenticated';
 response:=public.land_production_action(id,'collect',version,req);
 execute 'reset role';
 if response#>>'{snapshot,idle,bank,crystals}'<>'120' then raise exception 'collect: %',response; end if;
 select save_version into version from public.game_saves where user_id=u;
 execute 'set local role authenticated';
 response:=public.land_production_action(id,'collect',version,gen_random_uuid());
 execute 'reset role';
 if response#>>'{snapshot,idle,bank,crystals}'<>'120' then raise exception 'double collect'; end if;
 -- Fruit uses the official trainer and pet curves.
 select save_version into version from public.game_saves where user_id=u;
 execute 'set local role authenticated';
 response:=public.land_production_action(id,'fruit',version,gen_random_uuid(),'{"target":"trainer","qty":2}');
 execute 'reset role';
 if response#>>'{snapshot,idle,trainerXp}'<>'100' or response#>>'{snapshot,idle,items,knowledge_fruit}'<>'4' then raise exception 'fruit XP: %',response; end if;
 -- Deposits are debited exactly once, no negative stock.
 select save_version into version from public.game_saves where user_id=u;
 execute 'set local role authenticated';
 response:=public.land_production_action(id,'deposit',version,gen_random_uuid(),'{"ball":"pokeball","qty":10}');
 execute 'reset role';
 if response#>>'{snapshot,idle,items,pokeball}'<>'40' or response#>>'{state,ball_stock,pokeball}'<>'10' then raise exception 'deposit'; end if;
 -- Full storage pauses production and preserves every stored reward.
 update private.land_properties set storage='{"crystals":1000}' where user_id=u;
 perform private.land_start(u,id,now()-interval '8 hours',(select data from public.game_saves where user_id=u));
 select save_version into version from public.game_saves where user_id=u;
 execute 'set local role authenticated';
 response:=public.land_production_action(id,'status',version,gen_random_uuid());
 execute 'reset role';
 if response#>>'{state,storage,crystals}'<>'1000' then raise exception 'full warehouse'; end if;
 -- Exhausted worker rests, cannot mine; rest restores energy.
 update private.land_workers set energy=0,injured=false where user_id=u;
 perform private.land_start(u,id,now()-interval '4 hours',(select data from public.game_saves where user_id=u));
 update private.land_properties set enabled=false where user_id=u;
 select save_version into version from public.game_saves where user_id=u;
 execute 'set local role authenticated';
 response:=public.land_production_action(id,'status',version,gen_random_uuid());
 execute 'reset role';
 if (select min(energy) from private.land_workers where user_id=u)<>40 then raise exception 'zero energy not resting'; end if;
 -- Stale device cannot replay mutations.
 execute 'set local role authenticated';
 response:=public.land_production_action(id,'collect',1,gen_random_uuid());
 execute 'reset role';
 if response->>'reason'<>'stale' then raise exception 'stale device'; end if;
 perform set_config('request.jwt.claim.sub',other_id::text,true);
 insert into public.game_saves values(other_id,state,1,now());
 execute 'set local role authenticated';
 response:=public.land_production_action(id,'status',1,gen_random_uuid());
 execute 'reset role';
 if response->>'reason'<>'not_owner' then raise exception 'cross owner'; end if;
 if has_table_privilege('authenticated','private.land_properties','UPDATE') or
    has_function_privilege('anon','public.land_production_action(text,text,bigint,uuid,jsonb)','EXECUTE') then raise exception 'privileges'; end if;
end;
$test$;
select 'LAND: offline batch, XP, escrow, anti-forgery, idempotency, collection, fruit, deposit, full storage, rest, stale devices and ownership passed' result;
rollback;
