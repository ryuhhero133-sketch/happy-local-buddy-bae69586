-- Black Mitic wave is now guaranteed after Red Line, and players in the same
-- room expose their real trainer avatar/skin and leader species to each other.
alter table private.christmas_raid_members add column if not exists avatar text;
alter table private.christmas_raid_members add column if not exists leader text;
update private.christmas_raid_members m
  set avatar = coalesce(nullif(p.avatar_url, ''), 'char01')
  from public.profiles p where p.id = m.uid and m.avatar is null;
update private.christmas_raid_members m
  set leader = coalesce(gs.data #>> '{team,0,species}', 'pikachu')
  from public.game_saves gs where gs.user_id = m.uid and m.leader is null;

do $migration$
declare
  v_definition text := pg_get_functiondef('public.christmas_raid(text,text,bigint)'::regprocedure);
  v_old_wave constant text := 'when r.wave = 2 then case when random() < 0.30 then 3 else 4 end';
  v_new_wave constant text := 'when r.wave = 2 then 3';
  v_old_insert constant text := 'insert into private.christmas_raid_members(uid, day, room, power, name)';
  v_new_insert constant text := 'insert into private.christmas_raid_members(uid, day, room, power, name, avatar, leader)';
  v_old_values constant text := 'coalesce((select left(username, 32) from public.profiles where id = u), ''Treinador''))';
  v_new_values constant text := 'coalesce((select left(username, 32) from public.profiles where id = u), ''Treinador''),
        coalesce(nullif((select avatar_url from public.profiles where id = u), ''''), ''char01''),
        coalesce(s.data #>> ''{team,0,species}'', ''pikachu''))';
  v_old_retry constant text := 'hit = null, ult = null, moved = null, hp_pct = 100, skill_hit_seq = 0';
  v_new_retry constant text := 'hit = null, ult = null, moved = null, hp_pct = 100, skill_hit_seq = 0,
      name = coalesce((select left(username, 32) from public.profiles where id = u), name),
      avatar = coalesce(nullif((select avatar_url from public.profiles where id = u), ''''), avatar, ''char01''),
      leader = coalesce(s.data #>> ''{team,0,species}'', leader, ''pikachu'')';
  v_old_board constant text := 'jsonb_build_object(''name'', name, ''score'', score, ''x'', x, ''y'', y, ''hp'', hp_pct)';
  v_new_board constant text := 'jsonb_build_object(''name'', name, ''score'', score, ''x'', x, ''y'', y, ''hp'', hp_pct, ''avatar'', coalesce(nullif(avatar, ''''), ''char01''), ''leader'', coalesce(leader, ''pikachu''))';
begin
  if position(v_new_wave in v_definition) > 0 and position(v_new_insert in v_definition) > 0
    and position(v_new_board in v_definition) > 0 then
    return;
  end if;
  v_definition := replace(v_definition, v_old_wave, v_new_wave);
  v_definition := replace(v_definition, v_old_insert, v_new_insert);
  v_definition := replace(v_definition, v_old_values, v_new_values);
  v_definition := replace(v_definition, v_old_retry, v_new_retry);
  v_definition := replace(v_definition, v_old_board, v_new_board);
  if position(v_new_wave in v_definition) = 0 or position(v_new_insert in v_definition) = 0
    or position(v_new_values in v_definition) = 0 or position(v_new_retry in v_definition) = 0
    or position(v_new_board in v_definition) = 0 then
    raise exception 'Unexpected raid definition; review before adding avatars/black wave';
  end if;
  execute v_definition;
end;
$migration$;
revoke all on function public.christmas_raid(text,text,bigint) from public, anon;
grant execute on function public.christmas_raid(text,text,bigint) to authenticated;
