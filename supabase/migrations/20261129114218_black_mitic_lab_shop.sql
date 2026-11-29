-- Loja do Laboratório: 3.000 CR vermelhos -> 1 ticket -> 1 ovo escolhido.
-- Wallet/ovos privados impedem inventar tickets, espécies ou reabrir ovos.
create table private.black_mitic_lab_wallets (
  user_id uuid primary key references auth.users(id) on delete cascade,
  tickets integer not null default 0 check (tickets between 0 and 999999)
);
create table private.black_mitic_lab_eggs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  species text not null check (species in (
    'charizard','charizard_shiny','raichu','dragonite','dragonite_shiny',
    'lapras','gengar','venusaur','blastoise'
  )),
  traits jsonb not null check (jsonb_typeof(traits) = 'array' and jsonb_array_length(traits) = 7),
  created_at timestamptz not null default now(),
  activated_at timestamptz
);
create index black_mitic_lab_eggs_owner on private.black_mitic_lab_eggs(user_id);
create index black_mitic_lab_eggs_pending on private.black_mitic_lab_eggs(user_id, created_at)
  where activated_at is null;
create table private.black_mitic_lab_requests (
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, request_id)
);
alter table private.black_mitic_lab_wallets enable row level security;
alter table private.black_mitic_lab_eggs enable row level security;
alter table private.black_mitic_lab_requests enable row level security;
revoke all on private.black_mitic_lab_wallets, private.black_mitic_lab_eggs,
  private.black_mitic_lab_requests from public, anon, authenticated;

create or replace function public.black_mitic_lab_status()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'tickets', coalesce((select tickets from private.black_mitic_lab_wallets where user_id = auth.uid()), 0),
    'eggs', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'species', species) order by created_at, id)
      from private.black_mitic_lab_eggs where user_id = auth.uid() and activated_at is null
    ), '[]'::jsonb)
  ) where auth.uid() is not null;
$$;

create or replace function public.black_mitic_lab_action(
  p_action text, p_expected_version bigint, p_request_id uuid,
  p_species text default null, p_egg_id uuid default null
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_save public.game_saves%rowtype;
  v_data jsonb;
  v_idle jsonb;
  v_items jsonb;
  v_wallet integer;
  v_red bigint;
  v_version bigint;
  v_stamp bigint;
  v_pending jsonb;
  v_entry jsonb := null;
  v_collection jsonb;
  v_egg private.black_mitic_lab_eggs%rowtype;
  v_traits jsonb;
  v_element text;
  v_species text;
begin
  if v_uid is null then return jsonb_build_object('ok', false, 'reason', 'unauthenticated'); end if;
  if p_action is null or p_action not in ('buy_ticket','choose_egg','activate_egg') or p_request_id is null then
    return jsonb_build_object('ok', false, 'reason', 'invalid_action');
  end if;
  select * into v_save from public.game_saves where user_id = v_uid for update;
  if not found or jsonb_typeof(v_save.data -> 'idle') is distinct from 'object'
    or jsonb_typeof(v_save.data -> 'team') is distinct from 'array'
    or jsonb_typeof(v_save.data -> 'restingBench') is distinct from 'array' then
    return jsonb_build_object('ok', false, 'reason', 'save_incomplete');
  end if;
  if p_expected_version is null or v_save.save_version <> p_expected_version then
    return jsonb_build_object('ok', false, 'reason', 'stale');
  end if;
  if exists (select 1 from private.black_mitic_lab_requests where user_id = v_uid and request_id = p_request_id) then
    return jsonb_build_object('ok', false, 'reason', 'already_processed');
  end if;
  v_data := v_save.data;
  v_idle := v_data -> 'idle';
  v_items := v_idle -> 'items';
  if jsonb_typeof(v_items) is distinct from 'object' then v_items := '{}'::jsonb; end if;
  v_red := coalesce(private.red_crystal_cash_nonnegative_int(v_items -> 'cr_red', 999999), 0);
  select tickets into v_wallet from private.black_mitic_lab_wallets where user_id = v_uid;
  v_wallet := coalesce(v_wallet, 0);

  case p_action
    when 'buy_ticket' then
      if v_red < 3000 then return jsonb_build_object('ok', false, 'reason', 'insufficient_red_crystals'); end if;
      if v_wallet >= 999999 then return jsonb_build_object('ok', false, 'reason', 'inventory_cap'); end if;
      v_red := v_red - 3000;
      v_wallet := v_wallet + 1;
    when 'choose_egg' then
      if p_species is null or p_species not in (
        'charizard','charizard_shiny','raichu','dragonite','dragonite_shiny',
        'lapras','gengar','venusaur','blastoise'
      ) then return jsonb_build_object('ok', false, 'reason', 'invalid_species'); end if;
      if v_wallet < 1 then return jsonb_build_object('ok', false, 'reason', 'insufficient_tickets'); end if;
      if (select count(*) from private.black_mitic_lab_eggs where user_id = v_uid and activated_at is null)
        + coalesce(private.red_crystal_cash_nonnegative_int(v_items -> 'black_mitic_egg', 999999), 0) >= 6 then
        return jsonb_build_object('ok', false, 'reason', 'incubator_full');
      end if;
      -- Sorteio servidor: 7 distintos do mesmo pool dos Black Mitic existentes.
      select jsonb_agg(trait) into v_traits from (
        select trait from unnest(array[
          'alpha','prismatico','ceifador','eterno','dourado',
          'eletrizado','precioso','prodigio','mistico','esquivo','vampirico','colosso',
          'sabio','curador','brutal','guardiao'
        ]) trait order by random() limit 7
      ) picked;
      insert into private.black_mitic_lab_eggs(user_id, species, traits)
        values (v_uid, p_species, v_traits);
      v_wallet := v_wallet - 1;
    when 'activate_egg' then
      select * into v_egg from private.black_mitic_lab_eggs
        where id = p_egg_id and user_id = v_uid and activated_at is null for update;
      if not found then return jsonb_build_object('ok', false, 'reason', 'egg_unavailable'); end if;
      v_collection := v_idle -> 'collection';
      if jsonb_typeof(v_collection) is distinct from 'array' then v_collection := '[]'::jsonb; end if;
      if jsonb_array_length(v_collection) >= 500 then
        return jsonb_build_object('ok', false, 'reason', 'collection_full');
      end if;
      if exists (select 1 from jsonb_array_elements(v_collection) e where e ->> 'uid' = v_egg.id::text)
        or exists (select 1 from jsonb_array_elements(v_data -> 'team') e where e ->> 'uid' = v_egg.id::text)
        or exists (select 1 from jsonb_array_elements(v_data -> 'restingBench') e where e ->> 'uid' = v_egg.id::text) then
        return jsonb_build_object('ok', false, 'reason', 'egg_unavailable');
      end if;
      v_species := v_egg.species;
      v_element := case when v_species like 'charizard%' then 'fire'
        when v_species like 'dragonite%' then 'dragon'
        when v_species in ('lapras','blastoise') then 'water'
        when v_species = 'raichu' then 'electric'
        when v_species = 'venusaur' then 'grass' else 'dark' end;
      v_stamp := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
      v_entry := jsonb_build_object(
        'uid', v_egg.id, 'species', v_species, 'level', 100, 'xp', 0,
        'rarity', 'mythic_shiny', 'traits', v_egg.traits, 'capturedAt', v_stamp,
        'event', 'black_mitic_plus:' || v_element || ':lab'
      );
      v_idle := jsonb_set(v_idle, '{collection}', v_collection || jsonb_build_array(v_entry), true);
      foreach v_element in array array['seenSpecies','caughtSpecies'] loop
        v_collection := v_idle -> v_element;
        if jsonb_typeof(v_collection) is distinct from 'array' then v_collection := '[]'::jsonb; end if;
        if not v_collection @> jsonb_build_array(v_species) then
          v_idle := jsonb_set(v_idle, array[v_element], v_collection || jsonb_build_array(v_species), true);
        end if;
      end loop;
      if jsonb_typeof(v_idle -> 'totals') is distinct from 'object' then
        v_idle := jsonb_set(v_idle, '{totals}', '{}'::jsonb);
      end if;
      v_idle := jsonb_set(v_idle, '{totals,captured}',
        to_jsonb(coalesce(private.red_crystal_cash_nonnegative_int(v_idle #> '{totals,captured}', 2147483646),0) + 1), true);
      update private.black_mitic_lab_eggs set activated_at = now() where id = v_egg.id;
  end case;

  insert into private.black_mitic_lab_wallets(user_id, tickets) values (v_uid, v_wallet)
    on conflict (user_id) do update set tickets = excluded.tickets;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'species', species) order by created_at, id), '[]'::jsonb)
    into v_pending from private.black_mitic_lab_eggs where user_id = v_uid and activated_at is null;
  v_items := v_items || jsonb_build_object(
    'cr_red', v_red, 'ticket_black_mitic', v_wallet, 'egg_black_mitic_lab', jsonb_array_length(v_pending));
  v_idle := jsonb_set(v_idle, '{items}', v_items);
  v_stamp := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  v_idle := jsonb_set(v_idle, '{savedAt}', to_jsonb(v_stamp), true);
  v_data := jsonb_set(v_data, '{idle}', v_idle);
  v_data := jsonb_set(v_data, '{savedAt}', to_jsonb(v_stamp), true);
  update public.game_saves set data = v_data, save_version = v_save.save_version + 1, updated_at = now()
    where user_id = v_uid returning save_version into v_version;
  insert into private.black_mitic_lab_requests(user_id, request_id) values (v_uid, p_request_id);
  return jsonb_build_object('ok', true, 'server_version', v_version,
    'red_crystals', v_red, 'tickets', v_wallet, 'eggs', v_pending, 'entry', v_entry);
end;
$$;
revoke all on function public.black_mitic_lab_status() from public, anon;
revoke all on function public.black_mitic_lab_action(text,bigint,uuid,text,uuid) from public, anon;
grant execute on function public.black_mitic_lab_status() to authenticated;
grant execute on function public.black_mitic_lab_action(text,bigint,uuid,text,uuid) to authenticated;
