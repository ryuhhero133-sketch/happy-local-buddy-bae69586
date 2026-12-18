-- Shiny/plus Pinsir is still Pinsir. Accept variants in caughtSpecies and also
-- recognize a Pinsir already present in team/bench/collection (older saves may
-- not have registered the species in caughtSpecies).
do $fix$
declare
  def text := pg_get_functiondef('public.land_production_action(text,text,bigint,uuid,jsonb)'::regprocedure);
  anchor text := $a$      if not coalesce(d#>'{idle,caughtSpecies}','[]') ? 'pinsir' then raise exception 'land_pinsir_required'; end if;$a$;
  replacement text := $b$      if not exists(select 1 from jsonb_array_elements_text(coalesce(d#>'{idle,caughtSpecies}','[]')) e where regexp_replace(e,'_(shiny_plus|shiny|plus)$','')='pinsir')
        and not exists(select 1 from jsonb_array_elements(coalesce(d->'team','[]')||coalesce(d->'restingBench','[]')||coalesce(d#>'{idle,collection}','[]')) p where regexp_replace(coalesce(p->>'species',''),'_(shiny_plus|shiny|plus)$','')='pinsir')
      then raise exception 'land_pinsir_required'; end if;$b$;
begin
  if strpos(def, anchor) = 0 then raise exception 'land_pinsir_required anchor missing'; end if;
  execute replace(def, anchor, replacement);
end $fix$;
