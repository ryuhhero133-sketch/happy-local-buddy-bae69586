-- Waves only advance after five minutes. An early kill hides the guardian
-- until the timer elapses; it cannot be farmed repeatedly nor yield extra drops.
do $migration$
declare
  v_def text := pg_get_functiondef('public.christmas_raid(text,text,bigint)'::regprocedure);
begin
  if strpos(v_def, 'advanced boolean') > 0 then return; end if;
  if strpos(v_def, 'advanced boolean:=false;') = 0 then
    v_def := replace(v_def, 'declare' || chr(10) || ' u uuid:=auth.uid();',
      'declare' || chr(10) || ' advanced boolean:=false;' || chr(10) || ' u uuid:=auth.uid();');
    if strpos(v_def, 'advanced boolean:=false;') = 0 then raise exception 'missing raid declaration'; end if;
  end if;
  if strpos(v_def, 'beat:=mod(greatest(elapsed,0),18);') = 0 then raise exception 'missing raid timer'; end if;
  v_def := replace(v_def, 'elapsed:=floor(extract(epoch from t-r.stage_at)); beat:=mod(greatest(elapsed,0),18);',
    'elapsed:=floor(extract(epoch from t-r.stage_at)); beat:=mod(greatest(elapsed,0),18);' || chr(10) ||
    ' if r.hp=0 and r.wave in (1,2) and elapsed>=300 then' || chr(10) ||
    '   r.wave:=r.wave+1; r.stage_at:=t; r.hp:=10000; r.kills:=r.kills; advanced:=true;' || chr(10) ||
    '   r.black:=r.wave=2 and random()<.28;' || chr(10) ||
    ' end if;');
  v_def := replace(v_def, 'if elapsed<0 or r.wave=4 then raise exception ''not_fighting''; end if;',
    'if elapsed<0 or r.wave=4 or r.hp<=0 then raise exception ''not_fighting''; end if;');
  v_def := replace(v_def,
    '     if r.wave=3 then r.wave:=4;' || chr(10) ||
    '     elsif elapsed>=300 then r.wave:=r.wave+1; r.stage_at:=t; end if;' || chr(10) ||
    '     r.black:=r.wave=2 and random()<.28;' || chr(10) ||
    '     r.hp:=case when r.wave=4 then 0 else 10000 end;',
    '     if r.wave=3 then r.wave:=4; r.hp:=0;' || chr(10) ||
    '     elsif elapsed>=300 then r.wave:=r.wave+1; r.stage_at:=t; r.hp:=10000;' || chr(10) ||
    '     else r.hp:=0; end if;' || chr(10) ||
    '     if r.wave=2 then r.black:=random()<.28; elsif r.wave<=1 then r.black:=false; end if;');
  if strpos(v_def, 'else r.hp:=0; end if;') = 0 then raise exception 'missing raid kill timing'; end if;
  if strpos(v_def, 'if p_action<>''status'' then') = 0 then raise exception 'missing raid update'; end if;
  v_def := replace(v_def, 'if p_action<>''status'' then', 'if p_action<>''status'' or advanced then');
  execute v_def;
end
$migration$;
