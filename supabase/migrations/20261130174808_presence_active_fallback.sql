-- Presença de fallback para jogadores com sessão ativa.
--
-- Motivacao: clientes antigos (ou abas em segundo plano com bundles antigos)
-- deixam de enviar posicao, mas continuam batendo claim_session. Sem isso,
-- eles somem do mapa para quem esta no bundle novo.
--
-- A funcao agora e SECURITY DEFINER porque active_sessions, game_saves e
-- profiles tem RLS somente do proprio dono. Ela so devolve os campos publicos
-- que o mapa ja usa (nome, mapa, posicao, lider, skin e cosmeticos) e mantem
-- a validacao de posse (<uid>:<sessao>) para a escrita.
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
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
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

  with fresh as (
    select
      p.id,
      p.name,
      p.map,
      p.x,
      p.y,
      p.dir,
      p.leader_species,
      p.skin_url,
      p.cosmetics,
      p.updated_at,
      split_part(p.id, ':', 1) as owner_id
    from public.players p
    where p.map = v_map
      and p.updated_at > now() - interval '90 seconds'
      and split_part(p.id, ':', 1) <> v_uid::text
    order by p.updated_at desc
    limit 50
  ),
  active as (
    select
      a.user_id,
      a.last_seen_at,
      left(coalesce(nullif(g.data #>> '{idle,currentMap}', ''), lr.map, v_map), 32) as map
    from public.active_sessions a
    left join public.game_saves g on g.user_id = a.user_id
    left join lateral (
      select p.map
      from public.players p
      where p.id like a.user_id::text || ':%'
      order by p.updated_at desc
      limit 1
    ) lr on true
    where a.last_seen_at > now() - interval '2 minutes'
      and a.user_id <> v_uid
  ),
  active_here as (
    select a.*
    from active a
    where a.map = v_map
      and not exists (
        select 1
        from public.players p
        where p.id like a.user_id::text || ':%'
          and p.updated_at > now() - interval '90 seconds'
      )
  ),
  synth as (
    select
      a.user_id::text || ':active' as id,
      left(coalesce(nullif(pr.username, ''), nullif(lr.name, ''), 'Treinador'), 32) as name,
      v_map as map,
      coalesce(lr.x, pp.x, 0) as x,
      coalesce(lr.y, pp.y, 0) as y,
      case when lr.dir in ('down', 'left', 'right', 'up') then lr.dir else 'down' end as dir,
      lr.leader_species,
      lr.skin_url,
      coalesce(lr.cosmetics, '{}'::jsonb) as cosmetics,
      now() as updated_at
    from active_here a
    left join public.profiles pr on pr.id = a.user_id
    left join lateral (
      select p.x, p.y, p.dir, p.name, p.leader_species, p.skin_url, p.cosmetics
      from public.players p
      where p.id like a.user_id::text || ':%'
        and p.map = v_map
      order by p.updated_at desc
      limit 1
    ) lr on true
    left join lateral (
      select v.x, v.y
      from public.pvp_presence v
      where v.user_id = a.user_id
        and v.map_id = v_map
      order by v.updated_at desc
      limit 1
    ) pp on true
  ),
  combined as (
    select id, name, map, x, y, dir, leader_species, skin_url, cosmetics, updated_at from fresh
    union all
    select id, name, map, x, y, dir, leader_species, skin_url, cosmetics, updated_at from synth
  )
  select coalesce(
    jsonb_agg(to_jsonb(c) order by c.updated_at desc),
    '[]'::jsonb
  )
  into v_players
  from (
    select *
    from combined
    order by updated_at desc
    limit 50
  ) c;

  return jsonb_build_object('ok', true, 'players', v_players);
end;
$function$;

revoke all on function public.presence_sync(
  text, text, text, integer, integer, text, text, integer, integer, integer, text, jsonb, integer
) from public, anon;
grant execute on function public.presence_sync(
  text, text, text, integer, integer, text, text, integer, integer, integer, text, jsonb, integer
) to authenticated;
