-- Remove o gate de client_build restante em pvp_heartbeat_v2.
-- A versão anterior do hotfix não casou a formatação de uma linha do corpo.
-- Mantém auth.uid(), leitura do save, throttle de 5s e todas as validações.
do $migration$
declare
  v_def text;
  v_gate constant text := $gate$  if p_client_build is null or p_client_build < 2026112901 then
    select * into result from public.pvp_presence where user_id = v_uid;
    return result;
  end if;$gate$;
begin
  v_def := pg_get_functiondef('public.pvp_heartbeat_v2(text,integer,integer,text,integer,text,integer)'::regprocedure);
  if position(v_gate in v_def) > 0 then
    if length(v_def) - length(replace(v_def, v_gate, '')) <> length(v_gate) then
      raise exception 'Unexpected pvp_heartbeat_v2 gate; review before removing it';
    end if;
    execute replace(v_def, v_gate, '');
  end if;
end;
$migration$;

revoke all on function public.pvp_heartbeat_v2(text,integer,integer,text,integer,text,integer) from public, anon;
grant execute on function public.pvp_heartbeat_v2(text,integer,integer,text,integer,text,integer) to authenticated;
