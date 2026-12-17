-- Use the existing protected-item transfer for listing, delivery and cancellation.
do $market$
declare
  fn regprocedure;
  def text;
  anchor constant text := $ids$'knowledge_fruit','knowledge_fruit_superior'$ids$;
begin
  foreach fn in array array[
    'private.market_item_ids()'::regprocedure,
    'public.market_list_item(text,integer,bigint,text,bigint)'::regprocedure,
    'public.market_buy_item(uuid,bigint)'::regprocedure,
    'public.market_cancel_listing(uuid,bigint)'::regprocedure
  ] loop
    def := pg_get_functiondef(fn);
    if strpos(def,anchor)=0 then raise exception 'Missing protected-item list: %',fn; end if;
    execute replace(def,anchor,anchor||$ids$,'ticket_land_common','ticket_land_superior'$ids$);
  end loop;
end $market$;
