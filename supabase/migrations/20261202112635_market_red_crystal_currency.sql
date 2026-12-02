-- Mercado: Cristal Vermelho substitui a moeda Safira.
-- A única oferta ativa em Safira é devolvida ao vendedor antes da troca.
-- Nenhum item ou Pokémon é apagado; o anúncio é cancelado e a custódia volta.
do $refund$
declare
  l record;
  v_data jsonb;
  v_items jsonb;
  v_col jsonb;
  v_qty bigint;
begin
  for l in select * from public.market_listings where currency = 'safira' and sold_at is null for update loop
    select data into v_data from public.game_saves where user_id = l.seller_id::uuid for update;
    if v_data is null or jsonb_typeof(v_data -> 'idle') is distinct from 'object' then
      continue;
    end if;
    if l.kind = 'item' and l.item_id is not null and coalesce(l.qty, 0) > 0 then
      v_items := coalesce(v_data #> '{idle,items}', '{}'::jsonb);
      if jsonb_typeof(v_items) is distinct from 'object' then v_items := '{}'::jsonb; end if;
      v_qty := private.market_nonnegative_int(v_items -> l.item_id, 999999);
      v_items := jsonb_set(v_items, array[l.item_id], to_jsonb(least(999999, v_qty + l.qty)), true);
      v_data := jsonb_set(v_data, '{idle,items}', v_items, true);
      update public.game_saves set data = v_data, save_version = save_version + 1 where user_id = l.seller_id::uuid;
    elsif l.kind = 'pokemon' and l.pet_data is not null then
      v_col := coalesce(v_data #> '{idle,collection}', '[]'::jsonb);
      if jsonb_typeof(v_col) is not distinct from 'array'
        and jsonb_array_length(v_col) < 500
        and not exists (select 1 from jsonb_array_elements(v_col) e where e ->> 'uid' = l.pet_data ->> 'uid') then
        v_data := jsonb_set(v_data, '{idle,collection}', v_col || jsonb_build_array(l.pet_data), true);
        update public.game_saves set data = v_data, save_version = save_version + 1 where user_id = l.seller_id::uuid;
      else
        -- Nunca apaga a custódia se a Coleção não puder receber o Pokémon.
        continue;
      end if;
    else
      continue;
    end if;
    delete from public.market_listings where id = l.id;
  end loop;
  -- Vendas antigas ainda não pagas passam a pagar em Cristal Vermelho.
  update public.market_listings
    set currency = 'redcrystal'
    where currency = 'safira' and sold_at is not null and not payout_claimed;
end;
$refund$;

create or replace function public.market_list_item(
  p_item_id text, p_qty integer, p_price bigint, p_currency text, p_expected_version bigint
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_save public.game_saves%rowtype;
  v_data jsonb; v_items jsonb; v_qty bigint; v_name text; v_id uuid; v_version bigint;
begin
  if v_uid is null then return jsonb_build_object('ok',false,'reason','unauthenticated'); end if;
  if p_item_id is null or not(p_item_id = any(private.market_item_ids())) then
    return jsonb_build_object('ok',false,'reason','invalid_item');
  end if;
  if p_qty is null or p_qty not between 1 and 999999 or p_price is null
    or p_price not between 1 and 50000000 or p_currency is null or p_currency not in ('gold','crystal','redcrystal')
    or (p_currency <> 'gold' and p_price > 1000000) then
    return jsonb_build_object('ok',false,'reason','invalid_listing');
  end if;
  select * into v_save from public.game_saves where user_id = v_uid for update;
  if not found or jsonb_typeof(v_save.data -> 'idle') is distinct from 'object' then
    return jsonb_build_object('ok',false,'reason','save_incomplete');
  end if;
  if p_expected_version is null or v_save.save_version <> p_expected_version then return jsonb_build_object('ok',false,'reason','stale'); end if;
  if (select count(*) from public.market_listings where seller_id = v_uid::text and sold_at is null) >= 100 then
    return jsonb_build_object('ok',false,'reason','listing_cap');
  end if;
  v_data := v_save.data;
  v_items := coalesce(v_data #> '{idle,items}','{}');
  v_qty := private.market_nonnegative_int(v_items -> p_item_id,999999);
  if v_qty < p_qty then return jsonb_build_object('ok',false,'reason','insufficient_items'); end if;
  select left(coalesce(nullif(btrim(username),''),'Treinador'),24) into v_name from public.profiles where id = v_uid;
  insert into public.market_listings(seller_id,seller_name,kind,item_id,qty,price,currency)
    values(v_uid::text,coalesce(v_name,'Treinador'),'item',p_item_id,p_qty,p_price,p_currency) returning id into v_id;
  v_items := jsonb_set(v_items,array[p_item_id],to_jsonb(v_qty - p_qty),true);
  v_data := jsonb_set(v_data,'{idle,items}',v_items,true);
  update public.game_saves set data=v_data,save_version=save_version+1 where user_id=v_uid returning save_version into v_version;
  return jsonb_build_object('ok',true,'server_version',v_version,'listing_id',v_id,'item_qty',v_qty-p_qty);
end;
$$;


create or replace function public.market_pokemon(
  p_action text, p_expected_version bigint, p_listing_id uuid default null,
  p_pet_uid text default null, p_price bigint default null, p_currency text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_save public.game_saves%rowtype;
  v_listing public.market_listings%rowtype;
  v_data jsonb; v_col jsonb; v_bench jsonb; v_pet jsonb; v_live jsonb; v_items jsonb; v_bank jsonb;
  v_gold bigint; v_crystals bigint; v_redcrystal bigint; v_version bigint; v_id uuid; v_name text;
  v_starter text; v_removed text; v_now bigint := floor(extract(epoch from clock_timestamp())*1000)::bigint;
begin
  if v_uid is null then return jsonb_build_object('ok',false,'reason','unauthenticated'); end if;
  if p_action is null or p_action not in ('list','buy','cancel','claim') then return jsonb_build_object('ok',false,'reason','invalid_action'); end if;
  if p_action <> 'list' then
    select * into v_listing from public.market_listings where id=p_listing_id for update;
    if not found then return jsonb_build_object('ok',false,'reason','listing_unavailable'); end if;
    if p_action = 'claim' then
      if v_listing.kind not in ('item','pokemon') or v_listing.seller_id <> v_uid::text
        or v_listing.sold_at is null or v_listing.payout_claimed then
        return jsonb_build_object('ok',false,'reason','payout_unavailable');
      end if;
    else
      if v_listing.kind <> 'pokemon' or v_listing.sold_at is not null then
        return jsonb_build_object('ok',false,'reason','listing_unavailable');
      end if;
      if p_action='buy' and v_listing.seller_id=v_uid::text then return jsonb_build_object('ok',false,'reason','own_listing'); end if;
      if p_action='cancel' and v_listing.seller_id<>v_uid::text then return jsonb_build_object('ok',false,'reason','not_owner'); end if;
    end if;
    if v_listing.price < 1 or v_listing.currency not in ('gold','crystal','redcrystal') then
      return jsonb_build_object('ok',false,'reason','invalid_listing');
    end if;
  end if;
  select * into v_save from public.game_saves where user_id=v_uid for update;
  if not found or jsonb_typeof(v_save.data -> 'idle') is distinct from 'object'
    or jsonb_typeof(v_save.data -> 'team') is distinct from 'array' then
    return jsonb_build_object('ok',false,'reason','save_incomplete');
  end if;
  if p_expected_version is null or p_expected_version<>v_save.save_version then return jsonb_build_object('ok',false,'reason','stale'); end if;
  v_data := v_save.data;
  v_col := coalesce(v_data #> '{idle,collection}','[]');
  v_bench := coalesce(v_data -> 'restingBench','[]');
  v_items := coalesce(v_data #> '{idle,items}','{}');
  v_bank := coalesce(v_data #> '{idle,bank}','{}');
  if jsonb_typeof(v_col) <> 'array' or jsonb_typeof(v_bench) <> 'array' or jsonb_typeof(v_items) <> 'object' or jsonb_typeof(v_bank) <> 'object' then
    return jsonb_build_object('ok',false,'reason','save_incomplete');
  end if;
  v_gold := private.market_nonnegative_int(v_bank->'gold',50000000);
  v_crystals := private.market_nonnegative_int(v_bank->'crystals',1000000);
  v_redcrystal := private.market_nonnegative_int(v_items->'cr_red',1000000);
  if p_action='list' then
    if p_pet_uid is null or length(p_pet_uid) not between 1 and 200 or p_price is null or p_price not between 1 and 50000000
      or p_currency is null or p_currency not in ('gold','crystal','redcrystal') or (p_currency<>'gold' and p_price>1000000) then
      return jsonb_build_object('ok',false,'reason','invalid_listing');
    end if;
    select e into v_pet from jsonb_array_elements(v_col) e where e->>'uid'=p_pet_uid limit 1;
    select e into v_live from jsonb_array_elements(v_bench) e where e->>'uid'=p_pet_uid limit 1;
    v_pet := coalesce(v_pet,'{}') || coalesce(v_live,'{}');
    if v_pet->>'uid' is distinct from p_pet_uid or coalesce(v_pet->>'species','') !~ '^[a-z0-9_]{1,80}$'
      or private.market_nonnegative_int(v_pet->'level',1000000)<1 then
      return jsonb_build_object('ok',false,'reason','pokemon_unavailable');
    end if;
    select pet_uid into v_starter from private.market_starter_locks where user_id=v_uid;
    if p_pet_uid=coalesce(v_starter,private.market_initial_uid(v_data)) or v_pet->>'isStarter'='true' or v_pet->>'event'='starter' then
      return jsonb_build_object('ok',false,'reason','starter_not_tradeable');
    end if;
    if v_pet->>'locked'='true' then return jsonb_build_object('ok',false,'reason','pokemon_locked'); end if;
    if exists(select 1 from jsonb_array_elements(v_data->'team') e where e->>'uid'=p_pet_uid)
      or v_data #>> '{idle,pvpFaintedLeader,uid}'=p_pet_uid then
      return jsonb_build_object('ok',false,'reason','pokemon_in_team');
    end if;
    if private.market_nonnegative_int(v_pet->'azulRestUntil',9000000000000)>v_now then
      return jsonb_build_object('ok',false,'reason','pokemon_resting');
    end if;
    if exists(select 1 from public.market_listings where kind='pokemon' and pet_data->>'uid'=p_pet_uid) then
      return jsonb_build_object('ok',false,'reason','pokemon_unavailable');
    end if;
    if (select count(*) from public.market_listings where seller_id=v_uid::text and sold_at is null)>=100 then
      return jsonb_build_object('ok',false,'reason','listing_cap');
    end if;
    select left(coalesce(nullif(btrim(username),''),'Treinador'),24) into v_name from public.profiles where id=v_uid;
    insert into public.market_listings(seller_id,seller_name,kind,pet_data,qty,price,currency)
      values(v_uid::text,coalesce(v_name,'Treinador'),'pokemon',v_pet,1,p_price,p_currency) returning id into v_id;
    select coalesce(jsonb_agg(e),'[]') into v_col from jsonb_array_elements(v_col) e where e->>'uid'<>p_pet_uid;
    select coalesce(jsonb_agg(e),'[]') into v_bench from jsonb_array_elements(v_bench) e where e->>'uid'<>p_pet_uid;
    v_data := jsonb_set(v_data,'{idle,collection}',v_col,true);
    v_data := jsonb_set(v_data,'{restingBench}',v_bench,true);
    v_removed := p_pet_uid;
    v_pet := null;
  elsif p_action in ('buy','cancel') then
    if jsonb_array_length(v_col)>=500 then return jsonb_build_object('ok',false,'reason','collection_full'); end if;
    v_pet := v_listing.pet_data;
    if jsonb_typeof(v_pet) is distinct from 'object' or nullif(v_pet->>'uid','') is null then
      return jsonb_build_object('ok',false,'reason','invalid_listing');
    end if;
    if p_action='buy' then
      if v_listing.currency='gold' then
        if v_gold<v_listing.price then return jsonb_build_object('ok',false,'reason','insufficient_funds'); end if;
        v_gold := v_gold-v_listing.price;
      elsif v_listing.currency='crystal' then
        if v_crystals<v_listing.price then return jsonb_build_object('ok',false,'reason','insufficient_funds'); end if;
        v_crystals := v_crystals-v_listing.price;
      else
        if v_redcrystal<v_listing.price then return jsonb_build_object('ok',false,'reason','insufficient_funds'); end if;
        v_redcrystal := v_redcrystal-v_listing.price;
      end if;
      v_pet := v_pet || jsonb_build_object('uid','bought-'||gen_random_uuid()::text,'purchasedAt',v_now,'marketListingId',v_listing.id);
      update public.market_listings set buyer_id=v_uid::text,sold_at=clock_timestamp(),updated_at=clock_timestamp() where id=v_listing.id;
    else
      -- Excluir a custódia ANTES de atualizar o save (o trigger bloqueia restaurações).
      delete from public.market_listings where id=v_listing.id;
    end if;
    if exists(select 1 from jsonb_array_elements(v_col) e where e->>'uid'=v_pet->>'uid') then
      raise exception 'market_duplicate_pokemon';
    end if;
    v_pet := v_pet || jsonb_build_object('capturedAt',coalesce(v_pet->'capturedAt',to_jsonb(v_now)));
    v_col := v_col || jsonb_build_array(v_pet);
    v_data := jsonb_set(v_data,'{idle,collection}',v_col,true);
    if not coalesce(v_data #> '{idle,caughtSpecies}','[]') @> jsonb_build_array(v_pet->>'species') then
      v_data := jsonb_set(v_data,'{idle,caughtSpecies}',coalesce(v_data #> '{idle,caughtSpecies}','[]')||jsonb_build_array(v_pet->>'species'),true);
    end if;
    if not coalesce(v_data #> '{idle,seenSpecies}','[]') @> jsonb_build_array(v_pet->>'species') then
      v_data := jsonb_set(v_data,'{idle,seenSpecies}',coalesce(v_data #> '{idle,seenSpecies}','[]')||jsonb_build_array(v_pet->>'species'),true);
    end if;
  else
    if v_listing.currency='gold' then
      if v_gold>50000000-v_listing.price then return jsonb_build_object('ok',false,'reason','balance_cap'); end if;
      v_gold := v_gold+v_listing.price;
    elsif v_listing.currency='crystal' then
      if v_crystals>1000000-v_listing.price then return jsonb_build_object('ok',false,'reason','balance_cap'); end if;
      v_crystals := v_crystals+v_listing.price;
    else
      if v_redcrystal>1000000-v_listing.price then return jsonb_build_object('ok',false,'reason','balance_cap'); end if;
      v_redcrystal := v_redcrystal+v_listing.price;
    end if;
    update public.market_listings set payout_claimed=true,updated_at=clock_timestamp() where id=v_listing.id;
  end if;
  v_bank := v_bank || jsonb_build_object('gold',v_gold,'crystals',v_crystals);
  v_items := jsonb_set(v_items,'{cr_red}',to_jsonb(v_redcrystal),true);
  v_data := jsonb_set(v_data,'{idle,bank}',v_bank,true);
  v_data := jsonb_set(v_data,'{idle,items}',v_items,true);
  v_data := jsonb_set(v_data,'{savedAt}',to_jsonb(v_now),true);
  update public.game_saves set data=v_data,save_version=save_version+1 where user_id=v_uid returning save_version into v_version;
  return jsonb_build_object('ok',true,'server_version',v_version,'listing_id',v_id,
    'removed_uid',v_removed,'pet_data',v_pet,'gold',v_gold,'crystals',v_crystals,'redcrystal',v_redcrystal);
end;
$$;

create or replace function public.market_buy_item(
  p_listing_id uuid,
  p_expected_version bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_listing public.market_listings%rowtype;
  v_save public.game_saves%rowtype;
  v_data jsonb;
  v_idle jsonb;
  v_items jsonb;
  v_bank jsonb;
  v_item_qty bigint;
  v_gold bigint;
  v_crystals bigint;
  v_redcrystal bigint;
  v_price bigint;
  v_new_version bigint;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'reason', 'unauthenticated'); end if;
  select * into v_listing
    from public.market_listings
    where id = p_listing_id and kind = 'item' and sold_at is null
    for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'listing_unavailable'); end if;
  if v_listing.seller_id = v_uid::text then
    return jsonb_build_object('ok', false, 'reason', 'own_listing');
  end if;
  if v_listing.item_id is null
    or coalesce(v_listing.qty, 0) < 1
    or coalesce(v_listing.price, 0) < 1
    or v_listing.currency is null or v_listing.currency not in ('gold', 'crystal', 'redcrystal')
  then
    return jsonb_build_object('ok', false, 'reason', 'listing_unavailable');
  end if;

  select * into v_save from public.game_saves where user_id = v_uid for update;
  if not found or jsonb_typeof(v_save.data -> 'idle') <> 'object' then
    return jsonb_build_object('ok', false, 'reason', 'save_incomplete');
  end if;
  if v_save.save_version <> p_expected_version then
    return jsonb_build_object('ok', false, 'reason', 'stale');
  end if;

  v_data := v_save.data;
  v_idle := v_data -> 'idle';
  v_items := coalesce(v_idle -> 'items', '{}'::jsonb);
  v_bank := coalesce(v_idle -> 'bank', '{}'::jsonb);
  if jsonb_typeof(v_items) <> 'object' then v_items := '{}'::jsonb; end if;
  if jsonb_typeof(v_bank) <> 'object' then v_bank := '{}'::jsonb; end if;
  v_gold := private.market_nonnegative_int(v_bank -> 'gold', 50000000);
  v_crystals := private.market_nonnegative_int(v_bank -> 'crystals', 1000000);
  v_redcrystal := private.market_nonnegative_int(v_items -> 'cr_red', 1000000);
  v_price := v_listing.price::bigint;
  v_item_qty := private.market_nonnegative_int(v_items -> v_listing.item_id, 999999);
  if v_item_qty > 999999 - v_listing.qty then
    return jsonb_build_object('ok', false, 'reason', 'inventory_cap');
  end if;

  if v_listing.currency = 'gold' then
    if v_gold < v_price then return jsonb_build_object('ok', false, 'reason', 'insufficient_funds'); end if;
    v_gold := v_gold - v_price;
  elsif v_listing.currency = 'crystal' then
    if v_crystals < v_price then return jsonb_build_object('ok', false, 'reason', 'insufficient_funds'); end if;
    v_crystals := v_crystals - v_price;
  else
    if v_redcrystal < v_price then return jsonb_build_object('ok', false, 'reason', 'insufficient_funds'); end if;
    v_redcrystal := v_redcrystal - v_price;
  end if;

  v_items := jsonb_set(v_items, array[v_listing.item_id], to_jsonb(v_item_qty + v_listing.qty), true);
  v_items := jsonb_set(v_items, '{cr_red}', to_jsonb(v_redcrystal), true);
  v_bank := jsonb_set(v_bank, '{gold}', to_jsonb(v_gold), true);
  v_bank := jsonb_set(v_bank, '{crystals}', to_jsonb(v_crystals), true);
  v_idle := jsonb_set(v_idle, '{items}', v_items, true);
  v_idle := jsonb_set(v_idle, '{bank}', v_bank, true);
  v_data := jsonb_set(v_data, '{idle}', v_idle, true);
  update public.game_saves
    set data = v_data, save_version = save_version + 1
    where user_id = v_uid
    returning save_version into v_new_version;

  update public.market_listings
    set buyer_id = v_uid::text,
        sold_at = clock_timestamp(),
        payout_claimed = false,
        updated_at = clock_timestamp()
    where id = v_listing.id;

  return jsonb_build_object(
    'ok', true,
    'server_version', v_new_version,
    'item_qty', v_item_qty + v_listing.qty,
    'gold', v_gold,
    'crystals', v_crystals,
    'redcrystal', v_redcrystal
  );
end;
$$;


create or replace function public.market_claim_payout(
  p_listing_id uuid,
  p_expected_version bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_listing public.market_listings%rowtype;
  v_save public.game_saves%rowtype;
  v_data jsonb;
  v_idle jsonb;
  v_items jsonb;
  v_bank jsonb;
  v_gold bigint;
  v_crystals bigint;
  v_redcrystal bigint;
  v_price bigint;
  v_new_version bigint;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'reason', 'unauthenticated'); end if;
  select * into v_listing
    from public.market_listings
    where id = p_listing_id
      and kind = 'item'
      and seller_id = v_uid::text
      and sold_at is not null
      and payout_claimed = false
    for update;
  if not found then return jsonb_build_object('ok', false, 'reason', 'payout_unavailable'); end if;
  if coalesce(v_listing.price, 0) < 1
    or v_listing.currency is null or v_listing.currency not in ('gold', 'crystal', 'redcrystal')
  then
    return jsonb_build_object('ok', false, 'reason', 'payout_unavailable');
  end if;

  select * into v_save from public.game_saves where user_id = v_uid for update;
  if not found or jsonb_typeof(v_save.data -> 'idle') <> 'object' then
    return jsonb_build_object('ok', false, 'reason', 'save_incomplete');
  end if;
  if v_save.save_version <> p_expected_version then
    return jsonb_build_object('ok', false, 'reason', 'stale');
  end if;

  v_data := v_save.data;
  v_idle := v_data -> 'idle';
  v_items := coalesce(v_idle -> 'items', '{}'::jsonb);
  v_bank := coalesce(v_idle -> 'bank', '{}'::jsonb);
  if jsonb_typeof(v_items) <> 'object' then v_items := '{}'::jsonb; end if;
  if jsonb_typeof(v_bank) <> 'object' then v_bank := '{}'::jsonb; end if;
  v_gold := private.market_nonnegative_int(v_bank -> 'gold', 50000000);
  v_crystals := private.market_nonnegative_int(v_bank -> 'crystals', 1000000);
  v_redcrystal := private.market_nonnegative_int(v_items -> 'cr_red', 1000000);
  v_price := v_listing.price::bigint;

  if v_listing.currency = 'gold' then
    if v_gold > 50000000 - v_price then return jsonb_build_object('ok', false, 'reason', 'balance_cap'); end if;
    v_gold := v_gold + v_price;
  elsif v_listing.currency = 'crystal' then
    if v_crystals > 1000000 - v_price then return jsonb_build_object('ok', false, 'reason', 'balance_cap'); end if;
    v_crystals := v_crystals + v_price;
  else
    if v_redcrystal > 1000000 - v_price then return jsonb_build_object('ok', false, 'reason', 'balance_cap'); end if;
    v_redcrystal := v_redcrystal + v_price;
  end if;

  v_items := jsonb_set(v_items, '{cr_red}', to_jsonb(v_redcrystal), true);
  v_bank := jsonb_set(v_bank, '{gold}', to_jsonb(v_gold), true);
  v_bank := jsonb_set(v_bank, '{crystals}', to_jsonb(v_crystals), true);
  v_idle := jsonb_set(v_idle, '{items}', v_items, true);
  v_idle := jsonb_set(v_idle, '{bank}', v_bank, true);
  v_data := jsonb_set(v_data, '{idle}', v_idle, true);
  update public.game_saves
    set data = v_data, save_version = save_version + 1
    where user_id = v_uid
    returning save_version into v_new_version;

  update public.market_listings
    set payout_claimed = true, updated_at = clock_timestamp()
    where id = v_listing.id;

  return jsonb_build_object(
    'ok', true,
    'server_version', v_new_version,
    'gold', v_gold,
    'crystals', v_crystals,
    'redcrystal', v_redcrystal
  );
end;
$$;


revoke all on function public.market_list_item(text,integer,bigint,text,bigint) from public, anon;
revoke all on function public.market_pokemon(text,bigint,uuid,text,bigint,text) from public, anon;
revoke all on function public.market_buy_item(uuid,bigint) from public, anon;
revoke all on function public.market_claim_payout(uuid,bigint) from public, anon;
grant execute on function public.market_list_item(text,integer,bigint,text,bigint) to authenticated;
grant execute on function public.market_pokemon(text,bigint,uuid,text,bigint,text) to authenticated;
grant execute on function public.market_buy_item(uuid,bigint) to authenticated;
grant execute on function public.market_claim_payout(uuid,bigint) to authenticated;
