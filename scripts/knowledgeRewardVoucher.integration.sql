-- Somente contas e vouchers sintéticos. ROLLBACK remove tudo, inclusive usos.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';
do $test$
declare
  u uuid := gen_random_uuid();
  other_user uuid := gen_random_uuid();
  incomplete_user uuid := gen_random_uuid();
  test_code text := 'YHYWH000001';
  test_hash text := encode(sha256(convert_to(test_code, 'UTF8')), 'hex');
  ancestral_code text := 'ANC2' || repeat('A', 20);
  vip_code text := 'VIP365' || repeat('B', 20);
  state jsonb;
  before_state jsonb;
  other_state jsonb;
  r jsonb;
  v bigint;
  k text;
  qty integer;
  rewards jsonb := '{"knowledge_fruit":10,"fibra":30,"stone_grass":10,"stone_fire":10,"stone_water":10,"stone_electric":10,"stone_dark":10,"stone_dragon":10,"ultraball":99,"masterball":2,"esfera_safira":400,"ticket_ancestral":4}';
begin
  if has_function_privilege('anon', 'public.redeem_global_reward_voucher(text,bigint)', 'execute')
    or not has_function_privilege('authenticated', 'public.redeem_global_reward_voucher(text,bigint)', 'execute')
  then raise exception 'wrong voucher RPC grants'; end if;
  if has_table_privilege('authenticated', 'private.global_reward_vouchers', 'select')
    or has_table_privilege('authenticated', 'private.global_reward_vouchers', 'update')
  then raise exception 'private voucher table exposed'; end if;

  perform set_config('request.jwt.claim.sub', '', true);
  r := public.redeem_global_reward_voucher(test_code, 1);
  if r->>'reason' <> 'unauthenticated' then raise exception 'unauthenticated: %', r; end if;

  insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data)
    values (u, u::text || '@example.invalid', jsonb_build_object('username','qa_' || left(u::text,8)), '{}'),
      (other_user, other_user::text || '@example.invalid', jsonb_build_object('username','qa_' || left(other_user::text,8)), '{}'),
      (incomplete_user, incomplete_user::text || '@example.invalid', jsonb_build_object('username','qa_' || left(incomplete_user::text,8)), '{}');
  state := '{"idle":{"trainerLevel":10,"trainerXp":123,"currentMap":"rota1","bank":{"gold":100,"crystals":20},"items":{"fibra":3,"masterball":999999,"potion":9,"ticket_ancestral":2},"buffs":{},"collection":[],"caughtSpecies":["pikachu"],"redeemedCodes":{"OLD":true}},"team":[{"uid":"qa-leader","species":"pikachu","level":20,"xp":77}],"restingBench":[]}'::jsonb;
  insert into public.game_saves(user_id,data) values (u,state),(other_user,state),
    (incomplete_user,'{"idle":{"items":{}}}')
    on conflict (user_id) do update set data = excluded.data;
  insert into private.global_reward_vouchers(code_hash,reward_kind,reward_qty) values
    (test_hash,'knowledge_bundle',1),
    (encode(sha256(convert_to(ancestral_code,'UTF8')),'hex'),'ancestral_tickets',2),
    (encode(sha256(convert_to(vip_code,'UTF8')),'hex'),'vip_annual',1);

  perform set_config('request.jwt.claim.sub', incomplete_user::text, true);
  r := public.redeem_global_reward_voucher(test_code, 1);
  if r->>'reason' <> 'save_incomplete' then raise exception 'incomplete save: %', r; end if;
  perform set_config('request.jwt.claim.sub', u::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub',u,'role','authenticated')::text,true);
  select data, save_version into before_state, v from public.game_saves where user_id = u;
  r := public.redeem_global_reward_voucher(test_code, v - 1);
  if r->>'reason' <> 'stale' then raise exception 'stale: %', r; end if;
  r := public.redeem_global_reward_voucher(test_code, null);
  if r->>'reason' <> 'stale' then raise exception 'null version: %', r; end if;
  r := public.redeem_global_reward_voucher('YHYWH000002', v);
  if r->>'reason' <> 'invalid_or_used' then raise exception 'invented code: %', r; end if;

  -- Mesmo que outros itens caibam, Master Ball cheia recusa o pacote inteiro.
  set local role authenticated;
  r := public.redeem_global_reward_voucher(test_code, v);
  reset role;
  if r->>'reason' <> 'inventory_cap' or r->>'item_id' <> 'masterball' then
    raise exception 'cap must reject all items: %', r;
  end if;
  if (select data from public.game_saves where user_id=u) <> before_state
    or (select save_version from public.game_saves where user_id=u) <> v
    or (select claimed_at is not null from private.global_reward_vouchers where code_hash=test_hash)
  then raise exception 'a rejected claim changed state or consumed code'; end if;

  -- Libera espaço apenas na conta sintética e cria estoque prévio de frutas
  -- com a permissão transacional que já é usada pela Land.
  insert into private.land_write_permits(user_id,transaction_id) values(u,txid_current());
  update public.game_saves set data=jsonb_set(jsonb_set(data,'{idle,items,masterball}','1'),'{idle,items,knowledge_fruit}','2') where user_id=u;
  delete from private.land_write_permits where user_id=u;
  select data,save_version into before_state,v from public.game_saves where user_id=u;
  select data into other_state from public.game_saves where user_id=other_user;

  -- Rollback de uma transação com resgate também devolve o uso do voucher.
  begin
    r := public.redeem_global_reward_voucher(test_code, v);
    if r->>'ok' <> 'true' then raise exception 'claim before rollback: %',r; end if;
    raise exception using errcode='ZV001', message='simulate rollback';
  exception when sqlstate 'ZV001' then null;
  end;
  if (select data from public.game_saves where user_id=u) <> before_state
    or (select claimed_at is not null from private.global_reward_vouchers where code_hash=test_hash)
  then raise exception 'rollback failed to restore the voucher and save'; end if;

  set local role authenticated;
  r := public.redeem_global_reward_voucher('yhywh-000001', v);
  reset role;
  if r->>'ok' <> 'true' or r->>'reward_kind' <> 'knowledge_bundle'
    or (r->>'server_version')::bigint <> v+1 or r->'rewards' <> rewards
    or r->>'uses_remaining' <> '0'
  then raise exception 'bundle receipt: %',r; end if;
  select data into state from public.game_saves where user_id=u;
  for k,qty in select key,value::integer from jsonb_each_text(rewards) loop
    if (state #>> array['idle','items',k])::integer
      <> coalesce((before_state #>> array['idle','items',k])::integer,0)+qty
      or r#>array['items',k] is distinct from state#>array['idle','items',k]
    then raise exception 'wrong reward: %, %',k,r; end if;
  end loop;
  if state#>>array['idle','redeemedCodes',test_code] <> 'true'
    or state->'team' <> before_state->'team'
    or state->'restingBench' <> before_state->'restingBench'
    or (state->'idle') - 'items' - 'redeemedCodes' <> (before_state->'idle') - 'items' - 'redeemedCodes'
    or state#>'{idle,items,potion}' <> before_state#>'{idle,items,potion}'
  then raise exception 'claim changed unrelated progress'; end if;
  if not exists(select 1 from private.global_reward_vouchers where code_hash=test_hash
    and claimed_by=u and claimed_at is not null)
    or exists(select 1 from private.land_write_permits where user_id=u)
  then raise exception 'claim record or write-permit cleanup incorrect'; end if;

  r := public.redeem_global_reward_voucher(test_code,v+1);
  if r->>'reason' <> 'invalid_or_used' then raise exception 'same-user replay: %',r; end if;
  if (select data from public.game_saves where user_id=u) <> state then raise exception 'replay duplicated items'; end if;
  perform set_config('request.jwt.claim.sub', other_user::text, true);
  select save_version into v from public.game_saves where user_id=other_user;
  r := public.redeem_global_reward_voucher(test_code,v);
  if r->>'reason' <> 'invalid_or_used' then raise exception 'global replay: %',r; end if;
  if (select data from public.game_saves where user_id=other_user) <> other_state then raise exception 'second account changed'; end if;

  -- Os dois tipos de voucher antigos mantêm item_id/item_qty e quantidades.
  perform set_config('request.jwt.claim.sub', u::text, true);
  select save_version into v from public.game_saves where user_id=u;
  r := public.redeem_global_reward_voucher(ancestral_code,v);
  if r->>'ok' <> 'true' or r->>'item_id' <> 'ticket_ancestral' or r->>'item_qty' <> '8'
  then raise exception 'legacy ancestral voucher: %',r; end if;
  r := public.redeem_global_reward_voucher(vip_code,v+1);
  if r->>'ok' <> 'true' or r->>'item_id' <> 'book_vip_60' or r->>'item_qty' <> '1'
  then raise exception 'legacy VIP voucher: %',r; end if;
end;
$test$;
rollback;
select 'PASS: pacote completo, soma de estoque, teto sem perda, rollback, um uso global, progresso preservado, grants e vouchers antigos.' as result;
