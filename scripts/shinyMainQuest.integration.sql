-- ONLY the isolated in-memory PGlite harness. Never run against a hosted project.
-- auth.users/game_saves here are synthetic stubs, not real accounts or copied saves.
begin;
set local statement_timeout='60s';
do $test$
<<shiny_fixture>>
declare
 u uuid:='16d47359-8fbb-4a81-9596-918b2d53b75b';
 other uuid:=gen_random_uuid();
 now_ms bigint:=floor(extract(epoch from clock_timestamp())*1000)::bigint;
 version bigint:=1; response jsonb; base jsonb; state jsonb; evidence jsonb;
 old_uid uuid:=gen_random_uuid(); fresh_uid uuid; def record; invalid jsonb;
 bonus integer; expected_cr integer:=100; item text; reward jsonb; before_qty integer;
 bad jsonb; count_master integer; sample_count integer:=20000; protected jsonb;
begin
 insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data)
 values(u,'fixture-only@example.invalid','{}','{}'),(other,'other-fixture@example.invalid','{}','{}');
 base:=jsonb_build_object(
   'idle',jsonb_build_object('trainerLevel',10,'currentMap','rota1',
     'items',jsonb_build_object('cr_red',100),'buffs','{}'::jsonb,
     'bank',jsonb_build_object('gold',123,'crystals',45),
     'saga',jsonb_build_object('stage',12,'count',7),
     'captureQuests',jsonb_build_object('completed',jsonb_build_array('bulbasaur'),'openedChests',jsonb_build_array('chest_5')),
     'collection',jsonb_build_array(jsonb_build_object('uid',old_uid,'species','pikachu_shiny',
       'captureMap','rota1','captureSource','gba_grass','capturedAt',now_ms))),
   'team','[]'::jsonb,'restingBench','[]'::jsonb,'savedAt',now_ms);
 protected:=jsonb_build_object('saga',base#>'{idle,saga}','captures',base#>'{idle,captureQuests}','bank',base#>'{idle,bank}');
 insert into public.game_saves(user_id,data) values(u,base),(other,base);
 perform set_config('request.jwt.claim.sub','',true);
 execute 'set local role authenticated';
 response:=public.shiny_main_quest_status();
 if response->>'reason' is distinct from 'unauthenticated' then raise exception 'unauthenticated: %',response; end if;
 execute 'reset role';
 perform set_config('request.jwt.claim.sub',other::text,true);
 execute 'set local role authenticated';
 response:=public.shiny_main_quest_status();
 if response->>'reason' is distinct from 'preview_only' then raise exception 'account gate: %',response; end if;
 response:=public.shiny_main_quest_action('complete','shiny_01',1);
 if response->>'reason' is distinct from 'preview_only' then raise exception 'action gate: %',response; end if;
 execute 'reset role';
 if exists(select 1 from private.shiny_main_quest_runs where user_id=other) then raise exception 'other account mutated'; end if;
 perform set_config('request.jwt.claim.sub',u::text,true);
 execute 'set local role authenticated';
 response:=public.shiny_main_quest_status();
 if response->>'ok' is distinct from 'true' or response#>>'{state,stage}'<>'0'
  or jsonb_typeof(response#>'{state,seals}') is distinct from 'object' then raise exception 'start: %',response; end if;
 response:=public.shiny_main_quest_action('complete','shiny_01',1);
 if response->>'reason' is distinct from 'capture_required' then raise exception 'old capture accepted: %',response; end if;
 response:=public.shiny_main_quest_action('complete','shiny_02',1);
 if response->>'reason' is distinct from 'quest_locked' then raise exception 'future step: %',response; end if;
 response:=public.shiny_main_quest_action('open_chest','shiny_01',1);
 if response->>'reason' is distinct from 'quest_incomplete' then raise exception 'locked chest: %',response; end if;
 response:=public.shiny_main_quest_action('cheat','shiny_01',1);
 if response->>'reason' is distinct from 'invalid_action' then raise exception 'invalid action: %',response; end if;
 execute 'reset role';
 -- Fresh metadata, but an old UID: baseline snapshot still excludes it.
 foreach invalid in array array[
   jsonb_build_object('uid',old_uid), jsonb_build_object('species','pikachu'),
   jsonb_build_object('captureMap','arena'),jsonb_build_object('captureSource','reward'),
   jsonb_build_object('event','egg'),jsonb_build_object('purchasedAt',1),
   jsonb_build_object('capturedAt',0),jsonb_build_object('capturedAt',now_ms+99999999),
   jsonb_build_object('uid','bought-pikachu'),jsonb_build_object('uid','not-a-uuid')
 ] loop
   evidence:=jsonb_build_object('uid',gen_random_uuid(),'species','pikachu_shiny','captureMap','rota1',
     'captureSource','gba_grass','capturedAt',floor(extract(epoch from clock_timestamp())*1000)::bigint)||invalid;
   update public.game_saves set data=jsonb_set(base,'{idle,collection}',jsonb_build_array(evidence)) where user_id=u;
   execute 'set local role authenticated';
   response:=public.shiny_main_quest_action('complete','shiny_01',1);
   if response->>'reason' is distinct from 'capture_required' then raise exception 'invalid evidence %: %',invalid,response; end if;
   execute 'reset role';
 end loop;
 -- Captura válida sem selo precisa falhar antes de qualquer prêmio.
 fresh_uid:=gen_random_uuid();
 evidence:=jsonb_build_object('uid',fresh_uid,'species','pikachu_shiny','captureMap','rota1',
   'captureSource','gba_grass','capturedAt',floor(extract(epoch from clock_timestamp())*1000)::bigint);
 state:=jsonb_set(base,'{idle,collection}',jsonb_build_array(evidence));
 state:=jsonb_set(state,'{idle,mainQuestSeals}','{}'::jsonb);
 update public.game_saves set data=state where user_id=u;
 execute 'set local role authenticated';
 response:=public.shiny_main_quest_action('complete','shiny_01',1);
 if response->>'reason' is distinct from 'seal_required' or response->>'map' is distinct from 'rota1' then
   raise exception 'seal gate: %',response;
 end if;
 execute 'reset role';
 for def in select * from private.shiny_main_quest_defs order by ordinal loop
   select data into state from public.game_saves where user_id=u;
   fresh_uid:=gen_random_uuid();
   evidence:=jsonb_build_object('uid',fresh_uid,'species',def.species,'captureMap',def.map_id,
     'captureSource','gba_grass','capturedAt',floor(extract(epoch from clock_timestamp())*1000)::bigint);
   -- Exercise collection, team and bench evidence. The current map may differ.
   state:=jsonb_set(state,'{idle,collection}','[]');
   state:=jsonb_set(state,'{team}','[]'); state:=jsonb_set(state,'{restingBench}','[]');
   state:=jsonb_set(state,case def.ordinal%3 when 0 then array['idle','collection']
     when 1 then array['team'] else array['restingBench'] end,jsonb_build_array(evidence));
   bonus:=case when def.ordinal%3=0 then 25 else 200 end;
   state:=jsonb_set(state,'{idle,buffs}',jsonb_build_object(
     'goldMult',case when def.ordinal%2=0 then 0.2 else 0.4 end,
     'goldMultUntil',case when bonus=25 then now_ms-1 else now_ms+7200000 end));
    state:=jsonb_set(state,'{idle,mainQuestSeals}',jsonb_build_object(def.map_id,1),true);
   update public.game_saves set data=state where user_id=u;
   execute 'set local role authenticated';
   response:=public.shiny_main_quest_action('complete',def.id,version-1);
   if response->>'reason' is distinct from 'stale' then raise exception 'stale: %',response; end if;
   response:=public.shiny_main_quest_action('complete',def.id,version);
   if response->>'ok' is distinct from 'true' or (response->>'bonus')::integer<>bonus
     or (response#>>'{state,stage}')::int<>def.ordinal+1
     or ((response->>'seal_used') is not null and response->>'seal_used'<>def.map_id)
     or (response->>'seal_balance') is null then raise exception 'complete %: %',def.id,response; end if;
   version:=version+1; expected_cr:=expected_cr+bonus;
   if (response->>'server_version')::bigint<>version or (response#>>'{items,cr_red}')::integer<>expected_cr
     then raise exception 'version/currency: %',response; end if;
   response:=public.shiny_main_quest_action('complete',def.id,version);
   if response->>'reason' is distinct from 'already_completed' then raise exception 'completion replay: %',response; end if;
   execute 'reset role';
   -- Force deterministic receipt categories only in this isolated fixture.
   item:=(array['masterball','ultraball','orb_xp_minor','orb_xp_major','book_atk','book_atk_purple',
     'carta_montaria_30','stone_grass','stone_fire','stone_water','stone_electric','stone_dark','stone_dragon',
     null,null,null,null,'ultraball','masterball','orb_xp_major'])[def.ordinal+1];
   reward:=jsonb_build_object('chestKind',def.chest_kind,'itemId',item,
     'qty',case when item='ultraball' then 20 else 1 end,'label','fixture prize',
     'species',case when item is null then (array['bulbasaur','charmander','squirtle','eevee'])[def.ordinal-12] else null end);
   update private.shiny_main_quest_rewards set reward=shiny_fixture.reward
     where user_id=u and quest_id=def.id;
   if item is not null then
     select coalesce((data#>>array['idle','items',item])::integer,0) into before_qty from public.game_saves where user_id=u;
   end if;
   execute 'set local role authenticated';
   response:=public.shiny_main_quest_action('open_chest',def.id,version);
   if response->>'ok' is distinct from 'true' or response#>>array['state','completed',def.id,'opened']<>'true'
     then raise exception 'open %: %',def.id,response; end if;
   version:=version+1;
   if item is not null then
     if (response#>>array['items',item])::integer<>before_qty+(reward->>'qty')::integer then raise exception 'item mismatch: %',response; end if;
   else
     if response#>>'{entry,level}'<>'1' or response#>>'{entry,rarity}'<>'uncommon'
       or response#>'{entry,traits}'<>'[]'::jsonb or response#>>'{entry,species}'<>reward->>'species'
       or response#>>'{entry,captureSource}'<>'reward' then raise exception 'Pokemon prize: %',response; end if;
   end if;
   response:=public.shiny_main_quest_action('open_chest',def.id,version);
   if response->>'reason' is distinct from 'already_opened' then raise exception 'chest replay: %',response; end if;
   execute 'reset role';
 end loop;
 select data into state from public.game_saves where user_id=u;
 if jsonb_build_object('saga',state#>'{idle,saga}','captures',state#>'{idle,captureQuests}','bank',state#>'{idle,bank}')<>protected
   then raise exception 'original systems changed'; end if;
 if (state#>>'{idle,items,cr_red}')::integer<>expected_cr then raise exception 'crystal balance'; end if;
 -- Retry with a full inventory cannot reroll or lose the reserved reward.
 update private.shiny_main_quest_rewards set opened_at=null,reward=null where user_id=u and quest_id='shiny_20';
 for item in select unnest(array['masterball','ultraball','orb_xp_major','book_atk_purple','carta_montaria_30',
   'stone_grass','stone_fire','stone_water','stone_electric','stone_dark','stone_dragon']) loop
   state:=jsonb_set(state,array['idle','items',item],'999999',true);
 end loop;
 state:=jsonb_set(state,'{idle,collection}',(select jsonb_agg(jsonb_build_object('uid',gen_random_uuid(),'species','pidgey')) from generate_series(1,500)));
 update public.game_saves set data=state where user_id=u;
 execute 'set local role authenticated';
 response:=public.shiny_main_quest_action('open_chest','shiny_20',version);
 if response->>'reason' not in ('inventory_cap','collection_full') then raise exception 'cap: %',response; end if;
 execute 'reset role';
 select q.reward into reward from private.shiny_main_quest_rewards q where user_id=u and quest_id='shiny_20';
 if reward is null then raise exception 'roll not reserved'; end if;
 execute 'set local role authenticated';
 response:=public.shiny_main_quest_action('open_chest','shiny_20',version);
 if response->>'reason' not in ('inventory_cap','collection_full') then raise exception 'cap retry: %',response; end if;
 execute 'reset role';
 if (select q.reward from private.shiny_main_quest_rewards q where user_id=u and quest_id='shiny_20')<>reward then raise exception 'rerolled on retry'; end if;
 state:=jsonb_set(state,'{idle,collection}','[]');
 item:=reward->>'itemId';
 if item is not null then state:=jsonb_set(state,array['idle','items',item],'0'); end if;
 update public.game_saves set data=state where user_id=u;
 execute 'set local role authenticated';
 response:=public.shiny_main_quest_action('open_chest','shiny_20',version);
 if response->>'ok' is distinct from 'true' or response->'receipt'<>reward then raise exception 'reserved retry: %',response; end if;
 execute 'reset role';
 -- No direct reads/writes, internal helper access, or anonymous reward endpoint.
 if has_table_privilege('authenticated','private.shiny_main_quest_runs','select')
   or has_table_privilege('authenticated','private.shiny_main_quest_rewards','insert')
   or has_function_privilege('authenticated','private.shiny_main_roll_chest(text)','execute')
   or has_function_privilege('anon','public.shiny_main_quest_action(text,text,bigint)','execute')
   then raise exception 'privilege leak'; end if;
 -- Stable seeded sampling, broad tolerance, tests the SQL RNG not the UI table.
 perform setseed(0.42);
 foreach item in array array['green','epic'] loop
   select count(*) filter(where roll->>'itemId'='masterball') into count_master
     from (select private.shiny_main_roll_chest(item) as roll from generate_series(1,sample_count)) x;
   if count_master not between sample_count*0.025 and sample_count*0.035 then
     raise exception 'Master Ball odds %: %/%',item,count_master,sample_count;
   end if;
 end loop;
end;
$test$;
select 'SHINY: 20 stages, GBA evidence, VIP 25/200, item/Pokemon delivery, atomic versions, replay, reserved RNG, caps and isolation passed' as result;
rollback;
