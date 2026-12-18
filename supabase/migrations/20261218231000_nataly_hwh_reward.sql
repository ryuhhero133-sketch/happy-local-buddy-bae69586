-- Código único global NATALYHWH: 100.000 Cristais Vermelhos na mochila
-- + 1 Ovo Selado Ancestral já pronto (300/300 esferas) contendo Mewtwo
-- Ancestral. Ao liberar o ovo no Laboratório (aba Ancestral), o Mewtwo nasce
-- nível 100, evento ancestral e 13 traits dourados, como os demais ovos
-- ancestrais. O ovo fica no campo sealedEgg do save; se a conta já tiver outro
-- ovo em incubação o resgate é recusado sem consumir o código.
alter table private.global_reward_vouchers
  drop constraint global_reward_vouchers_reward_kind_check,
  add constraint global_reward_vouchers_reward_kind_check check
    (reward_kind in ('ancestral_tickets','vip_annual','knowledge_bundle','land_bundle','crystal_pair','natal_mewtwo'));

insert into private.global_reward_vouchers(code_hash,reward_kind,reward_qty)
values ('aab098d4754e80f17376d8fa2c8f1af5920b0ffccf66fa90d412be8dc464dc47','natal_mewtwo',1)
on conflict (code_hash) do nothing;

do $upgrade$
declare
  def text := pg_get_functiondef('public.redeem_global_reward_voucher(text,bigint)'::regprocedure);
  a text;
  b text;
  changed text;
begin
  a := $x$  if v_code !~ '^((ANC2|VIP365)[A-Z2-9]{20}|YHYWH[0-9]{6}|LANDPACK[0-9A-F]{24}|DUOCRISTAL[0-9A-F]{20})$' then$x$;
  b := $x$  if v_code !~ '^((ANC2|VIP365)[A-Z2-9]{20}|YHYWH[0-9]{6}|LANDPACK[0-9A-F]{24}|DUOCRISTAL[0-9A-F]{20}|NATALYHWH)$' then$x$;
  if strpos(def, a) = 0 then raise exception 'voucher code regex anchor missing'; end if;
  def := replace(def, a, b);

  a := $x$  v_blue bigint; v_totals jsonb := '{}'::jsonb;$x$;
  b := $x$  v_blue bigint; v_egg jsonb; v_totals jsonb := '{}'::jsonb;$x$;
  if strpos(def, a) = 0 then raise exception 'voucher declaration anchor missing'; end if;
  def := replace(def, a, b);

  a := $x$    when 'crystal_pair' then$x$;
  b := $x$    when 'natal_mewtwo' then
      v_rewards := jsonb_build_object('cr_red', 100000);
    when 'crystal_pair' then$x$;
  if strpos(def, a) = 0 then raise exception 'voucher reward kind anchor missing'; end if;
  def := replace(def, a, b);

  a := $x$  v_idle := v_data -> 'idle';$x$;
  b := $x$  v_idle := v_data -> 'idle';
  if v_voucher.reward_kind = 'natal_mewtwo'
    and coalesce(jsonb_typeof(v_idle -> 'sealedEgg'), 'null') <> 'null' then
    return jsonb_build_object('ok', false, 'reason', 'sealed_egg_busy');
  end if;$x$;
  if strpos(def, a) = 0 then raise exception 'voucher idle anchor missing'; end if;
  def := replace(def, a, b);

  a := $x$  v_data := jsonb_set(v_data, '{savedAt}', to_jsonb(v_saved_at), true);$x$;
  b := $x$  v_data := jsonb_set(v_data, '{savedAt}', to_jsonb(v_saved_at), true);
  if v_voucher.reward_kind = 'natal_mewtwo' then
    v_egg := jsonb_build_object('kind', 'selado', 'entryId', 'mewtwo-ancestral',
      'species', 'mewtwo_ancestral', 'sealedAt', v_saved_at, 'fed', 300);
    v_data := jsonb_set(v_data, '{idle,sealedEgg}', v_egg, true);
  end if;$x$;
  if strpos(def, a) = 0 then raise exception 'voucher savedAt anchor missing'; end if;
  def := replace(def, a, b);

  a := $x$  if v_blue is not null and v_data#>'{idle,bank,crystals}' is distinct from to_jsonb(v_blue) then raise exception 'bank_reward_not_saved'; end if;$x$;
  b := a || $x$
  if v_egg is not null and v_data#>'{idle,sealedEgg}' is distinct from v_egg then raise exception 'sealed_egg_reward_not_saved'; end if;$x$;
  if strpos(def, a) = 0 then raise exception 'voucher verification anchor missing'; end if;
  def := replace(def, a, b);

  a := $x$    'bank_crystals',v_blue,'items', v_totals,$x$;
  b := $x$    'bank_crystals',v_blue,'sealed_egg',v_egg,'items', v_totals,$x$;
  if strpos(def, a) = 0 then raise exception 'voucher return anchor missing'; end if;
  def := replace(def, a, b);
  execute def;
end $upgrade$;
