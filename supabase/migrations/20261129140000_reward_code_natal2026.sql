-- ============================================================
-- Código promocional NATAL2026
--
-- Recompensa (1 uso por conta, validado no servidor):
--   • 2× Ticket Ancestral
--   • 10× Stone de cada elemento (grass/fire/water/electric/dark/dragon)
--   • 200× Esfera de Safira
--
-- A alteração é feita no game_saves do próprio usuário, via função
-- SECURITY DEFINER, com save_version + 1 e snapshot de retorno para o
-- cliente adotar como checkpoint autoritativo.
--
-- Não altera RLS, economia, captura, inventário, skins, marketplace ou VIP.
-- Rollback: supabase/rollbacks/20261129140000_reward_code_natal2026.down.sql
-- ============================================================

create or replace function public.redeem_natal2026_code()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_code constant text := 'NATAL2026';
  v_max_uses constant integer := 1;
  v_save public.game_saves%rowtype;
  v_data jsonb;
  v_items jsonb;
  v_codes jsonb;
  v_rewards jsonb;
  v_uses integer;
  v_version bigint;
  v_stamp bigint;
  v_key text;
  v_qty integer;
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

  v_data := v_save.data;
  v_items := coalesce(v_data #> '{idle,items}', '{}'::jsonb);
  if jsonb_typeof(v_items) <> 'object' then v_items := '{}'::jsonb; end if;

  v_rewards := jsonb_build_object(
    'ticket_ancestral', 2,
    'stone_grass', 10,
    'stone_fire', 10,
    'stone_water', 10,
    'stone_electric', 10,
    'stone_dark', 10,
    'stone_dragon', 10,
    'esfera_safira', 200
  );

  for v_key, v_qty in select e.key, (e.value #>> '{}')::int from jsonb_each(v_rewards) e loop
    v_items := jsonb_set(
      v_items,
      array[v_key],
      to_jsonb(least(999999, coalesce(nullif(v_items ->> v_key, '')::bigint, 0) + v_qty)),
      true
    );
  end loop;

  v_data := jsonb_set(v_data, '{idle,items}', v_items, true);

  v_codes := coalesce(v_data #> '{idle,redeemedCodes}', '{}'::jsonb);
  if jsonb_typeof(v_codes) <> 'object' then v_codes := '{}'::jsonb; end if;
  v_codes := jsonb_set(v_codes, '{NATAL2026}', 'true'::jsonb, true);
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
    'uses', v_uses,
    'remaining', greatest(0, v_max_uses - v_uses),
    'snapshot', v_data,
    'server_version', v_version
  );
end;
$$;

comment on function public.redeem_natal2026_code()
  is 'Resgate único por conta: 2 tickets ancestrais, 10 stones de cada elemento e 200 esferas de safira.';

revoke all on function public.redeem_natal2026_code() from public, anon;
grant execute on function public.redeem_natal2026_code() to authenticated;
