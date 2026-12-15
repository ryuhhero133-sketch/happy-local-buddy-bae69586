-- Conta Nissan Klow (UUID fixo do dono) entra gratuitamente em qualquer
-- entrada do evento, inclusive 2ª e 3ª, sem debitar Cristais Vermelhos.
do $migration$
declare
  v_definition text := pg_get_functiondef('public.christmas_raid(text,text,bigint)'::regprocedure);
  v_owner constant text := '16d47359-8fbb-4a81-9596-918b2d53b75b';
  v_old1 constant text := $old$    if q < fee then raise exception 'insufficient_crystals'; end if;$old$;
  v_new1 constant text := $new$    if u <> '16d47359-8fbb-4a81-9596-918b2d53b75b'::uuid and q < fee then raise exception 'insufficient_crystals'; end if;$new$;
  v_old2 constant text := $old$    totals := jsonb_build_object('cr_red', q - fee);$old$;
  v_new2 constant text := $new$    totals := case when u = '16d47359-8fbb-4a81-9596-918b2d53b75b'::uuid then '{}'::jsonb else jsonb_build_object('cr_red', q - fee) end;$new$;
  v_old3 constant text := $old$    if q < v_fee then raise exception 'insufficient_crystals'; end if;
    totals := jsonb_build_object('cr_red', q - v_fee);$old$;
  v_new3 constant text := $new$    if u <> '16d47359-8fbb-4a81-9596-918b2d53b75b'::uuid and q < v_fee then raise exception 'insufficient_crystals'; end if;
    totals := case when u = '16d47359-8fbb-4a81-9596-918b2d53b75b'::uuid then '{}'::jsonb else jsonb_build_object('cr_red', q - v_fee) end;$new$;
begin
  if position(v_new1 in v_definition) > 0 and position(v_new2 in v_definition) > 0 and position(v_new3 in v_definition) > 0 then
    return;
  end if;
  if length(v_definition) - length(replace(v_definition, v_old1, '')) <> length(v_old1)
    or length(v_definition) - length(replace(v_definition, v_old2, '')) <> length(v_old2)
    or length(v_definition) - length(replace(v_definition, v_old3, '')) <> length(v_old3) then
    raise exception 'Unexpected raid fee definition; review before making Nissan Klow free';
  end if;
  v_definition := replace(v_definition, v_old1, v_new1);
  v_definition := replace(v_definition, v_old2, v_new2);
  v_definition := replace(v_definition, v_old3, v_new3);
  execute v_definition;
end;
$migration$;
revoke all on function public.christmas_raid(text,text,bigint) from public, anon;
grant execute on function public.christmas_raid(text,text,bigint) to authenticated;
