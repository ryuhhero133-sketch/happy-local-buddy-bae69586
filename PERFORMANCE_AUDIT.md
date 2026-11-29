# PERFORMANCE_AUDIT.md — Auditoria forense de desempenho (Supabase + Realtime + Cloudflare)

**Projeto:** Ruby M / Poke Emerald Saga (`pokeemerald.app`)
**Data da coleta:** 29/11/2026, 04:45–05:20 UTC (01:45–02:20 America/Sao_Paulo)
**Código auditado:** commit `0dd77c3e` (main)
**Banco:** PostgreSQL 17.6, projeto `zdeduwsbzupulomxvfmb`, plano Micro (upgrade de Nano em 29/11 04:45 UTC)
**Escopo:** investigação somente leitura. **Nenhum código de produção, RLS, migration ou dado foi alterado.**
**Artefato:** este relatório. As consultas SQL usadas estão no Anexo A.

---

## 0. TL;DR (resumo executivo)

O consumo não é genérico nem causado por "muitos jogadores". Ele é causado por **quatro multiplicadores arquiteturais** que se somam:

1. **Heartbeat de PvP a cada 3 s, 24 h/dia**, com o efeito React recriado a cada mudança de `team`/`collection` (o time muda a cada tick de combate) e uma **leitura redundante** de `pvp_presence` logo após o RPC.
2. **Fan-out O(N²) de `postgres_changes` por mapa**: cada heartbeat de cada jogador é entregue a todos os inscritos do mapa. Com 13 conexões, cada update vira 13 mensagens.
3. **URLs de GET que mudam a cada poll** (`updated_at=gte.<timestamp>`), o que **anula o cache de preflight CORS**. Em 24 h, 834.276 requisições OPTIONS (32% de todo o tráfego de borda) foram só preflight.
4. **Ausência de backoff + fallbacks em cascata**: quando o banco engasgou, os clientes continuaram batendo a cada 3 s (e o `players` tentava até 4 upserts por tick), transformando lentidão em **tempestade de retries** (522/525), até o Postgres recusar conexões.

**Números medidos (24 h, 28/11 05:15 → 29/11 05:15 UTC):**

| Métrica | Valor medido |
|---|---:|
| Requisições de borda totais | **2.598.104** |
| Requisições 200 | 2.329.266 |
| Erros 522 (incidente) | 241.851 |
| `POST /rpc/pvp_heartbeat` 200 | **494.425** |
| `GET /rest/v1/pvp_presence` 200 | **492.679** |
| `OPTIONS /rest/v1/pvp_presence` 200 | **571.411** |
| `POST /players` 200 | 112.741 |
| `GET /players` 200 | 189.474 |
| `OPTIONS /players` 200 | 202.310 |
| Party (`get_my_party` + `list_my_party_invites`) 200 | 187.100 |
| `checkpoint_save` 200 | 9.361 |
| `pvp_attack` 200 | **844** |
| Tempo total do WAL decoder do Realtime | **30.330 ms / 12 min = 79,6% do tempo de banco** |
| Updates em `pvp_presence` | 5.464 / 35 min (~225–494 mil/dia, conforme horário) |
| Autovacuum em `pvp_presence` | **27 vezes / 35 min** |
| WAL gerado | **4,57 KB/s ≈ 395 MB/dia** |
| Tamanho do banco | 51 MB (27 MB só de `idempotency_keys`) |
| Cache hit | 99,98% (leituras físicas irrelevantes hoje) |

**Conclusão:** `pvp_presence` responde por **60% de todo o tráfego de borda** (67% das requisições bem-sucedidas) e **~93–97% das mensagens Realtime**. As correções já commitadas (`a0ff80b3`, `0dd77c3e`) cortam ~90% desse volume quando todos os clientes recarregarem o bundle novo. Para garantir folga e escalar acima de ~25 jogadores simultâneos em PvP, ainda é necessário o **passo 2**: assinatura Realtime segmentada (somente alvo + própria linha) e remoção do GET redundante.

---

## 1. Metodologia e confiabilidade dos números

### 1.1 Fontes

| Fonte | O que fornece | Janela | Confiabilidade |
|---|---|---|---|
| `pg_stat_statements` | chamadas, tempo total/médio, WAL por query | desde 04:45:06 UTC (reset no upgrade) | **medido** |
| `pg_stat_user_tables` / `pg_stat_io` / `pg_stat_wal` / `pg_stat_checkpointer` | updates, autovacuum, IO, WAL | desde 04:45:06 UTC | **medido** |
| `logs` (edge_logs) via API de logs | requisições HTTP por endpoint/status | 24 h (limite da ferramenta) | **medido** |
| `postgres_logs` | erros e mensagens do Postgres | 24 h | **medido** |
| `auth_logs` | eventos e duração do GoTrue | 24 h | **medido** |
| `realtime.subscription` | assinaturas ativas no momento | instantâneo | **medido** |
| Bundle servido em `pokeemerald.app` / `happy-local-buddy.lovable.app` | código realmente em produção | instantâneo | **medido** |
| Dashboard do usuário | 8.769.254 mensagens / 6 dias, pico 13 conexões, CPU 93%, RAM 80% | ciclo atual | **reportado pelo usuário** (não consultável via MCP) |
| Modelo de fan-out | mensagens Realtime por origem | — | **estimado/calibrado** (ver §7) |

### 1.2 Limitações

- O `pg_stat_statements` foi **zerado no restart do upgrade**. Não existe histórico dos 6 dias do incidente; os números de SQL são do regime pós-upgrade (baixa carga), mas as **proporções** continuam válidas.
- Os logs de borda retêm **24 h**. O incidente de 522/525 é visível das 02:00 às 04:45 UTC; antes disso, não há retenção.
- Métricas de CPU/RAM/IOPS por serviço não são expostas pelo MCP. CPU/RAM por item são **inferidas**, nunca inventadas; onde não há medição, está marcado `[DESCONHECIDO]`.
- O total de mensagens Realtime (8,7 M) é o do dashboard; o MCP não expõe a série histórica por canal.
- O intervalo `pg_stat_statements` usado nos rankings tem ~35 min; os totais diários vêm dos logs (24 h).

### 1.3 Distinção usada neste relatório

- **[MEDIDO]** — obtido diretamente do banco/logs nesta auditoria.
- **[ESTIMADO]** — calculado a partir de frequência medida × multiplicador declarado.
- **[DESCONHECIDO]** — não há instrumentação suficiente; foi solicitado no §16.

---

## 2. Evidências medidas

### 2.1 O que aconteceu no incidente (02:00–04:45 UTC)

Agregação de 5 em 5 minutos em `edge_logs`:

| Janela | Requisições | 522 | 200 |
|---|---:|---:|---:|
| 03:40–03:45 | 11.456 | 6.274 | 5.181 |
| 04:00–04:05 | 11.232 | 6.044 | 5.097 |
| 04:20–04:25 | 11.130 | 6.048 | 5.053 |
| 04:40–04:45 | 11.514 | 6.168 | 5.207 |
| **04:45–04:50** | **6.129** | **0** | **5.314** |
| 04:55–05:00 | 4.250 | 0 | 4.219 |
| 05:00–05:05 | 4.186 | 0 | 4.155 |

**Interpretação [MEDIDO]:** antes do upgrade, **~54% de todas as requisições eram 522**; o volume total era ~2,2× maior que o regime saudável, porque cada falha gerava novas tentativas. Depois do restart em 04:45, os 522 desapareceram e o tráfego caiu para ~840 req/min. O upgrade de Nano → Micro devolveu capacidade, mas **não removeu a causa** — apenas aumentou a margem.

Logs do Postgres no período:

| Mensagem | Ocorrências (3 h) |
|---|---:|
| `permission denied for table pvp_presence` | 191 |
| `could not accept SSL connection: EOF detected` | 76 |
| `permission denied for function pvp_heartbeat` | 37 |
| `the database system is not accepting connections` | 3 |
| `autovacuum worker took too long to start; canceled` | 2 |
| `the database system is starting up` | 2 |
| `nick_em_uso` | 4 |

**Interpretação [MEDIDO]:** o banco realmente parou de aceitar conexões; o autovacuum não conseguia worker; conexões SSL caíam no meio. Os `permission denied` são clientes **sem sessão válida (anon)** batendo em endpoints autenticados — o loop de 401 que continua para sempre (ver §5, item 13).

Nos `auth_logs`, refresh tokens com **duração de 60 s e 150 s** (`duration: 60235594` e `149950048` µs) e `token_revoked` — o GoTrue estava pendurado no banco, não "com bug próprio". A taxa de erro de Auth é **sintoma**, não causa.

### 2.2 Tráfego de borda saudável (24 h)

| Endpoint | Método/status | Requisições/dia | % do total |
|---|---|---:|---:|
| `/rest/v1/pvp_presence` | GET 200 | 492.679 | 19,0% |
| `/rest/v1/pvp_presence` | OPTIONS 200 | 571.411 | 22,0% |
| `/rest/v1/rpc/pvp_heartbeat` | POST 200 | 494.425 | 19,0% |
| `/rest/v1/rpc/pvp_heartbeat` | OPTIONS 200 | 16.877 | 0,6% |
| `/rest/v1/players` | GET 200 | 189.474 | 7,3% |
| `/rest/v1/players` | OPTIONS 200 | 202.310 | 7,8% |
| `/rest/v1/players` | POST 200 | 112.741 | 4,3% |
| Party (2 RPCs) | POST 200 | 187.100 | 7,2% |
| Party | OPTIONS 200 | ~20.000 | 0,8% |
| `claim_session` | POST 200 | 31.287 | 1,2% |
| `get_server_vip_bonus` | POST 200 | ~14.000 | 0,5% |
| `checkpoint_save` | POST 200 | 9.361 | 0,4% |
| `pvp_attack` | POST 200 | 844 | 0,03% |
| `mint_pokemon_batch` | POST 404 | ~4.000 | 0,15% |
| **Total** | — | **2.598.104** | 100% |

**Fato central [MEDIDO]:** `pvp_presence` (RPC + GET + OPTIONS) = **1.558.515 req/dia = 60%** do tráfego; somando `players`, os dois sistemas de presença = **~79% de todo o tráfego (89% das respostas 200)**.

### 2.3 PostgreSQL (pós-upgrade)

| Métrica | Valor |
|---|---:|
| Versão | 17.6 |
| `shared_buffers` / `work_mem` / `max_connections` | 256 MB / 3.500 kB / 60 |
| Cache hit | 99,98% |
| Backends | 18 (15 idle, 2 active, 1 n/a) |
| Idle in transaction | 0 |
| Temp files | 0 (0 bytes) |
| Deadlocks | 0 |
| Leituras físicas desde 04:45 | 11 MB (client backend) |
| Escritas do checkpointer | 4,2 MB |
| `write_time` do checkpointer | 92.665 ms em ~30 min (~5,1% do wall time) |
| WAL | 4,57 KB/s ≈ 395 MB/dia |
| Full page images | 635 / 27.845 registros WAL (2,3%) |
| Tamanho do banco | 51 MB |
| `pvp_presence` | 266 linhas, 320 kB, 5.464 updates/35 min, **27 autovacuums/35 min** |
| `players` | 1.558 linhas, 1,2 MB, 1.116 updates/35 min, 3 autovacuums |
| `party_members` | 11 linhas, 1.984 **seq scans**/35 min |
| `idempotency_keys` | **65.865 linhas, 27 MB (9,6 MB heap + 17 MB índices), 0 autovacuum** |
| `game_saves` | 318 linhas, 1,4 MB, média 2 kB / máximo 28 kB |
| `trainer_state` / `player_pokemon` | 0 linhas / 0 updates (legado) |

### 2.4 Realtime

Publicação `supabase_realtime` contém somente **3 tabelas**:

- `public.pvp_presence`
- `public.arv_epic_plants`
- `public.game_client_refresh`

`pvp_presence` usa **`REPLICA IDENTITY FULL`** (migration `20261104123000_pvp_leader_combat.sql:93`), ou seja, cada UPDATE carrega a linha antiga **e** a nova no WAL e no payload — aproximadamente dobro de bytes por evento.

Assinaturas ativas no momento da coleta:

| Canal | Assinantes | Filtro |
|---|---:|---|
| `pvp_presence` | 2 usuários | `map_id=eq.<mapa>` |
| `game_client_refresh` | 2 usuários | `action_filter=UPDATE` |

**Observação [MEDIDO]:** havia ~17 "clientes efetivos" gerando heartbeats por HTTP, mas apenas **2 assinaturas Realtime**. Ou seja: a maior parte do tráfego pós-restrição está em HTTP/polling, e o pico de 13 conexões descrito no dashboard é o teto que existiu quando o WebSocket funcionava para todos. Isso explica por que o consumo de banco e o consumo de mensagens não escalam na mesma proporção.

`realtime.messages` estava vazio (0 linhas) nesta janela: mensagens de broadcast não ficam retidas por padrão; o dashboard é a única fonte do total.

### 2.5 Código realmente servido em produção

| Domínio | Bundle | Heartbeat | Captura global |
|---|---|---|---|
| `pokeemerald.app` | `assets/idle-CuvL4hIx.js` (2,24 MB) | **10 s dentro da janela / 60 s fora** (código novo) | só shiny (`captureId`, sem `chancePct`) |
| `happy-local-buddy.lovable.app` | `assets/idle-CGke6wfx.js` (1,90 MB) | **3 s, 24/7**, deps `[team, collection]` (código antigo) | **toda captura** (`chancePct` presente) |

**Risco operacional [MEDIDO]:** o domínio Lovable ainda serve o bundle antigo. Jogadores nesse domínio (ou abas abertas antes do deploy) continuam gerando o tráfego de 3 s. O deploy novo só vale para quem recarregar.

---

## 3. Causas comprovadas

1. **Heartbeat de PvP 3 s × 24 h**, com leitura redundante logo depois. [MEDIDO: 494.425 POST + 492.679 GET + 571.411 OPTIONS/dia; 5.464 updates/35 min.]
2. **Efeito React recriado por `team`/`collection`.** O bundle antigo mostra deps `[e?.id, e?.name, L.currentMap, S, L.pvpFaintedLeader?.uid, L.collection]`; `S` é o time. Cada mudança dispara `sync()` imediatamente e reinicia o intervalo. [MEDIDO no bundle + código-fonte.]
3. **Fan-out por mapa.** Cada UPDATE de `pvp_presence` é entregue a cada assinante cujo filtro `map_id` coincide. [MEDIDO: publicação + `realtime.subscription`; ESTIMADO: 1,3–1,4 M msgs/dia, §7.]
4. **Preflight CORS não cacheado.** O GET inclui `updated_at=gte.<timestamp>` novo a cada poll; o navegador trata como URL nova e refaz OPTIONS. [MEDIDO: 571.411 OPTIONS de `pvp_presence` + 202.310 de `players`/dia.]
5. **WAL decoder do Realtime é o maior consumidor de tempo de banco.** [MEDIDO: 30.330 ms/12 min = 79,6%, 11,26 ms/chamada.]
6. **Tempestade de retries sem backoff.** 522 → cliente repete em 3 s; `players` tenta 4 upserts em sequência; heartbeat não tem circuit breaker. [MEDIDO: 241.851 522/dia; 975 525, 396 503, 277 521 em 3 h.]
7. **Autovacuum em excesso** por causa do heartbeat. [MEDIDO: 27 autovacuums em 35 min numa tabela de 266 linhas.]
8. **Checkpoint com 9 triggers e limpeza de idempotência no caminho quente.** [MEDIDO: 9,52 ms/chamada; 2.831 kB de WAL em 111 chamadas ≈ 25 kB/save; 1.039 deletes/35 min.]
9. **Bloqueio de disco/lixo em `idempotency_keys`.** [MEDIDO: 27 MB, 65.865 linhas, 0 autovacuum, índice de 5 MB nunca lido.]
10. **RPCs ausentes chamadas pelo cliente** (`mint_pokemon_batch`, `record_oddish_captures`, `get_oddish_top`, `claim_prereg_egg`, `hatch_prereg_egg`, `increment_trainer_xp`). [MEDIDO: 130 respostas 404 de mint em 3 h; funções inexistentes em `pg_proc`.]
11. **RLS pública em `players`.** `anon` pode INSERT/UPDATE/DELETE em qualquer linha. [MEDIDO: policies `players_public_*` + grants `anon`.]
12. **Sessões expiradas continuam polindo.** 401 em `pvp_presence`/`pvp_heartbeat` a cada 3 s. [MEDIDO: 228 erros 401 em 3 h; logs `permission denied`.]
13. **Linhas de presença nunca limpas.** 1.558 linhas em `players`, uma conta com 150 sessões antigas; `n_tup_del = 0`. [MEDIDO.]

---

## 4. Causas suspeitas (não comprovadas)

| Suspeita | Evidência | Status |
|---|---|---|
| Captura global respondia por 20–40% das mensagens | Broadcast em **toda** captura no bundle antigo; taxa de captura não instrumentada | **Suspeita forte**; após o fix, cai para ~0. Faixa residual estimada: 5–15%. |
| Múltiplas abas causam refresh token revogado e elevam Auth errors | 1 conta com 150 sessões; logs `token_revoked`; refresh com 60–150 s | **Provável**, impacto não quantificado |
| `replica identity full` dobra o custo de WAL/fan-out | Configuração confirmada | **Certo no mecanismo**, magnitude exata não medida |
| RAM 80% causada por Realtime | 13 conexões é pouco; suspeita maior é o conjunto de serviços no Nano (512 MB–1 GB) | **Não comprovado**; precisa de métrica por serviço |
| Captura/oddish geravam muitos 404 em produção | Funções ausentes; `record_oddish_captures` é chamada 2× por captura no evento | **Depende do evento estar ativo**; não medido no dia |
| `guild_invites` Realtime está quebrado | Tabela **não está** na publicação; assinatura filtrada existe no código | **Comprovado que não transmite**; impacto é funcional, não de carga |
| Cloudflare Worker no limite free | `checkMaintenanceMode` 4×/min + `updateActiveSession` 2×/min por cliente | **Provável** (~148 mil invocações/dia); confirmar no painel Cloudflare |

---

## 5. Ranking dos 30 maiores consumidores

> **Como ler:** `[M]` = medido; `[E]` = estimado; `[?]` = desconhecido. "Cliente 24h equivalente" = 494.425 heartbeats ÷ 28.800 (3 s em 24 h) ≈ **17,2**. Como abas em segundo plano são throttled, o número real de abas abertas é maior; o número de 17,2 é a carga equivalente.

### 5.1 Top 10 (detalhado)

#### 1. `pvp_presence` — heartbeat RPC + atualização + fan-out
- **Arquivo/função/linha:** `src/routes/idle.tsx`, efeito "Presença de combate é separada..." — `11496–11544`; `sync` em `11499–11532`.
- **Trecho exato:**
  ```ts
  const { data } = await (gameDb as any).rpc("pvp_heartbeat", { ... });
  ...
  const iv = window.setInterval(() => { ... }, 10_000); // novo; produção antiga: 3e3
  ```
- **Tabela/operação:** `public.pvp_presence` / UPDATE via RPC (INSERT ... ON CONFLICT).
- **Frequência [M]:** 494.425 POST 200/dia; 5.464 updates/35 min; 0,67 ms médio; 3,5 s totais/35 min.
- **Por jogador [E]:** 28.800 heartbeats/dia (3 s × 24 h) no código antigo; 2.640/dia no novo (10 s na janela + 60 s fora).
- **Por hora [M]:** 1.200/h no código antigo; ~110/h no novo.
- **Realtime [E]:** 1,24–1,48 M msgs/dia (K ≈ 2,5–3,0) = **93–97%** do total.
- **CPU/RAM/IO [M/E]:** CPU alta (WAL decode + fan-out); RAM baixa; IO médio-alto (WAL 2,6 MB/28 min + 27 autovacuums/35 min).
- **Financeiro [E]:** ~93% do overage de Realtime (~US$ 90/mês no ritmo atual) e principal razão do upgrade de compute.
- **Score:** **98 — CRÍTICO**.
- **Causa raiz:** cadência 3 s 24/7 + efeito recriado por `team/collection` + update mesmo parado + fan-out por mapa.
- **Correção:** manter 10 s/60 s (já no bundle novo), **remover o GET redundante**, **assinar só o alvo** (§13), `REPLICA IDENTITY DEFAULT`.

#### 2. `pvp_presence` — `postgres_changes` com fan-out por mapa
- **Arquivo/linha:** `src/routes/idle.tsx:11549–11566` (novo) / bundle antigo equivalente.
- **Trecho:** `.on("postgres_changes", { event: "*", table: "pvp_presence", filter: \`map_id=eq.${mapId}\` }, ...)`
- **Tabela/operação:** `pvp_presence` / entrega Realtime.
- **Frequência [M]:** 2 assinaturas ativas na amostra; pico histórico 13.
- **Por jogador [E]:** cada update entregue a K inscritos do mesmo mapa; K médio calibrado ≈ 2,8.
- **Realtime [E]:** 1,36 M msgs/dia; com 13 no mesmo mapa, 494 mil × 13 = 6,4 M/dia equivalente.
- **Tempo [M]:** o custo de entrega não aparece no `pg_stat_statements`; aparece no WAL decoder (item 3).
- **CPU/RAM/IO [E]:** CPU de Realtime/Elixir e banda; RAM por conexão; IO zero.
- **Financeiro [E]:** quota Realtime.
- **Score:** **96 — CRÍTICO**.
- **Causa raiz:** arquitetura O(N²) — todos recebem todos.
- **Correção:** assinar `user_id=in.(me,target)` ou um tópico de duelo; HP dos demais por polling lento.

#### 3. WAL decoder do Realtime
- **Arquivo:** serviço Realtime (SQL interno), não é código do app.
- **Trecho:** `SELECT wal->>'type' as type, wal->>'schema' ...` (visor do slot lógico).
- **Tabela/operação:** leitura do WAL lógico (`wal2json`) para todas as tabelas.
- **Frequência [M]:** 2.693 chamadas/12 min = 3,74/s.
- **Tempo [M]:** **30.330 ms/12 min = 79,6%** do tempo total de banco; **11,26 ms/chamada**.
- **Por jogador [E]:** proporcional ao WAL gerado (heartbeat + players + saves + sessões).
- **Realtime:** é a origem de todas as mensagens `postgres_changes`.
- **CPU/RAM/IO [M]:** maior consumidor de CPU de banco medido; lê WAL (IO sequencial) e mantém slot.
- **Financeiro [E]:** compute (CPU) — motivou Nano → Micro.
- **Score:** **92 — CRÍTICO**.
- **Causa raiz:** volume de WAL (todo UPDATE, mesmo fora da publicação) + `wal_level=logical`.
- **Correção:** reduzir WAL (itens 1, 5, 6); `REPLICA IDENTITY DEFAULT`; não publicar tabelas que não precisam; considerar desligar `postgres_changes` de presença.

#### 4. `pvp_presence` — GET + preflight CORS
- **Arquivo/linha:** `src/routes/idle.tsx:11525–11531`.
- **Trecho:**
  ```ts
  const since = new Date(Date.now() - 15_000).toISOString();
  const { data } = await gameDb.from("pvp_presence").select(...).eq("map_id", ...).gte("updated_at", since);
  ```
- **Tabela/operação:** `pvp_presence` / SELECT.
- **Frequência [M]:** 492.679 GET 200/dia + **571.411 OPTIONS 200/dia**; a URL muda a cada poll, então o preflight nunca cacheia.
- **Por jogador [E]:** 28.800 GET + ~33.000 OPTIONS/dia no código antigo.
- **Realtime:** 0.
- **Tempo [M]:** 0,10 ms médio; 268 ms/12 min (barato no banco).
- **CPU/RAM/IO [M/E]:** custo dominante em **borda/Kong/PostgREST**, não no Postgres; cada GET custa 2 requisições.
- **Financeiro [E]:** egress/edge e latência; não é o driver de CPU do banco.
- **Score:** **90 — CRÍTICO** (pelo volume absoluto).
- **Causa raiz:** leitura redundante (o RPC já devolve a linha) + URL com timestamp variável.
- **Correção:** **remover o SELECT**; fora da janela o próprio retorno do RPC já atualiza HP/revive. Se precisar de outros jogadores, usar o canal (janela) ou arredondar `since` para bucket de 60 s.

#### 5. `players` — presença visual (POST + GET + OPTIONS + fallbacks)
- **Arquivo/linha:** `src/routes/idle.tsx:11236–11392`; upsert `11283`; 4 tentativas `11283–11292`; 3 selects `11296–11323`; intervalo `11378`.
- **Trecho:**
  ```ts
  await gameDb.from("players").upsert({ ...row, skin_url, cosmetics }).throwOnError();
  } catch { await gameDb.from("players").upsert({ ...row, cosmetics }).throwOnError();
  ```
- **Tabela/operação:** `players` / UPSERT + SELECT + DELETE no unmount.
- **Frequência [M]:** 112.741 POST 200 + 189.474 GET 200 + 202.310 OPTIONS 200 por dia.
- **Por jogador [E]:** ~6.500 POST + ~11.000 GET + ~11.700 OPTIONS/dia.
- **Realtime:** 0 (tabela fora da publicação).
- **Tempo [M]:** 0,14 ms/upsert; 0,09 ms/select.
- **CPU/RAM/IO [M]:** WAL 0,75 kB/upsert (~85 MB/dia no total); 3 autovacuums/35 min.
- **Financeiro [E]:** borda/egress; secundário.
- **Score:** **86 — GRAVE**.
- **Causa raiz:** polling de 8 s + retry em cascata (4× em erro) + URL de GET mutável + linhas antigas nunca removidas.
- **Correção:** 12–20 s (parcialmente feito), **um único RPC que grava e devolve os vizinhos**, remover fallbacks em cascata (detectar schema uma vez), arredondar `since`, limpar linhas antigas via cron, corrigir RLS.

#### 6. `checkpoint_save` + 9 triggers de `game_saves`
- **Arquivo/linha:** RPC em `supabase/migrations/20260923120000_revo_secure_checkpoints.sql:289`; triggers `:90`, `:246–249`; chamada em `src/lib/saveManager.ts:755`.
- **Trecho (trigger):** `create trigger enforce_game_save_caps_trg before insert or update on public.game_saves for each row execute function enforce_game_save_caps()`.
- **Tabela/operação:** `game_saves` / INSERT ... ON CONFLICT + 9 funções BEFORE + DELETE em `idempotency_keys`.
- **Frequência [M]:** 9.361 chamadas 200/dia; 128/35 min; **9,52 ms médio**; 1,22 s totais/35 min.
- **Por jogador [E]:** ~500–1.000/dia (depende do tempo ativo; debounce 10 s).
- **Realtime:** 0.
- **WAL [M]:** **2.831 kB / 111 chamadas ≈ 25,5 kB por save** (≈ metade de todo o WAL medido).
- **CPU/RAM/IO [M]:** CPU de PL/pgSQL (loops de itens/coleção/time), IO de TOAST/WAL; checkpointer com 92,7 s de escrita/30 min.
- **Financeiro [E]:** compute/IOPS.
- **Score:** **82 — GRAVE**.
- **Causa raiz:** 9 triggers BEFORE por save, cada um reescrevendo JSON; `enforce_game_save_caps` percorre a coleção (até 500) e o time; a limpeza de 7 dias roda **dentro** da transação de cada save.
- **Correção:** consolidar triggers de preservação de skin em um; tirar o DELETE de idempotência do caminho quente e agendar `cleanup_old_idempotency_keys` no `pg_cron`; reduzir retenção para 48 h; derrubar índice não usado; fase 2: colunas derivadas (`leader_species/level/rarity`, `trainer_level`) para o PvP não reler o JSON inteiro.

#### 7. Broadcast global de captura (`rubym-captures-global`)
- **Arquivo/linha:** `src/routes/idle.tsx:14657–14681` (novo); handler `11812`.
- **Trecho:** `captureChanRef.current?.send({ type: "broadcast", event: "capture", payload: { ... } })`.
- **Tabela/operação:** Realtime Broadcast (sem tabela).
- **Frequência [M]:** no bundle antigo, **toda captura**; no novo, só shiny. Taxa de captura **[DESCONHECIDO]**; estimativa 1 a cada 10–60 s por jogador ativo.
- **Por jogador [E]:** 60–360 broadcasts/hora no antigo; ~0 no novo.
- **Realtime [E]:** C jogadores × C destinatários; com 17 clientes e 1 captura/min = 289 msg/min ≈ 416 mil/dia. Faixa plausível: 5–15% do total.
- **Tempo:** não passa pelo banco.
- **CPU/RAM/IO:** CPU de Realtime/banda; IO zero.
- **Financeiro [E]:** quota Realtime.
- **Score:** **76 — GRAVE** (no código antigo; **corrigido no bundle novo**).
- **Causa raiz:** payload sem `captureId/ts/level` e envio mesmo quando o handler descartaria; canal global sem filtro.
- **Correção:** já implementado (só shiny). Falta todos recarregarem.

#### 8. `idempotency_keys` — lixo e limpeza no caminho quente
- **Arquivo/linha:** tabela criada em `20260923120000_revo_secure_checkpoints.sql`; DELETE dentro de `checkpoint_save`; função `cleanup_old_idempotency_keys` existe, mas **não está no `pg_cron`**.
- **Trecho:** `delete from public.idempotency_keys where created_at < now() - interval '7 days';`
- **Tabela/operação:** `idempotency_keys` / INSERT + DELETE.
- **Frequência [M]:** 65.865 linhas vivas; 1.039 deletes/35 min; 132 inserts/35 min.
- **Por jogador [E]:** 1 insert por checkpoint.
- **Realtime:** 0.
- **Tempo [M]:** dentro dos 9,52 ms do checkpoint; índice `created_at` usado.
- **CPU/RAM/IO [M]:** 27 MB (52% do banco); 17 MB de índices; **0 autovacuum**; WAL de DELETE.
- **Financeiro [E]:** IOPS/armazenamento.
- **Score:** **74 — GRAVE**.
- **Causa raiz:** retenção de 7 dias + limpeza em toda gravação + índice `(user_id, created_at)` de 5 MB nunca lido.
- **Correção:** `pg_cron` horário chamando `cleanup_old_idempotency_keys(2)`; remover o DELETE do RPC; `drop index concurrently idempotency_keys_user_created_idx`; `VACUUM (FULL)` só com janela autorizada (ou pg_repack).

#### 9. Party — polling de 2 RPCs a cada 15 s
- **Arquivo/linha:** `src/routes/idle.tsx:4640–4678`.
- **Trecho:** `const [nextParty, nextInvites] = await Promise.all([getMyParty(), listInvitesFor()]);` + `setInterval(..., 15_000)`.
- **Tabela/operação:** RPCs `get_my_party` e `list_my_party_invites` / SELECT + `party_presence_heartbeat` UPDATE.
- **Frequência [M]:** 187.100 POST 200/dia (2 RPCs somados) + ~20.000 OPTIONS.
- **Por jogador [E]:** 11.520 RPCs/dia (8/min).
- **Realtime:** 0 (o canal de party bus não é usado).
- **Tempo [M]:** `get_my_party` 0,52 ms; `list_my_party_invites` 0,19 ms.
- **CPU/RAM/IO [M]:** `party_members` com **1.984 seq scans/35 min** (0 idx scans) e 323 updates.
- **Financeiro [E]:** borda + CPU de PostgREST.
- **Score:** **72 — GRAVE**.
- **Causa raiz:** polling global mesmo sem party; 2 RPCs por ciclo; tabela minúscula levando seq scan.
- **Correção:** um único RPC `party_snapshot` (ou poll só quando `party` existe/overlay aberto), 30 s; índice/planejamento para o seq scan.

#### 10. Retry storm / ausência de backoff
- **Arquivo/linha:** `idle.tsx:11282–11323` (fallbacks), `11509` (heartbeat), `AuthGate` (sessão); qualquer `setInterval` que chama rede.
- **Trecho:** 4 `upsert` aninhados + 3 `select` aninhados; heartbeat sem `catch` com backoff; loops continuam após 401.
- **Tabela/operação:** todas as chamadas de presença/sessão.
- **Frequência [M]:** 241.851 respostas 522/dia; 975 525, 396 503, 277 521 em 3 h.
- **Por jogador [E]:** em erro, até 4× por tick no `players` e 1×/3 s no heartbeat.
- **Realtime:** indireto (mais WAL/updates).
- **Tempo:** amplifica qualquer latência.
- **CPU/RAM/IO:** **multiplicador de indisponibilidade** — foi o que transformou lentidão em parada.
- **Financeiro:** downtime/receita.
- **Score:** **70 — GRAVE** (cross-cutting).
- **Causa raiz:** fallbacks pensados para "schema antigo" e ausência de circuit breaker/backoff.
- **Correção:** detectar incapacidade uma vez (flag de sessão), backoff exponencial com jitter (1→2→4→8 s, máx. 60 s), parar loops em 401, respeitar `navigator.onLine`.

### 5.2 Itens 11–20

#### 11. `pvp_attack` — 4 leituras do save + locks por golpe
- **Arquivo/linha:** `idle.tsx:11631–11708` (loop 950 ms); RPC `20261121200000_pvp_level_protection_and_three_minute_revive.sql:117`.
- **Trecho:** `await gameDb.rpc("pvp_attack", { p_target_user_id: targetUserId })` a cada 950 ms.
- **Tabela/operação:** `pvp_presence` SELECT ... FOR UPDATE + UPDATE; `pvp_attack_cooldowns` UPSERT; **4 SELECTs em `game_saves`** (nível atacante/alvo, raridade atacante/alvo).
- **Frequência [M]:** apenas **844 golpes/dia** (0,03% do tráfego) — não é driver de volume.
- **Por jogador [E]:** ~1/s durante a janela, se tiver alvo e auto.
- **Realtime [E]:** 844 × K ≈ 2,4 mil msgs/dia (<1%).
- **Tempo [M]:** não isolado no `track=top`; 4 detoasts de JSON por golpe.
- **CPU/RAM/IO [E]:** picos durante a janela; locks `FOR UPDATE` podem serializar ataques no mesmo alvo.
- **Financeiro:** baixo.
- **Score:** **62 — ALTO** (custo por chamada alto, volume baixo).
- **Causa raiz:** reler o save inteiro 4× para dados que o heartbeat já validou.
- **Correção:** colunas derivadas no save ou `leader_rarity` em `pvp_presence`; trocar `select for update` por `update ... where hp>0 returning`.

#### 12. RLS pública de `players` (segurança + abuso)
- **Arquivo/linha:** `supabase/migrations/20260531134952_8a985bb4-acd2-47c4-b8ca-40ad3caf4c89.sql:23–26`.
- **Trecho:** `CREATE POLICY "players_public_delete" ON public.players FOR DELETE USING (true);` (idem insert/update/select).
- **Tabela/operação:** `players` / SELECT/INSERT/UPDATE/DELETE por `anon`.
- **Frequência:** qualquer um, a qualquer momento.
- **Risco:** apagar presença de todos, forjar posição, inserir linhas em massa e inflar o polling/egress.
- **Tempo/CPU/RAM/IO:** depende do abuso; potencial de DoS.
- **Score:** **70 — GRAVE**.
- **Causa raiz:** tabela nasceu pública para presença e nunca foi restringida.
- **Correção:** `authenticated` apenas; `id LIKE (select auth.uid())::text || ':%'`; leitura autenticada; rate limit por conta; cron de limpeza.

#### 13. Sessões expiradas em loop (401)
- **Arquivo/linha:** `idle.tsx:11509`/`11525`; `AuthGate.tsx:555–559`; middleware `auth-middleware.ts:96`.
- **Trecho:** loops de rede não verificam `error.status === 401`.
- **Frequência [M]:** 191 `permission denied for table pvp_presence` + 37 de função em 3 h; 229 respostas 401 em 3 h.
- **Realtime:** 0.
- **Tempo:** cada 401 é barato, mas eterno.
- **Score:** **60 — ALTO**.
- **Causa raiz:** token expirado/revogado não encerra os intervalos.
- **Correção:** handler global de 401 → `signOut`/parar timers; validar sessão antes de iniciar loops.

#### 14. RPCs ausentes → 404 recorrente
- **Arquivo/linha:** `src/lib/pokemonMint.ts:138`; `src/lib/rankedApi.ts:246,250,261`; `idle.tsx:3826,3840`.
- **Trecho:** `const { data, error } = await supabase.rpc("mint_pokemon_batch", { p_entries: chunk });` — função não existe.
- **Tabela/operação:** RPC inexistente / POST 404.
- **Frequência [M]:** 130 404 de mint em 3 h; `record_oddish_captures` 2× por captura durante o evento.
- **Realtime:** 0.
- **Tempo:** 404 rápido, mas com preflight + retry no próximo save.
- **Score:** **56 — ALTO**.
- **Causa raiz:** migrations não aplicadas ou funções removidas; cliente não desabilita após 404.
- **Correção:** aplicar a migration correta **ou** persistir flag "backend ausente" por sessão/conta e não chamar de novo; validar contratos no build.

#### 15. Linhas antigas em `players` (sem TTL)
- **Arquivo/linha:** `idle.tsx:11387` (delete só no unmount); `getMultiplayerSessionId` `3020–3033`.
- **Frequência [M]:** 1.558 linhas; 150 sessões de uma conta; 0 deletes desde o reset.
- **Score:** **54 — ALTO**.
- **Causa raiz:** sessionStorage por aba + delete best-effort que não roda em crash/close.
- **Correção:** cron `delete from players where updated_at < now() - interval '1 hour'`; ou UPSERT com chave por usuário (1 linha/conta), não por aba.

#### 16. `checkMaintenanceMode` a cada 15 s
- **Arquivo/linha:** `AuthGate.tsx:426–458`; `maintenance.functions.ts:4–7` retorna `{enabled:false}` imediatamente.
- **Frequência [E]:** 5.760 chamadas/dia/cliente no Worker; ~99 mil/dia com 17,2 clientes.
- **Tempo:** sem banco, mas custa invocação de Worker.
- **Score:** **52 — ALTO** (se Workers Free: 100 mil/dia é o teto).
- **Causa raiz:** polling de manutenção desativada.
- **Correção:** 5 min, ou remover até reativar; manter bypass administrativo.

#### 17. `game_saves` — TOAST/WAL por checkpoint
- **Arquivo/linha:** `saveManager.ts:28,755`; RPC acima.
- **Frequência [M]:** 9.361/dia; 25,5 kB WAL/save.
- **Score:** **50 — MODERADO**.
- **Causa raiz:** regravar o JSON inteiro (2–28 kB) e 8 versões intermediárias.
- **Correção:** triggers consolidados; debounce 10 s (feito); evitar `jsonb_set` repetidos.

#### 18. `REPLICA IDENTITY FULL` em `pvp_presence`
- **Arquivo/linha:** `20261104123000_pvp_leader_combat.sql:93`.
- **Efeito [E]:** ~2× bytes por UPDATE no WAL e no payload; sem deletes, não é necessário.
- **Score:** **48 — MODERADO**.
- **Correção:** `alter table public.pvp_presence replica identity default;` (não muda mensagens, reduz bytes/CPU/egress).

#### 19. Autovacuum em excesso
- **Evidência [M]:** 27 em `pvp_presence`, 3 em `players`, 5 em `party_members` em 35 min.
- **Score:** **46 — MODERADO**.
- **Causa raiz:** updates constantes em tabelas pequenas.
- **Correção:** reduzir updates (itens 1, 5, 9); ajustar `autovacuum_vacuum_scale_factor` só depois de reduzir o churn.

#### 20. `active_sessions` — heartbeat de 30 s
- **Arquivo/linha:** `AuthGate.tsx:555–559`; `session.functions.ts:18–38`.
- **Frequência [M]:** 31.287 `claim_session`/dia; 305 updates/35 min.
- **Score:** **44 — MODERADO**.
- **Causa raiz:** 2 invocações/min por cliente (Worker + RPC).
- **Correção:** 60 s; renovar apenas se a aba estiver visível; manter a checagem de sessão única.

### 5.3 Itens 21–30

| # | Sistema / arquivo:linha | Operação / tabela | Frequência medida | Realtime | Score | Correção principal |
|---|---|---|---|---|---|---|
| 21 | `rankedApi.ts:246,250,261` — `record_oddish_captures`/`get_oddish_top` ausentes | 404 em RPC | 2 chamadas por captura durante o evento; `[?]` no dia | 0 | 42 | Aplicar migrations ou desabilitar o envio |
| 22 | `get_server_vip_bonus` — `idle.tsx:3645` | RPC/SELECT 60 s | ~14.000/dia + OPTIONS | 0 | 40 | 5 min ou cache no save |
| 23 | `party_members` — seq scans | SELECT | **1.984 seq scans/35 min**, 0 idx scans | 0 | 36 | Índice/consulta; tabela minúscula, mas o scan é constante |
| 24 | `guild_invites` Realtime — `guildApi.ts:312` | postgres_changes | 0 mensagens (tabela **fora** da publicação) | 0 | 34 | Adicionar à publicação **ou** remover a assinatura e usar polling |
| 25 | Login legado — `useServerSync.ts:97–105`; `AuthGate.tsx:623` | SELECT em `pokeballs`, `pokemon_collection`, `inventory` | ~5–8/logins; 404 nas tabelas ausentes | 0 | 32 | Remover caminho legado; usar só `game_saves` |
| 26 | `useServerSync` — hidratação/push inicial | server functions + SELECTs | 1×/login | 0 | 30 | Manter só hidratação; já não tem push periódico |
| 27 | `arv_epic_plants` — `idle.tsx:6845` | postgres_changes filtrado `map_id=eq.arv` | só jogadores no ARV; raro | ~0 | 26 | Ok; vigiar se ARV virar mapa cheio |
| 28 | `game_client_refresh` — `idle.tsx:19750` | postgres_changes UPDATE | 0 updates; 1 assinatura/cliente | ~0 | 22 | Ok; sem filtro é aceitável (evento raro) |
| 29 | `map-editor-live-v1` — `idle.tsx:4225/4331` | Broadcast | só ao publicar | ~0 | 20 | Ok; canal não fica aberto |
| 30 | Loops de UI — `idle.tsx` (65 `setInterval`), `saveBattleScene` 1 s, `forceHiveTick`/`chatTick` 1 s | Estado React/localStorage | 15–30 re-renders/s no movimento (33–60 ms) | 0 | 18 | **Cliente**, não servidor: memoizar, reduzir re-renders, não persistir cena a cada 1 s |

> Itens 27–29 são canais saudáveis e baratos; foram listados para completar a varredura, não para sugerir remoção.
> O item 30 não afeta o Supabase, mas explica lentidão/consumo de CPU **no navegador** (não confundir com o CPU 93% do servidor).

---

## 6. Ranking de consultas SQL

### 6.1 Maior tempo total (pós-upgrade, ~12 min)

| # | Consulta | Chamadas | Total (ms) | Média (ms) | % do tempo |
|---|---|---:|---:|---:|---:|
| 1 | WAL decoder (`select wal->>...`) | 2.693 | 30.330 | 11,26 | **79,56%** |
| 2 | `pvp_heartbeat` (PostgREST wrapper) | 5.233 | 3.516 | 0,67 | 9,2% |
| 3 | `checkpoint_save` | 128 | 1.219 | 9,52 | 3,2% |
| 4 | SELECT `pvp_presence` | 3.491 | 350 | 0,10 | 0,9% |
| 5 | `get_my_party` | 427 | 220 | 0,52 | 0,6% |
| 6 | INSERT/UPSERT `players` | 511 | 71 | 0,14 | 0,2% |
| 7 | `list_my_party_invites` | 428 | 80 | 0,19 | 0,2% |
| 8 | `claim_session` | 290 | 69 | 0,24 | 0,2% |
| 9 | `get_server_vip_bonus` | 132 | 58 | 0,44 | 0,15% |
| 10 | `pvp_attack` | 844/dia (não no topo da janela) | — | — | — |

> `SELECT name FROM pg_timezone_names` (3 chamadas, 2.308 ms) foi **excluída**: é ferramenta de diagnóstico (MCP), não tráfego do jogo.

### 6.2 Maior tempo médio

| # | Consulta | Média (ms) | Chamadas |
|---|---|---:|---:|
| 1 | WAL decoder | **11,26** | 2.693 |
| 2 | `checkpoint_save` | **9,52** | 128 |
| 3 | `pvp_heartbeat` | 0,67 | 5.233 |
| 4 | `get_my_party` | 0,52 | 427 |
| 5 | `get_server_vip_bonus` | 0,44 | 132 |
| 6 | `claim_session` | 0,24 | 290 |
| 7 | `list_my_party_invites` | 0,19 | 428 |
| 8 | UPSERT `players` | 0,14 | 511 |
| 9 | SELECT `players` | 0,09 | 536 |
| 10 | SELECT `pvp_presence` | 0,10 | 3.491 |

### 6.3 Maior número de chamadas

| # | Consulta | Chamadas (janela) |
|---|---|---:|
| 1 | `set_config` (PostgREST) | 7.766 |
| 2 | WAL decoder | 2.693 |
| 3 | SELECT `pvp_presence` | 3.491 |
| 4 | `pvp_heartbeat` | 5.233 |
| 5 | UPSERT `players` | 511 |
| 6 | SELECT `players` | 536 |
| 7 | `get_my_party` | 427 |
| 8 | `list_my_party_invites` | 428 |
| 9 | `claim_session` | 290 |
| 10 | `checkpoint_save` | 128 |

### 6.4 Maior leitura de disco

Desde o reset, **não há pressão de leitura física** (cache hit 99,98%; 11 MB lidos em 35 min). O ranking real de IO hoje é de **escrita/WAL**, não de leitura. As consultas que mais leram blocos foram introspecções do MCP (não do jogo) e o `count(*)` de idempotência feito nesta auditoria. Para o histórico do incidente, não há dados retidos. Use o SQL do Anexo A após 24 h.

### 6.5 Maior escrita/WAL

| # | Consulta | Chamadas | WAL total | WAL/chamada |
|---|---|---:|---:|---:|
| 1 | `checkpoint_save` (inclui DELETE de idempotência) | 111 | **2.831 kB** | **25,5 kB** |
| 2 | `pvp_heartbeat` | 4.584 | 2.610 kB | 0,57 kB |
| 3 | UPSERT `players` | 912 | 680 kB | 0,75 kB |
| 4 | `claim_session` | ~300 | 120 kB | 0,40 kB |
| 5 | `party_presence_heartbeat` | 256 | 103 kB | 0,40 kB |

### 6.6 Tabelas mais atualizadas

| # | Tabela | Updates (35 min) | Dead tuples | Autovacuum (35 min) | Tamanho |
|---|---|---:|---:|---:|---:|
| 1 | `pvp_presence` | **5.464** | 36–205 | **27** | 320 kB |
| 2 | `players` | 1.116 | 55–372 | 3 | 1,2 MB |
| 3 | `party_members` | 323 | 27 | 5 | 96 kB |
| 4 | `active_sessions` | 305 | 43 | 0 | 64 kB |
| 5 | `game_saves` | 132 | 45 | 1 | 1,4 MB |
| 6 | `idempotency_keys` | 0 insert/1.039 delete | 1.039 | 0 | **27 MB** |

### 6.7 Maior potencial de gerar mensagens Realtime

| # | Tabela | Publicada? | Updates/dia | Potencial |
|---|---|---|---:|---|
| 1 | `pvp_presence` | **sim** | ~225–494 mil | **altíssimo** (fan-out por mapa) |
| 2 | `players` | não | ~112 mil | zero (mas gera WAL) |
| 3 | `game_saves` | não | ~9 mil | zero (mas gera WAL) |
| 4 | `active_sessions` | não | ~31 mil | zero |
| 5 | `party_members` | não | ~13 mil | zero |
| 6 | `arv_epic_plants` | sim | raríssimo | baixo |
| 7 | `game_client_refresh` | sim | 0 | baixo |

---

## 7. Ranking de consumo Realtime

### 7.1 Modelo calibrado

Seja `P` o número de clientes efetivos e `K` o número médio de assinantes **no mesmo mapa** de cada update. Como cada update é entregue a `K` assinantes:

```
mensagens/dia = updates_de_heartbeat/dia × K + ataques × K + capturas × destinatários
```

Medido: 494.425 heartbeats/dia; total reportado: 8.769.254 / 6 = 1.461.542/dia.
Resolvendo: `K ≈ (1.461.542 − capturas − ataques) / 494.425`.

- Se capturas ≈ 5% e ataques ≈ 0,1%: **K ≈ 2,8**.
- Se capturas ≈ 15%: **K ≈ 2,5**.

Esse K é consistente com ~17 clientes espalhados por ~6–10 mapas (K médio 2–3) e picos de 13 no mesmo mapa.

### 7.2 Ranking estimado por origem

| # | Origem | Mensagens/dia [E] | % do total | Base |
|---|---|---:|---:|---|
| 1 | `pvp_presence` (heartbeats) | **1,24–1,48 M** | **93–97%** | 494.425 updates × K 2,5–3,0 |
| 2 | Captura global (código antigo) | 50–220 mil | 5–15% | taxa de captura desconhecida; residual do total |
| 3 | `pvp_attack` (HP do alvo) | ~2,4 mil | <1% | 844 ataques × K 2,8 |
| 4 | Party bus / guild / editor / ARV | ~0 | ~0% | canais inativos ou raros |

### 7.3 Por que 8,7 M com apenas 13 conexões?

Porque o custo é **quadrático**, não linear. Com N jogadores no mesmo mapa, cada um heartbeat a cada 3 s e todos inscritos:

```
mensagens/s = N × (1/3) × N = N² / 3
N = 13 → 56,3 msg/s → 4,86 M/dia
N = 6  → 12,0 msg/s → 1,04 M/dia
```

Uma média de ~6 jogadores no mesmo mapa por 24 h já produz ~1 M/dia; picos de 13 por algumas horas completam os 8,7 M em 6 dias. **13 conexões são suficientes porque cada update é multiplicado por 13.**

### 7.4 Depois das correções já commitadas

- Heartbeat: 2.640/dia/cliente, mas **só os 1.440 da janela geram mensagens** (fora da janela não há assinantes).
- Presença: **1.440 × ΣN²** por dia, em vez de **28.800 × ΣN²** → **20× menos**.
- Captura: ~0 (só shiny).
- Ataques: inalterados (~2,4 mil/dia).
- Projeção: **~73 mil msgs/dia = 2,2 M/mês** com a carga atual (44% da quota), **assumindo que todos recarreguem o bundle novo**.
- Em picos com 13 no mesmo mapa: 1.440 × 13² = 243 mil/dia; se isso ocorrer todos os dias, 7,3 M/mês → **acima da quota**. Por isso o passo 2 é necessário para crescer.

---

## 8. Ranking de Disk IO / WAL

| # | Item | Evidência [M] | Impacto |
|---|---|---|---|
| 1 | Decodificação lógica do WAL (Realtime) | 30,3 s/12 min; 11,26 ms/chamada; 79,6% do tempo de banco | CPU + leitura sequencial de WAL |
| 2 | Updates de `pvp_presence` | 5.464/35 min; 2,6 MB WAL/28 min; 27 autovacuums/35 min | WAL + vacuum + índices |
| 3 | `checkpoint_save` + 9 triggers | 25,5 kB WAL/save; 92,7 s de escrita do checkpointer/30 min | WAL + TOAST + CPU |
| 4 | `players` upserts | 0,75 kB WAL × 112 mil/dia ≈ 85 MB/dia | WAL + autovacuum |
| 5 | `idempotency_keys` | 27 MB, 17 MB de índices, 1.039 deletes/35 min, 0 autovacuum | bloat + WAL de DELETE |
| 6 | `replica identity full` | 2× bytes por update de presença | WAL + payload |
| 7 | Checkpoints forçados | 2 requested + 4 timed em 30 min; 92,7 s de write_time | IOPS |
| 8 | Autovacuum churn | 27 + 3 + 5 execuções/35 min | IOPS |
| 9 | Retenção de WAL | 4,57 KB/s ≈ 395 MB/dia; slot com 46 kB retidos | disco/IOPS |
| 10 | `game_saves` TOAST | média 2 kB, máximo 28 kB, reescrito inteiro | IOPS |

**Leitura importante:** o banco tem 51 MB e cache hit de 99,98%. O problema **não é falta de cache nem leitura de disco**, é **escrita amplificada** (WAL, vacuum, TOAST) e CPU de decodificação. É exatamente o perfil que esgota o *Disk IO Budget* de instâncias pequenas.

---

## 9. Diagramas dos fluxos problemáticos

### 9.1 Caminho de um heartbeat (código antigo em produção)

```
Jogador A (a cada 3 s)
  │
  ├─ POST /rest/v1/rpc/pvp_heartbeat
  │     ├─ SELECT game_saves (JSON 2–28 kB; extrai team[0] e trainerLevel)
  │     ├─ INSERT ... ON CONFLICT pvp_presence
  │     │     ├─ trigger pvp_presence_track_attacker
  │     │     ├─ 3 índices atualizados
  │     │     └─ WAL (REPLICA IDENTITY FULL → linha antiga + nova)
  │     └─ WAL → Realtime decoder (11 ms) → filtro da publicação
  │           └─ fan-out para B, C, D ... N (N mensagens)
  │
  └─ GET /rest/v1/pvp_presence?map_id=...&updated_at=gte.<agora>
        ├─ OPTIONS (URL nova → preflight sempre)
        └─ SELECT (mesma linha que o RPC acabou de devolver)
```

### 9.2 Cascata de falha

```
DB lento (WAL/vacuum/fan-out)
   → PostgREST/Cloudflare 522
   → cliente não faz backoff; repete em 3 s
   → mais 522; Auth refresh também falha (60–150 s)
   → tokens expiram; clientes viram anon
   → 401 em pvp_presence/pvp_heartbeat a cada 3 s
   → retry storm mantém CPU/IO no teto
   → "database system is not accepting connections"
```

### 9.3 `players` com fallback em cascata

```
upsert (skin_url + cosmetics)
  └─ erro? upsert (cosmetics)
       └─ erro? upsert (skin_url)
            └─ erro? upsert (row)
                 → até 4 escritas por tick de 8 s por cliente
```

### 9.4 Checkpoint

```
saveManager (debounce 10 s)
  └─ flushMintQueue → RPC mint_pokemon_batch (404, inexistente)
  └─ RPC checkpoint_save
       ├─ INSERT idempotency_keys (3 índices)
       ├─ SELECT game_saves FOR UPDATE
       ├─ 9 triggers BEFORE (JSON parse/rebuild)
       ├─ INSERT ... ON CONFLICT game_saves (2–28 kB)
       └─ DELETE idempotency_keys > 7 dias (pode deletar centenas)
```

---

## 10. Pontuação de gravidade

### 10.1 Metodologia

Cada item recebeu nota 0–100 pela soma ponderada:

| Critério | Peso | Como foi aplicado |
|---|---:|---|
| Frequência | 25 | chamadas/dia medidas; 25 = >100 mil/dia |
| Custo computacional | 20 | tempo de banco medido ou custo por chamada |
| Disco/WAL | 15 | WAL/dia e churn de vacuum |
| Multiplicação Realtime | 20 | fan-out e mensagens/dia |
| Risco de indisponibilidade | 10 | potencial de 522/retry storm |
| Impacto financeiro | 5 | quota/compute/egress |
| Confiança da evidência | 5 | 5 = medido; 2 = suspeita |

Classificação: **90–100 CRÍTICO**, **70–89 GRAVE**, **50–69 ALTO**, **30–49 MODERADO**, **0–29 BAIXO**.

### 10.2 Notas

| Item | Score | Classe |
|---|---:|---|
| Heartbeat PvP + fan-out | **98** | CRÍTICO |
| `postgres_changes` por mapa | **96** | CRÍTICO |
| WAL decoder | **92** | CRÍTICO |
| GET + OPTIONS de `pvp_presence` | **90** | CRÍTICO |
| `players` polling + fallbacks | **86** | GRAVE |
| `checkpoint_save` + triggers | **82** | GRAVE |
| Captura global (antiga) | **76** | GRAVE |
| `idempotency_keys` | **74** | GRAVE |
| Party polling | **72** | GRAVE |
| Retry storm | **70** | GRAVE |
| RLS pública de `players` | **70** | GRAVE |
| `pvp_attack` | **62** | ALTO |
| 401 em loop | **60** | ALTO |
| RPCs ausentes/404 | **56** | ALTO |
| Linhas antigas em `players` | **54** | ALTO |
| Manutenção 15 s | **52** | ALTO |
| TOAST/WAL de saves | **50** | MODERADO |
| `replica identity full` | **48** | MODERADO |
| Autovacuum churn | **46** | MODERADO |
| Sessão 30 s | **44** | MODERADO |
| Oddish 404 | **42** | MODERADO |
| VIP 60 s | **40** | MODERADO |
| Seq scans party | **36** | MODERADO |
| Guild invites quebrado | **34** | MODERADO |
| Login legado 404 | **32** | MODERADO |
| `useServerSync` | **30** | MODERADO |
| Canal ARV | **26** | BAIXO |
| Canal restart | **22** | BAIXO |
| Canal editor | **20** | BAIXO |
| Loops de UI | **18** | BAIXO |

### 10.3 Os cinco que devem ser corrigidos primeiro

1. **`pvp_presence`**: remover GET redundante, assinar só o alvo, `replica identity default`, 10 s/60 s (já feito no bundle novo).
2. **Preflight CORS**: eliminar URLs mutáveis (GET de presença) ou arredondar `since` para 60 s.
3. **`players`**: RPC único grava+lista, 15–20 s, RLS restrita, TTL de 1 h, sem fallback em cascata.
4. **Checkpoint/idempotência**: tirar DELETE do caminho quente, `pg_cron` horário, consolidar triggers, derrubar índice inútil.
5. **RPCs ausentes + 401**: aplicar/remover chamadas mortas e parar loops em 401.

---

## 11. Simulação de escalabilidade

Premissas: `K = P/M`, com `M = 10` mapas para P ≥ 10 e todos os clientes inscritos; janela de PvP = 4 h/dia. Valores de **mensagens Realtime** são por dia (e por mês entre parênteses). Requisições HTTP usam o perfil medido por cliente/dia.

### 11.1 Antes (3 s, 24/7, fan-out por mapa)

| Jogadores | Req. HTTP/dia | Msgs Realtime/dia (mês) | Updates `pvp_presence`/dia | WAL/dia [E] | Gargalo |
|---:|---:|---:|---:|---:|---|
| 1 | 135 mil | 28.800 (0,86 M) | 28.800 | ~40 MB | Nenhum |
| 10 | 1,35 M | 288 mil (8,6 M) | 288.000 | ~120 MB | Quota Realtime |
| 25 | 3,39 M | 1,8 M (54 M) | 720.000 | ~250 MB | Quota + edge |
| 50 | 6,77 M | 7,2 M (216 M) | 1,44 M | ~480 MB | CPU/IO/522 |
| 100 | 13,5 M | 28,8 M (864 M) | 2,88 M | ~950 MB | **inviável** |
| 250 | 33,9 M | 180 M (5,4 B) | 7,2 M | ~2,4 GB | **inviável** |
| 500 | 67,7 M | 720 M (21,6 B) | 14,4 M | ~4,8 GB | **inviável** |
| 1.000 | 135 M | 2,88 B (86 B) | 28,8 M | ~9,6 GB | **inviável** |

### 11.2 Depois do bundle novo (10 s na janela / 60 s fora; msgs só na janela)

| Jogadores | Req. HTTP/dia [E] | Msgs Realtime/dia (mês) | Updates/dia | Gargalo |
|---:|---:|---:|---:|---|
| 1 | ~54 mil | 1.440 (43 mil) | 2.640 | Nenhum |
| 10 | 540 mil | 14.400 (0,43 M) | 26.400 | Nenhum |
| 25 | 1,35 M | 90 mil (2,7 M) | 66.000 | Quota sob controle |
| 50 | 2,7 M | 360 mil (10,8 M) | 132.000 | **Quota estourada** |
| 100 | 5,4 M | 1,44 M (43 M) | 264.000 | **Quota + edge** |
| 250 | 13,5 M | 9 M (270 M) | 660.000 | **inviável** |
| 500 | 27 M | 36 M (1,08 B) | 1,32 M | **inviável** |
| 1.000 | 54 M | 144 M (4,3 B) | 2,64 M | **inviável** |

### 11.3 Depois do passo 2 (assinatura só do alvo + sem GET)

| Jogadores | Req. HTTP/dia [E] | Msgs Realtime/dia (mês) | Gargalo |
|---:|---:|---:|---|
| 1 | ~30 mil | ~2 mil (60 mil) | Nenhum |
| 10 | 300 mil | ~2 mil (60 mil) | Nenhum |
| 25 | 750 mil | ~3 mil (90 mil) | Nenhum |
| 50 | 1,5 M | ~5 mil (150 mil) | Compute pequeno |
| 100 | 3 M | ~10 mil (300 mil) | Compute médio |
| 250 | 7,5 M | ~25 mil (750 mil) | Compute médio/grande |
| 500 | 15 M | ~50 mil (1,5 M) | Compute grande |
| 1.000 | 30 M | ~100 mil (3 M) | Compute grande/XL + limite de conexões |

**Conclusão da simulação:** o bundle novo compra folga para ~25 jogadores simultâneos (ou ~2× a carga atual). Para 50–100+, só o passo 2 (mensagens O(1) por evento) mantém a quota; o limite passa a ser HTTP/compute, não Realtime.

---

## 12. Projeção financeira (referência; confirmar tabela vigente)

Premissas: Pro US$ 25/mês; 5 M mensagens Realtime inclusas; excedente US$ 2,50/M (referência); Micro ~US$ 10/mês; Small ~US$ 15; Medium ~US$ 60; Workers Paid US$ 5/mês.

| Cenário | Mensagens/mês | Excedente | Custo Realtime [E] | Compute [E] | Total aproximado |
|---|---:|---:|---:|---:|---:|
| Incidente (ritmo 6 dias) | 43,8 M | 38,8 M | **~US$ 97** | Micro (crédito de US$ 10) | **~US$ 120–130/mês** |
| Bundle novo, carga atual | ~2,2 M | 0 | 0 | Micro (crédito) | **~US$ 25–35/mês** |
| Passo 2, 100 jogadores | ~0,3 M | 0 | 0 | Medium US$ 60 | **~US$ 75–90/mês** |
| Antigo, 100 jogadores | 864 M | 859 M | **~US$ 2.147** | Large/XL 140–280 | **~US$ 2.300+/mês** |
| Antigo, 1.000 jogadores | 86 B | 86 B | **~US$ 215.000** | Enterprise | **inviável** |

> **Nota:** o Pro inclui US$ 10 de crédito de compute; por isso o Micro fica efetivamente incluído. Preços de excedente e compute devem ser confirmados na tabela vigente da Supabase. O egress estimado (~1,9 GB/dia) fica dentro dos 250 GB do Pro.

**Custo real do incidente:** o overage de Realtime é a menor parte. O custo dominante foi **indisponibilidade** (522, "Database not usable", jogadores expulsos), o upgrade de compute e o risco de restrição da org em 28/12.

---

## 13. Plano de correção priorizado

> Nenhuma alteração foi aplicada. Os trechos abaixo são **propostas** para autorização.

### Fase 0 — Operacional (hoje, sem código)

1. **Forçar recarga do bundle novo** em todos os clientes (mecanismo `game_client_refresh` já existente), fora da janela de PvP, com aviso e checkpoint. Sem isso, abas antigas continuam no ritmo de 3 s por dias.
2. **Unificar o domínio**: `happy-local-buddy.lovable.app` ainda serve o bundle antigo; redirecionar ou despublicar para evitar clientes no código de 3 s.
3. Monitorar por 24 h: Realtime Messages, 522, CPU, IOPS, autovacuum, WAL.

### Fase 1 — Baixo risco, alto impacto

#### 1.1 Remover o SELECT redundante de `pvp_presence`
**Atual** (`idle.tsx:11522–11531`):
```ts
if (!cancelled && !emeraldPvpActive) {
  const since = new Date(Date.now() - 15_000).toISOString();
  const { data } = await gameDb.from("pvp_presence").select(...).eq("map_id", state.currentMap).gte("updated_at", since);
  if (!cancelled && data) setPvpPresence(data as PvpPresence[]);
}
```
**Proposto:** remover o bloco. O retorno de `pvp_heartbeat` já traz HP/`last_death_at`/`updated_at` da própria linha; o revive é refletido na resposta do RPC. Fora da janela não há PvP; outros jogadores não precisam de HP em tempo real.

- **Redução [E]:** −492.679 GET/dia − 571.411 OPTIONS/dia ≈ **−1,06 M req/dia (−41% do total)**.
- **Efeito colateral:** badges de HP de outros jogadores ficam congelados fora da janela (cosmético). O próprio HP/revive continua correto.
- **Testes:** morrer, esperar 3 min, ver revive; atacar na janela; trocar de mapa.
- **Rollback:** reverter o bloco (1 commit).

#### 1.2 Assinatura Realtime segmentada (passo 2)
**Atual** (`idle.tsx:11553–11565`): canal por mapa, filtro `map_id=eq.<mapa>`.
**Proposto:** assinar somente a própria linha e o alvo atual:
```ts
const target = pvpTargetUserId;
const filter = target
  ? `user_id=in.(${identity.id},${target})`
  : `user_id=eq.${identity.id}`;
```
Re criar o canal quando `pvpTargetUserId` mudar. Alternativa mais robusta: um tópico de duelo (`pvp-duel:<idMenor>:<idMaior>`) com broadcast do servidor.

- **Redução [E]:** mensagens de presença de ~1,4 M/dia para ~0; ataques ~2,4 mil/dia. Total mensal < 1 M.
- **Efeito colateral:** barras de HP dos demais jogadores deixam de atualizar em tempo real; usar o polling de 10 s ou o retorno do RPC. O alvo continua instantâneo.
- **Testes:** alvo trocando, alvo saindo do mapa, morte/revive, dois atacantes no mesmo alvo.
- **Rollback:** voltar ao filtro por mapa.

#### 1.3 `REPLICA IDENTITY DEFAULT`
```sql
alter table public.pvp_presence replica identity default;
```
- **Redução [E]:** ~50% dos bytes de WAL/payload de presença.
- **Efeito colateral:** eventos DELETE deixam de trazer a linha antiga; não há DELETE de `pvp_presence` no jogo.
- **Rollback:** `alter table ... replica identity full;`

#### 1.4 Arredondar timestamps de polling / eliminar preflight
Para `players` (e qualquer GET com `gte(updated_at)`):
```ts
const bucket = Math.floor(Date.now() / 60_000) * 60_000;
const since = new Date(bucket - 30_000).toISOString();
```
- **Redução [E]:** preflights de `players` de ~202 mil/dia para ~3–4 mil/dia.
- **Efeito colateral:** janela de até 60 s; o filtro local de 30 s continua valendo.
- **Rollback:** voltar o timestamp exato.

#### 1.5 `players`: RPC único + RLS + TTL
**Atual:** 1 upsert + 1 select por ciclo; 4 fallbacks; RLS pública.
**Proposto:** RPC `presence_sync(p_id, p_map, p_x, p_y, ...)` que faz UPSERT e devolve os vizinhos; RLS:
```sql
drop policy if exists players_public_insert on public.players;
drop policy if exists players_public_update on public.players;
drop policy if exists players_public_delete on public.players;
create policy players_own_write on public.players
  for all to authenticated
  using (id like (select auth.uid())::text || ':%')
  with check (id like (select auth.uid())::text || ':%');
```
Cron:
```sql
select cron.schedule('cleanup-players', '*/15 * * * *',
  $$delete from public.players where updated_at < now() - interval '1 hour'$$);
```
- **Redução [E]:** −50% das requisições de `players`; fim do risco de anon apagar/forjar presença; tabela deixa de crescer.
- **Efeito colateral:** jogadores com sessão antiga somem em 1 h; aceptable para presença.
- **Testes:** anon não escreve; authenticated só a própria sessão; presença aparece/some; 2 abas.
- **Rollback:** restaurar policies antigas (não recomendado) e remover o cron.

#### 1.6 Checkpoint/idempotência
- Remover `delete from idempotency_keys ...` de `checkpoint_save`.
- Agendar:
```sql
select cron.schedule('cleanup-idempotency', '7 * * * *',
  $$select public.cleanup_old_idempotency_keys(2)$$);
```
- `drop index concurrently if exists idempotency_keys_user_created_idx;`
- **Redução [E]:** −20–30% do WAL/tempo do checkpoint; −5 MB de índice; retenção de 2 dias.
- **Efeito colateral:** replay de ação com >2 dias não é mais detectado; a janela realista de retry é minutos. Se preferir, 7 dias no cron (sem impacto no caminho quente).
- **Testes:** repetir o mesmo `action_id`; save concorrente; versão stale.
- **Rollback:** recriar o índice e o DELETE (não recomendado).

#### 1.7 Party e manutenção
- Party: polling 30 s e **somente quando `party` existe ou o overlay está aberto**; ideal: RPC único `party_snapshot`.
- Manutenção: 5 min (ou remover enquanto `enabled=false`).
- Sessão: 60 s e só com a aba visível.
- **Redução [E]:** ~200 mil req/dia (party) + ~100 mil invocações Worker/dia.

#### 1.8 RPCs ausentes e 401
- Aplicar as migrations de `mint_pokemon_batch`, `record_oddish_captures`, `get_oddish_top`, `claim_prereg_egg`, `hatch_prereg_egg`, `increment_trainer_xp` **ou** remover as chamadas e persistir a flag de indisponibilidade.
- Handler global: em 401, parar os intervalos e chamar `signOut` (ou renovar a sessão uma vez).
- **Redução [E]:** −8 mil req/dia de mint + elimina 401 eternos.

### Fase 2 — Médio risco

1. **Consolidar os 9 triggers de `game_saves`** em 1–2 funções, preservando todas as regras (caps, skins, marketplace, ARV, jornada).
2. **Colunas derivadas** em `game_saves` (`leader_species`, `leader_level`, `leader_rarity`, `trainer_level`), mantidas por trigger no save, para `pvp_heartbeat`/`pvp_attack` não relerem o JSON inteiro.
3. **`pvp_attack`**: usar as colunas derivadas e trocar `select for update` por `update ... where hp > 0 returning`.
4. **Índice `players(map, updated_at)`** se o planner não usar o de `updated_at` após o crescimento (hoje não é necessário).
5. **`pvp_presence`**: TTL/limpeza de linhas de mapas antigos (hygiene).

### Fase 3 — Estrutural (para 100+)

- Substituir `postgres_changes` de presença por **broadcast de duelo** com payload mínimo, entregue só aos dois participantes.
- Mover dano/HP para eventos do servidor (RPC → broadcast), mantendo o servidor como autoridade.
- Presence visual via um único snapshot periódico (15–30 s), sem GET mutável.
- Teste de carga em projeto de staging (nunca em produção).

---

## 14. Segurança — invariantes que não podem ser quebradas

- **Não desativar RLS** em nenhuma tabela.
- **Não dar `service_role` ao cliente**; não expor chaves administrativas.
- **Não aceitar** gold/XP/itens/recompensas do cliente; `checkpoint_save` continua sobrescrevendo saldo com `player_balances`/`egg_ledger`.
- **Não remover** validação de janela/mapa/nível/distância/cooldown do `pvp_attack`.
- **Não confiar** em `player_name`, `leader_species`, `leader_level` enviados no heartbeat: o servidor já os substitui pelo save.
- **Não permitir** duplicação de recompensas: manter `idempotency_keys` e versão otimista.
- **Não** rodar `VACUUM FULL`, `DROP`, `TRUNCATE` ou migration destrutiva sem janela e backup.
- **RLS de `players`**: a correção proposta mantém leitura pública (necessária para presença) e restringe escrita à própria sessão; testar com `anon` e `authenticated` em transação com `rollback`.

---

## 15. Testes necessários e rollback

### 15.1 Testes funcionais

| Área | Casos |
|---|---|
| PvP | heartbeat, ataque, dano, morte, revive 3 min, proteção de nível, janela 10 min, mapa permitido, distância, cooldown, alvo saindo |
| Presença | avatar aparece/some, troca de mapa, 2 abas, VIP/Nevezinha/montaria, TTL de 1 h |
| Captura | captura comum **sem** broadcast; shiny **com** broadcast; dedupe por `captureId` |
| Save | checkpoint, versão stale, replay do mesmo `action_id`, caps, skins Goku/One/Vegeta, marketplace, ARV, jornada |
| Party | convite, aceite, expiração 15 min, 5ª vaga, líder, heartbeat |
| Guilda | convite (hoje quebrado no Realtime), missões, kick |
| Auth | sessão única, token expirado, 401 → parar loops, manutenção |
| Economia | compra VIP, entrega de item, saldo server-side, antifraude |

### 15.2 Testes de segurança

```sql
-- em transação, com rollback
begin;
set local role anon;
select count(*) from public.players;                 -- leitura deve funcionar (se mantida)
insert into public.players(id,name,map) values ('x','x','x');  -- deve FALHAR
delete from public.players;                          -- deve FALHAR
rollback;
```

- Testar `pvp_heartbeat` com `leader_species` falso → servidor deve usar o save.
- Testar `pvp_attack` fora da janela/mapa/distância → recusa.
- Testar `checkpoint_save` com gold inflado → rate limit/cap.
- Verificar que nenhum bundle contém `service_role`.

### 15.3 Rollback

- **Cliente:** feature flag por build; reverter commit; o bundle antigo fica no ar até o próximo deploy.
- **Migration:** cada mudança em transação, com script inverso:
  - `alter table pvp_presence replica identity full;`
  - `create index ...` / `drop index concurrently ...`
  - `drop policy` + recriar as antigas
  - `cron.unschedule('cleanup-...')`
- **Dados:** nunca apagar; TTL de `players` só remove linhas de presença (>1 h), não contas/saves.
- **Monitoramento pós-rollback:** 522, CPU, mensagens Realtime, erros 401/404.

---

## 16. Métricas que ainda precisam ser coletadas

1. **Série histórica de Realtime por canal/dia** (dashboard/export) — hoje só temos o total.
2. **`pg_stat_statements` após 24 h** com a carga nova (o reset do upgrade apagou o histórico).
3. **Taxa real de captura por jogador** (agregada e anônima) para fechar a conta das mensagens.
4. **K real** (assinantes por mapa) ao longo do dia — amostrar `realtime.subscription` a cada 5 min.
5. **Nº de abas abertas × conexões WS** — para separar carga de background tabs.
6. **CPU/RAM por serviço** (Postgres, Realtime, PostgREST, Auth, Kong) no dashboard.
7. **Disk IOPS/Budget** histórico (dashboard) — o pico do incidente.
8. **Cloudflare Worker**: requisições/dia e limite do plano.
9. **Auth errors por código** (401/403/429/5xx) antes/depois.
10. **Tempo de vida médio de sessão** e taxa de reload (para medir adoção do bundle).
11. **Tamanho/particionamento de `realtime.messages`** e retenção.
12. **Histórico de locks** (`pg_locks`/`log_lock_waits`) durante a janela de PvP.

---

## 17. Respostas diretas

1. **Qual sistema mais sobrecarrega o servidor?**
   **`pvp_presence`** (heartbeat + GET + preflight + fan-out). É 60% do tráfego de borda e 93–97% das mensagens Realtime.

2. **Qual função mais gera requisições?**
   O efeito de heartbeat em `src/routes/idle.tsx:11496` (RPC `pvp_heartbeat`), com **494.425 POST 200/dia**, mais **492.679 GET** e **571.411 OPTIONS** pareados. Nenhuma outra função chega perto.

3. **Qual consulta mais consome milissegundos?**
   O **WAL decoder do Realtime** (`SELECT wal->>...`): **30.330 ms em 12 min (79,6% do tempo de banco), 11,26 ms/chamada** [medido]. Em segundo, `checkpoint_save` (9,52 ms/chamada).

4. **Qual tabela mais sofre atualizações?**
   **`pvp_presence`**: 5.464 updates em 35 min (janela noturna; ~225–494 mil/dia conforme horário), 27 autovacuums em 35 min. Depois, `players` (1.116/35 min).

5. **Qual sistema mais gera mensagens Realtime?**
   **`pvp_presence` via `postgres_changes` por mapa**: ~1,24–1,48 M/dia (93–97% do total). Captura global responde por 5–15%; `pvp_attack` <1%.

6. **Qual operação mais consome Disk IO?**
   A **decodificação lógica do WAL** (Realtime) e, por trás dela, os **updates de `pvp_presence`** (WAL + 27 autovacuums/35 min). Em seguida, `checkpoint_save` (25,5 kB de WAL/save) e o bloat de `idempotency_keys` (27 MB, 0 autovacuum).

7. **Existem loops ou operações em cascata?**
   Sim, quatro: (a) efeito recriado por `team/collection` → `sync()` imediato + novo intervalo; (b) 522 → retry a cada 3 s sem backoff; (c) `players` com até 4 upserts e 3 selects em cascata; (d) `checkpoint_save` que insere/deleta idempotência e roda 9 triggers em cada save.

8. **Onde exatamente está a causa raiz da indisponibilidade?**
   Na combinação **fan-out O(N²) de presença + heartbeat 3 s 24/7 + leitura redundante com preflight + WAL/autovacuum em instância Nano + retry sem backoff**. Quando a latência subiu, os 522 realimentaram a carga até o Postgres parar de aceitar conexões. Auth/Data API errors foram consequência.

9. **O que devemos corrigir primeiro?**
   1) Garantir que todos os clientes rodem o bundle novo (recarga/versão); 2) remover o GET redundante de `pvp_presence`; 3) segmentar a assinatura Realtime (só alvo + própria linha); 4) corrigir `players` (RPC único, RLS, TTL); 5) tirar a limpeza de idempotência do checkpoint e agendar no cron.

10. **Quanto podemos reduzir com evidências técnicas?**
   - Bundle novo (já em `pokeemerald.app`): heartbeat 28.800 → 2.640/dia por cliente; mensagens de presença ~20× menores → **~73 mil msgs/dia (2,2 M/mês)**, −83% a −90%.
   - Removendo o GET e o preflight: **−1,06 M req/dia (−41% do tráfego total)**.
   - Assinatura segmentada (passo 2): mensagens de presença → ~0; total **< 0,3 M/mês** mesmo com 100 jogadores.
   - Ou seja: **de 8,7 M em 6 dias para ~2,2 M/mês** com o que já foi commitado (se todos recarregarem), e **< 0,5 M/mês** com o passo 2. Sem o passo 2, acima de ~25–50 jogadores simultâneos a quota de 5 M/mês volta a estourar.

---

## Anexo A — SQL de diagnóstico (somente leitura)

> Executar no SQL Editor. Nenhuma consulta abaixo escreve. Evitar `EXPLAIN ANALYZE` em escrita.

```sql
-- 1. Top por tempo total
select calls, round(total_exec_time::numeric,0) total_ms,
       round(mean_exec_time::numeric,2) mean_ms, rows,
       left(regexp_replace(query,'\s+',' ','g'),180) q
from pg_stat_statements
where query not ilike '%pg_stat_statements%'
order by total_exec_time desc limit 30;

-- 2. Top por chamadas
select calls, round(total_exec_time::numeric,0) total_ms, round(mean_exec_time::numeric,2) mean_ms,
       left(regexp_replace(query,'\s+',' ','g'),160) q
from pg_stat_statements order by calls desc limit 30;

-- 3. Top por WAL
select calls, wal_records, pg_size_pretty(wal_bytes) wal,
       round((wal_bytes/nullif(calls,0))::numeric,0) wal_per_call,
       left(regexp_replace(query,'\s+',' ','g'),140) q
from pg_stat_statements where wal_bytes > 0 order by wal_bytes desc limit 20;

-- 4. Top por leitura/escrita de blocos
select calls, shared_blks_read, shared_blks_written, temp_blks_written,
       left(regexp_replace(query,'\s+',' ','g'),140) q
from pg_stat_statements
order by shared_blks_read + shared_blks_written + temp_blks_written desc limit 20;

-- 5. Tabelas mais atualizadas / dead tuples / autovacuum
select relname, n_live_tup, n_dead_tup, n_tup_ins, n_tup_upd, n_tup_del,
       autovacuum_count, autoanalyze_count, seq_scan, idx_scan,
       pg_size_pretty(pg_total_relation_size(relid)) size
from pg_stat_user_tables order by n_tup_upd desc limit 30;

-- 6. Índices não usados
select relname, indexrelname, idx_scan, pg_size_pretty(pg_relation_size(indexrelid)) size
from pg_stat_user_indexes where schemaname='public' and idx_scan=0
order by pg_relation_size(indexrelid) desc;

-- 7. IO por backend
select backend_type, object, context, reads, writes, writebacks, extends, hits
from pg_stat_io order by reads+writes desc;

-- 8. WAL e checkpoints
select * from pg_stat_wal;
select * from pg_stat_checkpointer;

-- 9. Atividade / locks / idle in transaction
select pid, usename, state, wait_event_type, wait_event,
       round(extract(epoch from (now()-xact_start))::numeric,1) xact_s,
       left(regexp_replace(query,'\s+',' ','g'),120) q
from pg_stat_activity where datname=current_database()
order by xact_start nulls last limit 30;

select locktype, relation::regclass, mode, granted, count(*)
from pg_locks group by 1,2,3,4 order by 5 desc;

-- 10. Tamanho e bloat aproximado
select relname, pg_size_pretty(pg_total_relation_size(oid)) total,
       pg_size_pretty(pg_relation_size(oid)) heap,
       pg_size_pretty(pg_indexes_size(oid)) idx
from pg_class where relnamespace='public'::regnamespace and relkind='r'
order by pg_total_relation_size(oid) desc limit 20;

-- 11. Publicação Realtime e replica identity
select schemaname, tablename from pg_publication_tables where pubname='supabase_realtime';
select c.relname, c.relreplident from pg_class c
join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in ('pvp_presence','players','game_saves');

-- 12. RLS e initplan
select tablename, policyname, cmd, roles::text, qual, with_check
from pg_policies where schemaname='public'
and (qual like '%auth.uid()%' or with_check like '%auth.uid()%');

-- 13. Cron
select jobid, schedule, command, active from cron.job;
select jobid, status, count(*), max(start_time) from cron.job_run_details group by 1,2;

-- 14. Sessões Realtime ativas (sem expor claims)
select entity::regclass, count(*) assinaturas, count(distinct claims->>'sub') usuarios
from realtime.subscription group by 1 order by 2 desc;
```

## Anexo B — Consultas de logs (API de logs, últimos 24 h)

```sql
-- volume por endpoint e status
select splitByString('?', splitByString(' | ', event_message)[3])[1] path,
       splitByString(' | ', event_message)[2] status,
       count(*) n
from logs where source='edge_logs'
group by path, status order by n desc limit 40;

-- volume por minuto (para detectar picos/retries)
select toStartOfMinute(timestamp) m, count(*) n,
       countIf(event_message like '%| 522 |%') e522
from logs where source='edge_logs' group by m order by m desc limit 60;
```

---

## Anexo C — Arquivos e linhas citados

| Arquivo | Linhas | Papel |
|---|---:|---|
| `src/routes/idle.tsx` | 3020–3033 | ID de sessão por aba |
| `src/routes/idle.tsx` | 4640–4678 | polling de party |
| `src/routes/idle.tsx` | 11236–11392 | presença `players` (upsert/select/fallbacks/intervalo) |
| `src/routes/idle.tsx` | 11496–11544 | heartbeat PvP (RPC + select) |
| `src/routes/idle.tsx` | 11549–11566 | canal Realtime de `pvp_presence` |
| `src/routes/idle.tsx` | 11631–11708 | loop de ataque PvP (950 ms) |
| `src/routes/idle.tsx` | 14657–14681 | broadcast de captura (só shiny no código novo) |
| `src/routes/idle.tsx` | 19750 | canal `game_client_refresh` |
| `src/lib/saveManager.ts` | 28, 681–830 | debounce e checkpoint |
| `src/lib/pokemonMint.ts` | 115–153 | RPC `mint_pokemon_batch` ausente |
| `src/lib/rankedApi.ts` | 240–276 | RPCs Oddish ausentes |
| `src/components/AuthGate.tsx` | 426–458, 540–561 | manutenção 15 s e sessão 30 s |
| `supabase/migrations/20260923120000_revo_secure_checkpoints.sql` | 90, 246–249, 289 | `enforce_game_save_caps`, trigger, `checkpoint_save` |
| `supabase/migrations/20261104123000_pvp_leader_combat.sql` | 34, 62, 93, 100 | heartbeat, attack, replica identity, publicação |
| `supabase/migrations/20261121200000_pvp_level_protection_and_three_minute_revive.sql` | 18, 117 | heartbeat e attack atuais |
| `supabase/migrations/20260531134952_8a985bb4-acd2-47c4-b8ca-40ad3caf4c89.sql` | 5–26 | tabela/policies públicas de `players` |

---

## Anexo D — Antes × depois (resumo)

| Métrica | Antes (medido) | Bundle novo [E] | + passo 2 [E] |
|---|---:|---:|---:|
| Heartbeat POST/dia | 494.425 | ~54.000 | ~54.000 |
| GET `pvp_presence`/dia | 492.679 | ~54.000 | **0** |
| OPTIONS `pvp_presence`/dia | 571.411 | ~54.000 | **0** |
| Requisições de borda/dia | 2.329.266 (200) | ~900.000 | **~300.000** |
| Mensagens Realtime/dia | 1.461.542 | ~73.000 | **~5.000** |
| Mensagens Realtime/mês | 43,8 M | ~2,2 M | **~0,15 M** |
| Updates `pvp_presence`/dia | ~225–494 mil | ~54.000 | ~54.000 |
| WAL/dia | ~395 MB | ~180 MB | ~150 MB |
| Autovacuum `pvp_presence`/35 min | 27 | ~3 | ~3 |
| Pico de CPU | 93% (reportado) | [DESCONHECIDO] | [DESCONHECIDO] |
| 522 | 241.851/dia | 0 (após upgrade) | 0 |
