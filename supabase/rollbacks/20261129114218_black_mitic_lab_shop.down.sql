-- Desativa novas compras sem apagar tickets, ovos ou Pokémon já entregues.
revoke execute on function public.black_mitic_lab_action(text,bigint,uuid,text,uuid) from authenticated;
