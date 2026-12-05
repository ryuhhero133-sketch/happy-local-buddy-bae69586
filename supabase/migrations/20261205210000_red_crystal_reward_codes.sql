-- Dois códigos globais de uso único para Cristais Vermelhos.
-- Somente os hashes são versionados; os códigos legíveis são entregues ao dono.
-- Cada código é consumido uma única vez em todo o jogo, na mesma transação
-- que grava a recompensa no save. Nenhum caminho do cliente concede o item.
create table private.red_crystal_reward_codes (
  code_hash text primary key check (code_hash ~ '^[0-9a-f]{64}$'),
  reward_qty integer not null check (reward_qty in (200, 12000)),
  max_uses integer not null default 1 check (max_uses = 1),
  used_count integer not null default 0 check (used_count between 0 and 1),
  claimed_by uuid references auth.users(id) on delete set null,
  claimed_at timestamptz,
  created_at timestamptz not null default now()
);
alter table private.red_crystal_reward_codes enable row level security;
revoke all on table private.red_crystal_reward_codes from public, anon, authenticated;

insert into private.red_crystal_reward_codes (code_hash, reward_qty) values
  ('ecd57100c6f702aba1e854cc2ac95312f0eeaf4c6baca744caebea7d574087a5', 200),
  ('65ca698e84c220ab8d3093ecf4a6980db1a0eeee4aeb4bbc0373ead7b3c8efa4', 12000)
on conflict (code_hash) do nothing;

create or replace function public.redeem_red_crystal_code(
  p_code text,
  p_expected_version bigint
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^a-zA-Z0-9]', '', 'g'));
  v_hash text;
  v_save public.game_saves%rowtype;
  v_reward private.red_crystal_reward_codes%rowtype;
  v_items jsonb;
  v_codes jsonb;
  v_qty bigint;
  v_new_version bigint;
  v_remaining integer;
  v_saved_at bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;
  if v_code !~ '^(CRISTAL200|CRISTAL12K)[A-Z2-9]{20}$' then
    return jsonb_build_object('ok', false, 'reason', 'invalid_or_used');
  end if;
  v_hash := encode(sha256(convert_to(v_code, 'UTF8')), 'hex');

  -- O save é bloqueado antes do código. Qualquer falha reverte tudo e o
  -- código continua disponível, sem recompensa parcial.
  select * into v_save
  from public.game_saves
  where user_id = v_uid
  for update;
  if not found
    or jsonb_typeof(v_save.data -> 'idle') is distinct from 'object'
    or jsonb_typeof(v_save.data -> 'team') is distinct from 'array'
    or jsonb_typeof(v_save.data -> 'restingBench') is distinct from 'array'
  then
    return jsonb_build_object('ok', false, 'reason', 'save_incomplete');
  end if;
  if p_expected_version is null or v_save.save_version <> p_expected_version then
    return jsonb_build_object('ok', false, 'reason', 'stale');
  end if;

  select * into v_reward
  from private.red_crystal_reward_codes
  where code_hash = v_hash
  for update;
  if not found
    or v_reward.used_count >= v_reward.max_uses
    or v_reward.claimed_at is not null
  then
    return jsonb_build_object('ok', false, 'reason', 'invalid_or_used');
  end if;

  v_items := coalesce(v_save.data #> '{idle,items}', '{}'::jsonb);
  if jsonb_typeof(v_items) is distinct from 'object' then v_items := '{}'::jsonb; end if;
  v_qty := private.market_nonnegative_int(v_items -> 'cr_red', 999999);
  if v_qty > 999999 - v_reward.reward_qty then
    return jsonb_build_object('ok', false, 'reason', 'inventory_cap');
  end if;
  v_qty := v_qty + v_reward.reward_qty;
  v_items := jsonb_set(v_items, '{cr_red}', to_jsonb(v_qty), true);
  v_codes := coalesce(v_save.data #> '{idle,redeemedCodes}', '{}'::jsonb);
  if jsonb_typeof(v_codes) is distinct from 'object' then v_codes := '{}'::jsonb; end if;
  v_codes := jsonb_set(v_codes, array[v_code], 'true'::jsonb, true);
  v_save.data := jsonb_set(v_save.data, '{idle,items}', v_items, true);
  v_save.data := jsonb_set(v_save.data, '{idle,redeemedCodes}', v_codes, true);
  v_save.data := jsonb_set(
    v_save.data,
    '{savedAt}',
    to_jsonb(greatest(
      case when coalesce(v_save.data ->> 'savedAt', '') ~ '^[0-9]{1,15}$'
        then (v_save.data ->> 'savedAt')::bigint else 0 end,
      v_saved_at
    )),
    true
  );

  update private.red_crystal_reward_codes
  set used_count = used_count + 1,
      claimed_by = v_uid,
      claimed_at = clock_timestamp()
  where code_hash = v_hash
    and used_count < max_uses
    and claimed_at is null
  returning max_uses - used_count into v_remaining;
  if not found then raise exception 'red_crystal_code_race'; end if;

  update public.game_saves
  set data = v_save.data,
      save_version = v_save.save_version + 1,
      updated_at = clock_timestamp()
  where user_id = v_uid
    and save_version = v_save.save_version
  returning save_version into v_new_version;
  if not found then raise exception 'save_changed_during_red_crystal_claim'; end if;

  return jsonb_build_object(
    'ok', true,
    'server_version', v_new_version,
    'saved_at', v_saved_at,
    'item_id', 'cr_red',
    'item_qty', v_qty,
    'reward_qty', v_reward.reward_qty,
    'uses_remaining', v_remaining
  );
end;
$$;

revoke all on function public.redeem_red_crystal_code(text, bigint) from public, anon;
grant execute on function public.redeem_red_crystal_code(text, bigint) to authenticated;
