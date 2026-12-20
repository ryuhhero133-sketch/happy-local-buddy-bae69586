-- Sprites e recompensas corretas dos baús no evento dos Boss Natalinos:
-- ondas 1-3 derrubam Baú Verde (chest_green -> loot verde) e a onda do boss
-- continua derrubando Baú Roxo/Épico (chest -> loot épico). O cliente usa
-- bau_epic.webp e bau_verde.webp no chão.
do $upgrade$
declare
  def text := pg_get_functiondef('public.christmas_raid(text,text,bigint)'::regprocedure);
  a text;
  b text;
begin
  a := $x$          r.drops := r.drops || jsonb_build_array(jsonb_build_object('id', gen_random_uuid(), 'kind', k,
            'x', 20 + floor(random() * 60), 'y', 38 + floor(random() * 42)));$x$;
  b := $x$          r.drops := r.drops || jsonb_build_array(jsonb_build_object('id', gen_random_uuid(),
            'kind', case when k = 'chest' and r.wave < 4 then 'chest_green' else k end,
            'x', 20 + floor(random() * 60), 'y', 38 + floor(random() * 42)));$x$;
  if strpos(def, a) = 0 then raise exception 'boss chest drop loop anchor missing'; end if;
  def := replace(def, a, b);

  a := $x$          else k_arr := array['chest','chest','knowledge_fruit','cr_red','fibra','ferro','pedra','lenha']; end if;$x$;
  b := $x$          else k_arr := array['chest_green','chest_green','knowledge_fruit','cr_red','fibra','ferro','pedra','lenha']; end if;$x$;
  if strpos(def, a) = 0 then raise exception 'boss chest completion anchor missing'; end if;
  def := replace(def, a, b);

  a := $x$    if k = 'chest' then
      loop loot := private.shiny_main_roll_chest('epic'); exit when loot ->> 'itemId' is not null; end loop;
      k := loot ->> 'itemId'; q := (loot ->> 'qty')::int; msg := loot ->> 'label';$x$;
  b := $x$    if k = 'chest' then
      loop loot := private.shiny_main_roll_chest('epic'); exit when loot ->> 'itemId' is not null; end loop;
      k := loot ->> 'itemId'; q := (loot ->> 'qty')::int; msg := loot ->> 'label';
    elsif k = 'chest_green' then
      loop loot := private.shiny_main_roll_chest('green'); exit when loot ->> 'itemId' is not null; end loop;
      k := loot ->> 'itemId'; q := (loot ->> 'qty')::int; msg := loot ->> 'label';$x$;
  if strpos(def, a) = 0 then raise exception 'boss chest claim anchor missing'; end if;
  def := replace(def, a, b);
  execute def;
end $upgrade$;
