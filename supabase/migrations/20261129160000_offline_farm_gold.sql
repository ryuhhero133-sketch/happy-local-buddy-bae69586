-- ============================================================
-- Farm Offline — VIP GOLD (até 4 horas)
--
-- O jogador ativa a opção no PERFIL. Enquanto o jogo estiver aberto, o
-- cliente salva checkpoints normais; ao fechar/sair, o último checkpoint
-- marca o início do período offline. No próximo login, este RPC:
--   • confere que o farm está ativo e que o VIP GOLD está vigente;
--   • usa o maior entre offlineFarm.activeAt e game_saves.updated_at como
--     âncora (updated_at é do servidor e não pode ser forjado pelo cliente);
--   • limita o período a 240 minutos (4h);
--   • paga ouro, XP de treinador, XP do líder e itens;
--   • devolve o snapshot autoritativo + relatório para o cliente exibir.
--
-- Os ritmos são medidos pelo cliente, mas o servidor aplica tetos rígidos.
-- Repetir a chamada logo em seguida retorna too_soon (sem duplicar).
--
-- Rollback: supabase/rollbacks/20261129160000_offline_farm_gold.down.sql
-- ============================================================

create or replace function public.claim_offline_farm()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_now_ms bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  v_save public.game_saves%rowtype;
  v_data jsonb;
  v_farm jsonb;
  v_updated_ms bigint;
  v_active_at bigint;
  v_anchor bigint;
  v_elapsed_ms bigint;
  v_elapsed_minutes numeric;
  v_minutes numeric;
  v_kills bigint;
  v_gold bigint;
  v_trainer_xp bigint;
  v_pet_xp bigint;
  v_gold_mult numeric;
  v_gold_until bigint;
  v_kills_per_min numeric;
  v_gold_per_kill numeric;
  v_pet_xp_per_kill numeric;
  v_trainer_xp_per_kill numeric;
  v_grant_items jsonb := '{}'::jsonb;
  v_save_items jsonb;
  v_key text;
  v_qty int;
  v_cur bigint;
  v_stone text;
  v_trainer_level int;
  v_trainer_level_from int;
  v_trainer_xp_cur bigint;
  v_next_xp bigint;
  v_pet jsonb;
  v_pet_level int;
  v_pet_level_from int;
  v_pet_level_to int;
  v_pet_xp_cur bigint;
  v_pet_species text;
  v_report jsonb;
  v_version bigint;
  v_claimed_version bigint;
  v_credited_items jsonb := '{}'::jsonb;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'reason', 'unauthenticated');
  end if;

  select * into v_save
    from public.game_saves
    where user_id = v_uid
    for update;

  if not found
    or jsonb_typeof(v_save.data -> 'idle') is distinct from 'object'
    or jsonb_typeof(v_save.data #> '{idle,bank}') is distinct from 'object'
    or jsonb_typeof(v_save.data -> 'team') is distinct from 'array'
    or jsonb_typeof(v_save.data -> 'restingBench') is distinct from 'array' then
    return jsonb_build_object('ok', false, 'reason', 'save_not_ready');
  end if;

  v_data := v_save.data;
  select claimed_version into v_claimed_version
    from private.offline_farm_claims where user_id = v_uid;
  if v_claimed_version >= v_save.save_version then
    return jsonb_build_object('ok', false, 'reason', 'already_claimed');
  end if;
  v_farm := v_data #> '{idle,offlineFarm}';

  if v_farm is null
    or jsonb_typeof(v_farm) <> 'object'
    or v_farm -> 'active' is distinct from 'true'::jsonb
  then
    return jsonb_build_object('ok', false, 'reason', 'not_active');
  end if;

  v_gold_mult := case
    when jsonb_typeof(v_data #> '{idle,buffs,goldMult}') = 'number'
      then (v_data #>> '{idle,buffs,goldMult}')::numeric
    else 0
  end;
  v_gold_until := case
    when jsonb_typeof(v_data #> '{idle,buffs,goldMultUntil}') = 'number'
      then least(9999999999999, floor((v_data #>> '{idle,buffs,goldMultUntil}')::numeric))::bigint
    else 0
  end;

  v_updated_ms := floor(extract(epoch from coalesce(v_save.updated_at, now())) * 1000)::bigint;
  v_active_at := case
    when jsonb_typeof(v_farm -> 'activeAt') = 'number'
      then least(9999999999999, floor((v_farm ->> 'activeAt')::numeric))::bigint
    else 0
  end;

  -- Segurança: updated_at é gravado pelo servidor a cada checkpoint.
  -- Mesmo que o cliente invente um activeAt antigo, a âncora nunca fica
  -- mais velha que o último save aceito pelo banco.
  v_anchor := greatest(v_updated_ms, v_active_at);
  v_elapsed_ms := greatest(0, v_now_ms - v_anchor);
  v_elapsed_minutes := v_elapsed_ms / 60000.0;

  if v_gold_mult < 0.4 or v_gold_until <= v_anchor then
    return jsonb_build_object(
      'ok', false,
      'reason', 'vip_required',
      'elapsed_minutes', round(v_elapsed_minutes, 1)
    );
  end if;

  if v_elapsed_ms < 1000 then
    return jsonb_build_object(
      'ok', false,
      'reason', 'too_soon',
      'elapsed_minutes', round(v_elapsed_minutes, 1)
    );
  end if;

  -- Só remunera o intervalo com GOLD válido, mesmo se expirou antes do retorno.
  v_minutes := least(240, v_elapsed_minutes, (v_gold_until - v_anchor) / 60000.0);

  v_kills_per_min := least(15, greatest(0, case
    when jsonb_typeof(v_farm -> 'killsPerMin') = 'number'
      then (v_farm ->> 'killsPerMin')::numeric
    else 0
  end));
  v_gold_per_kill := least(80, greatest(0, case
    when jsonb_typeof(v_farm -> 'goldPerKill') = 'number'
      then (v_farm ->> 'goldPerKill')::numeric
    else 0
  end));
  v_pet_xp_per_kill := least(400, greatest(0, case
    when jsonb_typeof(v_farm -> 'petXpPerKill') = 'number'
      then (v_farm ->> 'petXpPerKill')::numeric
    else 0
  end));
  v_trainer_xp_per_kill := least(120, greatest(0, case
    when jsonb_typeof(v_farm -> 'trainerXpPerKill') = 'number'
      then (v_farm ->> 'trainerXpPerKill')::numeric
    else 0
  end));

  v_kills := floor(v_minutes * v_kills_per_min)::bigint;
  v_gold := least(300000, floor(v_kills * v_gold_per_kill)::bigint);
  v_trainer_xp := least(500000, floor(v_kills * v_trainer_xp_per_kill)::bigint);
  v_pet_xp := least(1600000, floor(v_kills * v_pet_xp_per_kill)::bigint);
  if v_kills <= 0 or jsonb_array_length(v_data -> 'team') = 0
    or v_farm ->> 'map' is distinct from v_data #>> '{idle,currentMap}'
    or v_farm ->> 'leaderUid' is distinct from v_data #>> '{team,0,uid}' then
    return jsonb_build_object('ok', false, 'reason', 'no_battle');
  end if;

  -- Itens: quantidades conservadoras por abate, com teto próprio.
  if v_kills > 0 then
    v_qty := floor(v_kills * 0.04)::int;
    if v_qty > 0 then
      v_grant_items := jsonb_set(v_grant_items, '{pokeball}', to_jsonb(least(999, v_qty)), true);
    end if;
    v_qty := floor(v_kills * 0.01)::int;
    if v_qty > 0 then
      v_grant_items := jsonb_set(v_grant_items, '{greatball}', to_jsonb(least(999, v_qty)), true);
    end if;
    v_qty := floor(v_kills * 0.0015)::int;
    if v_qty > 0 then
      v_grant_items := jsonb_set(v_grant_items, '{ultraball}', to_jsonb(least(999, v_qty)), true);
    end if;
    v_qty := floor(v_kills * 0.0008)::int;
    if v_qty > 0 then
      v_stone := (array['stone_grass','stone_fire','stone_water','stone_electric','stone_dark','stone_dragon'])[1 + floor(random() * 6)::int];
      v_grant_items := jsonb_set(v_grant_items, array[v_stone], to_jsonb(least(99, v_qty)), true);
    end if;
    v_qty := floor(v_kills * 0.0004)::int;
    if v_qty > 0 then
      v_grant_items := jsonb_set(v_grant_items, '{esfera_safira}', to_jsonb(least(99, v_qty)), true);
    end if;
  end if;

  v_save_items := coalesce(v_data #> '{idle,items}', '{}'::jsonb);
  if jsonb_typeof(v_save_items) <> 'object' then
    v_save_items := '{}'::jsonb;
  end if;

  for v_key, v_qty in
    select e.key, (e.value #>> '{}')::int from jsonb_each(v_grant_items) e
  loop
    v_cur := case
      when jsonb_typeof(v_save_items -> v_key) = 'number'
        then least(999999, greatest(0, floor((v_save_items ->> v_key)::numeric)))::bigint
      else 0
    end;
    v_save_items := jsonb_set(
      v_save_items,
      array[v_key],
      to_jsonb(least(999999, v_cur + v_qty)),
      true
    );
    if least(999999, v_cur + v_qty) > v_cur then
      v_credited_items := v_credited_items || jsonb_build_object(v_key, least(999999, v_cur + v_qty) - v_cur);
    end if;
  end loop;
  v_data := jsonb_set(v_data, '{idle,items}', v_save_items, true);

  -- Ouro no banco (mesmo destino do ouro pendente coletado online).
  v_cur := case
    when jsonb_typeof(v_data #> '{idle,bank,gold}') = 'number'
      then least(50000000, greatest(0, floor((v_data #>> '{idle,bank,gold}')::numeric)))::bigint
    else 0
  end;
  v_data := jsonb_set(
    v_data,
    '{idle,bank,gold}',
    to_jsonb(least(50000000, v_cur + v_gold)),
    true
  );
  v_gold := least(50000000, v_cur + v_gold) - v_cur;

  -- XP do treinador (mesma curva do cliente: 150 + nível * 80).
  v_trainer_level_from := greatest(1, coalesce(case
    when jsonb_typeof(v_data #> '{idle,trainerLevel}') = 'number'
      then (v_data #>> '{idle,trainerLevel}')::int
    else 1 end, 1));
  v_trainer_xp_cur := least(100000000, greatest(0, coalesce(case
    when jsonb_typeof(v_data #> '{idle,trainerXp}') = 'number'
      then floor((v_data #>> '{idle,trainerXp}')::numeric)
    else 0 end, 0)))::bigint;
  v_trainer_level := v_trainer_level_from;
  v_next_xp := v_trainer_xp_cur + v_trainer_xp;
  while v_trainer_level < 1000000 and v_next_xp >= (150 + v_trainer_level * 80) loop
    v_next_xp := v_next_xp - (150 + v_trainer_level * 80);
    v_trainer_level := v_trainer_level + 1;
  end loop;
  v_data := jsonb_set(v_data, '{idle,trainerLevel}', to_jsonb(v_trainer_level), true);
  v_data := jsonb_set(v_data, '{idle,trainerXp}', to_jsonb(v_next_xp), true);

  -- XP do líder (mesma curva do cliente: 100 + nível * 20).
  v_pet_species := null;
  v_pet_level_from := 0;
  v_pet_level_to := 0;
  if jsonb_typeof(v_data -> 'team') = 'array' and jsonb_array_length(v_data -> 'team') > 0 then
    v_pet := v_data #> '{team,0}';
    if v_pet is not null and jsonb_typeof(v_pet) = 'object' then
      v_pet_species := v_pet ->> 'species';
      v_pet_level_from := greatest(1, coalesce(case
        when jsonb_typeof(v_pet -> 'level') = 'number'
          then (v_pet ->> 'level')::int
        else 1 end, 1));
      v_pet_xp_cur := least(100000000, greatest(0, coalesce(case
        when jsonb_typeof(v_pet -> 'xp') = 'number'
          then floor((v_pet ->> 'xp')::numeric)
        else 0 end, 0)))::bigint;
      v_pet_level := v_pet_level_from;
      v_next_xp := v_pet_xp_cur + v_pet_xp;
      while v_pet_level < 1000000 and v_next_xp >= (100 + v_pet_level * 20) loop
        v_next_xp := v_next_xp - (100 + v_pet_level * 20);
        v_pet_level := v_pet_level + 1;
      end loop;
      v_pet_level_to := v_pet_level;
      v_data := jsonb_set(v_data, '{team,0,level}', to_jsonb(v_pet_level), true);
      v_data := jsonb_set(v_data, '{team,0,xp}', to_jsonb(v_next_xp), true);
    end if;
  end if;

  -- Sem líder no time: não promete XP de Pokémon no relatório.
  if v_pet_species is null then
    v_pet_xp := 0;
  end if;

  v_report := jsonb_build_object(
    'minutes', round(v_minutes, 1),
    'elapsedMinutes', round(v_elapsed_minutes, 1),
    'capped', v_elapsed_minutes > 240,
    'kills', v_kills,
    'gold', v_gold,
    'trainerXp', v_trainer_xp,
    'trainerLevelFrom', v_trainer_level_from,
    'trainerLevelTo', v_trainer_level,
    'petXp', v_pet_xp,
    'petSpecies', v_pet_species,
    'petLevelFrom', v_pet_level_from,
    'petLevelTo', v_pet_level_to,
    'items', v_credited_items
  );

  v_farm := jsonb_set(v_farm, '{activeAt}', to_jsonb(v_now_ms), true);
  v_farm := jsonb_set(v_farm, '{lastClaimAt}', to_jsonb(v_now_ms), true);
  v_farm := jsonb_set(v_farm, '{lastReport}', v_report, true);
  v_data := jsonb_set(v_data, '{idle,offlineFarm}', v_farm, true);

  v_data := jsonb_set(v_data, '{savedAt}', to_jsonb(v_now_ms), true);
  v_data := jsonb_set(v_data, '{idle,savedAt}', to_jsonb(v_now_ms), true);

  update public.game_saves
    set data = v_data,
        save_version = coalesce(v_save.save_version, 0) + 1,
        updated_at = now()
    where user_id = v_uid
    returning data, save_version into v_data, v_version;

  insert into private.offline_farm_claims (user_id, claimed_version, claimed_at)
    values (v_uid, v_version, now())
    on conflict (user_id) do update
      set claimed_version = excluded.claimed_version, claimed_at = excluded.claimed_at;

  return jsonb_build_object(
    'ok', true,
    'snapshot', v_data,
    'server_version', v_version,
    'report', v_report
  );
end;
$$;

comment on function public.claim_offline_farm()
  is 'Farm Offline VIP GOLD: paga até 4h de ouro/XP/itens usando o updated_at do servidor como âncora anti-forja.';

revoke all on function public.claim_offline_farm() from public, anon;
grant execute on function public.claim_offline_farm() to authenticated;
