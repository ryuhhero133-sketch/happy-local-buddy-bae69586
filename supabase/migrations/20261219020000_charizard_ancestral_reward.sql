-- Novo código único global NATALCHAR: entrega apenas 1 Charizard Ancestral
-- direto na Coleção (nível 100, mítico shiny, evento ancestral e 13 traits
-- dourados), sem cristais nem outros itens. Se a Coleção estiver cheia, o
-- resgate é recusado sem consumir o código.
alter table private.global_reward_vouchers
  drop constraint global_reward_vouchers_reward_kind_check,
  add constraint global_reward_vouchers_reward_kind_check check
    (reward_kind in ('ancestral_tickets','vip_annual','knowledge_bundle','land_bundle','crystal_pair','natal_mewtwo','lucario_egg','charizard_ancestral'));

insert into private.global_reward_vouchers(code_hash,reward_kind,reward_qty)
values ('d4a26c90386faf85c186c4c90ea09c707266a046fa0855f656b6d74399f92a90','charizard_ancestral',1)
on conflict (code_hash) do nothing;

do $upgrade$
declare
  def text := pg_get_functiondef('public.redeem_global_reward_voucher(text,bigint)'::regprocedure);
  a text;
  b text;
begin
  a := $x$  if v_code !~ '^((ANC2|VIP365)[A-Z2-9]{20}|YHYWH[0-9]{6}|LANDPACK[0-9A-F]{24}|DUOCRISTAL[0-9A-F]{20}|NATALYHWH|NATALRYUH)$' then$x$;
  b := $x$  if v_code !~ '^((ANC2|VIP365)[A-Z2-9]{20}|YHYWH[0-9]{6}|LANDPACK[0-9A-F]{24}|DUOCRISTAL[0-9A-F]{20}|NATALYHWH|NATALRYUH|NATALCHAR)$' then$x$;
  if strpos(def, a) = 0 then raise exception 'charizard voucher code regex anchor missing'; end if;
  def := replace(def, a, b);

  a := $x$    when 'lucario_egg' then
      v_rewards := '{}'::jsonb;$x$;
  b := $x$    when 'lucario_egg' then
      v_rewards := '{}'::jsonb;
    when 'charizard_ancestral' then
      v_rewards := '{}'::jsonb;$x$;
  if strpos(def, a) = 0 then raise exception 'charizard voucher case anchor missing'; end if;
  def := replace(def, a, b);

  a := $x$  if v_voucher.reward_kind in ('natal_mewtwo', 'lucario_egg') then$x$;
  b := $x$  if v_voucher.reward_kind in ('natal_mewtwo', 'lucario_egg', 'charizard_ancestral') then$x$;
  if strpos(def, a) = 0 then raise exception 'charizard voucher collection anchor missing'; end if;
  def := replace(def, a, b);

  a := $x$    v_species := case when v_voucher.reward_kind = 'lucario_egg' then 'lucario' else 'mewtwo_ancestral' end;$x$;
  b := $x$    v_species := case when v_voucher.reward_kind = 'lucario_egg' then 'lucario'
      when v_voucher.reward_kind = 'charizard_ancestral' then 'charizard'
      else 'mewtwo_ancestral' end;$x$;
  if strpos(def, a) = 0 then raise exception 'charizard voucher species anchor missing'; end if;
  def := replace(def, a, b);
  execute def;
end $upgrade$;
