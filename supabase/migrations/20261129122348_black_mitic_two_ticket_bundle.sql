-- Mesmo preço e moeda (idle.items.cr_red); cada compra entrega dois tickets.
-- Atualiza apenas o ramo buy_ticket da RPC existente, sem tocar em saves,
-- saldos, ovos, claims ou triggers legados.
do $migration$
declare
  v_definition text;
  v_old constant text := $old$      if v_wallet >= 999999 then return jsonb_build_object('ok', false, 'reason', 'inventory_cap'); end if;
      v_red := v_red - 3000;
      v_wallet := v_wallet + 1;$old$;
  v_new constant text := $new$      if v_wallet > 999997 then return jsonb_build_object('ok', false, 'reason', 'inventory_cap'); end if;
      v_red := v_red - 3000;
      v_wallet := v_wallet + 2;$new$;
begin
  v_definition := pg_get_functiondef('public.black_mitic_lab_action(text,bigint,uuid,text,uuid)'::regprocedure);
  if position(v_new in v_definition) > 0 then return; end if;
  if length(v_definition) - length(replace(v_definition, v_old, '')) <> length(v_old) then
    raise exception 'Unexpected BLACK MITIC purchase definition; review before changing the bundle';
  end if;
  execute replace(v_definition, v_old, v_new);
end;
$migration$;

revoke all on function public.black_mitic_lab_action(text,bigint,uuid,text,uuid) from public, anon;
grant execute on function public.black_mitic_lab_action(text,bigint,uuid,text,uuid) to authenticated;
