-- Christmas 2026. One admission per account per UTC day, including reconnects.
create table public.christmas_raid_rooms (
 id text primary key, started timestamptz not null default now(), wave int not null default 1,
 stage_at timestamptz not null default now(), hp int not null default 10000,
 kills int not null default 0, black boolean not null default false,
 drops jsonb not null default '[]', revision bigint not null default 0
);
create table private.christmas_raid_members (
 uid uuid not null references auth.users(id) on delete cascade, day date not null,
 room text not null references public.christmas_raid_rooms(id), power int not null,
 name text not null, score int not null default 0, x int not null default 50, y int not null default 80,
 moved timestamptz, hit timestamptz, ult timestamptz, primary key(uid,day)
);
create index christmas_raid_members_room on private.christmas_raid_members(room);
alter table private.christmas_raid_members enable row level security;
alter table public.christmas_raid_rooms enable row level security;
revoke all on private.christmas_raid_members,public.christmas_raid_rooms from public,anon,authenticated;
create function private.in_christmas_room(p_room text) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from private.christmas_raid_members where uid=auth.uid() and room=p_room)
$$;
revoke all on function private.in_christmas_room(text) from public,anon;
grant execute on function private.in_christmas_room(text) to authenticated;
create policy christmas_room_members on public.christmas_raid_rooms for select to authenticated using(private.in_christmas_room(id));
grant select on public.christmas_raid_rooms to authenticated;
alter publication supabase_realtime add table public.christmas_raid_rooms;

create function public.christmas_raid(p_action text,p_arg text default '',p_version bigint default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); t timestamptz:=clock_timestamp(); d date:=(t at time zone 'UTC')::date;
 m private.christmas_raid_members%rowtype; r public.christmas_raid_rooms%rowtype;
 s public.game_saves%rowtype; rid text; team_power int; active_power int; dmg int;
 items jsonb; totals jsonb:='{}'; version bigint; loot jsonb; obj jsonb; k text; q int;
 a int; b int; elapsed int; beat int; msg text; leaderboard jsonb; fee constant int:=20;
begin
 if u is null then raise exception 'unauthenticated'; end if;
 if p_action not in ('status','join','move','hit','ultimate','claim') or p_action is null then raise exception 'invalid_action'; end if;
 if p_action in ('join','claim') then
   select * into strict s from public.game_saves where user_id=u for update;
   if s.save_version is distinct from p_version then return jsonb_build_object('ok',false,'reason','stale'); end if;
   items:=s.data#>'{idle,items}';
   if jsonb_typeof(items) is distinct from 'object' then raise exception 'save_incomplete'; end if;
 end if;
 select * into m from private.christmas_raid_members where uid=u and day=d;
 if m.uid is null and p_action='status' then return jsonb_build_object('ok',true,'admitted',false,'fee',fee,'now',t); end if;
 if m.uid is null and p_action='join' then
   if d not between date '2026-12-01' and date '2027-01-01' then raise exception 'season_closed'; end if;
   if p_arg='public' then rid:=d||':public';
   elsif p_arg='solo' then rid:=d||':solo:'||u;
   elsif p_arg='party' then
     select d||':party:'||party_id into rid from public.party_members where player_id::text=u::text limit 1;
     if rid is null then raise exception 'party_required'; end if;
   else raise exception 'invalid_mode'; end if;
   q:=coalesce(private.market_nonnegative_int(items->'cr_red',999999),0);
   if q<fee then raise exception 'insufficient_crystals'; end if;
   select least(500,greatest(10,round(20+12*ln(1+coalesce(sum(private.market_nonnegative_int(p->'level',1000000)),0))+
      2*ln(1+coalesce((select greatest(0,score) from public.ranked_snapshot where user_id::text=u::text limit 1),0)))))::int
     into team_power from jsonb_array_elements(s.data->'team') p;
   if jsonb_array_length(s.data->'team')=0 then raise exception 'team_required'; end if;
   insert into public.christmas_raid_rooms(id,started,stage_at) values(rid,t,t+interval '30 seconds') on conflict do nothing;
   select * into strict r from public.christmas_raid_rooms where id=rid for update;
   if r.wave=4 then raise exception 'room_finished'; end if;
   insert into private.christmas_raid_members(uid,day,room,power,name) values(u,d,rid,team_power,
      coalesce((select left(username,32) from public.profiles where id=u),'Treinador')) returning * into m;
   totals:=jsonb_build_object('cr_red',q-fee);
 elsif m.uid is null then raise exception 'entry_required'; end if;
 select * into strict r from public.christmas_raid_rooms where id=m.room for update;
 select * into strict m from private.christmas_raid_members where uid=u and day=d;
 elapsed:=floor(extract(epoch from t-r.stage_at)); beat:=mod(greatest(elapsed,0),18);
 if p_action='move' then
   if p_arg !~ '^[0-9]{1,2},[0-9]{1,2}$' then raise exception 'invalid_position'; end if;
   a:=split_part(p_arg,',',1)::int; b:=split_part(p_arg,',',2)::int;
   if a not between 8 and 92 or b not between 30 and 88 then raise exception 'invalid_position'; end if;
   if m.moved>t-interval '1 second' then raise exception 'cooldown'; end if;
   update private.christmas_raid_members set x=a,y=b,moved=t where uid=u and day=d returning * into m;
 elsif p_action in ('hit','ultimate') then
   if elapsed<0 or r.wave=4 then raise exception 'not_fighting'; end if;
   if m.hit>t-interval '3 seconds' or (p_action='ultimate' and m.ult>t-interval '30 seconds') then raise exception 'cooldown'; end if;
   select greatest(m.power,coalesce(sum(power),0)) into active_power from private.christmas_raid_members
     where room=r.id and (uid=u or hit>t-interval '12 seconds');
   -- Final: ~200 ordinary three-second attacks per active team equivalent;
   -- the telegraphed counter and ultimate trade off against that baseline.
   dmg:=greatest(1,round((case r.wave when 1 then 1250 when 2 then 830 else 47 end)
      *m.power::numeric/active_power*(case when p_action='ultimate' then 3 else 1 end)
      *(case when beat>=15 and ((mod(elapsed/18,2)=0 and m.x<=50) or (mod(elapsed/18,2)=1 and m.x>50)) then 0.15 else 1 end)));
   dmg:=least(r.hp,dmg); r.hp:=r.hp-dmg;
   update private.christmas_raid_members set score=score+dmg,hit=t,ult=case when p_action='ultimate' then t else ult end
      where uid=u and day=d returning * into m;
   if r.hp=0 then
     r.kills:=r.kills+1;
     foreach k in array array['fibra','cr_red','knowledge_fruit','chest'] loop
       if r.wave=3 or random()<(case k when 'fibra' then .65 when 'cr_red' then .50 when 'knowledge_fruit' then .18 else .10 end) then
         r.drops:=r.drops||jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'kind',k,
           'x',20+floor(random()*60),'y',38+floor(random()*42)));
       end if;
     end loop;
     if r.wave=3 then r.wave:=4;
     elsif elapsed>=300 then r.wave:=r.wave+1; r.stage_at:=t; end if;
     r.black:=r.wave=2 and random()<.28;
     r.hp:=case when r.wave=4 then 0 else 10000 end;
   end if;
 elsif p_action='claim' then
   select value into obj from jsonb_array_elements(r.drops) where value->>'id'=p_arg;
   if obj is null then raise exception 'already_taken'; end if;
   if abs(m.x-(obj->>'x')::int)>10 or abs(m.y-(obj->>'y')::int)>10 then raise exception 'move_closer'; end if;
   k:=obj->>'kind'; q:=1;
   if k='chest' then
     -- Item-only pool of the epic shiny-20 chest (no capture rewards).
     loop loot:=private.shiny_main_roll_chest('epic'); exit when loot->>'itemId' is not null; end loop;
     k:=loot->>'itemId'; q:=(loot->>'qty')::int; msg:=loot->>'label';
   else q:=case when k='cr_red' then 2+floor(random()*5)::int when k='fibra' then 1+floor(random()*3)::int else 1 end;
   end if;
   a:=coalesce(private.market_nonnegative_int(items->k,999999),0);
   if a+q>999999 then raise exception 'inventory_full'; end if;
   totals:=jsonb_build_object(k,a+q);
   select coalesce(jsonb_agg(value),'[]') into r.drops from jsonb_array_elements(r.drops) where value->>'id'<>p_arg;
 end if;
 if p_action in ('join','claim') then
   if totals ? 'knowledge_fruit' then insert into private.land_write_permits values(u,txid_current()) on conflict(user_id) do update set transaction_id=excluded.transaction_id; end if;
   update public.game_saves set data=jsonb_set(jsonb_set(data,'{idle,items}',items||totals),'{savedAt}',to_jsonb(floor(extract(epoch from t)*1000)::bigint)),save_version=save_version+1
      where user_id=u returning save_version,data#>'{idle,items}' into version,items;
   if not items @> totals then raise exception 'inventory_not_saved'; end if;
   if totals ? 'knowledge_fruit' then delete from private.land_write_permits where user_id=u and transaction_id=txid_current(); end if;
 end if;
 if p_action<>'status' then
   update public.christmas_raid_rooms set wave=r.wave,hp=r.hp,kills=r.kills,black=r.black,drops=r.drops,stage_at=r.stage_at,revision=revision+1 where id=r.id returning * into r;
 end if;
 select jsonb_agg(jsonb_build_object('name',name,'score',score,'x',x,'y',y) order by score desc) into leaderboard from private.christmas_raid_members where room=r.id;
 return jsonb_build_object('ok',true,'admitted',true,'room',to_jsonb(r),'now',t,'score',m.score,'x',m.x,'y',m.y,'hit',m.hit,'ult',m.ult,
   'players',leaderboard,'server_version',version,'items',totals,'reward',case when p_action='claim' then jsonb_build_object('item',k,'qty',q,'label',msg) end);
end $$;
revoke all on function public.christmas_raid(text,text,bigint) from public,anon;
grant execute on function public.christmas_raid(text,text,bigint) to authenticated;
