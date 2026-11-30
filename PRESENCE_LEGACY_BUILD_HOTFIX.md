# Hotfix: presença de clientes antigos

## Sintoma

Jogadores ativos apareciam em `active_sessions` (12 sessões recentes), mas a
tabela `players` tinha apenas 1 registro recente. Os personagens dos demais não
apareciam no mapa.

## Causa

`presence_sync` e `pvp_heartbeat_v2` devolviam `client_outdated` para builds
anteriores a `2026112901`. O cliente antigo não gravava presença e ficava
invisível; o heartbeat de sessão continuava ativo.

## Correção

Migration `20261129171615_phase1_presence_allow_legacy_build.sql` remove apenas
o gate de build dessas duas RPCs. Continuam valendo:

- `auth.uid()` obrigatório;
- id de presença no formato `<uid>:<sessão>`;
- posse/RLS, limites de campo e `updated_at` do servidor;
- rate limit de 10s em `players` e throttle de 5s no PvP.

Não altera saves, economia, triggers de `game_saves` ou dados dos jogadores.

## Verificação

Teste remoto em transação com rollback:

- usuário de teste chamou `presence_sync` com build `2026112800`;
- retornou `ok:true` e gravou a linha;
- `pvp_heartbeat_v2` com o mesmo build atualizou `client_build=2026112800`;
- nenhuma linha de produção foi alterada pelo teste.

Clientes antigos que estavam em espera de 60s voltam a gravar no próximo
intervalo de presença (até ~1 minuto). Recarregar a aba também acelera.

## Atualização forçada do cliente

Como os clientes ativos ainda estavam em bundles antigos, o `CLIENT_BUILD` e o
`public/version.json` foram para **2026113001**. O `ClientUpdateGate` salva o
progresso e recarrega uma única vez os clientes anteriores; depois eles usam o
bundle com presença em segundo plano e presença visual sem gate.

## Fallback por sessão ativa

Mesmo com o bundle novo, clientes que já estavam com o jogo aberto há dias não
tinham código de presença algum. Para não depender só do reload, a migration
`20261130174808_presence_active_fallback.sql` passou a completar a lista com
jogadores que têm `active_sessions.last_seen_at` recente e ainda não gravaram
posição nos últimos 90s:

- usa o mapa atual do save e a última posição conhecida em `players`;
- se não houver posição no mapa, usa a última posição de `pvp_presence` ou o
  centro do mapa;
- remove o próprio jogador da lista e não expõe `session_id` nem dados privados;
- devolve `updated_at = now()` para o cliente não descartar o avatar;
- a função virou `security definer` com `search_path = ''` porque
  `active_sessions`, `game_saves` e `profiles` têm RLS somente do dono.

O TTL do cliente também foi alinhado para **90s**, tolerando o timer reduzido
de abas em segundo plano. O reinício global (`game_client_refresh`) migra os
clientes que já têm o mecanismo; abas anteriores a 26/11 precisam de um reload
manual (F5) uma única vez.
