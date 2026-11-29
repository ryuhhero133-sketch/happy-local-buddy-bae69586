-- Rollback da migration 20261129130100_phase1_adoption_client_build.sql
-- Reverte as funções para as versões sem client_build e remove a coluna.
-- A remoção da coluna apaga apenas o metadado de adoção, não progresso.

create or replace function public.pvp_heartbeat_v2(
  p_map_id text,
  p_x integer,
  p_y integer,
  p_leader_species text,
  p_leader_level integer,
  p_player_name text,
  p_client_build integer
) returns public.pvp_presence
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_saved_leader jsonb;
  v_leader_species text;
  v_leader_level_text text;
  v_leader_level integer;
  v_trainer_level integer := 1;
  v_now timestamptz := now();
  result public.pvp_presence;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_client_build is null or p_client_build < 2026112901 then
    select * into result from public.pvp_presence where user_id = v_uid;
    return result;
  end if;
  select * into result from public.pvp_presence where user_id = v_uid;
  if found and result.updated_at > v_now - interval '5 seconds' then return result; end if;
  select data -> 'team' -> 0,
    case when jsonb_typeof(data #> '{idle,trainerLevel}') = 'number'
      then least(1000000::numeric, greatest(1::numeric, floor((data #>> '{idle,trainerLevel}')::numeric)))::integer
      else 1 end
  into v_saved_leader, v_trainer_level
  from public.game_saves where user_id = v_uid;
  v_leader_species := nullif(left(coalesce(v_saved_leader ->> 'species', ''), 64), '');
  v_leader_level_text := v_saved_leader ->> 'level';
  if v_leader_species is null or v_leader_level_text is null or v_leader_level_text !~ '^[0-9]{1,7}$' then
    raise exception 'leader_unavailable';
  end if;
  v_leader_level := v_leader_level_text::integer;
  if v_leader_level < 1 then raise exception 'leader_unavailable'; end if;
  insert into public.pvp_presence (user_id, player_name, map_id, x, y, leader_species, leader_level, trainer_level)
  values (v_uid, left(coalesce(nullif(p_player_name, ''), 'Treinador'), 32),
    left(coalesce(nullif(p_map_id, ''), 'mapinha6'), 32),
    greatest(-100000, least(100000, coalesce(p_x, 0))),
    greatest(-100000, least(100000, coalesce(p_y, 0))),
    v_leader_species, least(1000000, v_leader_level), coalesce(v_trainer_level, 1))
  on conflict (user_id) do update set
    player_name = excluded.player_name, trainer_level = excluded.trainer_level,
    map_id = case when public.pvp_presence.hp <= 0 then public.pvp_presence.map_id else excluded.map_id end,
    x = case when public.pvp_presence.hp <= 0 then public.pvp_presence.x else excluded.x end,
    y = case when public.pvp_presence.hp <= 0 then public.pvp_presence.y else excluded.y end,
    leader_species = case when public.pvp_presence.hp <= 0 then public.pvp_presence.leader_species else excluded.leader_species end,
    leader_level = case when public.pvp_presence.hp <= 0 then public.pvp_presence.leader_level else excluded.leader_level end,
    hp = case when public.pvp_presence.hp <= 0 and public.pvp_presence.last_death_at < v_now - interval '3 minutes' then 100 else public.pvp_presence.hp end,
    updated_at = v_now
  returning * into result;
  return result;
end;
$$;

-- O rollback do heartbeat legado também é restaurado aqui para que este
-- arquivo funcione sozinho.
create or replace function public.pvp_heartbeat(
  p_map_id text, p_x integer, p_y integer, p_leader_species text,
  p_leader_level integer, p_player_name text
) returns public.pvp_presence
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_saved_leader jsonb;
  v_leader_species text;
  v_leader_level_text text;
  v_leader_level integer;
  v_trainer_level integer := 1;
  v_now timestamptz := now();
  result public.pvp_presence;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into result from public.pvp_presence where user_id = v_uid;
  if found and result.updated_at > v_now - interval '5 seconds' then return result; end if;
  select data -> 'team' -> 0,
    case when jsonb_typeof(data #> '{idle,trainerLevel}') = 'number'
      then least(1000000::numeric, greatest(1::numeric, floor((data #>> '{idle,trainerLevel}')::numeric)))::integer
      else 1 end
  into v_saved_leader, v_trainer_level
  from public.game_saves where user_id = v_uid;
  v_leader_species := nullif(left(coalesce(v_saved_leader ->> 'species', ''), 64), '');
  v_leader_level_text := v_saved_leader ->> 'level';
  if v_leader_species is null or v_leader_level_text is null or v_leader_level_text !~ '^[0-9]{1,7}$' then
    raise exception 'leader_unavailable';
  end if;
  v_leader_level := v_leader_level_text::integer;
  if v_leader_level < 1 then raise exception 'leader_unavailable'; end if;
  insert into public.pvp_presence (user_id, player_name, map_id, x, y, leader_species, leader_level, trainer_level)
  values (v_uid, left(coalesce(nullif(p_player_name, ''), 'Treinador'), 32),
    left(coalesce(nullif(p_map_id, ''), 'mapinha6'), 32),
    greatest(-100000, least(100000, coalesce(p_x, 0))),
    greatest(-100000, least(100000, coalesce(p_y, 0))),
    v_leader_species, least(1000000, v_leader_level), coalesce(v_trainer_level, 1))
  on conflict (user_id) do update set
    player_name = excluded.player_name, trainer_level = excluded.trainer_level,
    map_id = case when public.pvp_presence.hp <= 0 then public.pvp_presence.map_id else excluded.map_id end,
    x = case when public.pvp_presence.hp <= 0 then public.pvp_presence.x else excluded.x end,
    y = case when public.pvp_presence.hp <= 0 then public.pvp_presence.y else excluded.y end,
    leader_species = case when public.pvp_presence.hp <= 0 then public.pvp_presence.leader_species else excluded.leader_species end,
    leader_level = case when public.pvp_presence.hp <= 0 then public.pvp_presence.leader_level else excluded.leader_level end,
    hp = case when public.pvp_presence.hp <= 0 and public.pvp_presence.last_death_at < v_now - interval '3 minutes' then 100 else public.pvp_presence.hp end,
    updated_at = v_now
  returning * into result;
  return result;
end;
$$;

alter table public.pvp_presence drop column if exists client_build;
