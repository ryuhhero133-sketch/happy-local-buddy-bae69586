-- Código único global NATALLAND12: entrega 12 Tickets de Land Superior na
-- mochila, sem outros itens. Os tickets podem ser usados para posicionar Lands
-- ou vendidos no Mercado. Uso único em todo o jogo.
alter table private.global_reward_vouchers
  drop constraint global_reward_vouchers_reward_kind_check,
  add constraint global_reward_vouchers_reward_kind_check check
    (reward_kind in ('ancestral_tickets','vip_annual','knowledge_bundle','land_bundle','crystal_pair','natal_mewtwo','lucario_egg','charizard_ancestral','land_tickets_12'));

insert into private.global_reward_vouchers(code_hash,reward_kind,reward_qty)
values ('323e22f98f24c16a0eda7b1f019899f7b7c154f562f85a02c3f380c3ab46940f','land_tickets_12',1)
on conflict (code_hash) do nothing;

do $upgrade$
declare
  def text := pg_get_functiondef('public.redeem_global_reward_voucher(text,bigint)'::regprocedure);
  a text;
  b text;
begin
  a := $x$  if v_code !~ '^((ANC2|VIP365)[A-Z2-9]{20}|YHYWH[0-9]{6}|LANDPACK[0-9A-F]{24}|DUOCRISTAL[0-9A-F]{20}|NATALYHWH|NATALRYUH|NATALCHAR)$' then$x$;
  b := $x$  if v_code !~ '^((ANC2|VIP365)[A-Z2-9]{20}|YHYWH[0-9]{6}|LANDPACK[0-9A-F]{24}|DUOCRISTAL[0-9A-F]{20}|NATALYHWH|NATALRYUH|NATALCHAR|NATALLAND12)$' then$x$;
  if strpos(def, a) = 0 then raise exception 'land tickets 12 regex anchor missing'; end if;
  def := replace(def, a, b);

  a := $x$    when 'lucario_egg' then$x$;
  b := $x$    when 'land_tickets_12' then
      v_rewards := jsonb_build_object('ticket_land_superior', 12);
    when 'lucario_egg' then$x$;
  if strpos(def, a) = 0 then raise exception 'land tickets 12 case anchor missing'; end if;
  def := replace(def, a, b);

  a := $x$  if v_voucher.reward_kind in ('knowledge_bundle','land_bundle') then$x$;
  b := $x$  if v_voucher.reward_kind in ('knowledge_bundle','land_bundle','land_tickets_12') then$x$;
  if strpos(def, a) = 0 then raise exception 'land tickets 12 permit anchor missing'; end if;
  def := replace(def, a, b);
  execute def;
end $upgrade$;
