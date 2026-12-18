-- Novo código único global: entrega APENAS um Ovo Ancestral Selado do Lucario
-- já pronto (300/300 esferas), sem cristais nem outros itens. Ao liberar o ovo
-- no Laboratório (aba Ancestral), nasce Lucario nível 100, raridade mítico
-- shiny, evento ancestral e 13 traits dourados. Se a conta já tiver um ovo em
-- incubação, o resgate é recusado sem consumir o código.
alter table private.global_reward_vouchers
  drop constraint global_reward_vouchers_reward_kind_check,
  add constraint global_reward_vouchers_reward_kind_check check
    (reward_kind in ('ancestral_tickets','vip_annual','knowledge_bundle','land_bundle','crystal_pair','natal_mewtwo','lucario_egg'));

insert into private.global_reward_vouchers(code_hash,reward_kind,reward_qty)
values ('acd433496724e3dd80f6164ab41cdd6f8b53e4732caaca24b836a2664500b476','lucario_egg',1)
on conflict (code_hash) do nothing;

do $upgrade$
declare
  def text := pg_get_functiondef('public.redeem_global_reward_voucher(text,bigint)'::regprocedure);
  a text;
  b text;
begin
  a := $x$  if v_code !~ '^((ANC2|VIP365)[A-Z2-9]{20}|YHYWH[0-9]{6}|LANDPACK[0-9A-F]{24}|DUOCRISTAL[0-9A-F]{20}|NATALYHWH)$' then$x$;
  b := $x$  if v_code !~ '^((ANC2|VIP365)[A-Z2-9]{20}|YHYWH[0-9]{6}|LANDPACK[0-9A-F]{24}|DUOCRISTAL[0-9A-F]{20}|NATALYHWH|LUCARIOANC[A-F0-9]{12})$' then$x$;
  if strpos(def, a) = 0 then raise exception 'lucario voucher code regex anchor missing'; end if;
  def := replace(def, a, b);

  a := $x$    when 'natal_mewtwo' then$x$;
  b := $x$    when 'lucario_egg' then
      v_rewards := '{}'::jsonb;
    when 'natal_mewtwo' then$x$;
  if strpos(def, a) = 0 then raise exception 'lucario voucher case anchor missing'; end if;
  def := replace(def, a, b);

  a := $x$  if v_voucher.reward_kind = 'natal_mewtwo'
    and coalesce(jsonb_typeof(v_idle -> 'sealedEgg'), 'null') <> 'null' then$x$;
  b := $x$  if v_voucher.reward_kind in ('natal_mewtwo', 'lucario_egg')
    and coalesce(jsonb_typeof(v_idle -> 'sealedEgg'), 'null') <> 'null' then$x$;
  if strpos(def, a) = 0 then raise exception 'lucario voucher busy anchor missing'; end if;
  def := replace(def, a, b);

  a := $x$  if v_voucher.reward_kind = 'natal_mewtwo' then
    v_egg := jsonb_build_object('kind', 'selado', 'entryId', 'mewtwo-ancestral',
      'species', 'mewtwo_ancestral', 'sealedAt', v_saved_at, 'fed', 300);$x$;
  b := $x$  if v_voucher.reward_kind in ('natal_mewtwo', 'lucario_egg') then
    v_egg := case when v_voucher.reward_kind = 'lucario_egg' then
      jsonb_build_object('kind', 'selado', 'entryId', 'lucario', 'species', 'lucario', 'sealedAt', v_saved_at, 'fed', 300)
    else
      jsonb_build_object('kind', 'selado', 'entryId', 'mewtwo-ancestral',
        'species', 'mewtwo_ancestral', 'sealedAt', v_saved_at, 'fed', 300)
    end;$x$;
  if strpos(def, a) = 0 then raise exception 'lucario voucher egg anchor missing'; end if;
  def := replace(def, a, b);
  execute def;
end $upgrade$;
