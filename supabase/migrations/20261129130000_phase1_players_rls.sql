-- ============================================================
-- FASE 1.5A — RLS completa de players (sem alterar dados)
--
-- Antes: SELECT/INSERT/UPDATE/DELETE para {public} com USING(true),
-- grants para anon e authenticated, incluindo DELETE e TRUNCATE.
-- Depois:
-- - leitura apenas para authenticated;
-- - INSERT/UPDATE/DELETE apenas na própria sessão "<auth.uid()>:<uuid>";
-- - anon perde todos os grants;
-- - service_role/postgres continuam com bypass administrativo.
--
-- O trigger players_presence_guard continua como defesa em profundidade
-- (updated_at do servidor + rate limit de 10 s), mas a RLS passa a ser
-- a fronteira principal.
--
-- Rollback: supabase/rollbacks/20261129130000_phase1_players_rls.down.sql
-- ============================================================

drop policy if exists players_public_read on public.players;
drop policy if exists players_public_insert on public.players;
drop policy if exists players_public_update on public.players;
drop policy if exists players_public_delete on public.players;

create policy players_authenticated_read
  on public.players
  for select
  to authenticated
  using (true);

create policy players_own_insert
  on public.players
  for insert
  to authenticated
  with check (
    split_part(id, ':', 1) = (select auth.uid())::text
    and split_part(id, ':', 2) <> ''
  );

create policy players_own_update
  on public.players
  for update
  to authenticated
  using (
    split_part(id, ':', 1) = (select auth.uid())::text
  )
  with check (
    split_part(id, ':', 1) = (select auth.uid())::text
    and split_part(id, ':', 2) <> ''
  );

create policy players_own_delete
  on public.players
  for delete
  to authenticated
  using (
    split_part(id, ':', 1) = (select auth.uid())::text
  );

-- Remove privilégios públicos/desnecessários. PostgREST usa
-- SELECT/INSERT/UPDATE/DELETE; TRUNCATE/REFERENCES/TRIGGER não são
-- necessários para o jogo.
revoke all on public.players from anon;
revoke all on public.players from authenticated;
grant select, insert, update, delete on public.players to authenticated;
grant all on public.players to service_role;
