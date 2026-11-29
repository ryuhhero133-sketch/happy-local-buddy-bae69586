-- Rollback da migration 20261129120400_phase1_players_presence_guard.sql
-- Remove o trigger e a função de limite. A tabela/policies não mudam.

drop trigger if exists players_presence_guard on public.players;
drop function if exists private.players_presence_guard();
