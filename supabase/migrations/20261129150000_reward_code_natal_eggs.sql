-- ============================================================
-- Códigos NATALEGG01 / NATALEGG02
--
-- Cada código entrega, 1 vez por conta:
--   • 1× Ticket Ancestral
--   • 1× Black Mitic Egg (item)
--
-- O cliente transforma o item em um ovo Black Mítico NORMAL já pronto
-- na incubadora. O hatch escolhe elemento/espécie aleatórios (pode ser
-- Raichu) e sempre 7 traits. O prêmio é surpresa: nada é revelado.
--
-- A trava de uso fica no servidor (private.reward_code_uses) e o
-- save_version é incrementado para o cliente adotar o checkpoint.
--
-- Rollback: supabase/rollbacks/20261129150000_reward_code_natal_eggs.down.sql
-- ============================================================

create or replace function public.redeem_natal_egg_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(btrim(coalesce(p_code, '')));
  v_max_uses constant integer := 1;
  v_save public.game_saves%rowtype;
  v_data jsonb;
  v_items jsonb;
  v_codes jsonb;
  v_uses integer;
  v_version bigint;
  v_stamp bigint;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;

  if v_code not in ('NATALEGG01', 'NATALEGG02') then
    return jsonb_build_object('ok', false, 'reason', 'invalid_code');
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

  v_items := jsonb_set(
    v_items,
    '{ticket_ancestral}',
    to_jsonb(least(999999, coalesce(nullif(v_items ->> 'ticket_ancestral', '')::bigint, 0) + 1)),
    true
  );
  v_items := jsonb_set(
    v_items,
    '{black_mitic_egg}',
    to_jsonb(least(999999, coalesce(nullif(v_items ->> 'black_mitic_egg', '')::bigint, 0) + 1)),
    true
  );
  v_data := jsonb_set(v_data, '{idle,items}', v_items, true);

  v_codes := coalesce(v_data #> '{idle,redeemedCodes}', '{}'::jsonb);
  if jsonb_typeof(v_codes) <> 'object' then v_codes := '{}'::jsonb; end if;
  v_codes := jsonb_set(v_codes, array[v_code], 'true'::jsonb, true);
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
    'uses', v_uses,
    'remaining', greatest(0, v_max_uses - v_uses),
    'snapshot', v_data,
    'server_version', v_version
  );
end;
$$;

comment on function public.redeem_natal_egg_code(text)
  is 'Códigos NATALEGG01/02: 1 ticket ancestral + 1 black egg por conta; espécie é surpresa no hatch.';

revoke all on function public.redeem_natal_egg_code(text) from public, anon;
grant execute on function public.redeem_natal_egg_code(text) to authenticated;
