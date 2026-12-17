-- Run against a migrated database; all accounts and listings are rolled back.
begin;
do $test$
declare seller uuid:=gen_random_uuid(); buyer uuid:=gen_random_uuid(); u uuid;
  item text; listing uuid; r jsonb; v bigint; n int;
begin
  foreach u in array array[seller,buyer] loop
    insert into auth.users(id,email,raw_user_meta_data) values(u,u||'@example.invalid',jsonb_build_object('username','QA'||left(u::text,14)));
    insert into public.game_saves(user_id,data) values(u,'{"idle":{"items":{"cr_red":15000},"bank":{"gold":100},"collection":[]},"team":[],"restingBench":[]}')
      on conflict(user_id) do update set data=excluded.data;
  end loop;
  foreach item in array array['ticket_land_common','ticket_land_superior'] loop
    perform set_config('request.jwt.claim.sub',seller::text,true);
    select save_version into v from public.game_saves where user_id=seller;
    r:=public.land_production_action('','buy_ticket',v,gen_random_uuid(),jsonb_build_object('category',split_part(item,'_',3)));
    if r->>'ok' is distinct from 'true' then raise exception 'buy ticket: %',r->>'reason'; end if;
    for n in 1..2 loop
      select save_version into v from public.game_saves where user_id=seller;
      r:=public.market_list_item(item,1,10,'gold',v);
      listing:=(r->>'listing_id')::uuid;
      if listing is null or (select data#>>array['idle','items',item] from public.game_saves where user_id=seller) is distinct from '0' then raise exception 'escrow: %',r; end if;
      if n=1 then
        r:=public.market_cancel_listing(listing,(r->>'server_version')::bigint);
        if (select data#>>array['idle','items',item] from public.game_saves where user_id=seller) is distinct from '1' then raise exception 'cancel: %',r; end if;
      else
        perform set_config('request.jwt.claim.sub',buyer::text,true);
        select save_version into v from public.game_saves where user_id=buyer;
        r:=public.market_buy_item(listing,v);
        if (select data#>>array['idle','items',item] from public.game_saves where user_id=buyer) is distinct from '1' then raise exception 'delivery: %',r; end if;
      end if;
    end loop;
  end loop;
end $test$;
rollback;
