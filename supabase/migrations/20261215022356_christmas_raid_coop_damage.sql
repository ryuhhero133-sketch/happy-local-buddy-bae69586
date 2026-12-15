-- Co-op raid damage: each active attacker adds damage instead of splitting the
-- same 47 base into smaller pieces. Solo stays at 1x; a group lowers the shared
-- boss HP visibly faster in real time.
do $migration$
declare
  v_definition text := pg_get_functiondef('public.christmas_raid(text,text,bigint)'::regprocedure);
  v_old constant text := $old$    dmg := greatest(1, round(dmg_base * m.power::numeric / active_power$old$;
  v_new constant text := $new$    dmg := greatest(1, round(dmg_base * (0.75 + 0.25 * m.power::numeric / active_power)$new$;
begin
  if position(v_new in v_definition) > 0 then return; end if;
  if position(v_old in v_definition) = 0 then
    raise exception 'Unexpected raid damage definition; review before changing co-op scaling';
  end if;
  execute replace(v_definition, v_old, v_new);
end;
$migration$;
revoke all on function public.christmas_raid(text,text,bigint) from public, anon;
grant execute on function public.christmas_raid(text,text,bigint) to authenticated;
