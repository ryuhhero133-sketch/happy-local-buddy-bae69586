-- Rollback do código BLACKMITIC4.
-- Tickets já entregues e o histórico de usos NÃO são apagados.
drop function if exists public.redeem_black_mitic_4_tickets();
