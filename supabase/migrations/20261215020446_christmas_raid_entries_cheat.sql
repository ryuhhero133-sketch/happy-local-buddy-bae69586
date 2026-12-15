-- Entry limits (1st 20, 2nd 1000, 3rd 2000 red crystals), rare ancestral
-- boss variants, stronger 'cheat' resist/fury rolls and public reentries.
alter table private.christmas_raid_members add column if not exists entries integer not null default 1;
create or replace function private.christmas_wave_mobs(p_wave integer, p_total integer, p_black boolean)
returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  sps text[]; xs integer[]; ys integer[]; n integer; each integer; rem integer;
  arr jsonb := '[]'::jsonb; i integer; h integer;
begin
  if p_total <= 0 then return '[]'::jsonb; end if;
  if p_wave = 4 then
    return jsonb_build_array(jsonb_build_object(
      'id', -(100000000 + floor(random() * 1900000000))::bigint,
      'sp', case when random() < 0.15 then case when random() < 0.5 then 'dragonite_ancestral' else 'lugia_shiny_ancestral' end else 'mewtwo_ancestral' end, 'hp', p_total, 'max', p_total, 'x', 50, 'y', 48));
  end if;
  if p_wave = 1 then
    sps := array['lapras', 'cloyster', 'dewgong', 'gyarados'];
    xs := array[31, 44, 58, 72]; ys := array[45, 59, 42, 57];
  elsif p_wave = 2 then
    sps := array['gengar', 'charizard', 'dragonite', 'arcanine'];
    xs := array[32, 46, 61, 74]; ys := array[46, 60, 43, 58];
  else
    sps := array['charizard_shiny', 'gengar_shiny', 'dragonite_shiny', 'gyarados_shiny'];
    xs := array[30, 45, 60, 73]; ys := array[48, 58, 42, 55];
  end if;
  n := array_length(sps, 1); each := p_total / n; rem := p_total - each * n;
  for i in 1..n loop
    h := each + case when i <= rem then 1 else 0 end;
    arr := arr || jsonb_build_array(jsonb_build_object(
      'id', -(100000000 + floor(random() * 1900000000))::bigint,
      'sp', sps[i], 'hp', h, 'max', h, 'x', xs[i], 'y', ys[i]));
  end loop;
  return arr;
end $$;
revoke all on function private.christmas_wave_mobs(integer, integer, boolean) from public, anon, authenticated;

create or replace function public.christmas_raid(p_action text, p_arg text default '', p_version bigint default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  advanced boolean := false;
  mode_text text; leader_hp int; mob_max int; dmg_base int; success boolean := false; k_arr text[];
  v_entries int; v_next int; v_fee int; resisted boolean := false;
  hits jsonb; ranking jsonb; cv_rank int; cv_score int; weekly_rewards jsonb;
  wm private.christmas_raid_members%rowtype; wc private.christmas_raid_weekly_claims%rowtype;
  u uuid := auth.uid(); t timestamptz := clock_timestamp(); d date := (t at time zone 'UTC')::date;
  m private.christmas_raid_members%rowtype; r public.christmas_raid_rooms%rowtype;
  s public.game_saves%rowtype; rid text; team_power int; active_power int; dmg int;
  items jsonb; totals jsonb := '{}'; version bigint; loot jsonb; obj jsonb; k text; q int;
  a int; b int; elapsed int; beat int; msg text; leaderboard jsonb; fee constant int := 20;
  total int; mob_hp int; remain_hp int;
begin
  if u is null then raise exception 'unauthenticated'; end if;
  if p_action not in ('status', 'join', 'move', 'hit', 'ultimate', 'claim', 'weekly') or p_action is null then
    raise exception 'invalid_action';
  end if;
  if p_action in ('join', 'claim', 'weekly') then
    select * into strict s from public.game_saves where user_id = u for update;
    if s.save_version is distinct from p_version then
      return jsonb_build_object('ok', false, 'reason', 'stale');
    end if;
    items := s.data #> '{idle,items}';
    if jsonb_typeof(items) is distinct from 'object' then raise exception 'save_incomplete'; end if;
  end if;
  select * into m from private.christmas_raid_members where uid = u and day = d;
  if p_action = 'join' and m.uid is not null then
    select * into m from private.christmas_raid_members where uid = u and day = d for update;
    if coalesce(m.entries, 1) >= 3 then raise exception 'daily_limit'; end if;
    v_next := coalesce(m.entries, 1) + 1;
    v_fee := case when v_next = 2 then 1000 else 2000 end;
    q := coalesce(private.market_nonnegative_int(items -> 'cr_red', 999999), 0);
    if q < v_fee then raise exception 'insufficient_crystals'; end if;
    totals := jsonb_build_object('cr_red', q - v_fee);
    mode_text := split_part(p_arg, '|', 1);
    if split_part(p_arg, '|', 2) ~ '^[0-9]{1,9}$' then leader_hp := split_part(p_arg, '|', 2)::int; else leader_hp := 0; end if;
    if mode_text = 'public' then
      perform pg_advisory_xact_lock(hashtextextended('christmas:public:' || d, 0));
      select id into rid from public.christmas_raid_rooms
        where id like d || ':public%' and wave < 5 and (expires_at is null or expires_at > t)
        order by started desc limit 1;
      if rid is null then rid := d || ':public:' || gen_random_uuid(); end if;
    elsif mode_text = 'solo' then rid := d || ':solo:' || u || ':' || v_next;
    elsif mode_text = 'party' then
      select d || ':party:' || party_id || ':' || v_next into rid from public.party_members
        where player_id::text = u::text limit 1;
      if rid is null then raise exception 'party_required'; end if;
    else raise exception 'invalid_mode'; end if;
    insert into public.christmas_raid_rooms(id, started, stage_at, expires_at)
      values (rid, t, t + interval '30 seconds', t + interval '20 minutes') on conflict do nothing;
    select * into strict r from public.christmas_raid_rooms where id = rid for update;
    if r.wave >= 5 then raise exception 'room_finished'; end if;
    if leader_hp > 0 then r.boss_hp := greatest(coalesce(r.boss_hp, 0), least(50000000, greatest(1000, leader_hp * 10))); end if;
    update public.christmas_raid_rooms set boss_hp = r.boss_hp, revision = revision + 1 where id = rid returning * into r;
    update private.christmas_raid_members set room = rid, entries = v_next, x = 50, y = 80,
      hit = null, ult = null, moved = null, hp_pct = 100, skill_hit_seq = 0
      where uid = u and day = d returning * into m;
    update public.game_saves
      set data = jsonb_set(jsonb_set(data, '{idle,items}', items || totals), '{savedAt}',
        to_jsonb(floor(extract(epoch from t) * 1000)::bigint)), save_version = save_version + 1
      where user_id = u returning save_version, data #> '{idle,items}' into version, items;
    if not items @> totals then raise exception 'inventory_not_saved'; end if;
    select coalesce(jsonb_agg(jsonb_build_object('name', name, 'score', score, 'x', x, 'y', y, 'hp', hp_pct) order by score desc), '[]'::jsonb)
      into leaderboard from private.christmas_raid_members where room = rid;
    select coalesce(jsonb_agg(jsonb_build_object('name', name, 'score', score) order by score desc), '[]'::jsonb)
      into ranking from (select uid, max(name) as name, sum(score)::int as score from private.christmas_raid_members group by uid order by sum(score) desc limit 10) rk;
    return jsonb_build_object('ok', true, 'admitted', true, 'room', to_jsonb(r), 'now', t,
      'score', m.score, 'x', m.x, 'y', m.y, 'hit', m.hit, 'ult', m.ult,
      'self_hp', 100, 'self_skill_seq', 0, 'players', leaderboard, 'ranking', ranking,
      'server_version', version, 'items', totals, 'weekly', null, 'reward', null);
  end if;
  if m.uid is null and p_action = 'status' then
    return jsonb_build_object('ok', true, 'admitted', false, 'fee', fee, 'now', t);
  end if;
  if m.uid is null and p_action = 'join' then
    if d not between date '2026-12-01' and date '2027-01-01' then raise exception 'season_closed'; end if;
    mode_text := split_part(p_arg, '|', 1);
    if mode_text = 'public' then
      perform pg_advisory_xact_lock(hashtextextended('christmas:public:' || d, 0));
      select id into rid from public.christmas_raid_rooms
        where id like d || ':public%' and wave < 5 order by started desc limit 1;
      if rid is null then rid := d || ':public:' || gen_random_uuid(); end if;
    elsif mode_text = 'solo' then rid := d || ':solo:' || u;
    elsif mode_text = 'party' then
      select d || ':party:' || party_id into rid from public.party_members
        where player_id::text = u::text limit 1;
      if rid is null then raise exception 'party_required'; end if;
    else raise exception 'invalid_mode'; end if;
    q := coalesce(private.market_nonnegative_int(items -> 'cr_red', 999999), 0);
    if q < fee then raise exception 'insufficient_crystals'; end if;
    select least(500, greatest(10, round(20 + 12 * ln(1 + coalesce(sum(private.market_nonnegative_int(p -> 'level', 1000000)), 0)) +
      2 * ln(1 + coalesce((select greatest(0, score) from public.ranked_snapshot where user_id::text = u::text limit 1), 0)))))::int
      into team_power from jsonb_array_elements(s.data -> 'team') p;
    if jsonb_array_length(s.data -> 'team') = 0 then raise exception 'team_required'; end if;
    insert into public.christmas_raid_rooms(id, started, stage_at, expires_at)
      values (rid, t, t + interval '30 seconds', t + interval '20 minutes') on conflict do nothing;
    select * into strict r from public.christmas_raid_rooms where id = rid for update;
    if r.wave >= 5 then raise exception 'room_finished'; end if;
    insert into private.christmas_raid_members(uid, day, room, power, name)
      values (u, d, rid, team_power,
        coalesce((select left(username, 32) from public.profiles where id = u), 'Treinador'))
      returning * into m;
    totals := jsonb_build_object('cr_red', q - fee);
  elsif m.uid is null then raise exception 'entry_required';
  end if;

  select * into strict r from public.christmas_raid_rooms where id = m.room for update;
  select * into strict m from private.christmas_raid_members where uid = u and day = d;
  if p_action = 'join' and split_part(p_arg, '|', 2) ~ '^[0-9]{1,9}$' then
    leader_hp := split_part(p_arg, '|', 2)::int;
    if leader_hp > 0 then
      r.boss_hp := greatest(coalesce(r.boss_hp, 0), least(50000000, greatest(1000, leader_hp * 10)));
    end if;
  end if;
  elapsed := floor(extract(epoch from t - r.stage_at));
  beat := mod(greatest(elapsed, 0), 18);

  -- Limite total de 20 minutos por sala.
  if r.wave < 5 and r.expires_at is not null and t >= r.expires_at then
    r.wave := 6; r.hp := 0; r.mobs := '[]'::jsonb; r.skill_until := null; r.skill_cycle := -1;
    r.notice := 'Tempo esgotado! O limite de 20 minutos terminou.'; advanced := true;
  end if;

  -- Resolve a skill em área: quem ficou dentro perde e fica com 30% de vida.
  if r.skill_until is not null and t >= r.skill_until then
    select coalesce(jsonb_agg(jsonb_build_object('name', name, 'hp', 30)), '[]'::jsonb)
      into hits from private.christmas_raid_members
      where room = r.id and day = d and ((x - r.skill_x)^2 + ((y - r.skill_y) * 0.75)^2) <= r.skill_radius * r.skill_radius;
    r.skill_seq := coalesce(r.skill_seq, 0) + 1;
    update private.christmas_raid_members set hp_pct = 30, skill_hit_seq = r.skill_seq
      where room = r.id and day = d and ((x - r.skill_x)^2 + ((y - r.skill_y) * 0.75)^2) <= r.skill_radius * r.skill_radius;
    r.skill_event := jsonb_build_object('seq', r.skill_seq, 'kind', 'crit', 'at', t,
      'skill', coalesce(r.skill_name, 'Skill do Chefe'), 'hits', hits);
    r.notice := case when jsonb_array_length(hits) > 0
      then 'CRITICAL! Ficar na área deixou o alvo com 30% de vida.' else 'Esquiva perfeita! Ninguém foi atingido.' end;
    r.skill_until := null; advanced := true;
  end if;

  -- Ondas: 1 Geada, 2 Red Line, 3 Black Mitica (chance extra), 4 Boss, 5 Vitoria, 6 Tempo esgotado.
  if r.wave < 5 and r.mobs = '[]'::jsonb and r.hp = 0 and r.wave in (1, 2, 3) and elapsed >= 300 then
    r.wave := case when r.wave = 1 then 2 when r.wave = 2 then case when random() < 0.30 then 3 else 4 end else 4 end;
    r.stage_at := t;
    total := case when r.wave = 4 then coalesce(r.boss_hp, 10000) when r.wave = 3 then 5000 else 6000 end;
    r.black := (r.wave = 3);
    r.hp := total;
    r.mobs := private.christmas_wave_mobs(r.wave, total, r.black);
    r.notice := case when r.wave = 3 then 'Onda Black Mitica liberada!' when r.wave = 4 then 'Boss Line liberada!' else 'Nova onda liberada!' end;
    r.skill_cycle := -1; r.skill_until := null;
    advanced := true;
  elsif r.wave < 5 and r.mobs = '[]'::jsonb and elapsed >= 0 and r.hp > 0 then
    total := case when r.wave = 4 then coalesce(r.boss_hp, r.hp) when r.wave = 3 then least(r.hp, 5000) else least(r.hp, 6000) end;
    r.mobs := private.christmas_wave_mobs(r.wave, total, r.black);
    r.hp := total; r.notice := null; r.skill_cycle := -1; r.skill_until := null; advanced := true;
  end if;

  -- Telegrafia: marca uma area por 4,5s a cada ciclo de 20s.
  if r.wave in (1,2,3,4) and jsonb_array_length(r.mobs) > 0 and elapsed >= 0
     and r.skill_until is null and coalesce(r.skill_cycle, -1) <> floor(elapsed / 20) then
    select * into wm from private.christmas_raid_members
      where room = r.id and day = d and (uid = u or hit > t - interval '25 seconds')
      order by score desc, uid limit 1;
    if wm.uid is null then wm := m; end if;
    r.skill_cycle := floor(elapsed / 20);
    r.skill_x := coalesce(wm.x, 50); r.skill_y := coalesce(wm.y, 70);
    r.skill_radius := case when random() < 0.25 then 27 else 20 end;
    r.skill_until := t + interval '3000 milliseconds';
    r.skill_name := case r.wave when 4 then 'Aniquilacao Ancestral' when 3 then 'Chamas Black Miticas' when 2 then 'Explosao da Red Line' else 'Prisao de Gelo' end
      || case when r.skill_radius > 20 then ' - FURIA' else '' end;
    r.notice := case when r.skill_radius > 20 then 'SKILL FURIA! Saia do circulo correndo antes do impacto.' else 'SKILL EM AREA! Saia do circulo antes do impacto.' end;
    advanced := true;
  end if;

  if p_action in ('hit', 'ultimate', 'move') and elapsed >= 0 and r.wave < 5 and r.wave >= 1 and r.wave <> 5 and r.wave <> 6 and r.aim_cycle <> elapsed / 18 then
    select x > 50, name into r.aim_right, r.aim_name
      from private.christmas_raid_members
      where room = r.id and (uid = u or hit > t - interval '18 seconds')
      order by score desc, uid limit 1;
    r.aim_cycle := elapsed / 18;
  end if;

  if p_action = 'move' then
    if p_arg !~ '^[0-9]{1,2},[0-9]{1,2}$' then raise exception 'invalid_position'; end if;
    a := split_part(p_arg, ',', 1)::int; b := split_part(p_arg, ',', 2)::int;
    if a not between 8 and 92 or b not between 30 and 88 then raise exception 'invalid_position'; end if;
    if m.moved > t - interval '1 second' then raise exception 'cooldown'; end if;
    update private.christmas_raid_members set x = a, y = b, moved = t
      where uid = u and day = d returning * into m;
  elsif p_action in ('hit', 'ultimate') then
    if elapsed < 0 or r.wave not in (1,2,3,4) or r.hp <= 0 or jsonb_array_length(r.mobs) = 0 then
      raise exception 'not_fighting';
    end if;
    if m.hit > t - interval '3 seconds' or (p_action = 'ultimate' and m.ult > t - interval '30 seconds') then
      raise exception 'cooldown';
    end if;
    select greatest(m.power, coalesce(sum(power), 0)) into active_power
      from private.christmas_raid_members
      where room = r.id and (uid = u or hit > t - interval '12 seconds');
    obj := null;
    if coalesce(p_arg, '') = '' then
      obj := r.mobs -> 0;
    else
      select value into obj from jsonb_array_elements(r.mobs) where value ->> 'id' = p_arg limit 1;
    end if;
    if obj is null then raise exception 'invalid_target'; end if;
    mob_hp := (obj ->> 'hp')::int;
    mob_max := greatest(1, (obj ->> 'max')::int);
    dmg_base := case when r.wave = 4 then greatest(1, round(mob_max * 0.0068)) else 47 end;
    dmg := greatest(1, round(dmg_base * m.power::numeric / active_power
      * (case when p_action = 'ultimate' then 3 else 1 end)
      * (case when beat >= 15 and ((m.x > 50) = r.aim_right) then 0.15 else 1 end)));
    resisted := random() < 0.20;
    if resisted then dmg := greatest(1, floor(dmg * 0.5)); end if;
    dmg := least(mob_hp, dmg);
    remain_hp := mob_hp - dmg;
    if p_action = 'ultimate' then r.last_ultimate := t; end if;
    update private.christmas_raid_members set score = score + dmg, hit = t,
      ult = case when p_action = 'ultimate' then t else ult end
      where uid = u and day = d returning * into m;
    r.combat_event := jsonb_build_object('seq', coalesce(r.revision, 0) + 1,
      'kind', case when p_action = 'ultimate' then 'ult' else 'hit' end,
      'name', m.name, 'damage', dmg, 'target', coalesce(obj ->> 'sp', 'boss'),
      'ult', (p_action = 'ultimate'), 'resist', resisted, 'at', t);
    select coalesce(jsonb_agg(case when value ->> 'id' = obj ->> 'id'
      then value || jsonb_build_object('hp', remain_hp) else value end), '[]'::jsonb)
      into r.mobs from jsonb_array_elements(r.mobs);
    if remain_hp <= 0 then
      r.kills := r.kills + 1;
      foreach k in array array['fibra', 'cr_red', 'knowledge_fruit', 'chest'] loop
        if r.wave = 4 or random() < (case k when 'fibra' then .65 when 'cr_red' then .50 when 'knowledge_fruit' then .18 else .10 end) then
          r.drops := r.drops || jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'kind', k,
            'x', 20 + floor(random() * 60), 'y', 38 + floor(random() * 42)));
        end if;
      end loop;
      select coalesce(jsonb_agg(value), '[]'::jsonb) into r.mobs
        from jsonb_array_elements(r.mobs) where (value ->> 'id') <> (obj ->> 'id');
      if jsonb_array_length(r.mobs) = 0 then
        success := random() < (case when r.id like d || ':solo:%' then 0.50 else 0.60 end);
        if not success then
          total := case when r.wave = 4 then coalesce(r.boss_hp, 10000) when r.wave = 3 then 5000 else 6000 end;
          r.hp := total;
          r.mobs := private.christmas_wave_mobs(r.wave, total, r.black);
          r.skill_cycle := -1; r.skill_until := null;
          r.notice := 'A onda resistiu! Os inimigos voltaram - tente novamente.';
        else
          if r.wave = 4 then k_arr := array['chest','chest','chest','knowledge_fruit','knowledge_fruit','cr_red','fibra'];
          else k_arr := array['chest','chest','knowledge_fruit','cr_red','fibra']; end if;
          foreach k in array k_arr loop
            r.drops := r.drops || jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'kind', k,
              'x', 20 + floor(random() * 60), 'y', 38 + floor(random() * 42)));
          end loop;
          if r.wave = 4 then
            r.wave := 5; r.hp := 0; r.skill_until := null;
            r.notice := 'Boss derrotado! Os melhores premios cairam no chao.';
          elsif elapsed >= 300 then
            r.wave := case when r.wave = 1 then 2 when r.wave = 2 then case when random() < 0.30 then 3 else 4 end else 4 end;
            r.stage_at := t;
            total := case when r.wave = 4 then coalesce(r.boss_hp, 10000) when r.wave = 3 then 5000 else 6000 end;
            r.black := (r.wave = 3);
            r.hp := total;
            r.mobs := private.christmas_wave_mobs(r.wave, total, r.black);
            r.skill_cycle := -1; r.skill_until := null;
            r.notice := case when r.wave = 3 then 'Onda Black Mitica liberada! Premios no chao.' when r.wave = 4 then 'Boss Line liberada! Premios no chao.' else 'Onda concluida! Premios no chao.' end;
          else
            r.hp := 0; r.skill_cycle := -1; r.skill_until := null;
            r.notice := 'Onda concluida! Premios no chao. A proxima onda abre no relogio.';
          end if;
        end if;
      else
        select coalesce(sum((value ->> 'hp')::int), 0) into r.hp from jsonb_array_elements(r.mobs);
      end if;
    else
      r.hp := r.hp - dmg;
    end if;
  elsif p_action = 'claim' then
    select value into obj from jsonb_array_elements(r.drops) where value ->> 'id' = p_arg;
    if obj is null then raise exception 'already_taken'; end if;
    if abs(m.x - (obj ->> 'x')::int) > 10 or abs(m.y - (obj ->> 'y')::int) > 10 then raise exception 'move_closer'; end if;
    k := obj ->> 'kind'; q := 1;
    if k = 'chest' then
      loop loot := private.shiny_main_roll_chest('epic'); exit when loot ->> 'itemId' is not null; end loop;
      k := loot ->> 'itemId'; q := (loot ->> 'qty')::int; msg := loot ->> 'label';
    else q := case when k = 'cr_red' then 2 + floor(random() * 5)::int when k = 'fibra' then 1 + floor(random() * 3)::int else 1 end;
    end if;
    a := coalesce(private.market_nonnegative_int(items -> k, 999999), 0);
    if a + q > 999999 then raise exception 'inventory_full'; end if;
    totals := jsonb_build_object(k, a + q);
    select coalesce(jsonb_agg(value), '[]'::jsonb) into r.drops
      from jsonb_array_elements(r.drops) where value ->> 'id' <> p_arg;
  elsif p_action = 'weekly' then
    select * into wc from private.christmas_raid_weekly_claims where uid = u for update;
    select rank, score into cv_rank, cv_score from (
      select uid, sum(score)::int as score,
        rank() over (order by sum(score) desc)::int as rank
      from private.christmas_raid_members group by uid
    ) rx where uid = u;
    if not found then raise exception 'entry_required'; end if;
    if wc.uid is not null and t < wc.claimed_at + interval '7 days' then raise exception 'weekly_cooldown'; end if;
    if cv_rank = 1 then
      weekly_rewards := jsonb_build_object('masterball',1,'knowledge_fruit',3,'cr_red',300,'orb_xp_major',3,'stone_dragon',5,'fibra',50,'ticket_ancestral',1);
    elsif cv_rank <= 3 then
      weekly_rewards := jsonb_build_object('masterball',1,'knowledge_fruit',2,'cr_red',200,'orb_xp_major',2,'stone_dragon',3,'fibra',30);
    elsif cv_rank <= 10 then
      weekly_rewards := jsonb_build_object('knowledge_fruit',1,'cr_red',100,'orb_xp_major',1,'stone_dragon',2,'fibra',20);
    else
      weekly_rewards := jsonb_build_object('knowledge_fruit',1,'cr_red',50,'fibra',15);
    end if;
    for k, q in select key, value::int from jsonb_each_text(weekly_rewards) loop
      a := coalesce(private.market_nonnegative_int(items -> k, 999999), 0);
      if a + q > 999999 then raise exception 'inventory_full'; end if;
      totals := totals || jsonb_build_object(k, a + q);
    end loop;
    insert into private.christmas_raid_weekly_claims(uid, claimed_at) values (u, t)
      on conflict (uid) do update set claimed_at = excluded.claimed_at;
  end if;

  if p_action in ('join', 'claim', 'weekly') then
    if totals ? 'knowledge_fruit' then
      insert into private.land_write_permits values (u, txid_current())
        on conflict(user_id) do update set transaction_id = excluded.transaction_id;
    end if;
    update public.game_saves
      set data = jsonb_set(jsonb_set(data, '{idle,items}', items || totals), '{savedAt}',
        to_jsonb(floor(extract(epoch from t) * 1000)::bigint)),
        save_version = save_version + 1
      where user_id = u returning save_version, data #> '{idle,items}' into version, items;
    if not items @> totals then raise exception 'inventory_not_saved'; end if;
    if totals ? 'knowledge_fruit' then
      delete from private.land_write_permits where user_id = u and transaction_id = txid_current();
    end if;
  end if;

  if p_action in ('join', 'move', 'hit', 'ultimate', 'claim') or advanced then
    update public.christmas_raid_rooms
      set wave = r.wave, hp = r.hp, kills = r.kills, black = r.black, drops = r.drops,
          mobs = r.mobs, boss_hp = r.boss_hp, notice = r.notice, stage_at = r.stage_at,
          expires_at = r.expires_at, skill_cycle = r.skill_cycle, skill_until = r.skill_until,
          skill_x = r.skill_x, skill_y = r.skill_y, skill_radius = r.skill_radius,
          skill_name = r.skill_name, skill_seq = r.skill_seq, skill_event = r.skill_event,
          combat_event = r.combat_event,
          aim_right = r.aim_right, aim_name = r.aim_name, aim_cycle = r.aim_cycle,
          last_ultimate = r.last_ultimate, revision = revision + 1
      where id = r.id returning * into r;
  end if;
  select jsonb_agg(jsonb_build_object('name', name, 'score', score, 'x', x, 'y', y, 'hp', hp_pct) order by score desc)
    into leaderboard from private.christmas_raid_members where room = r.id;
  select coalesce(jsonb_agg(jsonb_build_object('name', name, 'score', score) order by score desc), '[]'::jsonb)
    into ranking from (
      select uid, max(name) as name, sum(score)::int as score
      from private.christmas_raid_members group by uid order by sum(score) desc limit 10
    ) rk;
  return jsonb_build_object('ok', true, 'admitted', true, 'room', to_jsonb(r), 'now', t,
    'score', m.score, 'x', m.x, 'y', m.y, 'hit', m.hit, 'ult', m.ult,
    'self_hp', coalesce((select hp_pct from private.christmas_raid_members where uid = u and day = d), 100),
    'self_skill_seq', coalesce((select skill_hit_seq from private.christmas_raid_members where uid = u and day = d), 0),
    'players', leaderboard, 'ranking', ranking, 'server_version', version, 'items', totals,
    'weekly', case when p_action = 'weekly' then jsonb_build_object('rank', cv_rank, 'score', cv_score, 'rewards', weekly_rewards) end,
    'reward', case when p_action = 'claim' then jsonb_build_object('item', k, 'qty', q, 'label', msg) end);
end $$;
revoke all on function public.christmas_raid(text, text, bigint) from public, anon;
grant execute on function public.christmas_raid(text, text, bigint) to authenticated;
