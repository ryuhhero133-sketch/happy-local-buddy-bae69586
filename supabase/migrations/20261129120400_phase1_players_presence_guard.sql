-- ============================================================
-- FASE 1 / P7 — limite server-side para escritas diretas em players
--
-- Clientes antigos e abas duplicadas ainda fazem UPSERT direto na tabela.
-- Este trigger (sem alterar RLS/grants) garante:
-- - updated_at sempre do servidor;
-- - id precisa ser "<auth.uid()>:<sessão>";
-- - no máximo 1 escrita a cada 10 s por conta;
-- - anon/sem sessão é ignorado em silêncio (sem erro/retry).
--
-- Retornar NULL em BEFORE INSERT/UPDATE cancela apenas aquela linha,
-- sem apagar nada nem levantar exceção.
--
-- Rollback: supabase/rollbacks/20261129120400_phase1_players_presence_guard.down.sql
-- ============================================================

create or replace function private.players_presence_guard()
returns trigger
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
begin
  if current_user in ('postgres', 'service_role', 'supabase_admin') then
    new.updated_at := now();
    return new;
  end if;

  if v_uid is null then
    return null;
  end if;

  if new.id is null or new.id not like v_uid::text || ':%' then
    return null;
  end if;

  if exists (
    select 1
    from public.players
    where id like v_uid::text || ':%'
      and updated_at > now() - interval '10 seconds'
  ) then
    return null;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.players_presence_guard() from public, anon, authenticated;

drop trigger if exists players_presence_guard on public.players;
create trigger players_presence_guard
  before insert or update on public.players
  for each row execute function private.players_presence_guard();
