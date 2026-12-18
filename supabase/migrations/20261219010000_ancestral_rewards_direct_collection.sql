-- Os dois códigos de ancestral (NATALYHWH: Mewtwo + 100k vermelhos;
-- NATALRYUH: Lucario) agora abrem o ovo na hora do resgate e entregam o
-- Pokémon diretamente na Coleção. Não precisa ir ao Laboratório nem clicar em
-- liberar. O Pokémon nasce nível 100, raridade mítico shiny, evento ancestral
-- e 13 traits dourados. Se a Coleção estiver cheia (500), o resgate é recusado
-- sem consumir o código.
do $upgrade$
declare
  def text := pg_get_functiondef('public.redeem_global_reward_voucher(text,bigint)'::regprocedure);
  a text;
  b text;
begin
  a := $x$  v_blue bigint; v_egg jsonb; v_totals jsonb := '{}'::jsonb;$x$;
  b := $x$  v_blue bigint; v_pet jsonb; v_species text; v_collection jsonb; v_traits jsonb;
  v_gold text[] := array['aniquilador','primordial','temporal','astral','perpetuo','ourobranco','divino','soberano'];
  v_i integer; v_totals jsonb := '{}'::jsonb;$x$;
  if strpos(def, a) = 0 then raise exception 'direct collection declaration anchor missing'; end if;
  def := replace(def, a, b);

  a := $x$  if v_voucher.reward_kind in ('natal_mewtwo', 'lucario_egg')
    and coalesce(jsonb_typeof(v_idle -> 'sealedEgg'), 'null') <> 'null' then
    return jsonb_build_object('ok', false, 'reason', 'sealed_egg_busy');
  end if;$x$;
  if strpos(def, a) = 0 then raise exception 'direct collection busy anchor missing'; end if;
  def := replace(def, a, '');

  a := $x$  if v_voucher.reward_kind in ('natal_mewtwo', 'lucario_egg') then
    v_egg := case when v_voucher.reward_kind = 'lucario_egg' then
      jsonb_build_object('kind', 'selado', 'entryId', 'lucario', 'species', 'lucario', 'sealedAt', v_saved_at, 'fed', 300)
    else
      jsonb_build_object('kind', 'selado', 'entryId', 'mewtwo-ancestral',
        'species', 'mewtwo_ancestral', 'sealedAt', v_saved_at, 'fed', 300)
    end;
    v_data := jsonb_set(v_data, '{idle,sealedEgg}', v_egg, true);
  end if;$x$;
  b := $x$  if v_voucher.reward_kind in ('natal_mewtwo', 'lucario_egg') then
    v_idle := v_data -> 'idle';
    v_collection := coalesce(v_idle -> 'collection', '[]'::jsonb);
    if jsonb_typeof(v_collection) is distinct from 'array' then
      return jsonb_build_object('ok', false, 'reason', 'save_incomplete');
    end if;
    if jsonb_array_length(v_collection) >= 500 then
      return jsonb_build_object('ok', false, 'reason', 'collection_full');
    end if;
    v_species := case when v_voucher.reward_kind = 'lucario_egg' then 'lucario' else 'mewtwo_ancestral' end;
    v_traits := '[]'::jsonb;
    for v_i in 1..13 loop
      v_traits := v_traits || jsonb_build_array(v_gold[1 + floor(random() * array_length(v_gold, 1))::int]);
    end loop;
    v_pet := jsonb_build_object('uid', gen_random_uuid()::text, 'species', v_species, 'level', 100,
      'rarity', 'mythic_shiny', 'capturedAt', v_saved_at, 'traits', v_traits, 'event', 'ancestral');
    v_idle := jsonb_set(v_idle, '{collection}', v_collection || jsonb_build_array(v_pet), true);
    foreach v_key in array array['caughtSpecies','seenSpecies'] loop
      v_collection := coalesce(v_idle -> v_key, '[]'::jsonb);
      if jsonb_typeof(v_collection) is distinct from 'array' then v_collection := '[]'::jsonb; end if;
      if not exists(select 1 from jsonb_array_elements_text(v_collection) x where x = v_species) then
        v_collection := v_collection || to_jsonb(v_species);
      end if;
      v_idle := jsonb_set(v_idle, array[v_key], v_collection, true);
    end loop;
    v_data := jsonb_set(v_data, '{idle}', v_idle, true);
  end if;$x$;
  if strpos(def, a) = 0 then raise exception 'direct collection egg anchor missing'; end if;
  def := replace(def, a, b);

  a := $x$  if v_egg is not null and v_data#>'{idle,sealedEgg}' is distinct from v_egg then raise exception 'sealed_egg_reward_not_saved'; end if;$x$;
  b := $x$  if v_pet is not null and not exists(select 1 from jsonb_array_elements(coalesce(v_data#>'{idle,collection}','[]')) e where e->>'uid' = v_pet->>'uid') then raise exception 'collection_reward_not_saved'; end if;$x$;
  if strpos(def, a) = 0 then raise exception 'direct collection verify anchor missing'; end if;
  def := replace(def, a, b);

  a := $x$    'bank_crystals',v_blue,'sealed_egg',v_egg,'items', v_totals,$x$;
  b := $x$    'bank_crystals',v_blue,'collection_entry',v_pet,'items', v_totals,$x$;
  if strpos(def, a) = 0 then raise exception 'direct collection return anchor missing'; end if;
  def := replace(def, a, b);
  execute def;
end $upgrade$;
