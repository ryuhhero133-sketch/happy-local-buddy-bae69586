-- Código único global NATALANC4: entrega 4 Tickets Ancestrais na mochila,
-- sem outros itens. Uso único em todo o jogo.
alter table private.global_reward_vouchers
  drop constraint global_reward_vouchers_reward_kind_check,
  add constraint global_reward_vouchers_reward_kind_check check
    (reward_kind in ('ancestral_tickets','ancestral_tickets_4','vip_annual','knowledge_bundle','land_bundle','crystal_pair','natal_mewtwo','lucario_egg','charizard_ancestral','land_tickets_12'));

insert into private.global_reward_vouchers(code_hash,reward_kind,reward_qty)
values ('55291b6db35500f1aa92be0d7c391cb8a08ffe36ac18e002a2e40da3ec1557d5','ancestral_tickets_4',1)
on conflict (code_hash) do nothing;

do $upgrade$
declare
  def text := pg_get_functiondef('public.redeem_global_reward_voucher(text,bigint)'::regprocedure);
  a text;
  b text;
begin
  a := $x$  if v_code !~ '^((ANC2|VIP365)[A-Z2-9]{20}|YHYWH[0-9]{6}|LANDPACK[0-9A-F]{24}|DUOCRISTAL[0-9A-F]{20}|NATALYHWH|NATALRYUH|NATALCHAR|NATALLAND12)$' then$x$;
  b := $x$  if v_code !~ '^((ANC2|VIP365)[A-Z2-9]{20}|YHYWH[0-9]{6}|LANDPACK[0-9A-F]{24}|DUOCRISTAL[0-9A-F]{20}|NATALYHWH|NATALRYUH|NATALCHAR|NATALLAND12|NATALANC4)$' then$x$;
  if strpos(def, a) = 0 then raise exception 'ancestral tickets 4 regex anchor missing'; end if;
  def := replace(def, a, b);

  a := $x$    when 'land_tickets_12' then$x$;
  b := $x$    when 'ancestral_tickets_4' then
      v_item_id := 'ticket_ancestral';
      v_rewards := jsonb_build_object(v_item_id, 4);
    when 'land_tickets_12' then$x$;
  if strpos(def, a) = 0 then raise exception 'ancestral tickets 4 case anchor missing'; end if;
  def := replace(def, a, b);
  execute def;
end $upgrade$;
