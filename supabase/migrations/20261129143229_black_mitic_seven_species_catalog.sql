-- Retira somente NOVAS compras de Dragonite Shiny e Venusaur.
-- O CHECK histórico da tabela e o ramo activate_egg são preservados:
-- ninguém perde Pokémon ou ovos adquiridos antes desta alteração.
do $migration$
declare
  v_definition text;
  v_old constant text := $old$    when 'choose_egg' then
      if p_species is null or p_species not in (
        'charizard','charizard_shiny','raichu','dragonite','dragonite_shiny',
        'lapras','gengar','venusaur','blastoise'
      ) then return jsonb_build_object('ok', false, 'reason', 'invalid_species'); end if;$old$;
  v_new constant text := $new$    when 'choose_egg' then
      if p_species is null or p_species not in (
        'charizard','charizard_shiny','raichu','dragonite',
        'lapras','gengar','blastoise'
      ) then return jsonb_build_object('ok', false, 'reason', 'invalid_species'); end if;$new$;
begin
  v_definition := pg_get_functiondef('public.black_mitic_lab_action(text,bigint,uuid,text,uuid)'::regprocedure);
  if position(v_new in v_definition) > 0 then return; end if;
  if length(v_definition) - length(replace(v_definition, v_old, '')) <> length(v_old) then
    raise exception 'Unexpected BLACK MITIC catalog; review before changing available species';
  end if;
  execute replace(v_definition, v_old, v_new);
end;
$migration$;
