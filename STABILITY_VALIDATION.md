# STABILITY_VALIDATION.md — Fase 1.5A

**Projeto:** Ruby M / Poke Emerald Saga
**Data:** 29/11/2026 (UTC)
**Escopo executado:** RLS completa de `players`, identificação de versão do cliente, auditoria de Disk IO/idempotência e monitoramento. **Sem** alterações em `idle.tsx`, Lovable, assets, APK, Prettier global, VACUUM FULL, pg_repack ou REPLICA IDENTITY.
**Princípio:** nenhuma exclusão de progresso/economia, nenhuma migração destrutiva, clientes antigos preservados.

---

## 1. Resumo executivo

| Área | Resultado |
|---|---|
| RLS de `players` | **Corrigida**: SELECT/INSERT/UPDATE/DELETE apenas para `authenticated` e apenas na própria sessão; anon sem grants; `service_role`/admin preservado. |
| Adoção do bundle novo | **0%** no momento da medição. Nenhum cliente real chamou `pvp_heartbeat_v2`/`presence_sync`; 6 contas ativas ainda no legado. |
| Consumo de presença | **Capped**: `pvp_presence` ~0,97 updates/s e `players` ~0,36 updates/s (antes: 6,5/s e 6,7/s). |
| Edge | **~113 req/s** (≈6.800/min) ainda gerados pelas abas antigas; 0 respostas 522 na amostra. |
| Disk IO | **Não confirmado como recuperado.** O maior WAL agora é `checkpoint_save` (96 MB em ~3 h), não a presença. |
| Idempotência | Cron a cada 5 min, lote 250, 10–60 ms, sem picos. Retenção de 7 dias preservada; usada por `apply_gold_delta`/`checkpoint_save`. |
| Funcionalidades | **66/66 testes passam**; clientes antigos continuam gravando/lendo presença (201/200), sem 4xx após a RLS. |

**Conclusão:** a segurança da tabela `players` foi resolvida e o servidor está protegido contra writes abusivos. A **causa dominante do Disk IO mudou**: agora é o pipeline de checkpoint (`game_saves` + 9 triggers), seguido das abas antigas na borda. A adoção do cliente novo é o único caminho para reduzir o consumo de borda; não é seguro bloquear o legado com 0% de adoção.

---

## 2. RLS de `players` — antes × depois

### 2.1 Antes

| Policy | Comando | Roles | Regra |
|---|---|---|---|
| `players_public_read` | SELECT | public | `USING (true)` |
| `players_public_insert` | INSERT | public | `WITH CHECK (true)` |
| `players_public_update` | UPDATE | public | `USING (true) / WITH CHECK (true)` |
| `players_public_delete` | DELETE | public | `USING (true)` |

Grants: `anon` e `authenticated` com SELECT/INSERT/UPDATE/DELETE (e TRUNCATE/REFERENCES/TRIGGER). O trigger cobria INSERT/UPDATE, mas **não DELETE**.

### 2.2 Depois

| Policy | Comando | Roles | Regra |
|---|---|---|---|
| `players_authenticated_read` | SELECT | authenticated | `USING (true)` |
| `players_own_insert` | INSERT | authenticated | `id` começa com `auth.uid() || ':'` e tem sessão |
| `players_own_update` | UPDATE | authenticated | `USING`/`WITH CHECK` na própria sessão |
| `players_own_delete` | DELETE | authenticated | própria sessão |

- `revoke all on public.players from anon;`
- `revoke all ... from authenticated; grant select, insert, update, delete ... to authenticated;`
- `service_role` e `postgres` continuam com bypass administrativo.
- O trigger `players_presence_guard` permanece como defesa em profundidade (updated_at do servidor + 1 escrita/10 s por conta).

### 2.3 Testes executados (transação + rollback)

| Cenário | Resultado |
|---|---|
| Anon SELECT | **negado** (`permission denied`) |
| Anon INSERT/DELETE | **negado** |
| Autenticado dono: INSERT/UPDATE/DELETE da própria sessão | **permitido** |
| Autenticado terceiro: INSERT com prefixo de outro uid | **negado pela RLS** (testado com trigger desabilitado) |
| Autenticado terceiro: UPDATE/DELETE de linha alheia | **0 linhas afetadas** |
| `service_role`: DELETE administrativo | **1 linha** (bypass) |
| Cliente antigo: UPSERT direto + SELECT + DELETE da própria sessão | **pass** |
| Cliente novo: `presence_sync` com RLS ativa | **pass** |
| Pós-RLS no edge: POST `/players` | **201/200, zero 401/403/4xx** na amostra |

---

## 3. Identificação de versão (sem escrita nova)

Adicionada a coluna `pvp_presence.client_build`:

- `pvp_heartbeat_v2` grava o build recebido (`p_client_build`);
- `pvp_heartbeat` legado grava `0`;
- o heartbeat já existente faz a atualização; **não há polling nem tabela nova**.

### 3.1 Adoção medida

| Indicador | Valor |
|---|---:|
| Linhas ativas em `pvp_presence` (2 min) | 6 |
| `client_build >= 2026112901` (novo) | **0** |
| `client_build = 0` (legado) | **6 (100%)** |
| `pvp_heartbeat_v2` 200 (60 min) | **0** |
| `presence_sync` 200 (60 min) | **0** |
| `pvp_heartbeat` legado 200 (60 min) | **97.085** (~1.618/min) |
| POST direto `/players` 200 (60 min) | 1.437 (~24/min; trigger limita) |
| Realtime `pvp_presence` | 2 assinaturas antigas por mapa; nenhuma self+target |
| Auth referer 24 h | 656 `pokeemerald.app`; 0 Lovable; 244 “outros” |

**Percentual de jogadores na versão nova: 0%.** O bundle novo está publicado, mas nenhuma aba ativa o carregou. O service worker v3 e o reinício global existem, mas dependem do navegador buscar atualização/recarregar.

**APK:** não há `.apk`, Capacitor ou `AndroidManifest.xml` no workspace; não foi possível inspecionar. O APK não foi tocado. **Preciso do arquivo/projeto para validar** se ele aponta para `pokeemerald.app`, Lovable ou bundle embutido.

**Lovable/assets:** preservados. `src/lib/assetUrl.ts` ainda aponta assets atuais para `happy-local-buddy.lovable.app`; o domínio oficial retorna 404 para esses caminhos. **Não despublicar a Lovable antes de migrar os assets.**

---

## 4. Disk IO e consumo — medições reais

### 4.1 Janelas de borda (edge logs)

| Janela | Total req | `pvp_heartbeat` legado 200 | `pvp_heartbeat_v2` 200 | `presence_sync` 200 | POST `players` 200 | GET `pvp_presence` 200 | 522 |
|---|---:|---:|---:|---:|---:|---:|---:|
| 5 min (07:35–07:40) | 34.086 | 8.074 | **0** | **0** | 120 | 8.096 | **0** |
| 15 min (07:25–07:40) | 101.909 | 24.158 | **0** | **0** | 350 | 24.212 | **0** |
| 60 min (06:40–07:40) | 409.812 | 97.085 | **0** | **0** | 1.437 | ~97.200 | **0** |

- Média: ~6.830 req/min = **~113 req/s**.
- 27/s são heartbeat legado; ~27/s são GET legado; ~25/s OPTIONS.
- O tráfego **não caiu** com a Fase 1 porque o cliente novo não está em uso.

### 4.2 WAL por origem (desde 04:45 UTC, ~3 h)

| Origem | Chamadas | WAL | % | WAL/chamada |
|---|---:|---:|---:|---:|
| `checkpoint_save`/`game_saves` | 6.408 | **96 MB** | **59%** | ~15 kB |
| `pvp_heartbeat` (legado+v2) | 234.892 | 19 MB | 12% | 85 B (muitas leituras/rate-limit) |
| UPSERT `/players` | 58.250 | 12 MB | 7% | 216 B |
| `active_sessions`/`claim_session` | 24.815 | 9,5 MB | 6% | 0,4 kB |
| `party_members`/heartbeat | 18.179 | 3,4 MB | 2% | 0,19 kB |
| Limpeza idempotência | 27 | 0,35 MB | 0,2% | 13 kB/lote |
| `map_editor_saves` | 12 | 0,43 MB | 0,3% | 36 kB (pontual) |
| **Total WAL** | — | **~162 MB / 180 min** | 100% | **~15 kB/s** |

> `checkpoint_save` é agora o **maior consumidor de WAL/Disk IO**, não a presença. Cada save reescreve o JSON e roda 9 triggers BEFORE. O debounce de 10 s e a leader election já limitam a frequência, mas 0,59 saves/s × ~15 kB = ~8,9 kB/s contínuos.

### 4.2.1 Amostra limpa de 60 s (07:46:22–07:47:22 UTC)

| Métrica | Valor medido | Leitura |
|---|---:|---|
| Updates `pvp_presence` | 56 (0,93/s) | capped |
| Updates `players` | 23 (0,38/s) | capped |
| Updates `game_saves` | 44 (0,73/s) | **maior WAL** |
| Updates `active_sessions` | 126 (2,1/s) | várias abas |
| Updates `party_members` | 170 (2,83/s) | churn alto |
| WAL total | 853.590 B (14,2 kB/s) | ~11 kB/s vêm dos saves |
| WAL records | 3.371 (56/s) | — |
| IO físico (checkpointer) | 267 blocos (4,45 blocos/s ≈ 35 kB/s) | — |
| IO reads | 0 | cache quente |
| Autovacuum `pvp_presence` | 0 | — |
| Autovacuum `party_members` | +1 | churn |
| 522 | 0 | — |

> A amostra de 60 s confirma a composição: os saves respondem por ~77% do WAL da janela; presença e `players` já estão baixos. O gargalo de Disk IO migrou do Realtime/presença para o checkpoint.

### 4.3 Updates por segundo (pós-rate-limits)

| Tabela | Updates/3 h | Taxa | Observação |
|---|---:|---:|---|
| `pvp_presence` | 33.517 | ~0,97/s | capped 5 s/conta |
| `players` | 17.077 | ~0,36/s | capped 10 s/conta |
| `game_saves` | 6.423 | ~0,59/s | 9 triggers/save |
| `active_sessions` | 18.261 | ~1,7/s | várias abas, heartbeat 30 s |
| `party_members` | 24.923 | ~2,3/s | **150 autovacuums/3 h** |
| `idempotency_keys` | 6.410 inserts | ~0,59/s | mesmo ritmo dos saves |

### 4.4 Autovacuum, conexões e IO

| Métrica | Valor |
|---|---:|
| Autovacuum `pvp_presence` | 108 / ~3 h |
| Autovacuum `party_members` | **150 / ~3 h** |
| Autovacuum `players` | 42 / ~3 h |
| Autovacuum `game_saves` | 7 / ~3 h |
| Autovacuum `idempotency_keys` | **0** (bloat de 27 MB permanece) |
| Conexões | 20 (17 idle, 2 active, 1 n/a); 0 idle in transaction |
| IO reads (cluster) | 3.455 blocos (~27 MB) desde 04:45 |
| IO writes (checkpointer) | 9.489 blocos (~74 MB) desde 04:45 |
| 522 | **0** nas amostras |

### 4.5 O que não foi possível medir

- **Disk IO Balance, IOPS, CPU e RAM**: não são expostos pelo MCP. Precisam do dashboard Supabase (ou de um token de Management API). Não vou inventar valores.
- **Mensagens Realtime históricas por canal**: apenas o total do dashboard; `realtime.messages` não retém postgres_changes.
- **WAL de 5/15/60 min isolado**: as janelas recentes incluem DDL das migrations e o cron de limpeza; a medição confiável é a composição por query acima + coleta de 24 h.

**Disk IO Budget: não confirmado como recuperado.** A presença caiu, mas o checkpoint de saves e o churn de `party_members`/`active_sessions` mantêm escrita contínua. Sem o dashboard, não há como afirmar recuperação.

---

## 5. Idempotência

| Verificação | Resultado |
|---|---|
| Cron `cleanup-idempotency-batch` | Ativo, `*/5 * * * *`, lote **250** |
| Últimas execuções | Succeeded; 10–60 ms; ~0,35 MB WAL em 27 execuções (~3 h) |
| Retenção | 7 dias (preservada) |
| Uso da tabela | `checkpoint_save`, `delete_own_save`, `apply_gold_delta` (economia); Cakto usa tabelas próprias |
| Tamanho | 68.565 linhas / **27 MB** (9,6 MB heap + 17 MB índices) |
| Autovacuum | 0; bloat permanece (sem VACUUM FULL, conforme proibido) |
| Risco de retenção | **Baixo**: retries de save são segundos/minutos; pagamentos Cakto têm idempotência própria; 7 dias excede a janela operacional. **Não reduzir.** |

Não foi executado VACUUM FULL, pg_repack ou alteração de REPLICA IDENTITY.

---

## 6. Ranking atualizado dos gargalos

| # | Gargalo | Evidência | Impacto |
|---|---|---|---|
| 1 | **`checkpoint_save` + 9 triggers** | 96 MB WAL/3 h (59%), 0,59 saves/s, ~15 kB/save | **Disk IO/WAL** |
| 2 | **Abas antigas na borda** | 113 req/s, 27/s heartbeat legado, 0% adoção | CPU de borda/PostgREST, latência |
| 3 | **`active_sessions` heartbeat** | 18,3 mil updates/3 h (~1,7/s), 9,5 MB WAL | WAL + autovacuum |
| 4 | **`party_members` churn** | 24,9 mil updates/3 h, **150 autovacuums/3 h** | Disk IO/autovacuum |
| 5 | `pvp_presence` | 33,5 mil updates/3 h, 19 MB WAL | capped, mas ainda relevante |
| 6 | `players` | 17,1 mil updates/3 h, 12 MB WAL | capped |
| 7 | `idempotency_keys` | 27 MB, 0 autovacuum | espaço/bloat, não IO contínuo |
| 8 | `pvp_attack` | 4 leituras de save/golpe; volume baixo | CPU pontual |
| 9 | Dependência de assets na Lovable | `assetUrl.ts`; 404 no domínio oficial | disponibilidade/integridade |
| 10 | APK não inspecionado | ausente no workspace | risco de bundle antigo |

---

## 7. Segurança restante

1. **`players`**: resolvido. Anon sem grants; terceiros não alteram/excluem; `service_role` preservado. O trigger continua.
2. **`pvp_presence`**: SELECT `true` para authenticated é intencional (dados de combate visíveis a jogadores logados). Não alterado.
3. **Assets na Lovable**: o jogo depende de um origin de terceiro para imagens/áudio. Risco de disponibilidade e de integridade; **não despublicar antes de migrar**.
4. **`idempotency_keys`**: RLS/grants não foram alterados nesta fase; a tabela contém chaves de economia. Acesso só via funções definer.
5. **APK**: não foi possível validar; se ele embutir bundle/assets antigos, nenhuma mudança no Supabase o atualiza.
6. **9 triggers de `game_saves`**: todos mantidos; qualquer consolidação exige auditoria individual e testes (Fase 2).

---

## 8. Antes × depois

| Métrica | Antes da Fase 1 | Depois (medido) | Variação |
|---|---:|---:|---:|
| Updates `pvp_presence` | 6,5/s | **0,97/s** | **−85%** |
| Updates `players` | 6,7/s | **0,36/s** | **−95%** |
| 522 | 241.851/dia (incidente) | **0** | — |
| RLS `players` DELETE público | Sim | **Não** | corrigido |
| Adoção bundle novo | — | **0%** | bloqueador |
| Edge req/s | ~113/s (legado) | ~113/s | **sem queda** (abas antigas) |
| WAL total | ~4,6 kB/s (pré-incidente) | ~15 kB/s (inclui saves/DDL/cron) | **pior no total**, mas presença menor |
| Maior fonte de WAL | `pvp_presence` no incidente | **`checkpoint_save` (96 MB/3 h)** | mudou |
| Autovacuum `party_members` | não medido | **150/3 h** | alto |

> O WAL total atual não é comparável diretamente ao pré-incidente: a janela inclui migrations, limpeza de idempotência e vários tabs. A composição por query é a evidência útil: **checkpoint_save = 59%**.

---

## 9. Validação funcional

| Área | Validação |
|---|---|
| Login/auth | Sem mudanças em Auth; RLS de `players` não toca autenticação. |
| PvP/descoberta | `pvp_heartbeat_v2`/legado testados; `presence_sync` testado; `pvp_attack` não alterado. |
| HP/morte/revive | Teste de build/revive/posição congelada passou. |
| Auto Farm/captura/shiny | Sem alterações de código nesta fase; testes de captura/PvP passaram. |
| Gold/XP/inventário/evolução | Sem alterações; testes de economia passaram. |
| Party/guilda | Sem alterações; `party_members` é apenas monitorado. |
| Marketplace/VIP | Sem alterações; testes existentes passaram. |
| Salvamento/recuperação | `checkpoint_save` mantém validações; 66/66 testes. |
| Múltiplas abas | Rate limits por conta; RLS por sessão; teste de upsert legado passou. |
| Desconexão | Sem alterações de cliente; backoff/circuit breaker da Fase 1 permanece. |
| Clientes antigos | **Preservados**: POST `/players` 201/200, sem 4xx; heartbeat legado funciona; RLS aceita a própria sessão. |
| APK | **Não validado** (arquivo ausente). |
| Lovable/assets | **Preservados**; não despublicados. |

**Testes:** `66/66` (inclui 25 da Fase 1 + regressão PvP/save/HUD/apresentação), build anterior OK, testes de RLS/presença no banco em transação com rollback.

---

## 10. Próximas correções recomendadas (não executadas)

1. **Fase 2 — consolidar os 9 triggers de `game_saves`** em 1–2 funções e reduzir o WAL de ~15 kB/save. É o maior ganho de Disk IO agora. Exige auditoria individual (skins, marketplace, ARV, jornada) e testes/rollback.
2. **Reduzir churn de `party_members`/`active_sessions`** no servidor (rate limit de 45–60 s) sem alterar `idle.tsx`; validar janela online de 90 s.
3. **Campanha de migração**: aviso in-game/Discord + reinício global em pico; medir `client_build` diariamente. Não bloquear o legado antes de ~90–95%.
4. **Migrar assets da Lovable** para um origin controlado antes de despublicar/redirecionar.
5. **Inspecionar o APK** para saber se ele aponta para `pokeemerald.app` ou bundle/asset antigo.
6. **Coletar 24 h** de Disk IO/IOPS/CPU/RAM/Realtime no dashboard e atualizar este documento.
7. **VACUUM FULL/pg_repack** de `idempotency_keys` somente em janela autorizada (fora desta fase).

---

## 11. Conclusão

- **Resolvido:** RLS de `players` (incluindo DELETE), rate limits server-side, identificação de versão sem escrita nova, limpeza de idempotência fora do checkpoint, cron em lotes, compatibilidade com clientes antigos.
- **Continua consumindo:** `checkpoint_save`/9 triggers (maior WAL), abas antigas na borda (113 req/s; 0% adoção), `party_members`/`active_sessions`, bloat de `idempotency_keys`, dependência de assets na Lovable.
- **Disk IO:** não confirmado como recuperado. A presença caiu 85–95%, mas os saves e o churn de sessão/party mantêm escrita. O próximo passo de maior impacto é a consolidação dos triggers de save (Fase 2).
- **Segurança:** o furo público de `players` foi fechado; não há alteração de RLS em outras tabelas. Riscos restantes: assets de terceiro, APK não inspecionado e bloat de idempotência.
- **Experiência do jogador:** clientes antigos continuam funcionando; nenhum jogador legítimo foi bloqueado; nenhum progresso/economia foi alterado.
