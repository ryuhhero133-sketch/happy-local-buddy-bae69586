-- Rollback da migration 20261129140000_reward_code_natal2026.sql
-- Remove a função de resgate. As recompensas já entregues e o histórico
-- em private.reward_code_uses NÃO são apagados (preservação de economia).
drop function if exists public.redeem_natal2026_code();
