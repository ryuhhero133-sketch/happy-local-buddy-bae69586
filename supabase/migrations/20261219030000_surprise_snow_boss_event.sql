-- Surpresas do evento Ilha dos Boss Natalinos:
-- 1) Neve mágica no mapa por 30 minutos (sala nasce em 'snow' / weather_until).
-- 2) Um Pokémon surpresa extra por onda 1-3, sorteado (inclui Dragonite
--    Primitive) e marcado como variante 'ancestral' ou 'black_mitic' para o
--    cliente exibir a mesma aura real do líder. O HP total da onda é mantido:
--    o surpresa fica com 20% e os 4 mobs normais dividem os 80% restantes.
alter table public.christmas_raid_rooms
  add column if not exists weather text not null default 'clear',
  add column if not exists weather_until timestamptz;

-- Salas que já estiverem ativas no momento da atualização também recebem a neve.
update public.christmas_raid_rooms
set weather = 'snow',
    weather_until = greatest(coalesce(started, now()) + interval '30 minutes', now() + interval '30 minutes')
where wave < 5 and (expires_at is null or expires_at > now());

create or replace function private.christmas_raid_room_weather()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.weather is null or new.weather = 'clear' then
    new.weather := 'snow';
  end if;
  if new.weather = 'snow' and new.weather_until is null then
    new.weather_until := coalesce(new.started, now()) + interval '30 minutes';
  end if;
  return new;
end $$;
revoke all on function private.christmas_raid_room_weather() from public, anon, authenticated;

drop trigger if exists christmas_raid_room_weather_trg on public.christmas_raid_rooms;
create trigger christmas_raid_room_weather_trg
  before insert on public.christmas_raid_rooms
  for each row execute function private.christmas_raid_room_weather();

create or replace function private.christmas_wave_mobs(p_wave integer, p_total integer, p_black boolean)
returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  sps text[]; xs integer[]; ys integer[]; n integer; each integer; rem integer;
  arr jsonb := '[]'::jsonb; i integer; h integer;
  surprise_pool constant text[] := array[
    'dragonite_primitive','mega_charizard','charizard_mega_x','dragonite_ancestral',
    'lugia_shiny_ancestral','snorlax_mythic','tyranitar','gengar','lucario'
  ];
  surprise_sp text; surprise_mode text; surprise_hp integer; normal_total integer;
  sx integer; sy integer;
begin
  if p_total <= 0 then return '[]'::jsonb; end if;
  if p_wave = 4 then
    return jsonb_build_array(jsonb_build_object(
      'id', -(100000000 + floor(random() * 1900000000))::bigint,
      'sp', case when random() < 0.15 then case when random() < 0.5 then 'dragonite_ancestral' else 'lugia_shiny_ancestral' end else 'mewtwo_ancestral' end,
      'hp', p_total, 'max', p_total, 'x', 50, 'y', 48));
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

  surprise_sp := surprise_pool[1 + floor(random() * array_length(surprise_pool, 1))::int];
  surprise_mode := case when random() < 0.5 then 'ancestral' else 'black_mitic' end;
  surprise_hp := greatest(1, floor(p_total * 0.20)::int);
  normal_total := greatest(1, p_total - surprise_hp);
  n := array_length(sps, 1); each := normal_total / n; rem := normal_total - each * n;
  for i in 1..n loop
    h := each + case when i <= rem then 1 else 0 end;
    arr := arr || jsonb_build_array(jsonb_build_object(
      'id', -(100000000 + floor(random() * 1900000000))::bigint,
      'sp', sps[i], 'hp', h, 'max', h, 'x', xs[i], 'y', ys[i]));
  end loop;

  sx := 35 + floor(random() * 31)::int;
  sy := 33 + floor(random() * 8)::int;
  arr := arr || jsonb_build_array(jsonb_build_object(
    'id', -(100000000 + floor(random() * 1900000000))::bigint,
    'sp', surprise_sp, 'hp', surprise_hp, 'max', surprise_hp,
    'x', sx, 'y', sy, 'variant', surprise_mode, 'surprise', true));
  return arr;
end $$;
revoke all on function private.christmas_wave_mobs(integer, integer, boolean) from public, anon, authenticated;
