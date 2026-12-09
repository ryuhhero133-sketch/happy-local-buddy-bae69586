-- Black Mitic Lab: o pacote de 2 tickets passa de 3.000 para 20.000
-- Cristais Vermelhos. O valor é debitado e validado pela RPC existente.
-- O limite de 30 Black Mitic por conta e a entrega de 2 tickets não mudam.
do $migration$
declare
  v_definition text;
  v_old constant text := $old$      if v_red < 3000 then return jsonb_build_object('ok', false, 'reason', 'insufficient_red_crystals'); end if;
      if v_wallet > 999997 then return jsonb_build_object('ok', false, 'reason', 'inventory_cap'); end if;
      v_red := v_red - 3000;
      v_wallet := v_wallet + 2;$old$;
  v_new constant text := $new$      if v_red < 20000 then return jsonb_build_object('ok', false, 'reason', 'insufficient_red_crystals'); end if;
      if v_wallet > 999997 then return jsonb_build_object('ok', false, 'reason', 'inventory_cap'); end if;
      v_red := v_red - 20000;
      v_wallet := v_wallet + 2;$new$;
begin
  v_definition := pg_get_functiondef('public.black_mitic_lab_action(text,bigint,uuid,text,uuid)'::regprocedure);
  if position(v_new in v_definition) > 0 then return; end if;
  if length(v_definition) - length(replace(v_definition, v_old, '')) <> length(v_old) then
    raise exception 'Unexpected BLACK MITIC price definition; review before changing it';
  end if;
  execute replace(v_definition, v_old, v_new);
end;
$migration$;

revoke all on function public.black_mitic_lab_action(text,bigint,uuid,text,uuid) from public, anon;
grant execute on function public.black_mitic_lab_action(text,bigint,uuid,text,uuid) to authenticated;
