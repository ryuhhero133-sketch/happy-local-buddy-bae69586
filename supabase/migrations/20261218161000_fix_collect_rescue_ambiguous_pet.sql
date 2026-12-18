-- The rescue loop variable was named "pet", the same name as the jsonb column
-- private.land_rescue.pet used in its DELETE filter. Qualify the loop variable
-- under a new name so collecting Pokémon from the safe rescue is unambiguous.
do $fix$
declare
  def text := pg_get_functiondef('public.land_production_action(text,text,bigint,uuid,jsonb)'::regprocedure);
  decl_anchor text := $a$  d jsonb; items jsonb; bank jsonb; arr jsonb; pet jsonb; result jsonb; workers jsonb; history jsonb;$a$;
  decl_new text := $b$  d jsonb; items jsonb; bank jsonb; arr jsonb; pet jsonb; rescued jsonb; result jsonb; workers jsonb; history jsonb;$b$;
  loop_anchor text := $c$      for pet in select c.pet from private.land_rescue c where user_id=u and land_id=id order by created_at,pet_uid loop
        exit when jsonb_array_length(arr)>=500;
        arr:=arr||jsonb_build_array(private.land_return_pet(pet,coalesce(private.land_int(pet->'energy',100),100)::integer,stamp,stamp));
        delete from private.land_rescue where user_id=u and pet_uid=pet->>'uid';
      end loop;$c$;
  loop_new text := $d$      for rescued in select c.pet from private.land_rescue c where user_id=u and land_id=id order by created_at,pet_uid loop
        exit when jsonb_array_length(arr)>=500;
        arr:=arr||jsonb_build_array(private.land_return_pet(rescued,coalesce(private.land_int(rescued->'energy',100),100)::integer,stamp,stamp));
        delete from private.land_rescue c where c.user_id=u and c.land_id=id and c.pet_uid=rescued->>'uid';
      end loop;$d$;
begin
  if strpos(def, decl_anchor) = 0 then raise exception 'land collect rescue declaration anchor missing'; end if;
  if strpos(def, loop_anchor) = 0 then raise exception 'land collect rescue loop anchor missing'; end if;
  def := replace(def, decl_anchor, decl_new);
  def := replace(def, loop_anchor, loop_new);
  execute def;
end $fix$;
