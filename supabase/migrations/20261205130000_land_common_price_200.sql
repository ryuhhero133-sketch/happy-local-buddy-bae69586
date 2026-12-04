-- Ajuste de economia aprovado em 04/12/2026: a Land Comum passa a custar
-- 200 Cristais Vermelhos. O preço continua sendo decidido e debitado pelo
-- servidor; o cliente apenas exibe o mesmo valor.
update private.land_category_rules
set price_red = 200
where category = 'common';

do $$
begin
  if not exists (
    select 1 from private.land_category_rules
    where category = 'common' and price_red = 200
  ) then
    raise exception 'land_common_price_update_failed';
  end if;
end;
$$;
