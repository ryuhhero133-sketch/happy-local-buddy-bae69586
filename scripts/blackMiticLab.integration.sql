-- Teste isolado: contas/itens temporários, nada persiste após ROLLBACK.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';
do $test$
declare
  u uuid := gen_random_uuid();
  other_user uuid := gen_random_uuid();
  request uuid;
  egg uuid;
  response jsonb;
  state jsonb;
  version bigint;
  sp text;
  total integer;
  expected_tickets integer := 0;
  expected_red integer := 200000;
begin
  insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data)
    values (u, u::text || '@example.invalid', jsonb_build_object('username','test_' || left(u::text,8)), '{}'),
      (other_user, other_user::text || '@example.invalid', jsonb_build_object('username','test_' || left(other_user::text,8)), '{}');
  perform set_config('request.jwt.claim.sub', u::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub',u,'role','authenticated')::text,true);
  state := '{"idle":{"trainerLevel":10,"trainerXp":0,"bank":{"gold":0,"crystals":0},"items":{"cr_red":200000,"ticket_black_mitic":999},"collection":[],"seenSpecies":[],"caughtSpecies":[],"totals":{"captured":0}},"team":[],"restingBench":[]}'::jsonb;
  insert into public.game_saves(user_id,data,save_version) values (u,state,1)
    on conflict(user_id) do update set data=excluded.data,save_version=1;
  execute 'set local role authenticated';
  response := public.black_mitic_lab_action('choose_egg',1,gen_random_uuid(),'charizard');
  if response->>'reason' is distinct from 'insufficient_tickets' then raise exception 'forged tickets: %',response; end if;
  foreach sp in array array['dragonite_shiny','venusaur'] loop
    response := public.black_mitic_lab_action('choose_egg',1,gen_random_uuid(),sp);
    if response->>'reason' is distinct from 'invalid_species' then raise exception 'retired species still purchasable: %',response; end if;
  end loop;
  execute 'reset role';
  foreach sp in array array['charizard','charizard_shiny','raichu','dragonite','lapras','gengar','blastoise'] loop
    select save_version into version from public.game_saves where user_id=u;
    request := gen_random_uuid();
    execute 'set local role authenticated';
    response := public.black_mitic_lab_action('buy_ticket',version,request);
    expected_tickets := expected_tickets + 2;
    expected_red := expected_red - 20000;
    if response->>'ok' is distinct from 'true' or (response->>'tickets')::int<>expected_tickets
      or (response->>'red_crystals')::int<>expected_red then raise exception 'two-ticket bundle: %',response; end if;
    version := (response->>'server_version')::bigint;
    response := public.black_mitic_lab_action('buy_ticket',version,request);
    if response->>'reason' is distinct from 'already_processed' then raise exception 'replay: %',response; end if;
    response := public.black_mitic_lab_action('choose_egg',version-1,gen_random_uuid(),sp);
    if response->>'reason' is distinct from 'stale' then raise exception 'stale: %',response; end if;
    response := public.black_mitic_lab_action('choose_egg',version,gen_random_uuid(),'mew');
    if response->>'reason' is distinct from 'invalid_species' then raise exception 'catalog: %',response; end if;
    response := public.black_mitic_lab_action('choose_egg',version,gen_random_uuid(),sp);
    expected_tickets := expected_tickets - 1;
    if response->>'ok' is distinct from 'true' or (response->>'tickets')::int<>expected_tickets then raise exception 'choose: %',response; end if;
    version := (response->>'server_version')::bigint;
    egg := (response #>> '{eggs,0,id}')::uuid;
    response := public.black_mitic_lab_action('activate_egg',version,gen_random_uuid(),null,egg);
    if response->>'ok' is distinct from 'true' or response #>> '{entry,species}' is distinct from sp
      or jsonb_array_length(response #> '{entry,traits}')<>7
      or response #>> '{entry,event}' not like 'black_mitic_plus:%:lab' then raise exception 'activate: %',response; end if;
    select count(distinct value) into total from jsonb_array_elements_text(response #> '{entry,traits}');
    if total<>7 then raise exception 'duplicate traits'; end if;
    version := (response->>'server_version')::bigint;
    response := public.black_mitic_lab_action('activate_egg',version,gen_random_uuid(),null,egg);
    if response->>'reason' is distinct from 'egg_unavailable' then raise exception 'duplicate hatch: %',response; end if;
    execute 'reset role';
  end loop;
  select data into state from public.game_saves where user_id=u;
  if (state #>> '{idle,items,cr_red}')::int<>60000
    or (state #>> '{idle,items,ticket_black_mitic}')::int<>7
    or jsonb_array_length(state #> '{idle,collection}')<>7 then raise exception 'final save mismatch'; end if;

  -- Deixa saldo para exatamente um pacote no cenário de coleção cheia.
  update public.game_saves set data=jsonb_set(data,'{idle,items,cr_red}','20000') where user_id=u;
  -- Coleção cheia preserva o ovo e não cobra de novo.
  execute 'set local role authenticated';
  response := public.black_mitic_lab_action('buy_ticket',version,gen_random_uuid());
  version := (response->>'server_version')::bigint;
  response := public.black_mitic_lab_action('choose_egg',version,gen_random_uuid(),'lapras');
  version := (response->>'server_version')::bigint;
  egg := (response #>> '{eggs,0,id}')::uuid;
  execute 'reset role';
  select jsonb_agg(jsonb_build_object('uid','full_'||i,'species','pikachu','level',1)) into state from generate_series(1,500) i;
  update public.game_saves set data=jsonb_set(data,'{idle,collection}',state) where user_id=u;
  execute 'set local role authenticated';
  response := public.black_mitic_lab_action('activate_egg',version,gen_random_uuid(),null,egg);
  if response->>'reason' is distinct from 'collection_full' then raise exception 'capacity: %',response; end if;
  response := public.black_mitic_lab_status();
  if jsonb_array_length(response->'eggs')<>1 then raise exception 'lost egg on full collection'; end if;
  response := public.black_mitic_lab_action('buy_ticket',version,gen_random_uuid());
  if response->>'reason' is distinct from 'insufficient_red_crystals' then raise exception 'overspend: %',response; end if;
  execute 'reset role';
  -- Não cobrar um pacote se os DOIS tickets não couberem.
  update public.game_saves set data=jsonb_set(data,'{idle,items,cr_red}','20000') where user_id=u;
  update private.black_mitic_lab_wallets set tickets=999998 where user_id=u;
  execute 'set local role authenticated';
  response := public.black_mitic_lab_action('buy_ticket',version,gen_random_uuid());
  if response->>'reason' is distinct from 'inventory_cap' then raise exception 'partial bundle: %',response; end if;
  execute 'reset role';
  if (select data #>> '{idle,items,cr_red}' from public.game_saves where user_id=u)<>'20000' then raise exception 'charged a refused bundle'; end if;
  update private.black_mitic_lab_wallets set tickets=999997 where user_id=u;
  execute 'set local role authenticated';
  response := public.black_mitic_lab_action('buy_ticket',version,gen_random_uuid());
  if response->>'ok' is distinct from 'true' or (response->>'tickets')::int<>999999
    or (response->>'red_crystals')::int<>0 then raise exception 'exact cap bundle: %',response; end if;
  version := (response->>'server_version')::bigint;

  execute 'reset role';
  -- Limite vitalício: 7 ativados + 1 pendente do teste + 22 = 30.
  insert into private.black_mitic_lab_eggs(user_id,species,traits)
    select u,'lapras','["alpha","eterno","dourado","esquivo","sabio","guardiao","colosso"]'::jsonb
    from generate_series(1,22);
  execute 'set local role authenticated';
  response := public.black_mitic_lab_action('choose_egg',version,gen_random_uuid(),'charizard');
  if response->>'reason' is distinct from 'black_mitic_limit'
    or (response->>'purchased')::int<>30 or (response->>'limit')::int<>30
    then raise exception 'lifetime limit: %',response; end if;
  execute 'reset role';
  if (select tickets from private.black_mitic_lab_wallets where user_id=u)<>999999 then
    raise exception 'limit check consumed ticket';
  end if;

  perform set_config('request.jwt.claim.sub',other_user::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',other_user,'role','authenticated')::text,true);
  response := public.black_mitic_lab_status();
  if response->>'tickets'<>'0' or jsonb_array_length(response->'eggs')<>0 then raise exception 'cross-account status'; end if;
  execute 'reset role';
  insert into public.game_saves(user_id,data,save_version) values(other_user,'{"idle":{},"team":[],"restingBench":[]}',1)
    on conflict(user_id) do update set data=excluded.data,save_version=1;
  execute 'set local role authenticated';
  response := public.black_mitic_lab_action('activate_egg',1,gen_random_uuid(),null,egg);
  if response->>'reason' is distinct from 'egg_unavailable' then raise exception 'cross-account egg: %',response; end if;
  execute 'reset role';
  -- Ovos já comprados de espécies retiradas continuam ativáveis.
  insert into private.black_mitic_lab_eggs(user_id,species,traits)
    values (other_user,'venusaur','["alpha","eterno","dourado","esquivo","sabio","guardiao","colosso"]'::jsonb)
    returning id into egg;
  execute 'set local role authenticated';
  response := public.black_mitic_lab_action('activate_egg',1,gen_random_uuid(),null,egg);
  if response->>'ok' is distinct from 'true' or response #>> '{entry,species}' is distinct from 'venusaur'
    or jsonb_array_length(response #> '{entry,traits}')<>7 then raise exception 'legacy retired egg: %',response; end if;
  execute 'reset role';
  if has_function_privilege('anon','public.black_mitic_lab_action(text,bigint,uuid,text,uuid)','EXECUTE')
    then raise exception 'anon can buy'; end if;
end;
$test$;
select 'BLACK MITIC: 20000 buys two tickets, seven species, 30 lifetime limit, retired eggs preserved, traits and ownership passed' as result;
rollback;
