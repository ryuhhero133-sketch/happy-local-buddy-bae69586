-- ============================================================
-- Código BLACKMITIC4 — 4 Tickets Black Mitic
--
-- Recompensa (1 uso por conta, validada no servidor):
--   • 4× Ticket Black Mitic
--
-- Os tickets entram na carteira privada da loja do Laboratório
-- (private.black_mitic_lab_wallets) e são espelhados em
-- game_saves.idle.items.ticket_black_mitic para o save do jogador.
-- Cada ticket continua valendo 1 ovo; o limite de 30 Black Mitic por
-- conta e o teto de 6 ovos pendentes continuam sendo aplicados na loja.
--
-- SECURITY DEFINER, com lock do save, save_version + 1 e snapshot
-- autoritativo. Não altera RLS, economia, ovos ou triggers existentes.
--
-- Rollback: supabase/rollbacks/20261129185615_reward_code_black_mitic_4_tickets.down.sql
-- ============================================================

create or replace function public.redeem_black_mitic_4_tickets()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_code constant text := 'BLACKMITIC4';
  v_max_uses constant integer := 1;
  v_reward constant integer := 4;
  v_limit constant integer := 30;
  v_save public.game_saves%rowtype;
  v_data jsonb;
  v_items jsonb;
  v_codes jsonb;
  v_uses integer;
  v_version bigint;
  v_stamp bigint;
  v_tickets integer;
  v_purchased integer;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;

  insert into private.reward_code_uses (user_id, code, uses)
    values (v_uid, v_code, 0)
    on conflict (user_id, code) do nothing;

  select uses into v_uses
    from private.reward_code_uses
    where user_id = v_uid and code = v_code
    for update;

  if v_uses >= v_max_uses then
    return jsonb_build_object('ok', false, 'reason', 'already_used', 'uses', v_uses, 'remaining', 0);
  end if;

  select * into v_save
    from public.game_saves
    where user_id = v_uid
    for update;

  if not found
    or jsonb_typeof(v_save.data -> 'idle') is distinct from 'object'
    or jsonb_typeof(v_save.data -> 'team') is distinct from 'array'
    or jsonb_typeof(v_save.data -> 'restingBench') is distinct from 'array'
  then
    return jsonb_build_object('ok', false, 'reason', 'save_not_ready');
  end if;

  -- O código entrega tickets, mas não adianta entregar se o jogador já
  -- atingiu o limite vitalício de 30 Black Mitic. Nesse caso não consome
  -- o uso do código.
  select count(*) into v_purchased
    from private.black_mitic_lab_eggs
    where user_id = v_uid;

  if v_purchased >= v_limit then
    return jsonb_build_object(
      'ok', false,
      'reason', 'black_mitic_limit',
      'purchased', v_purchased,
      'limit', v_limit
    );
  end if;

  select tickets into v_tickets
    from private.black_mitic_lab_wallets
    where user_id = v_uid
    for update;
  v_tickets := coalesce(v_tickets, 0);

  if v_tickets > 999999 - v_reward then
    return jsonb_build_object('ok', false, 'reason', 'inventory_cap');
  end if;

  insert into private.black_mitic_lab_wallets (user_id, tickets)
    values (v_uid, v_tickets + v_reward)
    on conflict (user_id) do update
      set tickets = excluded.tickets
    returning tickets into v_tickets;

  v_data := v_save.data;
  v_items := coalesce(v_data #> '{idle,items}', '{}'::jsonb);
  if jsonb_typeof(v_items) <> 'object' then v_items := '{}'::jsonb; end if;
  v_items := jsonb_set(v_items, '{ticket_black_mitic}', to_jsonb(v_tickets), true);
  v_data := jsonb_set(v_data, '{idle,items}', v_items, true);

  v_codes := coalesce(v_data #> '{idle,redeemedCodes}', '{}'::jsonb);
  if jsonb_typeof(v_codes) <> 'object' then v_codes := '{}'::jsonb; end if;
  v_codes := jsonb_set(v_codes, '{BLACKMITIC4}', 'true'::jsonb, true);
  v_data := jsonb_set(v_data, '{idle,redeemedCodes}', v_codes, true);

  v_stamp := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  v_data := jsonb_set(v_data, '{savedAt}', to_jsonb(v_stamp), true);
  v_data := jsonb_set(v_data, '{idle,savedAt}', to_jsonb(v_stamp), true);

  update public.game_saves
    set data = v_data,
        save_version = coalesce(v_save.save_version, 0) + 1,
        updated_at = now()
    where user_id = v_uid
    returning save_version into v_version;

  update private.reward_code_uses
    set uses = uses + 1
    where user_id = v_uid and code = v_code
    returning uses into v_uses;

  return jsonb_build_object(
    'ok', true,
    'code', v_code,
    'reward', v_reward,
    'tickets', v_tickets,
    'purchased', v_purchased,
    'limit', v_limit,
    'uses', v_uses,
    'remaining', greatest(0, v_max_uses - v_uses),
    'snapshot', v_data,
    'server_version', v_version
  );
end;
$$;

comment on function public.redeem_black_mitic_4_tickets()
  is 'Código BLACKMITIC4: 4 Tickets Black Mitic por conta, uma única vez.';

revoke all on function public.redeem_black_mitic_4_tickets() from public, anon;
grant execute on function public.redeem_black_mitic_4_tickets() to authenticated;
