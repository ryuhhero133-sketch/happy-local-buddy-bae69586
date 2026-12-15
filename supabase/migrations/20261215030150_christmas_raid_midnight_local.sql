-- Daily reset switches to America/Sao_Paulo (00:00 local, UTC-3).
-- Existing rows are moved to the local date of their room start (preserving
-- event score/ranking); active rooms from the previous day are closed and
-- new rooms use a local-day prefix so old room IDs cannot collide.
update private.christmas_raid_members m
  set day = (r.started at time zone 'America/Sao_Paulo')::date
  from public.christmas_raid_rooms r
  where r.id = m.room
    and m.day <> (r.started at time zone 'America/Sao_Paulo')::date
    and not exists (
      select 1 from private.christmas_raid_members other
      where other.uid = m.uid and other.day = (r.started at time zone 'America/Sao_Paulo')::date
    );
update public.christmas_raid_rooms
  set wave = 6, hp = 0, mobs = '[]'::jsonb, skill_until = null, skill_cycle = -1,
      notice = 'Novo dia! O evento foi reiniciado.'
  where wave < 5;

do $migration$
declare
  v_definition text := pg_get_functiondef('public.christmas_raid(text,text,bigint)'::regprocedure);
  v_old_date constant text := $old$d date := (t at time zone 'UTC')::date;$old$;
  v_new_date constant text := $new$d date := (t at time zone 'America/Sao_Paulo')::date;$new$;
  v_old_like constant text := $old$where id like d || ':public%' and wave < 5$old$;
  v_new_like constant text := $new$where id like d || ':local:public%' and wave < 5$new$;
  v_old_pub constant text := $old$rid := d || ':public:' || gen_random_uuid();$old$;
  v_new_pub constant text := $new$rid := d || ':local:public:' || gen_random_uuid();$new$;
  v_old_solo constant text := $old$rid := d || ':solo:' || u$old$;
  v_new_solo constant text := $new$rid := d || ':local:solo:' || u$new$;
  v_old_party constant text := $old$d || ':party:' || party_id$old$;
  v_new_party constant text := $new$d || ':local:party:' || party_id$new$;
begin
  if position(v_new_date in v_definition) > 0 and position(v_new_like in v_definition) > 0
    and position(v_new_pub in v_definition) > 0 and position(v_new_solo in v_definition) > 0
    and position(v_new_party in v_definition) > 0 then
    return;
  end if;
  v_definition := replace(v_definition, v_old_date, v_new_date);
  v_definition := replace(v_definition, v_old_like, v_new_like);
  v_definition := replace(v_definition, v_old_pub, v_new_pub);
  v_definition := replace(v_definition, v_old_solo, v_new_solo);
  v_definition := replace(v_definition, v_old_party, v_new_party);
  if position(v_new_date in v_definition) = 0 or position(v_new_like in v_definition) = 0
    or position(v_new_pub in v_definition) = 0 or position(v_new_solo in v_definition) = 0
    or position(v_new_party in v_definition) = 0 then
    raise exception 'Unexpected raid day/room definition; review before changing daily reset timezone';
  end if;
  execute v_definition;
end;
$migration$;
revoke all on function public.christmas_raid(text,text,bigint) from public, anon;
grant execute on function public.christmas_raid(text,text,bigint) to authenticated;
