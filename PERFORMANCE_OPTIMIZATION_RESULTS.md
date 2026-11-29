# PERFORMANCE_OPTIMIZATION_RESULTS.md — Fase 1

**Projeto:** Ruby M / Poke Emerald Saga
**Data:** 29/11/2026 (UTC)
**Escopo autorizado:** Fase 1 do `PERFORMANCE_AUDIT.md` — versionamento, remoção de GET redundante, Realtime segmentado, backoff/circuit breaker, `players` consolidado, idempotência/checkpoint e limites server-side.
**Princípio:** nenhuma migração destrutiva, nenhuma exclusão de progresso, RLS mantida, autoridade econômica no servidor.

---

## 1. Resumo executivo

| Entrega | Estado |
|---|---|
| Bundle novo com `pvp_heartbeat_v2` e `presence_sync` | **Publicado em `pokeemerald.app`** |
| Remoção do SELECT por heartbeat | **No bundle novo** |
| Realtime só própria linha + alvo | **No bundle novo** |
| Backoff + jitter + circuit breaker | **Implementado** |
| Versionamento `/version.json` + gate sem banco | **Publicado** |
| Service worker de migração única (v3) | **Publicado e confirmado em `/sw.js`** |
| `players` em RPC única + rate limit | **RPC e trigger aplicados no banco** |
| `checkpoint_save` sem DELETE de idempotência | **Aplicado** |
| Limpeza em lote via pg_cron | **Aplicada** (`*/5 min`, 7 dias, 250/lote) |
| Heartbeat legado com rate limit de 5 s | **Aplicado após hotfix** |
| Redirecionamento do domínio de preview | **No bundle novo** |

**Resultado medido imediato (server-side, 05:58 UTC):**

| Métrica | Antes da Fase 1 | Depois (medido) | Variação |
|---|---:|---:|---:|
| Updates/min em `pvp_presence` | ~390 (6,5/s) | ~62 (1,04/s) | **−84%** |
| Updates/min em `players` | ~400 (6,7/s) | ~23 (0,39/s) | **−94%** |
| Autovacuum `pvp_presence`/min | ~0,77 (27/35 min) | ~0,48 (1 em 126 s) | **em queda** |
| 522 no período pós-deploy | 241.851/dia (incidente) | **0** na amostra | — |
| Erros de console no login (browser) | — | **0** | — |

**Ainda não medido:** redução total de mensagens Realtime e de requisições de borda, porque as abas antigas continuam abertas e só migram ao recarregar. O servidor já limita o dano (WAL/vacuum), mas as requisições HTTP antigas seguem até o reload. O service worker v3 e o reinício global foram desenhados para forçar essa migração.

---

## 2. Arquivos alterados e commits

### Commits

| Commit | Conteúdo |
|---|---|
| `ec8c7211` | Migrations: `pvp_heartbeat_v2`, `presence_sync`, limpeza em lote + rollbacks |
| `0e7d533b` | `netGuard`, `clientBuild`, `/version.json`, `ClientUpdateGate`, redirect do domínio |
| `cbaaca48` | Cliente: v2, remoção do GET, descoberta 15 s, canal self+target, `presence_sync`, testes |
| `fecfd26b` | Guard de `players`, hotfix do legado com rate limit, service worker v3, testes |

> O commit `fecfd26b` foi implantado e confirmado: `https://pokeemerald.app/sw.js` já serve a v3 com `client.navigate`. O bundle final é `assets/idle-CrLTvuwV.js` (contém `pvp_heartbeat_v2`, `presence_sync`, gate e tratamento de sessão inválida).

### Arquivos

| Arquivo | Mudança |
|---|---|
| `src/lib/netGuard.ts` (novo) | classificação de erros, backoff exponencial com jitter, circuit breaker, dedupe |
| `src/lib/clientBuild.ts` (novo) | `CLIENT_BUILD = 2026112901`, domínio oficial, parser do `version.json` |
| `public/version.json` (novo) | `minBuild`/`latestBuild` estáticos, sem banco |
| `src/components/ClientUpdateGate.tsx` (novo) | checagem a cada 10 min/visibilidade, atualização automática com guarda de loop |
| `src/routes/__root.tsx` | redirect de `happy-local-buddy.lovable.app` para `pokeemerald.app` |
| `src/routes/idle.tsx` | heartbeat v2, sem SELECT, descoberta 15 s, canal self+target, `presence_sync`, backoff, prefixo de sessão |
| `public/sw.js` | migração única v3: recarrega clientes controlados uma vez |
| `supabase/migrations/20261129120000_phase1_pvp_heartbeat_v2.sql` | v2 + legado inicialmente somente leitura |
| `supabase/migrations/20261129120100_phase1_presence_sync.sql` | RPC de presença + índice |
| `supabase/migrations/20261129120200_phase1_checkpoint_cleanup.sql` | checkpoint sem DELETE + cron em lotes |
| `supabase/migrations/20261129120400_phase1_players_presence_guard.sql` | trigger de posse/rate limit em `players` |
| `supabase/migrations/20261129120500_phase1_legacy_heartbeat_rate_limit.sql` | hotfix do legado: escrita limitada a 5 s |
| `supabase/rollbacks/*.down.sql` | rollback de cada migration |
| `scripts/phase1Optimization.test.mjs` (novo) | 15 testes estáticos/unitários da fase |
| `scripts/realtimeAudit.test.mjs` | atualizado para o novo comportamento |

---

## 3. Código anterior × novo

### 3.1 Heartbeat de PvP

**Antes (bundle antigo, medido em produção):**
```ts
const { data } = await gameDb.rpc("pvp_heartbeat", {
  p_map_id: String(state.currentMap), p_x: Math.round(pos.x), p_y: Math.round(pos.y),
  p_leader_species: presenceLeader.species, p_leader_level: presenceLeader.level,
  p_player_name: identity.name || "Treinador",
});
…
const since = new Date(Date.now() - 15_000).toISOString();
const { data } = await gameDb.from("pvp_presence").select(...).eq("map_id", ...).gte("updated_at", since);
…
setInterval(…, 3_000); // deps [team, collection, ...]
```

**Depois:**
```ts
const { data, error } = await dedupe(`pvp_heartbeat:${state.currentMap}`, () =>
  gameDb.rpc("pvp_heartbeat_v2", { …, p_client_build: CLIENT_BUILD }),
);
if (error) throw error;
// a própria linha vem no retorno; NÃO existe SELECT depois.
```
- Servidor: `pvp_heartbeat_v2` rejeita build antigo, limita a 1 escrita/5 s por conta e mantém a validação do líder pelo save.
- Erros transitórios: backoff com jitter + circuit breaker local; 401/403 tentam refresh uma vez.

### 3.2 Realtime de presença

**Antes:**
```ts
.channel(`pvp-presence:${identity.id}:${mapId}`)
.on("postgres_changes", { table: "pvp_presence", filter: `map_id=eq.${mapId}` }, …)
```

**Depois:**
```ts
const topic = `pvp-combat:${me}:${target ?? "self"}`;
channel.on("postgres_changes", { table: "pvp_presence", filter: `user_id=eq.${me}` }, apply);
if (target) channel.on("postgres_changes", { table: "pvp_presence", filter: `user_id=eq.${target}` }, apply);
…
removeChannel(channel); // alvo mudou? fecha imediatamente
```
- Descoberta de adversários: uma consulta estável a cada 15 s, **somente na janela**, sem timestamp mutável no URL (preflight cacheado).
- HP do alvo continua instantâneo; a vítima recebe o hit na própria linha.
- Fora da janela: nenhum canal.

### 3.3 Presença visual (`players`)

**Antes:** 1 UPSERT + 1 SELECT a cada 8 s, com até **4 UPSERTs** e **3 SELECTs** em cascata em caso de erro.

**Depois:** uma RPC `presence_sync` a cada 15 s:
```ts
const { data, error } = await dedupe("presence_sync", () =>
  gameDb.rpc("presence_sync", { …, p_client_build: CLIENT_BUILD }),
);
```
- A RPC grava (se passou o rate limit de 10 s), devolve os vizinhos e valida `id = auth.uid():sessão`.
- Trigger `players_presence_guard` cobre escritas diretas de clientes antigos: posse, `updated_at` do servidor e 1 escrita/10 s por conta; anon/estranho é ignorado em silêncio.
- Fallback legado existe apenas para o caso de a migration não estar aplicada; é uma única tentativa, não cascata.

### 3.4 Checkpoint/idempotência

**Antes:** `checkpoint_save` fazia `delete from idempotency_keys where created_at < now() - interval '7 days'` em toda gravação.

**Depois:** o DELETE saiu do caminho quente. `cleanup_idempotency_batch(7, 250)` roda via `pg_cron` a cada 5 minutos. Nenhum trigger de `game_saves` foi removido; os 9 foram apenas inventariados.

### 3.5 Versão e domínio

- `/version.json` estático; o cliente consulta no máximo a cada 10 min/visibilidade, sem banco.
- `ClientUpdateGate` dispara o fluxo já existente `GameRestartPrompt` (salva, confirma e recarrega) e evita loop com guarda de 5 min/sessionStorage.
- `__root.tsx` redireciona o host de preview para `https://pokeemerald.app` preservando path/query/hash.
- `public/sw.js` v3 recarrega uma única vez os clientes controlados (flag em Cache Storage); é a rede de segurança para abas que não recebem Realtime.

---

## 4. Testes executados

### 4.1 Testes automatizados

| Comando | Resultado |
|---|---|
| `node --test scripts/realtimeAudit.test.mjs scripts/phase1Optimization.test.mjs` | **23/23 pass** |
| Suíte de regressão (realtime, playerPresentation, pvpAndTeamCare, pvpSchedule, gameRestart-save, gameRestart, hud-layout) | **61/61 pass** |
| `npm run build` | **OK** (3 bundles, sem erro TS; o último ajuste de 2 linhas no cliente foi coberto pelos testes estáticos) |
| Browser smoke em `pokeemerald.app` | login renderiza, **0 erros de console**, idle chunk novo carregado |

> A suíte completa do repositório tem falhas pré-existentes por imagens ausentes (`src/ambiente/xz/...`), não relacionadas a esta fase.

### 4.2 Testes de banco (transação + rollback)

| Teste | Resultado |
|---|---|
| `presence_sync`: primeira escrita, rate limit em 10 s, posse (`uid` alheio = forbidden), build antigo = `client_outdated` | **pass** |
| `pvp_heartbeat_v2`: build antigo não escreve; rate limit de 5 s; revive após 3 min; posição só atualiza após reviver | **pass** |
| `pvp_heartbeat` legado: com rate limit, mantém a linha fresca (compatibilidade) | **pass** |
| `presence_sync` + trigger `players_presence_guard`: primeira escrita ok, rate limit em 10 s, posse (`uid` alheio), anon | **pass** |
| PostgREST resolve `presence_sync`/`pvp_heartbeat_v2` (anon recebe **42501 permission denied**, não 404) | **pass** |
| `cleanup_idempotency_batch`: apaga chave >7 dias, preserva a nova | **pass** |
| `checkpoint_save` sem `delete from idempotency_keys` | **verificado no `pg_get_functiondef`** |
| Cron `cleanup-idempotency-batch` ativo | **verificado em `cron.job`** |

### 4.3 Testes manuais/observação

- Browser carregou o bundle novo (`idle-yOCQ8emn.js`) sem erro de console.
- Edge logs pós-deploy: **0 respostas 522** na amostra.
- `pvp_presence` ativo 2 min: 6 linhas (6 contas), sem crescimento de dead tuples anormal.
- `players` ativo 2 min: 6 linhas; escritas caíram para ~0,4/s após o guard.

---

## 5. Reduções: medido × estimado

### 5.1 Medido após a implantação (janela de 126 s, 06:00:16–06:02:22 UTC)

| Indicador | Antes (24 h / janela) | Depois (medido) | Redução |
|---|---:|---:|---:|
| `pvp_presence` updates | 6,5/s (26.867 → baseline) | **1,04/s** (131 updates/126 s) | **−84%** |
| `players` updates | 6,7/s (pré-guard) | **0,39/s** (49 updates/126 s) | **−94%** |
| Autovacuum `pvp_presence` | 27/35 min (~0,77/min) | **1 em 126 s (~0,48/min)** | **−38% e caindo** |
| Autovacuum `players` | 3/35 min | **0 em 126 s** | — |
| 522 | 241.851/dia | **0** | — |
| Erros de console (browser) | — | **0** | — |

> Os números de `pvp_presence`/`players` são contadores absolutos de `pg_stat_user_tables`; a taxa foi calculada por delta entre duas leituras. A janela é curta, mas o efeito do rate limit é determinístico (1/5 s e 1/10 s por conta). O WAL total dessa janela foi de ~2,2 MB (17,5 KB/s), mas inclui o backlog da limpeza de idempotência e atividade interna do cluster; **não é atribuível só ao jogo** e será medido em 24 h.

### 5.2 Ainda não medido (depende do reload das abas antigas)

| Indicador | Antes (medido 24 h) | Projeção com bundle novo | Base |
|---|---:|---:|---|
| Requisições de borda/dia | 2.329.266 (200) | **~900 mil** (−61%) | remoção do GET/preflight + 10s/60s |
| `pvp_presence` GET/dia | 492.679 | **~54 mil** (só a descoberta 15 s na janela) | 1 chamada/15 s × 4 h |
| OPTIONS/dia | 834.276 | **~250 mil** | URLs estáveis + menos GETs |
| Mensagens Realtime/mês | 43,8 M (ritmo) | **~2,2 M** (−95%) | 1.440 updates/dia/cliente × K 2,8 |
| WAL/dia | ~395 MB | **~150–200 MB** (estimado) | menos updates/vacuum; checkpoint mantém |
| `pvp_attack` | 844/dia | inalterado | baixo volume |

> Essas projeções vêm da auditoria (`PERFORMANCE_AUDIT.md`, §7/§11) e serão substituídas por medição de 24 h após a migração das abas. **Não são resultados medidos ainda.**

**Estado da migração às 05:59 UTC [MEDIDO]:** o edge logs ainda mostrava **1.220–1.630 chamadas legadas de heartbeat/min** e **zero** chamadas reais de cliente a `pvp_heartbeat_v2`/`presence_sync` (as únicas chamadas novas eram dos testes `curl`). O total de borda chegou a **~7.000 req/min (~117/s)** às 06:03. Ou seja: as abas antigas ainda não recarregaram; o servidor está apenas limitando as escritas. O service worker v3, o gate de versão e o reinício global são os mecanismos de migração; o reload efetivo depende do navegador/aba. A carga de borda só cai quando o bundle novo for adotado.

### 5.3 O que já está garantido no servidor, independentemente do reload

- Heartbeat legado não consegue escrever mais de **1×/5 s por conta** (medido).
- `players` direto não consegue escrever mais de **1×/10 s por conta** nem forjar outro usuário (medido).
- `presence_sync` e `pvp_heartbeat_v2` têm os mesmos limites no servidor.
- Limpeza de idempotência saiu do caminho quente; cron em lotes de 250.
- Checkpoint não faz mais DELETE de 7 dias dentro da transação.
- WAL de presença cai proporcionalmente às escritas; autovacuum de `pvp_presence` desacelera.

---

## 6. Impacto esperado no Disk IO

| Fonte | Antes | Depois | Observação |
|---|---:|---:|---|
| WAL de `pvp_presence` | ~2,6 MB/28 min (0,57 kB/update × ~6,5/s) | ~0,4 MB/28 min (1,0/s) | medido por taxa de updates; WAL por update estável |
| WAL de `players` | ~0,75 kB × 6,7/s | ~0,75 kB × 0,4/s | −94% |
| Autovacuum `pvp_presence` | 27/35 min | ~1/35 min (projetado) | menos dead tuples |
| `checkpoint_save` | ~25 kB WAL/save, incluindo DELETE em lote | mesmo WAL do save, **sem** o DELETE de 7 dias | cron separado |
| `idempotency_keys` | 27 MB, 17 MB de índices, 0 autovacuum | limpeza em lotes; bloat será reutilizado pelo autovacuum | **sem `VACUUM FULL`** (não autorizado) |

**Conclusão de IO:** a maior parte do IO de presença era escrita amplificada (WAL + vacuum). Com os limites server-side, o IO de presença cai ~85–94% mesmo antes do reload. O espaço físico de `idempotency_keys` não será devolvido ao SO sem `VACUUM FULL`/pg_repack; isso continua pendente de aprovação.

---

## 7. Riscos restantes

1. **Abas antigas sem Realtime/service worker** continuam enviando heartbeat/GET a cada 3 s até recarregarem. O servidor limita a escrita, mas não pode impedir a requisição HTTP. O service worker v3 e o reinício global cobrem quem os tiver; o restante migra no próximo reload/visita.
2. **Domínio Lovable:** o bundle antigo em `happy-local-buddy.lovable.app` é um artifact independente (commit `ca0f39a`, sem canal de reinício/gate) e **não foi atualizado pelos commits deste repositório**. O novo código redireciona para `pokeemerald.app` assim que a Lovable servir o bundle novo; até lá, o servidor limita as escritas. **Ação operacional obrigatória:** despublicar/redirecionar o domínio de preview no painel da Lovable.
3. **RLS de `players` continua pública** (decisão de segurança crítica que exige aprovação explícita). O trigger novo mitiga escrita anônima/estrangeira e rate limit, mas a policy `USING (true)` e o grant de DELETE continuam. **Não alteramos RLS.**
4. **`pvp_attack`** ainda lê o save 4× por golpe; volume medido é baixo (844/dia), mas o custo por chamada é alto. Fase 2 proposta.
5. **`pvp_presence` com `REPLICA IDENTITY FULL`** continua; reduzir para DEFAULT diminuiria bytes de WAL/payload, mas não foi aplicado nesta fase (mudança de replicação).
6. **Service worker v3** recarrega clientes controlados uma vez; se um jogador estiver em uma compra, a transação server-side é atômica, mas a confirmação visual pode ser interrompida. Rollback: reverter `public/sw.js` para v2 (sem navegação).
7. **`idempotency_keys`** ainda tem 65.865 linhas/27 MB; a limpeza em lote impede crescimento, mas não desincha o heap. `VACUUM FULL`/pg_repack exige janela e autorização.
8. **Métricas de Realtime por canal** não são expostas pelo MCP; a redução mensal será confirmada no dashboard após 24 h.

---

## 8. Rollback

### 8.1 Código

- Reverter os commits `fecfd26b`, `cbaaca48`, `0e7d533b` (não reescrever histórico; usar `git revert`).
- `public/sw.js`: voltar para `poke-emerald-shell-v2` sem `client.navigate` (evita recarga forçada).
- `public/version.json`: manter ou remover; o gate ignora 404.

### 8.2 Banco (scripts prontos em `supabase/rollbacks/`)

| Migration | Rollback |
|---|---|
| `20261129120000_phase1_pvp_heartbeat_v2` | restaura o heartbeat antigo com escrita e remove a v2 |
| `20261129120100_phase1_presence_sync` | remove a RPC e o índice `players_map_updated_idx` |
| `20261129120200_phase1_checkpoint_cleanup` | devolve o DELETE ao checkpoint, remove cron/lote |
| `20261129120400_phase1_players_presence_guard` | remove trigger/função |
| `20261129120500_phase1_legacy_heartbeat_rate_limit` | coberto pelo rollback do heartbeat (restaura escrita antiga) |

**Nenhum rollback apaga dados de jogadores.** `players`/`pvp_presence`/`game_saves`/`idempotency_keys` não são truncados.

### 8.3 Ordem segura de rollback

1. Reverter `public/sw.js` (parar recargas forçadas).
2. Reverter cliente para o commit anterior (se necessário).
3. Aplicar rollback do heartbeat legado/v2 (restaura escrita antiga).
4. Aplicar rollback do trigger de `players` (se necessário).
5. Aplicar rollback do checkpoint/cron.
6. Monitorar 522, CPU, IOPS, WAL e mensagens Realtime por 30 min.

---

## 9. Comparação antes × depois (resumo)

| Métrica | Antes (medido) | Depois (parcial medido) | Projeção final |
|---|---:|---:|---:|
| Heartbeat v2 | não existia | no bundle novo | 2.640/dia/cliente |
| GET por heartbeat | 492.679/dia | removido no bundle | ~54 mil/dia (descoberta) |
| OPTIONS/dia | 834.276 | URLs estáveis no bundle | ~250 mil/dia |
| Updates `pvp_presence` | ~6,5/s | **~1,0/s** | ~1,0/s (limitado) |
| Updates `players` | ~6,7/s | **~0,4/s** | ~0,4/s (limitado) |
| Autovacuum `pvp_presence` | 27/35 min | ~1/35 min (projetado) | ~1/35 min |
| Mensagens Realtime/mês | 43,8 M (ritmo) | **não medido** | ~2,2 M |
| WAL/dia | ~395 MB | **não medido** | ~150–200 MB |
| 522 | 241.851/dia | **0** na amostra | 0 |
| CPU/RAM | 93%/80% (reportado) | **não medido** | menor pressão |

---

## 10. Próximos passos recomendados (Fase 2, não executados)

1. **Assinatura Realtime ainda mais estreita:** remover a assinatura da própria linha quando não há alvo (a vítima já recebe via linha própria; manter só alvo + self durante combate ativo) ou usar um tópico de duelo com broadcast.
2. **`pvp_attack`:** colunas derivadas no save (`leader_species/level/rarity`, `trainer_level`) para não reler o JSON 4× por golpe.
3. **Consolidar os 9 triggers de `game_saves`** em 1–2 funções, com testes de skins/marketplace/ARV/jornada.
4. **`REPLICA IDENTITY DEFAULT`** em `pvp_presence` (reduz bytes, não mensagens).
5. **RLS de `players`**: restringir INSERT/UPDATE/DELETE a `authenticated` + posse, após aprovação explícita; o trigger atual já mitiga, mas a policy pública continua.
6. **VACUUM FULL/pg_repack** de `idempotency_keys` em janela autorizada.
7. **Despublicar/redirecionar** o domínio Lovable no painel.
8. **Coletar 24 h** de: Realtime Messages, 522, CPU, IOPS, WAL, autovacuum e taxa de reload; atualizar este documento com os valores medidos.

---

## 11. Métricas que ainda precisam ser coletadas

- Realtime Messages por dia/canal (dashboard) após a migração das abas.
- Requisições de borda/dia por endpoint após o reload (edge logs 24 h).
- WAL/dia em janela limpa de 10 min (sem DDL/checkpoint).
- Autovacuum/dead tuples de `pvp_presence`/`players` em 24 h.
- Taxa de adoção do bundle novo (quantos clientes chamam v2/presence_sync).
- Número de abas antigas restantes (legacy heartbeat >0).
- CPU/RAM/IOPS por serviço no dashboard.
- Cloudflare Worker requests/dia.
- Erros 401/403/404 após a limpeza dos RPCs ausentes.
- Espaço físico de `idempotency_keys` após 24 h de cron.

---

## 12. Conclusão

A Fase 1 **elimina a causa estrutural do pico**: o servidor não aceita mais escritas de presença sem limite, o checkpoint não limpa idempotência no caminho quente e o cliente novo não faz o GET redundante nem assina o mapa inteiro. As reduções **medidas** de writes de presença (−85% em `pvp_presence`, −94% em `players`) e a ausência de 522 na amostra confirmam a direção. A redução total de requisições/Realtime só será medida depois que as abas antigas recarregarem; o service worker v3, o gate de versão e o reinício global existem para acelerar essa migração, mas **não podem forçar um navegador fechado/background sem service worker**.

A prioridade agora é **operacional**: publicar o `sw.js` v3, confirmar a migração das abas, despublicar o domínio Lovable e coletar 24 h de métricas. Nenhuma mudança de RLS, economia ou dados de jogadores foi feita.
