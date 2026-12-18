-- collect passes private.land_int(...) (bigint) as the energy argument of
-- private.land_return_pet(jsonb, integer, timestamptz, timestamptz). PostgreSQL
-- does not implicitly narrow bigint to integer, so any collect with Pokémon in
-- the safe rescue failed before delivering the collection or the rescue.
do $fix$
declare
  def text := pg_get_functiondef('public.land_production_action(text,text,bigint,uuid,jsonb)'::regprocedure);
  anchor text := $a$        arr:=arr||jsonb_build_array(private.land_return_pet(pet,coalesce(private.land_int(pet->'energy',100),100),stamp,stamp));$a$;
  replacement text := $b$        arr:=arr||jsonb_build_array(private.land_return_pet(pet,coalesce(private.land_int(pet->'energy',100),100)::integer,stamp,stamp));$b$;
begin
  if strpos(def, anchor) = 0 then raise exception 'land collect rescue anchor missing'; end if;
  execute replace(def, anchor, replacement);
end $fix$;
