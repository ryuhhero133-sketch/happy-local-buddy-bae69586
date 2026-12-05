-- ============================================================
-- Codigo unico de Land Comum: entrega Cristais Vermelhos
-- O mesmo codigo LANDCOMUM... usado pelo ticket agora credita
-- a moeda necessaria para comprar a Land Comum no jogo.
-- ============================================================
alter table private.land_ticket_codes
  add column if not exists crystals integer not null default 200
  check (crystals between 1 and 100000);

create or replace function public.redeem_land_common_code(p_code text, p_expected_version bigint)
returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  v_uid uuid := auth.uid();
  v_code text := upper(regexp_replace(coalesce(p_code,''),'[^a-zA-Z0-9]','','g'));
  v_hash text;
  v_save public.game_saves%rowtype;
  v_reward private.land_ticket_codes%rowtype;
  v_items jsonb;
  v_qty bigint;
  v_new_qty bigint;
  v_version bigint;
  v_remaining integer;
  v_saved_at bigint := floor(extract(epoch from clock_timestamp())*1000)::bigint;
begin
  if v_uid is null then return jsonb_build_object('ok',false,'reason','unauthenticated'); end if;
  if v_code !~ '^LANDCOMUM[A-Z2-9]{20}$' then
    return jsonb_build_object('ok',false,'reason','invalid_or_used');
  end if;
  v_hash := encode(sha256(convert_to(v_code,'UTF8')),'hex');

  select * into v_save from public.game_saves where user_id=v_uid for update;
  if not found or jsonb_typeof(v_save.data->'idle') is distinct from 'object'
    or jsonb_typeof(v_save.data->'team') is distinct from 'array'
    or jsonb_typeof(v_save.data->'restingBench') is distinct from 'array' then
    return jsonb_build_object('ok',false,'reason','save_incomplete');
  end if;
  if p_expected_version is null or v_save.save_version<>p_expected_version then
    return jsonb_build_object('ok',false,'reason','stale');
  end if;

  select * into v_reward from private.land_ticket_codes where code_hash=v_hash for update;
  if not found or v_reward.used_count>=v_reward.max_uses then
    return jsonb_build_object('ok',false,'reason','invalid_or_used');
  end if;

  v_items := coalesce(v_save.data#>'{idle,items}','{}'::jsonb);
  if jsonb_typeof(v_items) is distinct from 'object' then v_items := '{}'::jsonb; end if;
  v_qty := private.market_nonnegative_int(v_items->'cr_red',999999);
  if v_qty>999999-v_reward.crystals then
    return jsonb_build_object('ok',false,'reason','inventory_cap');
  end if;
  v_new_qty := v_qty+v_reward.crystals;
  v_items := jsonb_set(v_items,'{cr_red}',to_jsonb(v_new_qty),true);
  v_save.data := jsonb_set(v_save.data,'{idle,items}',v_items,true);
  v_save.data := jsonb_set(
    v_save.data,
    '{savedAt}',
    to_jsonb(greatest(
      case when coalesce(v_save.data->>'savedAt','') ~ '^[0-9]{1,15}$'
        then (v_save.data->>'savedAt')::bigint else 0 end,
      v_saved_at
    )),
    true
  );

  update private.land_ticket_codes
    set used_count=used_count+1,last_used_at=clock_timestamp(),last_used_by=v_uid
    where code_hash=v_hash and used_count<max_uses
    returning max_uses-used_count into v_remaining;
  if not found then raise exception 'land_common_code_race'; end if;

  update public.game_saves
    set data=v_save.data,save_version=save_version+1,updated_at=clock_timestamp()
    where user_id=v_uid and save_version=v_save.save_version
    returning save_version into v_version;
  if not found then raise exception 'save_changed_during_land_common_code'; end if;

  return jsonb_build_object(
    'ok',true,
    'server_version',v_version,
    'saved_at',v_saved_at,
    'item_id','cr_red',
    'item_qty',v_new_qty,
    'reward_qty',v_reward.crystals,
    'uses_remaining',v_remaining
  );
end;
$$;
revoke all on function public.redeem_land_common_code(text,bigint) from public,anon;
grant execute on function public.redeem_land_common_code(text,bigint) to authenticated;
