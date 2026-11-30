-- Preserve the six-hour scores/order, but apply account eligibility at read time.
-- exclude_from_ranked is server-owned Auth app_metadata, never user_metadata.
-- No save/progression/economy trigger is changed by this migration.

do $migration$
declare
  v_def text;
  v_original constant text := 'and (u.banned_until is null or u.banned_until <= now())';
  v_filtered constant text := $predicate$and (u.banned_until is null or u.banned_until <= now())
      and u.deleted_at is null
      and not coalesce(u.raw_app_meta_data @> '{"exclude_from_ranked":true}'::jsonb, false)$predicate$;
begin
  v_def := pg_get_functiondef('public.refresh_global_ranked_snapshot()'::regprocedure);
  if position(v_filtered in v_def) > 0 then return; end if;
  if length(v_def) - length(replace(v_def, v_original, '')) <> length(v_original) then
    raise exception 'Unexpected ranked refresh definition; review eligibility predicate';
  end if;
  execute replace(v_def, v_original, v_filtered);
end;
$migration$;

create or replace function public.get_global_ranked(_limit integer default 300)
returns table (
  user_id uuid,
  username text,
  trainer_level integer,
  craft_points integer,
  guild_name text,
  score bigint,
  updated_at timestamptz,
  leader_species text,
  leader_rarity text,
  skin_url text,
  refreshed_at timestamptz
)
language sql
security definer
set search_path = ''
as $function$
  select r.user_id, r.username, r.trainer_level, r.craft_points,
    null::text as guild_name, r.score, r.updated_at,
    r.leader_species, r.leader_rarity, r.skin_url, r.refreshed_at
  from public.ranked_snapshot r
  join auth.users u on u.id = r.user_id
    and u.deleted_at is null
    and (u.banned_until is null or u.banned_until <= now())
    and not coalesce(u.raw_app_meta_data @> '{"exclude_from_ranked":true}'::jsonb, false)
  where exists (
    -- A still-unexpired JWT of a deleted/banned caller is not sufficient.
    select 1 from auth.users caller
    where caller.id = (select auth.uid())
      and caller.deleted_at is null
      and (caller.banned_until is null or caller.banned_until <= now())
  )
  order by r.rank_position asc
  limit least(500, greatest(1, coalesce(_limit, 300)));
$function$;

-- Force reads through the filtered RPC: direct table reads would bypass the
-- live account check while a banned/deleted row remains in the cached snapshot.
revoke all on table public.ranked_snapshot from public, anon, authenticated;
grant all on table public.ranked_snapshot to service_role;
revoke all on function public.get_global_ranked(integer) from public, anon;
grant execute on function public.get_global_ranked(integer) to authenticated;
revoke all on function public.refresh_global_ranked_snapshot() from public, anon, authenticated;
grant execute on function public.refresh_global_ranked_snapshot() to service_role;
