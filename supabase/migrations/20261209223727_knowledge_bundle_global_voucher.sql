-- Pacote único no sistema existente de vouchers globais.
-- Apenas o hash do código é versionado. O primeiro resgate válido entrega
-- todos os itens na Mochila e consome o voucher na mesma transação.
alter table private.global_reward_vouchers
  drop constraint global_reward_vouchers_reward_kind_check,
  drop constraint global_reward_vouchers_check,
  add constraint global_reward_vouchers_reward_kind_check
    check (reward_kind in ('ancestral_tickets', 'vip_annual', 'knowledge_bundle')),
  add constraint global_reward_vouchers_check check (
    (reward_kind = 'ancestral_tickets' and reward_qty = 2)
    or (reward_kind = 'vip_annual' and reward_qty = 1)
    or (reward_kind = 'knowledge_bundle' and reward_qty = 1)
  );

insert into private.global_reward_vouchers (code_hash, reward_kind, reward_qty)
values ('b2a213396fce3ce16506c6245d711b5dcf37bc677c9464704a8ba0d58b6cabe5', 'knowledge_bundle', 1)
on conflict (code_hash) do nothing;

create or replace function public.redeem_global_reward_voucher(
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
  v_voucher private.global_reward_vouchers%rowtype;
  v_data jsonb;
  v_idle jsonb;
  v_items jsonb;
  v_codes jsonb;
  v_rewards jsonb;
  v_totals jsonb := '{}'::jsonb;
  v_item_id text;
  v_item_qty bigint;
  v_key text;
  v_reward integer;
  v_new_version bigint;
  v_saved_at bigint;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;
  if v_code !~ '^((ANC2|VIP365)[A-Z2-9]{20}|YHYWH[0-9]{6})$' then
    return jsonb_build_object('ok', false, 'reason', 'invalid_or_used');
  end if;
  v_hash := encode(sha256(convert_to(v_code, 'UTF8')), 'hex');

  -- Mesmo lock ordering dos vouchers anteriores: save, depois voucher.
  select * into v_save from public.game_saves where user_id = v_uid for update;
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

  select * into v_voucher from private.global_reward_vouchers
    where code_hash = v_hash for update;
  if not found or v_voucher.claimed_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'invalid_or_used');
  end if;

  case v_voucher.reward_kind
    when 'ancestral_tickets' then
      v_item_id := 'ticket_ancestral';
      v_rewards := jsonb_build_object(v_item_id, v_voucher.reward_qty);
    when 'vip_annual' then
      v_item_id := 'book_vip_60';
      v_rewards := jsonb_build_object(v_item_id, v_voucher.reward_qty);
    when 'knowledge_bundle' then
      v_rewards := jsonb_build_object(
        'knowledge_fruit', 10,
        'fibra', 30,
        'stone_grass', 10,
        'stone_fire', 10,
        'stone_water', 10,
        'stone_electric', 10,
        'stone_dark', 10,
        'stone_dragon', 10,
        'ultraball', 99,
        'masterball', 2,
        'esfera_safira', 400,
        'ticket_ancestral', 4
      );
    else
      raise exception 'invalid_global_reward_kind';
  end case;

  v_data := v_save.data;
  v_idle := v_data -> 'idle';
  v_items := coalesce(v_idle -> 'items', '{}'::jsonb);
  if jsonb_typeof(v_items) is distinct from 'object' then v_items := '{}'::jsonb; end if;
  for v_key, v_reward in select key, value::integer from jsonb_each_text(v_rewards) loop
    v_item_qty := coalesce(private.market_nonnegative_int(v_items -> v_key, 999999), 0);
    if v_item_qty > 999999 - v_reward then
      -- Não trunca o prêmio nem consome o voucher se algum item não couber.
      return jsonb_build_object('ok', false, 'reason', 'inventory_cap', 'item_id', v_key);
    end if;
    v_item_qty := v_item_qty + v_reward;
    v_items := jsonb_set(v_items, array[v_key], to_jsonb(v_item_qty), true);
    v_totals := v_totals || jsonb_build_object(v_key, v_item_qty);
  end loop;

  v_codes := v_idle -> 'redeemedCodes';
  if jsonb_typeof(v_codes) is distinct from 'object' then v_codes := '{}'::jsonb; end if;
  v_codes := jsonb_set(v_codes, array[v_code], 'true'::jsonb, true);
  v_idle := jsonb_set(v_idle, '{items}', v_items, true);
  v_idle := jsonb_set(v_idle, '{redeemedCodes}', v_codes, true);
  v_data := jsonb_set(v_data, '{idle}', v_idle, true);
  v_saved_at := greatest(
    case when coalesce(v_data ->> 'savedAt', '') ~ '^[0-9]{1,15}$'
      then (v_data ->> 'savedAt')::bigint else 0 end,
    floor(extract(epoch from clock_timestamp()) * 1000)::bigint
  );
  v_data := jsonb_set(v_data, '{savedAt}', to_jsonb(v_saved_at), true);

  update private.global_reward_vouchers
    set claimed_by = v_uid, claimed_at = clock_timestamp()
    where code_hash = v_hash and claimed_at is null;
  if not found then raise exception 'global_voucher_claim_race'; end if;

  -- As frutas continuam protegidas pelo guard da Land. A permissão vale
  -- somente para esta transação; não desativa triggers nem altera produção.
  if v_voucher.reward_kind = 'knowledge_bundle' then
    insert into private.land_write_permits (user_id, transaction_id)
      values (v_uid, txid_current())
      on conflict (user_id) do update set transaction_id = excluded.transaction_id;
  end if;
  update public.game_saves
    set data = v_data, save_version = v_save.save_version + 1, updated_at = clock_timestamp()
    where user_id = v_uid and save_version = v_save.save_version
    returning save_version, data into v_new_version, v_data;
  if not found then raise exception 'save_changed_during_global_voucher_claim'; end if;
  if v_voucher.reward_kind = 'knowledge_bundle' then
    delete from private.land_write_permits
      where user_id = v_uid and transaction_id = txid_current();
  end if;
  for v_key in select key from jsonb_each(v_totals) loop
    if v_data #> array['idle', 'items', v_key] is distinct from v_totals -> v_key then
      raise exception 'global_voucher_reward_not_saved';
    end if;
  end loop;

  -- item_id/item_qty mantêm o contrato dos vouchers antigos.
  return jsonb_build_object(
    'ok', true,
    'server_version', v_new_version,
    'saved_at', v_saved_at,
    'reward_kind', v_voucher.reward_kind,
    'reward_qty', v_voucher.reward_qty,
    'item_id', v_item_id,
    'item_qty', v_totals -> v_item_id,
    'items', v_totals,
    'rewards', v_rewards,
    'uses_remaining', 0
  );
end;
$$;

revoke all on function public.redeem_global_reward_voucher(text, bigint) from public, anon;
grant execute on function public.redeem_global_reward_voucher(text, bigint) to authenticated;
