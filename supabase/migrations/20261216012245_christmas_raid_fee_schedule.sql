-- Todas as entradas passam a custar 300 Cristais Vermelhos (Nissan Klow
-- continua grátis). O evento só aceita novas entradas das 17h às 18h,
-- 20h às 21h e 22h às 23h no horário de Brasília (America/Sao_Paulo).
do $migration$
declare
  v_definition text := pg_get_functiondef('public.christmas_raid(text,text,bigint)'::regprocedure);
  v_old_fee constant text := 'fee constant int := 20;';
  v_new_fee constant text := 'fee constant int := 300;';
  v_old_retry constant text := 'v_fee := case when v_next = 2 then 1000 else 2000 end;';
  v_new_retry constant text := 'v_fee := 300;';
  v_old_anchor constant text := $old$  select * into m from private.christmas_raid_members where uid = u and day = d;
  if p_action = 'join' and m.uid is not null then$old$;
  v_new_anchor constant text := $new$  select * into m from private.christmas_raid_members where uid = u and day = d;
  if p_action = 'join' and extract(hour from (t at time zone 'America/Sao_Paulo'))::int not in (17, 20, 22) then
    raise exception 'outside_schedule';
  end if;
  if p_action = 'join' and m.uid is not null then$new$;
begin
  if position('fee constant int := 300;' in v_definition) > 0
    and position('v_fee := 300;' in v_definition) > 0
    and position('outside_schedule' in v_definition) > 0 then
    return;
  end if;
  if position(v_old_fee in v_definition) = 0 or position(v_old_retry in v_definition) = 0
    or position(v_old_anchor in v_definition) = 0 then
    raise exception 'Unexpected raid fee or schedule definition; review before changing it';
  end if;
  v_definition := replace(v_definition, v_old_fee, v_new_fee);
  v_definition := replace(v_definition, v_old_retry, v_new_retry);
  v_definition := replace(v_definition, v_old_anchor, v_new_anchor);
  execute v_definition;
end;
$migration$;
revoke all on function public.christmas_raid(text,text,bigint) from public, anon;
grant execute on function public.christmas_raid(text,text,bigint) to authenticated;
