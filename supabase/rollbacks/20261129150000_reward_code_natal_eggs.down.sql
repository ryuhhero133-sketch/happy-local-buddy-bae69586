-- Rollback da migration 20261129150000_reward_code_natal_eggs.sql
-- Remove a função. Recompensas já entregues e o histórico de usos NÃO
-- são apagados (preservação da economia).
drop function if exists public.redeem_natal_egg_code(text);
