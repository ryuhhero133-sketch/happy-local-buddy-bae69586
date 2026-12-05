-- O ticket LANDCOMUM agora cria a Land Comum direto pela acao "ticket".
-- A variante que apenas entregava 200 cristais foi desativada para o mesmo
-- codigo nao ser consumido por um bundle antigo em cache.
drop function if exists public.redeem_land_common_code(text,bigint);
