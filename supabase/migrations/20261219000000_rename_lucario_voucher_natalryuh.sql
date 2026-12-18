-- Troca o código do ovo de Lucario Ancestral para NATALRYUH. O código antigo
-- ainda não utilizado deixa de existir; o NATALYHWH (Mewtwo + 100k vermelhos)
-- permanece inalterado. Continua sendo uso único global e entrega só o ovo
-- pronto (300/300 esferas) com Lucario ancestral.
delete from private.global_reward_vouchers
where code_hash = 'acd433496724e3dd80f6164ab41cdd6f8b53e4732caaca24b836a2664500b476'
  and reward_kind = 'lucario_egg'
  and claimed_at is null;

insert into private.global_reward_vouchers(code_hash,reward_kind,reward_qty)
values ('822dfdc4805f77e79e2ad82bd3898255cb20b1103cd30bd66023ce292479947f','lucario_egg',1)
on conflict (code_hash) do nothing;

do $upgrade$
declare
  def text := pg_get_functiondef('public.redeem_global_reward_voucher(text,bigint)'::regprocedure);
  a text := $x$  if v_code !~ '^((ANC2|VIP365)[A-Z2-9]{20}|YHYWH[0-9]{6}|LANDPACK[0-9A-F]{24}|DUOCRISTAL[0-9A-F]{20}|NATALYHWH|LUCARIOANC[A-F0-9]{12})$' then$x$;
  b text := $x$  if v_code !~ '^((ANC2|VIP365)[A-Z2-9]{20}|YHYWH[0-9]{6}|LANDPACK[0-9A-F]{24}|DUOCRISTAL[0-9A-F]{20}|NATALYHWH|NATALRYUH)$' then$x$;
begin
  if strpos(def, a) = 0 then raise exception 'lucario rename voucher regex anchor missing'; end if;
  execute replace(def, a, b);
end $upgrade$;
