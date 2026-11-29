-- Limite vitalício de 30 Black Mitic por conta.
-- Conta todos os ovos comprados, inclusive os já ativados.
-- O limite é checado antes de consumir ticket e antes do teto de 6 pendentes.
-- Ovos legados acima do limite continuam ativáveis; novas compras são bloqueadas.
create or replace function public.black_mitic_lab_status()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'tickets', coalesce((select tickets from private.black_mitic_lab_wallets where user_id = auth.uid()), 0),
    'eggs', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'species', species) order by created_at, id)
      from private.black_mitic_lab_eggs
      where user_id = auth.uid() and activated_at is null
    ), '[]'::jsonb),
    'purchased', (select count(*) from private.black_mitic_lab_eggs where user_id = auth.uid()),
    'limit', 30
  ) where auth.uid() is not null;
$$;

do $migration$
declare
  v_definition text;
  v_old_decl constant text := $old$  v_species text;
begin$old$;
  v_new_decl constant text := $new$  v_species text;
  v_purchased integer;
begin$new$;
  v_old_check constant text := $old$      ) then return jsonb_build_object('ok', false, 'reason', 'invalid_species'); end if;
      if v_wallet < 1 then return jsonb_build_object('ok', false, 'reason', 'insufficient_tickets'); end if;$old$;
  v_new_check constant text := $new$      ) then return jsonb_build_object('ok', false, 'reason', 'invalid_species'); end if;
      select count(*) into v_purchased from private.black_mitic_lab_eggs where user_id = v_uid;
      if v_purchased >= 30 then
        return jsonb_build_object('ok', false, 'reason', 'black_mitic_limit', 'purchased', v_purchased, 'limit', 30);
      end if;
      if v_wallet < 1 then return jsonb_build_object('ok', false, 'reason', 'insufficient_tickets'); end if;$new$;
  v_old_return constant text := $old$  return jsonb_build_object('ok', true, 'server_version', v_version,
    'red_crystals', v_red, 'tickets', v_wallet, 'eggs', v_pending, 'entry', v_entry);$old$;
  v_new_return constant text := $new$  return jsonb_build_object('ok', true, 'server_version', v_version,
    'red_crystals', v_red, 'tickets', v_wallet, 'eggs', v_pending, 'entry', v_entry,
    'purchased', (select count(*) from private.black_mitic_lab_eggs where user_id = v_uid), 'limit', 30);$new$;
begin
  v_definition := pg_get_functiondef('public.black_mitic_lab_action(text,bigint,uuid,text,uuid)'::regprocedure);
  if position(v_new_decl in v_definition) > 0
    and position(v_new_check in v_definition) > 0
    and position(v_new_return in v_definition) > 0 then
    return;
  end if;
  if position(v_new_decl in v_definition) = 0 then
    if length(v_definition) - length(replace(v_definition, v_old_decl, '')) <> length(v_old_decl) then
      raise exception 'Unexpected BLACK MITIC declaration; review before applying the 30 limit';
    end if;
    v_definition := replace(v_definition, v_old_decl, v_new_decl);
  end if;
  if position(v_new_check in v_definition) = 0 then
    if length(v_definition) - length(replace(v_definition, v_old_check, '')) <> length(v_old_check) then
      raise exception 'Unexpected BLACK MITIC choose_egg; review before applying the 30 limit';
    end if;
    v_definition := replace(v_definition, v_old_check, v_new_check);
  end if;
  if position(v_new_return in v_definition) = 0 then
    if length(v_definition) - length(replace(v_definition, v_old_return, '')) <> length(v_old_return) then
      raise exception 'Unexpected BLACK MITIC return; review before applying the 30 limit';
    end if;
    v_definition := replace(v_definition, v_old_return, v_new_return);
  end if;
  execute v_definition;
end;
$migration$;

revoke all on function public.black_mitic_lab_status() from public, anon;
revoke all on function public.black_mitic_lab_action(text,bigint,uuid,text,uuid) from public, anon;
grant execute on function public.black_mitic_lab_status() to authenticated;
grant execute on function public.black_mitic_lab_action(text,bigint,uuid,text,uuid) to authenticated;
