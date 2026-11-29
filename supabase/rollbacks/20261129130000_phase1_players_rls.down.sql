-- Rollback da migration 20261129130000_phase1_players_rls.sql
-- Restaura exatamente as policies/grants anteriores.
-- Observação: as policies antigas são públicas; use apenas para reverter
-- a 1.5A se necessário.

drop policy if exists players_authenticated_read on public.players;
drop policy if exists players_own_insert on public.players;
drop policy if exists players_own_update on public.players;
drop policy if exists players_own_delete on public.players;

create policy players_public_read
  on public.players for select to public using (true);
create policy players_public_insert
  on public.players for insert to public with check (true);
create policy players_public_update
  on public.players for update to public using (true) with check (true);
create policy players_public_delete
  on public.players for delete to public using (true);

revoke all on public.players from anon;
revoke all on public.players from authenticated;
grant select, insert, update, delete on public.players to anon, authenticated;
grant all on public.players to service_role;
