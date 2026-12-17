create function private.land_apply_queued_workers(u uuid,id text,at_time timestamptz)
returns void language plpgsql set search_path='' as $$
declare q private.land_team_plans%rowtype; w private.land_workers%rowtype;
begin
  for q in select * from private.land_team_plans t where t.user_id=u and t.land_id=id order by t.slot for update loop
    delete from private.land_workers t where t.user_id=u and t.land_id=id and t.slot=q.slot returning * into w;
    if found then
      insert into private.land_rescue(user_id,pet_uid,land_id,pet,created_at)
        values(u,w.pet_uid,id,private.land_return_pet(w.pet,w.energy,w.assigned_at,at_time),at_time);
      update private.land_pet_care set released_at=at_time,energy=w.energy,injured=w.injured where user_id=u and pet_uid=w.pet_uid;
    end if;
    delete from private.land_team_plans t where t.user_id=u and t.land_id=id and t.slot=q.slot;
    if q.pet_uid is not null then
      insert into private.land_workers(user_id,land_id,slot,pet_uid,pet,energy,injured,activity,assigned_at,pet_class,pet_species,pet_rarity,pet_elements,pet_shiny)
        values(u,id,q.slot,q.pet_uid,q.pet,q.energy,coalesce((select injured from private.land_pet_care where user_id=u and pet_uid=q.pet_uid),q.injured),q.activity,at_time,q.pet_class,q.pet_species,q.pet_rarity,q.pet_elements,q.pet_shiny);
    end if;
  end loop;
end;
$$;
revoke all on function private.land_apply_queued_workers(uuid,text,timestamptz) from public,anon,authenticated;
do $migration$
declare def text:=pg_get_functiondef('private.land3_reconcile(uuid,text,timestamptz)'::regprocedure);
a text:='exit when l.cycle_ends_at is null or l.cycle_ends_at>p_now;';
b text:='if l.enabled and exists(select 1 from private.land_workers';
begin
  if strpos(def,a)=0 or strpos(def,b)=0 then raise exception 'Unexpected reconciliation body'; end if;
  def:=replace(def,a,'if l.cycle_ends_at is null then
    perform private.land_apply_queued_workers(p_uid,p_id,p_now); exit; end if;
    exit when l.cycle_ends_at>p_now;');
  execute replace(def,b,'perform private.land_apply_queued_workers(p_uid,p_id,l.last_processed_at);
    '||b);
end $migration$;
