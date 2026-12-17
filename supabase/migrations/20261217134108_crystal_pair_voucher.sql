alter table private.global_reward_vouchers
  drop constraint global_reward_vouchers_reward_kind_check,
  add constraint global_reward_vouchers_reward_kind_check check
    (reward_kind in ('ancestral_tickets','vip_annual','knowledge_bundle','land_bundle','crystal_pair'));

do $migration$
declare def text:=pg_get_functiondef('public.redeem_global_reward_voucher(text,bigint)'::regprocedure); r record;
begin
  for r in select * from (values
    ('LANDPACK[0-9A-F]{24}', 'LANDPACK[0-9A-F]{24}|DUOCRISTAL[0-9A-F]{20}'),
    ('v_totals jsonb', 'v_blue bigint; v_totals jsonb'),
    ($a$when 'land_bundle' then$a$,$b$when 'crystal_pair' then
      v_rewards:=jsonb_build_object('cr_red',20000);
    when 'land_bundle' then$b$),
    ($a$v_items := coalesce(v_idle$a$,$b$if v_voucher.reward_kind='crystal_pair' then
      if jsonb_typeof(v_idle->'bank') is distinct from 'object' then return jsonb_build_object('ok',false,'reason','save_incomplete'); end if;
      v_blue:=private.market_nonnegative_int(v_idle#>'{bank,crystals}',1000000);
      if v_blue>950000 then return jsonb_build_object('ok',false,'reason','bank_cap'); end if;
      v_blue:=coalesce(v_blue,0)+50000;
      v_idle:=jsonb_set(v_idle,'{bank,crystals}',to_jsonb(v_blue),true);
    end if;
    v_items := coalesce(v_idle$b$),
    ($a$for v_key in select key from jsonb_each(v_totals)$a$,$b$if v_blue is not null and v_data#>'{idle,bank,crystals}' is distinct from to_jsonb(v_blue) then raise exception 'bank_reward_not_saved'; end if;
    for v_key in select key from jsonb_each(v_totals)$b$),
    ($a$'items', v_totals,$a$,$b$'bank_crystals',v_blue,'items', v_totals,$b$)
  ) as t(a,b) loop
    if strpos(def,r.a)=0 then raise exception 'Missing voucher anchor: %',r.a; end if;
    def:=replace(def,r.a,r.b);
  end loop;
  execute def;
end $migration$;
insert into private.global_reward_vouchers(code_hash,reward_kind,reward_qty)
values('d72d44c469da3748b53aa6b25618a0990c60af5efeeaaef906ef64195f32e5e0','crystal_pair',1);
