-- Temporary trainers only; no real currency, prizes or score persist.
begin;
set local lock_timeout='3s';
do $test$
declare
 a uuid:=gen_random_uuid(); b uuid:=gen_random_uuid(); u uuid; r jsonb; rid text;
 v bigint; prize jsonb; first_score int; saved_items jsonb;
begin
 if has_function_privilege('anon','public.christmas_raid(text,text,bigint)','execute')
 or has_table_privilege('authenticated','public.christmas_raid_rooms','update') then raise exception 'invalid grants';end if;
 foreach u in array array[a,b] loop
   perform set_config('request.jwt.claim.sub','',true);
   insert into auth.users(id,email,raw_user_meta_data,raw_app_meta_data) values
     (u,u||'@example.invalid',jsonb_build_object('username','test_'||left(u::text,8)),'{}');
   insert into public.game_saves(user_id,data) values
     (u,'{"team":[{"uid":"test","level":30,"species":"pikachu"}],"restingBench":[],"idle":{"items":{"cr_red":35},"collection":[]}}')
     on conflict(user_id) do update set data=excluded.data;
   perform set_config('request.jwt.claim.sub',u::text,true);
   select save_version into v from public.game_saves where user_id=u;
   r:=public.christmas_raid('join','public',v-1);
   if r->>'reason' is distinct from 'stale' then raise exception 'wrong stale behavior';end if;
   set local role authenticated;
   r:=public.christmas_raid('join','public',v);
   if rid is not null and rid<>r#>>'{room,id}' then raise exception 'not shared';end if;
   rid:=r#>>'{room,id}';
   if r#>>'{items,cr_red}' is distinct from '15' then raise exception 'fee';end if;
   if not exists(select 1 from public.christmas_raid_rooms where id=rid) then raise exception 'realtime RLS';end if;
   r:=public.christmas_raid('join','public',v+1);
   if r->'items' is distinct from '{}'::jsonb then raise exception 'reconnect charged';end if;
   reset role;
 end loop;
 update public.christmas_raid_rooms set stage_at=now()-interval '320 seconds',hp=1 where id=rid;
 r:=public.christmas_raid('hit');
 if r#>>'{room,wave}' is distinct from '2' then raise exception 'red line';end if;
 begin perform public.christmas_raid('hit'); raise exception 'second hit'; exception when others then if sqlerrm<>'cooldown' then raise;end if;end;
 perform set_config('request.jwt.claim.sub',a::text,true);
 update public.christmas_raid_rooms set stage_at=now()-interval '320 seconds',hp=1 where id=rid;
 r:=public.christmas_raid('ultimate');
 if r#>>'{room,wave}' is distinct from '3' or r#>>'{room,last_ultimate}' is null then raise exception 'boss line ultimate';end if;
 update public.christmas_raid_rooms set stage_at=now()-interval '4 seconds',hp=1 where id=rid;
 update private.christmas_raid_members set hit=null where uid=a;
 r:=public.christmas_raid('hit');
 if r#>>'{room,wave}' is distinct from '4' then raise exception 'victory';end if;
 select value into strict prize from jsonb_array_elements(r#>'{room,drops}') where value->>'kind'='knowledge_fruit' limit 1;
 perform public.christmas_raid('move',(prize->>'x')||','||(prize->>'y'));
 select save_version into v from public.game_saves where user_id=a;
 r:=public.christmas_raid('claim',prize->>'id',v);
 if r#>>'{reward,item}' is distinct from 'knowledge_fruit' then raise exception 'manual drop';end if;
 select data#>'{idle,items}' into saved_items from public.game_saves where user_id=a;
 if saved_items->>'knowledge_fruit' is distinct from '1' or saved_items->>'cr_red' is distinct from '15' then raise exception 'save mismatch';end if;
 perform set_config('request.jwt.claim.sub',b::text,true);
 select save_version into v from public.game_saves where user_id=b;
 begin perform public.christmas_raid('claim',prize->>'id',v);raise exception 'duplicate drop'; exception when others then if sqlerrm<>'already_taken' then raise;end if;end;
end $test$;
rollback;
select 'PASS shared room, authenticated realtime visibility, stale/reentry, waves, cooldown, ultimate, manual fruit, contested loot' as result;
