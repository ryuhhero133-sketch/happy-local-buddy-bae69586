-- Drops de materiais para evoluir a Land no evento dos Boss Natalinos.
-- Todo Pokémon do evento (ondas 1-4, incluindo o surpresa) carrega
-- metal_drop = true e derruba Ferro garantido (metal), além de chance de
-- Pedra/Lenha/Fibra. A conclusão da onda também garante materiais.
-- O cliente usa metal_drop para exibir o balão de Ferro na cabeça do Pokémon.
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
      'hp', p_total, 'max', p_total, 'x', 50, 'y', 48, 'metal_drop', true));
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
      'sp', sps[i], 'hp', h, 'max', h, 'x', xs[i], 'y', ys[i], 'metal_drop', true));
  end loop;

  sx := 35 + floor(random() * 31)::int;
  sy := 33 + floor(random() * 8)::int;
  arr := arr || jsonb_build_array(jsonb_build_object(
    'id', -(100000000 + floor(random() * 1900000000))::bigint,
    'sp', surprise_sp, 'hp', surprise_hp, 'max', surprise_hp,
    'x', sx, 'y', sy, 'variant', surprise_mode, 'surprise', true, 'metal_drop', true));
  return arr;
end $$;
revoke all on function private.christmas_wave_mobs(integer, integer, boolean) from public, anon, authenticated;

do $upgrade$
declare
  def text := pg_get_functiondef('public.christmas_raid(text,text,bigint)'::regprocedure);
  a text;
  b text;
begin
  a := $x$      foreach k in array array['fibra', 'cr_red', 'knowledge_fruit', 'chest'] loop
        if r.wave = 4 or random() < (case k when 'fibra' then .65 when 'cr_red' then .50 when 'knowledge_fruit' then .18 else .10 end) then$x$;
  b := $x$      if coalesce((obj ->> 'metal_drop')::boolean, false) then
        r.drops := r.drops || jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'kind', 'ferro',
          'x', 20 + floor(random() * 60), 'y', 38 + floor(random() * 42)));
      end if;
      foreach k in array array['fibra', 'cr_red', 'knowledge_fruit', 'chest', 'pedra', 'lenha'] loop
        if r.wave = 4 or random() < (case k when 'fibra' then .65 when 'cr_red' then .50 when 'knowledge_fruit' then .18 when 'pedra' then .50 when 'lenha' then .55 else .10 end) then$x$;
  if strpos(def, a) = 0 then raise exception 'raid land drop loop anchor missing'; end if;
  def := replace(def, a, b);

  a := $x$          if r.wave = 4 then k_arr := array['chest','chest','chest','knowledge_fruit','knowledge_fruit','cr_red','fibra'];
          else k_arr := array['chest','chest','knowledge_fruit','cr_red','fibra']; end if;$x$;
  b := $x$          if r.wave = 4 then k_arr := array['chest','chest','chest','knowledge_fruit','knowledge_fruit','cr_red','fibra','ferro','pedra','lenha'];
          else k_arr := array['chest','chest','knowledge_fruit','cr_red','fibra','ferro','pedra','lenha']; end if;$x$;
  if strpos(def, a) = 0 then raise exception 'raid land drop completion anchor missing'; end if;
  def := replace(def, a, b);

  a := $x$    else q := case when k = 'cr_red' then 2 + floor(random() * 5)::int when k = 'fibra' then 1 + floor(random() * 3)::int else 1 end;$x$;
  b := $x$    else q := case when k = 'cr_red' then 2 + floor(random() * 5)::int when k = 'fibra' then 1 + floor(random() * 3)::int
      when k = 'ferro' then 1 + floor(random() * 2)::int when k = 'pedra' then 1 + floor(random() * 2)::int
      when k = 'lenha' then 1 + floor(random() * 2)::int else 1 end;$x$;
  if strpos(def, a) = 0 then raise exception 'raid land drop claim anchor missing'; end if;
  def := replace(def, a, b);
  execute def;
end $upgrade$;
