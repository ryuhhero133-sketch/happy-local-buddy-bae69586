-- Freeze the boss's aim for the entire telegraph; all clients see the same cast.
alter table public.christmas_raid_rooms
  add column aim_cycle int not null default -1,
  add column aim_right boolean not null default false,
  add column aim_name text,
  add column last_ultimate timestamptz;

do $migration$
declare f text:=pg_get_functiondef('public.christmas_raid(text,text,bigint)'::regprocedure);
begin
 if strpos(f,'if p_arg=''public'' then rid:=d||'':public'';')=0
    or strpos(f,'mod(elapsed/18,2)=0 and m.x<=50')=0 then raise exception 'unexpected raid definition'; end if;
 f:=replace(f,'if p_arg=''public'' then rid:=d||'':public'';',
 $new$if p_arg='public' then
     perform pg_advisory_xact_lock(hashtextextended('christmas:public:'||d,0));
     select id into rid from public.christmas_raid_rooms where id like d||':public%' and wave<4 order by started desc limit 1;
     if rid is null then rid:=d||':public:'||gen_random_uuid(); end if;$new$);
 f:=replace(f,'if p_action=''move'' then',
 $new$if p_action in ('hit','ultimate','move') and elapsed>=0 and r.wave<4 and r.aim_cycle<>elapsed/18 then
   -- Target the highest contributing recently active trainer; lock the chosen
   -- half of the arena so players can react instead of chasing a moving target.
   select x>50,name into r.aim_right,r.aim_name from private.christmas_raid_members
     where room=r.id and (uid=u or hit>t-interval '18 seconds') order by score desc,uid limit 1;
   r.aim_cycle:=elapsed/18;
 end if;
 if p_action='move' then$new$);
 f:=replace(f,'((mod(elapsed/18,2)=0 and m.x<=50) or (mod(elapsed/18,2)=1 and m.x>50))','((m.x>50)=r.aim_right)');
 f:=replace(f,'dmg:=least(r.hp,dmg);', 'if p_action=''ultimate'' then r.last_ultimate:=t; end if; dmg:=least(r.hp,dmg);');
 f:=replace(f,'set wave=r.wave,hp=r.hp','set aim_right=r.aim_right,aim_name=r.aim_name,aim_cycle=r.aim_cycle,last_ultimate=r.last_ultimate,wave=r.wave,hp=r.hp');
 execute f;
end
$migration$;
