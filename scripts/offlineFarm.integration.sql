begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';
do $test$
declare
  u uuid := gen_random_uuid();
  state jsonb;
  response jsonb;
  base jsonb;
  hours numeric;
  now_ms bigint := floor(extract(epoch from now())*1000)::bigint;
begin
  insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data)
    values (u,u::text || '@example.invalid',jsonb_build_object('username','test_'||left(u::text,8)),'{}');
  perform set_config('request.jwt.claim.sub',u::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',u,'role','authenticated')::text,true);
  base := jsonb_build_object('idle',jsonb_build_object(
    'trainerLevel',10,'trainerXp',0,'currentMap','mapinha6','items',jsonb_build_object(),
    'bank',jsonb_build_object('gold',1000,'crystals',0),
    'buffs',jsonb_build_object('goldMult',0.4,'goldMultUntil',now_ms+7200000),
    'offlineFarm',jsonb_build_object('active',true,'map','mapinha6','leaderUid','leader',
      'activeAt',now_ms-18000000,'killsPerMin',10,'goldPerKill',20,'petXpPerKill',100,'trainerXpPerKill',30)),
    'team',jsonb_build_array(jsonb_build_object('uid','leader','species','pikachu','level',20,'xp',0)),
    'restingBench','[]'::jsonb);
  foreach hours in array array[3::numeric,5::numeric] loop
    -- Envelhece só o fixture; todos os guards voltam antes da chamada pública.
    perform set_config('session_replication_role','replica',true);
    insert into public.game_saves(user_id,data,save_version,updated_at)
      values(u,base,100+hours::int,now()-hours*interval '1 hour')
      on conflict(user_id) do update set data=excluded.data,save_version=excluded.save_version,updated_at=excluded.updated_at;
    perform set_config('session_replication_role','origin',true);
    execute 'set local role authenticated';
    response := public.claim_offline_farm();
    if response->>'ok' is distinct from 'true' then raise exception 'claim: %',response; end if;
    if (response #>> '{report,minutes}')::numeric<>least(240,hours*60)
      or (response #>> '{report,gold}')::bigint<>least(240,hours*60)*10*20
      or (response #>> '{report,petXp}')::bigint<>least(240,hours*60)*10*100
      or (response #>> '{report,trainerXp}')::bigint<>least(240,hours*60)*10*30 then
      raise exception 'reward mismatch: %',response->'report';
    end if;
    execute 'reset role';
    select data into state from public.game_saves where user_id=u;
    if state is distinct from response->'snapshot' then raise exception 'non-authoritative snapshot'; end if;
    execute 'set local role authenticated';
    response := public.claim_offline_farm();
    if response->>'reason' is distinct from 'already_claimed' then raise exception 'replay: %',response; end if;
    execute 'reset role';
  end loop;
  -- GOLD expirou uma hora antes de voltar: paga só as primeiras duas horas.
  state := jsonb_set(base,'{idle,buffs,goldMultUntil}',to_jsonb(now_ms-3600000));
  perform set_config('session_replication_role','replica',true);
  update public.game_saves set data=state,save_version=200,updated_at=now()-interval '3 hours' where user_id=u;
  perform set_config('session_replication_role','origin',true);
  execute 'set local role authenticated';
  response := public.claim_offline_farm();
  if response->>'ok' is distinct from 'true' or abs((response #>> '{report,minutes}')::numeric-120)>0.1
    then raise exception 'VIP expiry: %',response; end if;
  execute 'reset role';
  -- Não GOLD não recebe; activeAt forjado não ultrapassa updated_at.
  state := jsonb_set(base,'{idle,buffs,goldMult}','0.3');
  perform set_config('session_replication_role','replica',true);
  update public.game_saves set data=state,save_version=300,updated_at=now()-interval '3 hours' where user_id=u;
  perform set_config('session_replication_role','origin',true);
  execute 'set local role authenticated';
  response := public.claim_offline_farm();
  if response->>'reason' is distinct from 'vip_required' then raise exception 'non-GOLD: %',response; end if;
  execute 'reset role';
  update public.game_saves set data=base,save_version=301 where user_id=u;
  execute 'set local role authenticated';
  response := public.claim_offline_farm();
  if response->>'reason' is distinct from 'too_soon' then raise exception 'fake time: %',response; end if;
  execute 'reset role';
  -- Tetos de taxa e relatório somente do que realmente coube na mochila/banco.
  state := jsonb_set(base,'{idle,offlineFarm,killsPerMin}','999');
  state := jsonb_set(state,'{idle,offlineFarm,goldPerKill}','999');
  state := jsonb_set(state,'{idle,offlineFarm,petXpPerKill}','9999');
  state := jsonb_set(state,'{idle,offlineFarm,trainerXpPerKill}','9999');
  state := jsonb_set(state,'{idle,items,pokeball}','999999');
  state := jsonb_set(state,'{idle,bank,gold}','50000000');
  perform set_config('session_replication_role','replica',true);
  update public.game_saves set data=state,save_version=400,updated_at=now()-interval '5 hours' where user_id=u;
  perform set_config('session_replication_role','origin',true);
  execute 'set local role authenticated';
  response := public.claim_offline_farm();
  if response->>'ok' is distinct from 'true' or (response #>> '{report,kills}')::int<>3600
    or (response #>> '{report,petXp}')::int<>1440000
    or (response #>> '{report,trainerXp}')::int<>432000
    or (response #>> '{report,gold}')::int<>0
    or response #> '{report,items}' ? 'pokeball' then raise exception 'caps/credit: %',response; end if;
  execute 'reset role';
end;
$test$;
select 'OFFLINE: 3h/5h cap, XP, returned snapshot, idempotency, GOLD expiry and forged timestamp passed' as result;
rollback;
