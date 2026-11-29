-- ============================================================
-- FASE 1 / P5 + P7 — presença visual em uma única RPC
--
-- Antes: o cliente fazia 1 UPSERT + 1 SELECT a cada 8 s, com até
-- 4 UPSERTs e 3 SELECTs em cascata quando o schema/erro mudava.
-- Depois: uma chamada POST (URL estável, sem preflight mutável) que
-- grava (com rate limit) e devolve os jogadores próximos.
--
-- Segurança:
-- - security invoker: roda com o JWT do jogador; RLS continua valendo.
-- - p_id precisa começar com auth.uid() || ':' (não dá para forjar
--   a presença de outra conta).
-- - updated_at é sempre now() do servidor.
-- - rate limit de 10 s por conta (múltiplas abas/scripts não escrevem
--   mais que isso).
-- - A função NÃO altera RLS, grants da tabela nem dados de progresso.
--
-- Rollback: supabase/rollbacks/20261129120100_phase1_presence_sync.down.sql
-- ============================================================

create index if not exists players_map_updated_idx
  on public.players (map, updated_at desc);

create or replace function public.presence_sync(
  p_id text,
  p_name text,
  p_map text,
  p_x integer,
  p_y integer,
  p_dir text,
  p_leader_species text,
  p_level integer,
  p_trainer_level integer,
  p_craft_points integer,
  p_skin_url text,
  p_cosmetics jsonb,
  p_client_build integer
) returns jsonb
language plpgsql
security invoker
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_map text;
  v_name text;
  v_dir text;
  v_skin text;
  v_cosmetics jsonb;
  v_players jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;

  if p_client_build is null or p_client_build < 2026112901 then
    return jsonb_build_object('ok', false, 'reason', 'client_outdated');
  end if;

  -- Propriedade: o id é sempre "<uid>:<sessão>". Sem isso, um cliente
  -- autenticado poderia sobrescrever a linha de outro jogador.
  if p_id is null
     or length(p_id) > 80
     or split_part(p_id, ':', 1) <> v_uid::text
     or split_part(p_id, ':', 2) = ''
  then
    return jsonb_build_object('ok', false, 'reason', 'forbidden');
  end if;

  v_map := left(coalesce(nullif(p_map, ''), 'mapinha6'), 32);
  v_name := left(coalesce(nullif(p_name, ''), 'Treinador'), 32);
  v_dir := case when p_dir in ('down', 'left', 'right', 'up') then p_dir else 'down' end;
  v_skin := left(nullif(p_skin_url, ''), 512);
  v_cosmetics := case
    when p_cosmetics is not null and jsonb_typeof(p_cosmetics) = 'object' then p_cosmetics
    else '{}'::jsonb
  end;

  -- Rate limit por conta (não por aba). A chamada continua devolvendo
  -- a lista de próximos, então a experiência não quebra.
  if not exists (
    select 1
    from public.players
    where id like v_uid::text || ':%'
      and updated_at > now() - interval '10 seconds'
  ) then
    insert into public.players (
      id, name, map, x, y, dir, leader_species, leader_rarity, level,
      trainer_level, craft_points, skin_url, cosmetics, updated_at
    )
    values (
      p_id,
      v_name,
      v_map,
      greatest(-100000, least(100000, coalesce(p_x, 0))),
      greatest(-100000, least(100000, coalesce(p_y, 0))),
      v_dir,
      left(nullif(p_leader_species, ''), 64),
      null,
      least(1000000, greatest(1, coalesce(p_level, 1))),
      least(1000000, greatest(1, coalesce(p_trainer_level, 1))),
      greatest(0, coalesce(p_craft_points, 0)),
      v_skin,
      v_cosmetics,
      now()
    )
    on conflict (id) do update set
      name = excluded.name,
      map = excluded.map,
      x = excluded.x,
      y = excluded.y,
      dir = excluded.dir,
      leader_species = excluded.leader_species,
      level = excluded.level,
      trainer_level = excluded.trainer_level,
      craft_points = excluded.craft_points,
      -- Campos estáticos: só reescreve quando realmente mudaram.
      skin_url = case
        when public.players.skin_url is distinct from excluded.skin_url then excluded.skin_url
        else public.players.skin_url
      end,
      cosmetics = case
        when public.players.cosmetics is distinct from excluded.cosmetics then excluded.cosmetics
        else public.players.cosmetics
      end,
      updated_at = now();
  end if;

  select coalesce(
    jsonb_agg(to_jsonb(p) order by p.updated_at desc),
    '[]'::jsonb
  )
  into v_players
  from (
    select id, name, map, x, y, dir, leader_species, skin_url, cosmetics, updated_at
    from public.players
    where map = v_map
      and updated_at > now() - interval '30 seconds'
    order by updated_at desc
    limit 50
  ) p;

  return jsonb_build_object('ok', true, 'players', v_players);
end;
$$;

comment on function public.presence_sync(text, text, text, integer, integer, text, text, integer, integer, integer, text, jsonb, integer)
  is 'Presença visual: UPSERT com posse/rate limit + lista de próximos em uma única chamada.';

revoke all on function public.presence_sync(text, text, text, integer, integer, text, text, integer, integer, integer, text, jsonb, integer) from public, anon;
grant execute on function public.presence_sync(text, text, text, integer, integer, text, text, integer, integer, integer, text, jsonb, integer) to authenticated, service_role;
