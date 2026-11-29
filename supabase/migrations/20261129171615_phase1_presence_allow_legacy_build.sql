-- Hotfix de presença multiplayer.
--
-- O gate de client_build foi usado para medir adoção, mas fazia clientes
-- antigos receberem client_outdated e pararem de gravar em players. Com isso,
-- jogadores ativos apareciam em active_sessions mas não no mapa.
--
-- Presença visual não precisa do gate: a RPC continua autenticada, exige
-- id "<auth.uid()>:<sessão>", aplica rate limit e updated_at do servidor.
-- O PvP mantém a validação de líder/save e o throttle de 5 s; apenas deixa
-- de devolver cedo para builds antigos.
do $migration$
declare
  v_def text;
  v_gate constant text := $gate$  if p_client_build is null or p_client_build < 2026112901 then
    return jsonb_build_object('ok', false, 'reason', 'client_outdated');
  end if;

$gate$;
begin
  v_def := pg_get_functiondef('public.presence_sync(text,text,text,integer,integer,text,text,integer,integer,integer,text,jsonb,integer)'::regprocedure);
  if position(v_gate in v_def) > 0 then
    if length(v_def) - length(replace(v_def, v_gate, '')) <> length(v_gate) then
      raise exception 'Unexpected presence_sync build gate; review before removing it';
    end if;
    execute replace(v_def, v_gate, '');
  end if;
end;
$migration$;

do $migration$
declare
  v_def text;
  v_gate constant text := $gate$  if p_client_build is null or p_client_build < 2026112901 then
    select * into result
    from public.pvp_presence
    where user_id = v_uid;
    return result;
  end if;

$gate$;
begin
  v_def := pg_get_functiondef('public.pvp_heartbeat_v2(text,integer,integer,text,integer,text,integer)'::regprocedure);
  if position(v_gate in v_def) > 0 then
    if length(v_def) - length(replace(v_def, v_gate, '')) <> length(v_gate) then
      raise exception 'Unexpected pvp_heartbeat_v2 build gate; review before removing it';
    end if;
    execute replace(v_def, v_gate, '');
  end if;
end;
$migration$;

revoke all on function public.presence_sync(text,text,text,integer,integer,text,text,integer,integer,integer,text,jsonb,integer) from public, anon;
grant execute on function public.presence_sync(text,text,text,integer,integer,text,text,integer,integer,integer,text,jsonb,integer) to authenticated, service_role;
revoke all on function public.pvp_heartbeat_v2(text,integer,integer,text,integer,text,integer) from public, anon;
grant execute on function public.pvp_heartbeat_v2(text,integer,integer,text,integer,text,integer) to authenticated;
