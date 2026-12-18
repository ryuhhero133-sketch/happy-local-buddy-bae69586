-- BEFORE INSERT also runs for INSERT ... ON CONFLICT DO UPDATE (checkpoint_save).
-- It used to compare the incoming level with 1 on every autosave, clamping any
-- existing trainer above 5001 back to 5001. When the row already exists, the
-- anti-jump limit must compare with that row, just like a plain UPDATE does.
do $fix$
declare
  def text := pg_get_functiondef('public.enforce_game_save_caps()'::regprocedure);
  anchor text := '  if tg_op = ''UPDATE'' and old.data is not null then';
  replacement text := $new$  if tg_op = 'INSERT' then
    begin
      _prev_level := coalesce((select greatest(1, coalesce(
        nullif(data #>> '{idle,trainerLevel}','')::int,
        nullif(data #>> '{idle,trainer_level}','')::int, 1))
        from public.game_saves where user_id = new.user_id), 1);
    exception when others then _prev_level := 1;
    end;
  end if;
  if tg_op = 'UPDATE' and old.data is not null then$new$;
begin
  if strpos(def, anchor) = 0 then raise exception 'enforce_game_save_caps anchor missing'; end if;
  execute replace(def, anchor, replacement);
end $fix$;
