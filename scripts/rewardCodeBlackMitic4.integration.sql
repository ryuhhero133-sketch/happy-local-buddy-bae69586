-- Teste isolado do código BLACKMITIC4; nada persiste após ROLLBACK.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';
do $test$
declare
  u uuid := gen_random_uuid();
  capped uuid := gen_random_uuid();
  full_wallet uuid := gen_random_uuid();
  response jsonb;
  wallet integer;
begin
  insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data)
    values
      (u, u::text || '@example.invalid', jsonb_build_object('username','bmt4_' || left(u::text,8)), '{}'),
      (capped, capped::text || '@example.invalid', jsonb_build_object('username','bmt4c_' || left(capped::text,8)), '{}'),
      (full_wallet, full_wallet::text || '@example.invalid', jsonb_build_object('username','bmt4w_' || left(full_wallet::text,8)), '{}');

  insert into public.game_saves(user_id,data,save_version)
    values (u,'{"idle":{"items":{}},"team":[],"restingBench":[]}',1),
      (capped,'{"idle":{"items":{}},"team":[],"restingBench":[]}',1),
      (full_wallet,'{"idle":{"items":{}},"team":[],"restingBench":[]}',1)
    on conflict(user_id) do update set data=excluded.data,save_version=1;

  insert into private.black_mitic_lab_eggs(user_id,species,traits)
    select capped,'lapras','["alpha","eterno","dourado","esquivo","sabio","guardiao","colosso"]'::jsonb
    from generate_series(1,30);
  insert into private.black_mitic_lab_wallets(user_id,tickets) values(full_wallet,999997);

  perform set_config('request.jwt.claim.sub',u::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  response := public.redeem_black_mitic_4_tickets();
  if response->>'ok' is distinct from 'true'
    or (response->>'tickets')::int<>4
    or (response->>'reward')::int<>4
    or (response->>'purchased')::int<>0
    or (response->>'limit')::int<>30
    or (response->>'server_version')::bigint<>2
    or (response #>> '{snapshot,idle,items,ticket_black_mitic}')::int<>4
    or (response #>> '{snapshot,idle,redeemedCodes,BLACKMITIC4}')<>'true' then
    raise exception 'first redeem: %',response;
  end if;
  response := public.redeem_black_mitic_4_tickets();
  if response->>'reason' is distinct from 'already_used' then raise exception 'replay: %',response; end if;
  execute 'reset role';
  select tickets into wallet from private.black_mitic_lab_wallets where user_id=u;
  if wallet<>4 then raise exception 'wallet after replay=%',wallet; end if;

  perform set_config('request.jwt.claim.sub',capped::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',capped,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  response := public.redeem_black_mitic_4_tickets();
  if response->>'reason' is distinct from 'black_mitic_limit' then raise exception 'limit: %',response; end if;
  execute 'reset role';
  select coalesce((select tickets from private.black_mitic_lab_wallets where user_id=capped),0) into wallet;
  if wallet<>0 then raise exception 'limit granted tickets=%',wallet; end if;

  perform set_config('request.jwt.claim.sub',full_wallet::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',full_wallet,'role','authenticated')::text,true);
  execute 'set local role authenticated';
  response := public.redeem_black_mitic_4_tickets();
  if response->>'reason' is distinct from 'inventory_cap' then raise exception 'cap: %',response; end if;
  execute 'reset role';
  select tickets into wallet from private.black_mitic_lab_wallets where user_id=full_wallet;
  if wallet<>999997 then raise exception 'cap changed wallet=%',wallet; end if;
end;
$test$;
select 'BLACKMITIC4: 4 tickets once, wallet mirror, replay, 30 limit and ticket cap passed' as result;
rollback;
