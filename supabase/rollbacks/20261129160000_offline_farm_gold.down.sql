-- Rollback da migration 20261129160000_offline_farm_gold.sql
-- Remove o RPC do Farm Offline. Recompensas já pagas e o estado
-- idle.offlineFarm nos saves NÃO são apagados.
drop function if exists public.claim_offline_farm();
