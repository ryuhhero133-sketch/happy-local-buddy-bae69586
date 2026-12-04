begin;
-- Test convenience only: every call still executes as the authenticated role.
create function pg_temp.land_call(id text,act text,payload jsonb default '{}',expected bigint default null)
returns jsonb language plpgsql as $$
declare v bigint; response jsonb;
begin
 select save_version into v from public.game_saves where user_id=current_setting('request.jwt.claim.sub')::uuid;
 response:=public.land_production_action(id,act,coalesce(expected,v),gen_random_uuid(),payload);
 if response->>'ok'<>'true' and expected is null then raise exception 'action %: %',act,response; end if;
 return response;
end;
$$;
do $test$
declare u uuid:=gen_random_uuid(); response jsonb; id text; second_id text; old_snapshot jsonb; old_version bigint;
 state jsonb; req uuid; before_count integer; after_count integer; n integer; deposited integer; spent integer;
 bad boolean; report jsonb; plan jsonb;
begin
 perform set_config('request.jwt.claim.sub',u::text,true);
 perform setseed(0.31415);
 update private.land_rules set event_chance=0,special_chance=0;
 insert into auth.users values(u);
 state:=jsonb_build_object('idle',jsonb_build_object('currentMap','land_revo','trainerLevel',1,'trainerXp',0,
   'items','{"certificado":3,"pokeball":100,"lenha":45,"fibra":18,"pedra":12,"ferro":6}'::jsonb,
   'bank','{"crystals":0,"gold":0}'::jsonb,'buffs','{}'::jsonb,
   'caughtSpecies','["pinsir","caterpie","metapod","butterfree","weedle","kakuna"]'::jsonb,
   'collection','[
    {"uid":"a","species":"pikachu","level":1,"xp":0,"rarity":"common","traits":[]},
    {"uid":"b","species":"bulbasaur","level":1,"xp":0,"rarity":"uncommon","traits":[]},
    {"uid":"c","species":"pidgey","level":1,"xp":0,"rarity":"common","traits":[]}
   ]'::jsonb),'team','[]'::jsonb,'restingBench','[]'::jsonb);
 insert into public.game_saves values(u,state,1,now());
 execute 'set local role authenticated';
 response:=pg_temp.land_call('','create','{"x":500,"y":500}');
 execute 'reset role';
 id:=response#>>'{state,land_id}';
 -- Checkpoint cannot introduce a second property or alter its level.
 update public.game_saves set data=jsonb_set(data,'{idle,lands}','[{"id":"forged","level":3}]') where user_id=u;
 if (select data#>>'{idle,lands,0,id}' from public.game_saves where user_id=u)<>id then raise exception 'forged property accepted'; end if;
 update private.land_properties set property=property||'{"status":"ready","readyAt":1}' where user_id=u;
 execute 'set local role authenticated';
 perform pg_temp.land_call(id,'evolve'); perform pg_temp.land_call(id,'evolve');
 perform pg_temp.land_call(id,'assign','{"uid":"a","slot":0,"activity":"mining"}');
 response:=pg_temp.land_call('','create','{"x":1000,"y":500}');
 execute 'reset role';
 second_id:=response#>>'{state,land_id}';
 -- UID escrow spans properties (not just local UI).
 bad:=false;
 begin
   execute 'set local role authenticated';
   perform pg_temp.land_call(second_id,'assign','{"uid":"a","slot":0,"activity":"training"}');
 exception when others then bad:=true; end;
 execute 'reset role';
 if not bad then raise exception 'same worker assigned twice'; end if;
 execute 'set local role authenticated';
 perform pg_temp.land_call(id,'start');
 perform pg_temp.land_call(id,'plan_team','{"uid":"b","slot":0,"activity":"training"}');
 response:=pg_temp.land_call(id,'status');
 execute 'reset role';
 if response#>>'{state,workers,0,pet_uid}'<>'a' or response#>>'{state,team_plan,0,pet_uid}'<>'b' then raise exception 'team swapped early'; end if;
 if exists(select 1 from public.game_saves s,jsonb_array_elements(s.data#>'{idle,collection}') e where user_id=u and e->>'uid'='b') then raise exception 'planned pet not reserved'; end if;
 update private.land_properties set cycle_started_at=now()-interval '4 hours',cycle_ends_at=now() where user_id=u and land_id=id;
 execute 'set local role authenticated';
 response:=pg_temp.land_call(id,'status');
 execute 'reset role';
 if response#>>'{state,workers,0,pet_uid}'<>'b' or jsonb_array_length(response#>'{state,team_plan}')<>0
   or response#>>'{state,storage,crystals}'<>'60' then raise exception 'scheduled swap boundary'; end if;
 if not exists(select 1 from private.land_rescue where user_id=u and pet_uid='a') then raise exception 'departing worker lost'; end if;
 execute 'set local role authenticated';
 perform pg_temp.land_call(id,'plan_team','{"uid":"c","slot":1,"activity":"defense"}');
 perform pg_temp.land_call(id,'cancel_team','{"slot":1}');
 perform pg_temp.land_call(id,'collect');
 execute 'reset role';
 -- Persisted energy cannot be reset by collecting and editing legacy energy.
 update public.game_saves set data=jsonb_set(data,'{idle,collection}',
   (select jsonb_agg(e||'{"energy":100}') from jsonb_array_elements(data#>'{idle,collection}') e)) where user_id=u;
 execute 'set local role authenticated';
 perform pg_temp.land_call(id,'stop');
 execute 'reset role';
 update private.land_properties set cycle_started_at=now()-interval '4 hours',cycle_ends_at=now() where user_id=u and land_id=id;
 execute 'set local role authenticated';
 perform pg_temp.land_call(id,'status');
 response:=pg_temp.land_call(id,'assign','{"uid":"a","slot":1,"activity":"mining"}');
 execute 'reset role';
 if not exists(select 1 from private.land_workers where user_id=u and pet_uid='a' and energy=80) then raise exception 'energy reset exploit'; end if;
 -- Near-full storage reserves complete yields BEFORE charging energy.
 update private.land_properties set storage='{"crystals":1499}' where user_id=u and land_id=id;
 execute 'set local role authenticated';
 response:=pg_temp.land_call(id,'start');
 execute 'reset role';
 if not exists(select 1 from private.land_workers where user_id=u and pet_uid='a' and work->>'restReason'='storage' and energy=80) then raise exception 'reservation/energy at full'; end if;
 update private.land_properties set cycle_started_at=now()-interval '4 hours',cycle_ends_at=now(),enabled=false where user_id=u and land_id=id;
 execute 'set local role authenticated';
 response:=pg_temp.land_call(id,'status');
 execute 'reset role';
 if response#>>'{state,storage,crystals}'<>'1499' then raise exception 'storage overflow destroyed production'; end if;
 -- A stale snapshot cannot be rebased by giving it a future savedAt.
 select data,save_version into old_snapshot,old_version from public.game_saves where user_id=u;
 execute 'set local role authenticated';
 perform pg_temp.land_call(id,'collect');
 execute 'reset role';
 bad:=false;
 begin
   update public.game_saves set data=old_snapshot||'{"savedAt":9999999999999}'::jsonb where user_id=u;
 exception when serialization_failure then bad:=true; end;
 if not bad then raise exception 'stale checkpoint replayed after transaction'; end if;
 -- Two device requests with the same expected version: exactly one commits.
 select save_version into old_version from public.game_saves where user_id=u;
 execute 'set local role authenticated';
 response:=pg_temp.land_call(id,'status','{}',old_version);
 if response->>'ok'<>'true' then raise exception 'first device rejected'; end if;
 response:=pg_temp.land_call(id,'collect','{}',old_version);
 execute 'reset role';
 if response->>'reason'<>'stale' then raise exception 'second device reused version'; end if;
 -- No balls means no debit, no attempts, no mythical global rarity roll.
 delete from private.land_visitors where species<>'caterpie'; -- local fixture only
 execute 'set local role authenticated';
 perform pg_temp.land_call(id,'capture','{"enabled":true,"minRarity":"common","targets":[],"priority":["pokeball"]}');
 perform pg_temp.land_call(id,'start');
 execute 'reset role';
 update private.land_properties set cycle_started_at=now()-interval '4 hours',cycle_ends_at=now(),enabled=false where user_id=u and land_id=id;
 execute 'set local role authenticated';
 response:=pg_temp.land_call(id,'status');
 execute 'reset role';
 for report in select * from jsonb_array_elements(response#>'{state,history,0,visitors}') loop
   if report->>'outcome'<>'no_balls' or report->'ball'<>'null'::jsonb then raise exception 'attempt without balls'; end if;
 end loop;
 bad:=false;
 begin
   execute 'set local role authenticated';
   perform pg_temp.land_call(id,'capture','{"enabled":true,"minRarity":"common","targets":["mew"],"priority":["pokeball"]}');
 exception when others then bad:=true; end;
 execute 'reset role';
 if not bad then raise exception 'restricted visitor authorized'; end if;
 if private.land_capture_chance('pokeball','common')<>0.03024
   or private.land_capture_chance('ultraball','rare')<>0.14553
   or private.land_capture_chance('masterball','common')<>0 then raise exception 'official capture parity'; end if;
 -- Seeded real RNG, official chance. Ball count = attempts, regardless of result.
 execute 'set local role authenticated';
 perform pg_temp.land_call(id,'deposit','{"ball":"pokeball","qty":100}');
 perform pg_temp.land_call(id,'start');
 execute 'reset role';
 update private.land_properties set cycle_started_at=now()-interval '140 hours',cycle_ends_at=now()-interval '136 hours' where user_id=u and land_id=id;
 execute 'set local role authenticated';
 response:=pg_temp.land_call(id,'status');
 execute 'reset role';
 if (select count(*) from private.land_rescue where user_id=u and land_id=id and pet->>'captureSource'='land')<1 then raise exception 'seeded capture fixture did not capture'; end if;
 if (response#>>'{state,ball_stock,pokeball}')::integer<>0 then raise exception 'balls not consumed exactly'; end if;
 if exists(select 1 from private.land_rescue where user_id=u and pet->>'rarity' not in ('common','uncommon','rare')) then raise exception 'restricted capture'; end if;
 -- Full collection/currency/item caps preserve rewards and captured individuals.
 update public.game_saves set data=jsonb_set(jsonb_set(jsonb_set(data,'{idle,bank,crystals}','1000000'),
   '{idle,items,knowledge_fruit}','999999'),'{idle,collection}',
   (select jsonb_agg(jsonb_build_object('uid','full-'||g,'species','rattata','level',1,'rarity','common')) from generate_series(1,500) g)) where user_id=u;
 -- Knowledge fruit is protected even from fixtures: use a private permit to seed.
 insert into private.land_write_permits values(u,txid_current());
 update public.game_saves set data=jsonb_set(data,'{idle,items,knowledge_fruit}','999999') where user_id=u;
 delete from private.land_write_permits where user_id=u;
 update private.land_properties set storage='{"crystals":10,"knowledge_fruit":5}' where user_id=u and land_id=id;
 select count(*) into before_count from private.land_rescue where user_id=u and land_id=id;
 execute 'set local role authenticated';
 response:=pg_temp.land_call(id,'collect');
 execute 'reset role';
 if response#>>'{state,storage,crystals}'<>'10' or response#>>'{state,storage,knowledge_fruit}'<>'5'
   or (select count(*) from private.land_rescue where user_id=u and land_id=id)<>before_count then raise exception 'capacity overflow lost rewards'; end if;
 -- Server-clock legacy crop: start waits 2s, interrupted collection remains safe.
 execute 'set local role authenticated';
 response:=pg_temp.land_call(id,'plant','{"slot":0,"kind":"laranja"}');
 execute 'reset role';
 update private.land_properties set property=jsonb_set(property,'{plants,0,plantedAt}','1') where user_id=u and land_id=id;
 select property#>>'{plants,0,id}' into second_id from private.land_properties where user_id=u and land_id=id;
 execute 'set local role authenticated';
 perform pg_temp.land_call(id,'harvest_start',jsonb_build_object('plant',second_id));
 execute 'reset role';
 bad:=false;
 begin
   execute 'set local role authenticated';
   perform pg_temp.land_call(id,'harvest',jsonb_build_object('plant',second_id));
 exception when others then bad:=true; end;
 execute 'reset role';
 if not bad then raise exception 'harvest ignored 2 second timer'; end if;
 update private.land_properties set property=jsonb_set(property,'{plants,0,collectingUntil}','1') where user_id=u and land_id=id;
 execute 'set local role authenticated';
 response:=pg_temp.land_call(id,'harvest',jsonb_build_object('plant',second_id));
 execute 'reset role';
 if response#>>'{snapshot,idle,items,laranja}'<>'3' then raise exception 'legacy crop yield changed'; end if;
 -- Automatic defense and bounded injury, with deterministic event fixture.
 update private.land_rules set event_chance=1;
 update private.land_workers set activity='defense',energy=100,injured=false where user_id=u and land_id=id;
 update private.land_properties set storage='{}',enabled=false where user_id=u and land_id=id;
 perform private.land_start(u,id,now()-interval '4 hours',(select data from public.game_saves where user_id=u));
 execute 'set local role authenticated';
 response:=pg_temp.land_call(id,'status');
 execute 'reset role';
 if response#>>'{state,history,0,events,0,kind}'<>'defended' then raise exception 'defense not automatic'; end if;
 update private.land_workers set activity='mining',energy=100 where user_id=u and land_id=id;
 perform private.land_start(u,id,now()-interval '4 hours',(select data from public.game_saves where user_id=u));
 execute 'set local role authenticated';
 response:=pg_temp.land_call(id,'status');
 execute 'reset role';
 if not exists(select 1 from private.land_workers where user_id=u and land_id=id and injured) then raise exception 'negative event not applied'; end if;
 if (response#>>'{state,integrity}')::integer<90 or (response#>>'{state,storage,crystals}')::integer<>120 then raise exception 'event destroyed stored rewards'; end if;
 -- Seven-day batches do not silently discard older elapsed cycles.
 update private.land_rules set event_chance=0;
 update private.land_properties set enabled=true where user_id=u and land_id=id;
 perform private.land_start(u,id,now()-interval '200 hours',(select data from public.game_saves where user_id=u));
 select cycle_number into before_count from private.land_properties where user_id=u and land_id=id;
 execute 'set local role authenticated';
 response:=pg_temp.land_call(id,'status');
 execute 'reset role';
 if response#>>'{state,has_more}'<>'true' or (response#>>'{state,cycle_number}')::integer-before_count<>42 then raise exception 'batch bound/backlog'; end if;
 execute 'set local role authenticated';
 response:=pg_temp.land_call(id,'status');
 execute 'reset role';
 if response#>>'{state,has_more}'<>'false' or (response#>>'{state,cycle_number}')::integer-before_count<>50 then raise exception 'backlog discarded'; end if;
 if has_function_privilege('authenticated','private.land_roll_traits(text)','EXECUTE') or
    has_table_privilege('authenticated','private.land_team_plans','SELECT') then raise exception 'private helpers exposed'; end if;
 -- Exact official XP curves and existing timed/trait bonuses.
 response:=private.land_gain_xp('{"level":1,"xp":0}',400);
 if response->>'level'<>'4' or response->>'xp'<>'116' then raise exception 'Pokemon curve diverged'; end if;
 response:=private.land_gain_xp('{"level":1,"xp":0}',240,true);
 if response->>'level'<>'2' or response->>'xp'<>'10' then raise exception 'trainer curve diverged'; end if;
 update private.land_workers set activity='training',energy=100,injured=false,
   pet=jsonb_set(pet,'{traits}','["sabio"]') where user_id=u and land_id=id;
 update private.land_properties set production_buffs=jsonb_build_object('expMult',0.20,
   'expMultUntil',floor(extract(epoch from (now()-interval '3 hours'))*1000)) where user_id=u and land_id=id;
 perform private.land_start(u,id,now()-interval '4 hours',(select data from public.game_saves where user_id=u));
 if exists(select 1 from private.land_workers where user_id=u and land_id=id and work->>'xp'<>'1386') then raise exception 'time-weighted XP/trait bonus'; end if;
 -- Escrow pauses care timers, never mints hunger or loyalty.
 response:=private.land_return_pet(jsonb_build_object('fome',50,'lealdade',60,
   'lastFedAt',floor(extract(epoch from (now()-interval '6 hours'))*1000)),80,now()-interval '4 hours',now());
 if response->>'fome'<>'50' or response->>'lealdade'<>'60' or
   (response->>'lastFedAt')::bigint<>floor(extract(epoch from (now()-interval '2 hours'))*1000) then raise exception 'care timers not paused safely'; end if;
 -- Biome and attractiveness are actual server gates, not decorative numbers.
 update private.land_rules set attractiveness=0;
 perform private.land_start(u,id,now()-interval '4 hours',(select data from public.game_saves where user_id=u));
 update private.land_properties set enabled=false where user_id=u and land_id=id;
 execute 'set local role authenticated';
 response:=pg_temp.land_call(id,'status');
 execute 'reset role';
 if jsonb_array_length(response#>'{state,history,0,visitors}')<>0 then raise exception 'attractiveness ignored'; end if;
end;
$test$;
select 'LAND safety: scheduled team escrow, persistent energy/care, official XP/bonuses/capture, visitor gates, no balls/restricted species, overflow rescue, crop timers, events, checkpoint replay, device versions and 50-cycle backlog passed' result;
rollback;
