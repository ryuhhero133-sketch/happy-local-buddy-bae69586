update private.land_category_rules set max_lands=6 where category in ('common','superior');
update private.land_mining_yields set red_per_day=8, gold_per_day=500, crystals_per_day=10 where pet_class='mythic';

alter table private.global_reward_vouchers
  drop constraint global_reward_vouchers_reward_kind_check,
  drop constraint global_reward_vouchers_check,
  add constraint global_reward_vouchers_reward_kind_check check(reward_kind in ('ancestral_tickets','vip_annual','knowledge_bundle','land_bundle')),
  add constraint global_reward_vouchers_check check(reward_qty=case reward_kind when 'ancestral_tickets' then 2 else 1 end);
insert into private.global_reward_vouchers(code_hash,reward_kind,reward_qty)
values('48643b35ccca263e3dfce3abea8d6b8bd3038bb6ea2d274702e2566c6c53d776','land_bundle',1);

-- Extend the existing locked save transactions. Abort on schema drift.
do $migration$
declare f regprocedure; def text; r record;
begin
for f in select unnest(array[
  'public.land_production_action(text,text,bigint,uuid,jsonb)'::regprocedure,
  'private.guard_land_production_save()'::regprocedure,
  'public.redeem_global_reward_voucher(text,bigint)'::regprocedure]) loop
  def:=pg_get_functiondef(f);
  for r in select a,b from (values
    ('land_production_action',$a$'status','buy','create'$a$,$b$'status','buy_ticket','buy','create'$b$),
    ('land_production_action',$a$if p_action in ('buy','create','ticket') then$a$,$b$
    if p_action='buy_ticket' then
      cat:=p_payload->>'category';
      select * into strict cr from private.land_category_rules where category=cat;
      if (select count(*) from private.land_properties where user_id=u)>=cr.max_lands then raise exception 'land_limit'; end if;
      if private.land_int(items->'cr_red')<cr.price_red then raise exception 'land_red_crystals_required'; end if;
      if private.land_int(items->('ticket_land_'||cat))>=999999 then raise exception 'land_inventory_full'; end if;
      items:=private.land_add(private.land_add(items,'cr_red',-cr.price_red),'ticket_land_'||cat,1);
      id:='';
    end if;
    if p_action in ('buy','create','ticket') then$b$),
    ('land_production_action',$a$if p_action='ticket' then$a$,$b$if p_action='ticket' then
      if (select count(*) from private.land_properties where user_id=u)>=6 then raise exception 'land_limit'; end if;$b$),
    ('land_production_action',$a$if private.land_int(items->'cr_red')<cr.price_red then
        return jsonb_build_object('ok',false,'reason','land_red_crystals_required');$a$,$b$if private.land_int(items->('ticket_land_'||cat))<1 then
        return jsonb_build_object('ok',false,'reason','land_ticket_required');$b$),
    ('land_production_action',$a$items:=private.land_add(items,'cr_red',-cr.price_red);$a$,$b$items:=private.land_add(items,'ticket_land_'||cat,-1);$b$),
    ('land_production_action',$a$p_action not in ('buy','create','ticket','fruit','fuse')$a$,$b$p_action not in ('buy_ticket','buy','create','ticket','fruit','fuse')$b$),
    ('land_production_action',$a$if coalesce(id,'')='' and p_action in ('fruit','fuse')$a$,$b$if coalesce(id,'')='' and p_action in ('buy_ticket','fruit','fuse')$b$),
    ('land_production_action',$a$select pet into pet from private.land_team_plans$a$,$b$select q.pet into pet from private.land_team_plans q$b$),
    ('guard_land_production_save',$a$if not permitted then$a$,$b$if not permitted then
      foreach k in array array['ticket_land_common','ticket_land_superior'] loop
        new.data:=jsonb_set(new.data,'{idle,items}',coalesce(new.data#>'{idle,items}','{}')||
          jsonb_build_object(k,case when tg_op='UPDATE' then private.land_int(old.data#>array['idle','items',k]) else 0 end),true);
      end loop;$b$),
    ('redeem_global_reward_voucher','YHYWH[0-9]{6}', 'YHYWH[0-9]{6}|LANDPACK[0-9A-F]{24}'),
    ('redeem_global_reward_voucher',$a$when 'knowledge_bundle' then$a$,$b$when 'land_bundle' then
      v_rewards:=jsonb_build_object('ticket_land_superior',6,'cr_red',30000);
    when 'knowledge_bundle' then$b$),
    ('redeem_global_reward_voucher',$a$if v_voucher.reward_kind = 'knowledge_bundle' then$a$,$b$if v_voucher.reward_kind in ('knowledge_bundle','land_bundle') then$b$)
  ) t(fn,a,b) where fn=(select proname from pg_proc where oid=f) loop
    if strpos(def,r.a)=0 then raise exception 'Migration anchor missing: %',r.a; end if;
    def:=replace(def,r.a,r.b);
  end loop;
  execute def;
end loop;
end $migration$;
