-- Rollback da migration 20261129120100_phase1_presence_sync.sql
-- Remove a RPC e o índice novos. A tabela players e as policies não mudam.

drop function if exists public.presence_sync(text, text, text, integer, integer, text, text, integer, integer, integer, text, jsonb, integer);
drop index if exists public.players_map_updated_idx;
