# PHASE2_TRIGGER_AUDIT.md — Auditoria de leitura dos 9 triggers de `game_saves`

**Projeto:** Ruby M / Poke Emerald Saga
**Data:** 29/11/2026 (UTC)
**Escopo:** auditoria **somente leitura** dos 9 triggers de `game_saves`, `checkpoint_save`, `active_sessions` e `party_members`.
**Nenhum trigger, função, migration, RPC, dado ou configuração foi alterado nesta fase.**
**Aguardando autorização antes de qualquer implementação.**

---

## 0. Resumo executivo

- `game_saves` recebeu **6.408 saves em ~3 h** (0,59/s). Cada save executa **os 9 triggers** → **57.672 execuções de trigger/3 h** (~5,3/s; ~460 mil/dia se o ritmo continuar).
- O caminho de save gerou **96 MB de WAL em ~3 h** (~15 kB/save), **59% de todo o WAL** do período. O `checkpoint_save` tem média de **12,15 ms**.
- **Nenhum trigger gera WAL próprio relevante**: eles rodam BEFORE e alteram `NEW`; o WAL é a linha final de `game_saves` + índice + `idempotency_keys`. As exceções são dois INSERTs pontuais (`market_starter_locks` e `server_vip_grants`), que não tiveram novas linhas na janela.
- O custo dos triggers é **CPU e trabalho redundante**, não WAL direto. Os maiores são:
  1. `enforce_game_save_caps` (loops/`jsonb_set` em itens, time, bench, coleção);
  2. `guard_marketplace_save` (consulta market + **reconstrói 5 arrays** em todo save);
  3. `preserve_goku_skin_unlock` (**4 EXISTS por save**, um sem índice em `claimed_by`).
- `checkpoint_save` **regrava o snapshot inteiro e roda todos os triggers mesmo quando o conteúdo não mudou**. Não há comparação `p_data IS DISTINCT FROM data`.
- `active_sessions`: **19.525 chamadas/3 h** (1,81/s), 9,5 MB WAL; `claim_session` faz `ON CONFLICT DO UPDATE` mesmo quando a sessão é a mesma e os valores não mudam.
- `party_members`: **26.626 heartbeats/3 h** (2,47/s), 3,4 MB WAL e **158 autovacuums/3 h**; `party_presence_heartbeat` sempre atualiza `last_seen`.
- `get_my_party` + `list_my_party_invites`: **124.241 chamadas/3 h** (11,5/s), 31,7 s de CPU — o polling de party é um consumidor relevante fora dos triggers.

**Conclusão:** a Fase 2 deve atacar primeiro o **caminho de save** (caps/marketplace/checkpoint) e, em paralelo, o churn de `party_members`/`active_sessions`. A consolidação dos triggers é possível, mas é de **alto risco** porque eles protegem economia, skins, marketplace e progressão.

---

## 1. Método e evidências

| Fonte | Uso |
|---|---|
| `pg_get_functiondef` | corpo exato dos 9 triggers |
| `pg_stat_user_tables` | updates, inserts, dead tuples, autovacuum |
| `pg_stat_statements` | chamadas, tempo, WAL por query |
| `pg_stat_wal` | WAL total |
| `pg_class`/`pg_indexes` | tamanho e índices das tabelas consultadas |
| logs de borda | frequência de saves/presence (já coletados na 1.5A) |

**Limitações:**
- `track_functions = none`: **não há tempo por trigger**. Os valores de CPU por trigger são estimativas baseadas no corpo/loops, marcadas `[ESTIMADO]`.
- WAL por trigger não é separável; o WAL do caminho de save é medido em conjunto.
- A janela de ~3 h inclui migrations e a limpeza de idempotência; os números de WAL por query são a melhor atribuição disponível.

**Frequência base:** 6.408 saves/3 h = 0,59/s; 6.391 updates em `game_saves`; 6.410 inserts em `idempotency_keys`.

---

## 2. Triggers individuais

### 2.1 `game_saves_updated_at` → `public.set_updated_at()`

| Campo | Conteúdo |
|---|---|
| Finalidade | `NEW.updated_at = now()` |
| Frequência | Todo INSERT/UPDATE: 6.408/3 h (~0,59/s) |
| Tabelas consultadas | Nenhuma |
| Tabelas modificadas | Apenas `NEW.updated_at` |
| WAL próprio | 0 |
| Redundância | `checkpoint_save` já grava `updated_at = now()`; `enforce_game_save_caps` também seta `NEW.updated_at`. Três atribuições no mesmo save. |
| Dependências | Direta: `game_saves.updated_at`; indireta: ordenação/observabilidade |
| Risco de alteração | **5/100** |
| Impacto | CPU desprezível; clareza |
| Otimização sem mudança funcional | Manter para updates diretos; remover a atribuição duplicada de `checkpoint_save`/caps **ou** deixar como está. Ganho irrelevante. |

### 2.2 `enforce_arv_access_trg` → `public.enforce_arv_access()`

| Campo | Conteúdo |
|---|---|
| Finalidade | Impede entrar em `arv` sem grant ativo; se não autorizado, reverte `currentMap` para o mapa anterior/cidade principal |
| Frequência | Todo save (6.408/3 h); na prática retorna cedo para quem não está em ARV |
| Tabelas consultadas | `private.arv_access_grants` (somente se `currentMap='arv'` e mapa anterior ≠ arv) |
| Tabelas modificadas | Apenas `NEW.data` (reversão) |
| WAL próprio | 0 |
| Redundância | **Baixa**: já tem dois early returns corretos (não-ARV e ARV→ARV) |
| Dependências | Grants ARV, regra de mapa, RLS/definer |
| Risco de alteração | **35/100** |
| Impacto | Baixo para a maioria; uma consulta indexada na transição para ARV |
| Otimização sem mudança funcional | Nenhuma necessária; no máximo manter um `if` de mapa antes de qualquer parse (já existe). |

### 2.3 `enforce_game_save_caps_trg` → `public.enforce_game_save_caps()`

| Campo | Conteúdo |
|---|---|
| Finalidade | Anti-cheat/caps: força `user_id=auth.uid()`, nível máximo 1M com anti-jump de 5.000, tetos de gold/crystal/emerald/sapphire, itens ≤999.999, coleção ≤500, níveis de time/bench ≤1M |
| Frequência | Todo save: 6.408/3 h |
| Tabelas consultadas | **Nenhuma** (só `NEW`/`OLD`) |
| Tabelas modificadas | Apenas `NEW.updated_at` e `NEW.data` |
| WAL próprio | 0 (pode alterar o tamanho/conteúdo final) |
| Redundância | **Alta**: (a) seta `updated_at` de novo; (b) sempre faz `jsonb_set` de trainerLevel/level mesmo sem mudança; (c) **sempre percorre e reconstrói `idle.items`** com `_out || jsonb_build_object(...)` (concatenação O(n²) para muitos itens); (d) **sempre reagrega `team` e `restingBench`** com `jsonb_agg`/`jsonb_set`, mesmo sem nível fora do teto; (e) chama `auth.uid()` mesmo quando o `checkpoint_save` já é definer |
| Dependências | Economia, progressão, anti-cheat, save inteiro; qualquer erro pode permitir dupe/reset |
| Risco de alteração | **85/100** |
| Impacto | **[ESTIMADO] alto**: é o trigger com mais loops e `jsonb_set` por save. Média de 5,1 itens, 1,0 time, 0,4 bench, 4,8 coleção; p95 de save 4,6 kB (máx. 28 kB). Em contas grandes, o custo cresce linear/quadrático. |
| Otimização sem mudança funcional | Fazer uma varredura única e só reconstruir um array/objeto se algum valor estiver fora do limite; comparar o nível antes de `jsonb_set`; remover a atribuição duplicada de `updated_at`. Preservar exatamente os mesmos caps e o anti-jump. |

### 2.4 `preserve_goku_skin_unlock_trg` → `public.preserve_goku_skin_unlock()`

| Campo | Conteúdo |
|---|---|
| Finalidade | Garante/retira `goku` de `idle.unlockedSkins` conforme entitlement: `goku_legacy_owners`, `player_reward_claims` (`GOKUSKIN1`/`MYHWH7755`), `goku_skin_vouchers` reivindicado ou `red_crystal_cash_entitlements` |
| Frequência | Todo save: 6.408/3 h |
| Tabelas consultadas | **4 EXISTS por save**: `public.goku_legacy_owners`, `public.player_reward_claims`, `public.goku_skin_vouchers`, `private.red_crystal_cash_entitlements` |
| Tabelas modificadas | Apenas `NEW.data` |
| WAL próprio | 0 |
| Redundância | **Alta**: consulta as 4 tabelas mesmo quando o jogador não tem `goku` no save e não tem entitlement. `goku_skin_vouchers` só tem PK em `code_hash`; a consulta `where claimed_by=...` **não tem índice** (tabela pequena, 32 kB, mas é seq scan por save). |
| Dependências | Skins pagas, vouchers, recompensas, RLS/definer |
| Risco de alteração | **60/100** |
| Impacto | **[ESTIMADO] médio-alto**: 4 idas ao catálogo por save; uma sem índice. |
| Otimização sem mudança funcional | (a) early return se o save não contém `goku` **e** não há entitlement conhecido; (b) consolidar entitlement em um flag/tabela atualizada no claim; (c) adicionar índice parcial `goku_skin_vouchers(claimed_by) where claimed_at is not null`. Preservar a remoção de skin não autorizada. |

### 2.5 `preserve_one_skin_unlock_trg` → `public.preserve_one_skin_unlock()`

| Campo | Conteúdo |
|---|---|
| Finalidade | Garante/retira `one` conforme `one_skin_vouchers` reivindicado |
| Frequência | Todo save: 6.408/3 h |
| Tabelas consultadas | `public.one_skin_vouchers` (1 EXISTS/save) |
| Tabelas modificadas | Apenas `NEW.data` |
| WAL próprio | 0 |
| Redundância | Consulta o voucher em todo save; índice parcial `claimed_by` existe. |
| Dependências | Skin/voucher |
| Risco de alteração | **50/100** |
| Impacto | **[ESTIMADO] baixo-médio** (1 lookup indexado) |
| Otimização sem mudança funcional | Early skip quando o conjunto de skins já está correto e o voucher não mudou; ou consolidar no mesmo flag de entitlement do Goku. |

### 2.6 `preserve_vegeta_skin_unlock_trg` → `public.preserve_vegeta_skin_unlock()`

| Campo | Conteúdo |
|---|---|
| Finalidade | Garante/retira `vegeta` conforme voucher ou `red_crystal_cash_entitlements` |
| Frequência | Todo save: 6.408/3 h |
| Tabelas consultadas | `public.vegeta_skin_vouchers` + `private.red_crystal_cash_entitlements` (2 EXISTS/save) |
| Tabelas modificadas | Apenas `NEW.data` |
| WAL próprio | 0 |
| Redundância | Duas consultas por save; índices existem (`claimed_by` parcial e PK composta) |
| Dependências | Skin paga/voucher |
| Risco de alteração | **55/100** |
| Impacto | **[ESTIMADO] baixo-médio** |
| Otimização sem mudança funcional | Mesmo flag consolidado de entitlement; early skip se `vegeta` já está presente e o entitlement não mudou. |

### 2.7 `zy_guard_marketplace_save` → `private.guard_marketplace_save()`

| Campo | Conteúdo |
|---|---|
| Finalidade | Impede que um save antigo restaure Pokémon vendidos; fixa `starterPokemonUid`; marca `isStarter`; remove UIDs vendidos de `team`, `restingBench`, `party`, `activeTeam`, `collection` |
| Frequência | Todo save: 6.408/3 h |
| Tabelas consultadas | `private.market_starter_locks` (select), `public.market_listings` (select de UIDs vendidos do vendedor) |
| Tabelas modificadas | `private.market_starter_locks` (INSERT na primeira vez que detecta starter) + `NEW.data` |
| WAL próprio | INSERT pontual de starter lock (uma vez por usuário; **0 novas linhas na janela**). O restante é leitura + `NEW`. |
| Redundância | **Muito alta**: (a) consulta `market_starter_locks` em todo save; (b) consulta todos os listings vendidos do vendedor em todo save; (c) **sempre percorre e reconstrói os 5 arrays** (`team`, `restingBench`, `party`, `activeTeam`, `collection`) com `jsonb_agg` + `with ordinality`, mesmo quando `v_removed` é nulo/vazio e o starter já está marcado; (d) `jsonb_set` em cada array. |
| Dependências | Marketplace, anti-dupe, starter, economia |
| Risco de alteração | **85/100** |
| Impacto | **[ESTIMADO] alto**: é o trigger com mais trabalho por save depois do caps; 5 agregações JSON + 2 consultas. Índices existem (`market_pokemon_seller_idx`, `market_seller_open_idx`), mas o custo de CPU permanece. |
| Otimização sem mudança funcional | Early return quando não há listings vendidos e o starter já está marcado/`starterPokemonUid` correto; fazer uma única passagem pelos 5 arrays; só consultar listings quando necessário. Preservar integralmente a remoção de UIDs vendidos e o lock do starter. |

### 2.8 `zy_server_bonus_and_lab_maps` → `private.guard_server_bonus_and_lab_maps()`

| Campo | Conteúdo |
|---|---|
| Finalidade | Fecha destinos da aba MAPAS do Professor (redireciona para `laboratorio`); concede/renova buffs de VIP do servidor (gold/exp 20%) a partir da campanha |
| Frequência | Todo save: 6.408/3 h |
| Tabelas consultadas | `private.server_vip_grants` (todo save); `private.server_vip_campaign` (no caminho de concessão) |
| Tabelas modificadas | `private.server_vip_grants` (INSERT quando elegível; **0 novas linhas na janela**) + `NEW.data` (buffs/mapa) |
| WAL próprio | INSERT pontual de grant (uma vez por usuário); 0 na janela |
| Redundância | Lê `server_vip_grants` em todo save; recalcula buffs e pode reescrever `idle.buffs` mesmo quando já está no valor correto; checa lista de mapas (barato) |
| Dependências | VIP, economia de gold/EXP, mapas do Professor, campanha |
| Risco de alteração | **75/100** |
| Impacto | **[ESTIMADO] médio**: 1–2 lookups + manipulação de `idle.buffs` por save |
| Otimização sem mudança funcional | Early skip quando o grant está válido e `goldMult`/`expMult`/`Until` já estão no valor esperado; checar mapa antes; só reescrever buffs se mudarem. |

### 2.9 `zz_guard_emerald_journey_save` → `private.guard_emerald_journey_save()`

| Campo | Conteúdo |
|---|---|
| Finalidade | Se o reset da jornada foi aplicado, exige que o save já tenha `idle.journey.version = 'emerald_journey_v1'`; senão bloqueia o save com `journey_reset_requires_reload` |
| Frequência | Todo save: 6.408/3 h |
| Tabelas consultadas | `public.emerald_journey_progress` (1 lookup por save) |
| Tabelas modificadas | Nenhuma (retorna ou levanta exceção) |
| WAL próprio | 0 |
| Redundância | **Alta e fácil de corrigir**: consulta a tabela em todo save mesmo quando o save **já está** em `emerald_journey_v1` (caso normal após o reset). |
| Dependências | Progresso/jornada, reset aplicado |
| Risco de alteração | **45/100** |
| Impacto | **[ESTIMADO] baixo-médio**: 1 lookup indexado por save |
| Otimização sem mudança funcional | Early return se `new.data #>> '{idle,journey,version}' = 'emerald_journey_v1'`; só consultar quando a versão estiver ausente/diferente. |

---

## 3. `checkpoint_save` — regravação e redundância

### 3.1 O que ele faz

```sql
insert into public.idempotency_keys (...) values (...);
select save_version, updated_at into ... from public.game_saves where user_id = _uid for update;
...
insert into public.game_saves (user_id, data, save_version, updated_at)
values (_uid, p_data, _new_version, now())
on conflict (user_id) do update set
  data = excluded.data,
  save_version = excluded.save_version,
  updated_at = excluded.updated_at;
```

### 3.2 Regrava dados não modificados?

**Sim.** Não há comparação entre `p_data` e `data` atual. Todo checkpoint:

- grava o JSON inteiro (mediana 1,8 kB; p95 4,6 kB; máx. 28 kB);
- incrementa `save_version`;
- executa **os 9 triggers**;
- insere uma chave de idempotência;
- atualiza `updated_at` (3 vezes no caminho: checkpoint, caps, set_updated_at).

O cliente só envia checkpoint quando o `saveManager` marca dirty, mas "dirty" inclui qualquer mudança de estado; um retry com **novo `action_id`** e o mesmo snapshot também grava de novo. A idempotência só deduplica o mesmo `action_id`.

### 3.3 Números

| Métrica | Valor |
|---|---:|
| Chamadas `checkpoint_save` | 6.408 / 3 h (~0,59/s) |
| Tempo médio | **12,15 ms** |
| Tempo total | ~77,9 s / 3 h (~0,72% de um core) |
| WAL atribuído | **96 MB / 3 h** (~15 kB/save; 59% do WAL) |
| `game_saves` updates | 6.391 |
| `idempotency_keys` inserts | 6.410 |
| Snapshot mediano/p95/máx. | 1,8 / 4,6 / 28 kB |
| Saves >5 kB / >15 kB | 16 / 3 (de 318) |

> **WAL por trigger:** não é mensurável separadamente. Nenhum dos 9 triggers escreve a linha final; o WAL de 96 MB é o `game_saves` + TOAST + índices + `idempotency_keys`. Os únicos writes próprios de trigger são os INSERTs pontuais de `market_starter_locks`/`server_vip_grants`, com 0 novas linhas na janela.

### 3.4 Oportunidades no checkpoint

1. **No-op detection:** comparar `p_data` com o `data` atual (após as fontes server-side) e retornar `server_version` sem UPDATE/triggers se idêntico. Precisa validar a semântica de versão esperada pelo `saveManager` e retries.
2. **Não inserir chave de idempotência para no-op** — desde que o retry continue seguro.
3. **Não rodar triggers de domínios não alterados** — early exits (caps/marketplace/skins/VIP/journey).
4. **Consolidar os 9 triggers** em 1–2 funções, preservando a ordem e cada regra; alto risco, exige testes por domínio.

---

## 4. `active_sessions` — somente leitura

| Campo | Valor |
|---|---|
| Chamadas `claim_session` | 19.525 / 3 h (1,81/s) |
| Updates na tabela | 19.364 / 3 h |
| WAL | 9,5 MB / 3 h (~0,88 kB/s) |
| Tamanho/linhas | 64 kB / 166 |
| Autovacuum | 0 |
| Dead tuples | 40 |
| Tempo médio | 0,24 ms |
| Risco de alteração | **55/100** |

**Função:** `claim_session` faz `INSERT ... ON CONFLICT (user_id) DO UPDATE` com CASEs para session_id/claimed_at/last_seen. Mesmo quando a sessão é a mesma e os valores não mudam, o `DO UPDATE` grava uma nova tupla (WAL). Múltiplas abas do mesmo usuário chamam a cada 30 s.

**Dependências:** AuthGate, sessão única, janela de takeover de 90 s.

**Otimização possível:** `ON CONFLICT ... DO UPDATE ... WHERE` para pular quando a mesma sessão foi vista há menos de ~45 s (ou 30 s), mantendo a janela de takeover de 90 s. Reduz ~50% dos writes/WAL sem alterar a UX. Testar duas abas, troca de dispositivo, sessão rejeitada e retomada após 90 s.

---

## 5. `party_members` — somente leitura

| Campo | Valor |
|---|---|
| Chamadas `party_presence_heartbeat` | 26.626 / 3 h (2,47/s) |
| Updates na tabela | 26.408 / 3 h |
| WAL | 3,4 MB / 3 h (~0,31 kB/s) |
| Autovacuum | **158 / 3 h** |
| Dead tuples | 126 |
| Tamanho/linhas | 96 kB / 11 |
| Tempo médio heartbeat | 0,48 ms |
| Risco de alteração | **50/100** |

**Função:** `UPDATE party_members SET level=..., map_id=..., last_seen=now() WHERE player_id=auth.uid();` **sempre** grava, mesmo quando level/map não mudaram; `last_seen` muda a cada chamada. O cliente chama a cada 30 s.

**Consumo adicional (polling):**

| RPC | Chamadas / 3 h | Tempo total | Média |
|---|---:|---:|---:|
| `get_my_party` | 62.122 (5,75/s) | 21,6 s | 0,35 ms |
| `list_my_party_invites` | 62.119 (5,75/s) | 10,1 s | 0,16 ms |

O polling de 15 s do `refreshParty` em muitas abas gera **124 mil chamadas/3 h** e 31,7 s de CPU. Não é trigger, mas é um consumidor relevante de PostgREST/edge.

**Dependências:** status online (janela de 90 s), party, convites.

**Otimização possível:** server-side `WHERE last_seen < now()-interval '45 seconds' OR level/map changed` (reduz ~50% dos writes; janela online de 90 s preservada); ou consolidar `get_my_party`+`list_my_party_invites` em uma RPC e/ou reduzir o polling para 30 s (exige mudança no `idle.tsx`, fora desta autorização). Autovacuum tuning da tabela pode reduzir os 158 vacuums, mas o ganho principal é cortar updates.

---

## 6. Ranking dos maiores consumidores (Fase 2)

| # | Consumidor | Evidência | WAL/3 h | Risco | Otimização principal |
|---|---|---|---:|---:|---|
| 1 | **Caminho `checkpoint_save` + 9 triggers** | 6.408 saves, 12,15 ms, 9 triggers/save | **96 MB** | — | no-op detect + early exits |
| 2 | **`enforce_game_save_caps`** | loops itens/time/bench/coleção todo save | 0 direto | **85** | só reconstruir se violar cap |
| 3 | **`guard_marketplace_save`** | 5 arrays + market query todo save | 0 direto | **85** | early skip + one-pass |
| 4 | **`party_members`** | 26,4 mil updates, 158 autovacuum | 3,4 MB | **50** | rate limit 45–60 s |
| 5 | **`active_sessions`** | 19,4 mil updates, ON CONFLICT sempre grava | 9,5 MB | **55** | WHERE para no-op |
| 6 | **`preserve_goku_skin_unlock`** | 4 EXISTS/save; `claimed_by` sem índice | 0 direto | **60** | flag/índice + early skip |
| 7 | **`guard_server_bonus_and_lab_maps`** | 1–2 lookups + buffs/save | 0 direto | **75** | early skip se buff atual |
| 8 | **`guard_emerald_journey_save`** | lookup todo save, mesmo com v1 | 0 direto | **45** | early return v1 |
| 9 | **`preserve_vegeta_skin_unlock`** | 2 EXISTS/save | 0 direto | **55** | entitlement consolidado |
| 10 | **`preserve_one_skin_unlock`** | 1 EXISTS/save | 0 direto | **50** | entitlement consolidado |
| 11 | **`enforce_arv_access`** | early exits; lookup só ARV | 0 direto | **35** | nenhuma |
| 12 | **`set_updated_at`** | atribuição duplicada | 0 direto | **5** | manter/remover duplicata |

---

## 7. Plano de otimização (não executado)

### Fase 2A — baixo risco, alto retorno

1. `guard_emerald_journey_save`: early return se `idle.journey.version = 'emerald_journey_v1'`.
2. `preserve_goku`: adicionar índice parcial em `goku_skin_vouchers(claimed_by) where claimed_at is not null`; early skip quando não há `goku` nem entitlement.
3. `set_updated_at`: remover a atribuição duplicada de `updated_at` de `checkpoint_save`/caps (ou manter; ganho pequeno).
4. `preserve_one`/`preserve_vegeta`: consolidar a checagem de entitlement em uma única consulta/flag.

### Fase 2B — risco médio

5. `enforce_game_save_caps`: varredura única; só `jsonb_set`/`jsonb_agg` quando algum valor estiver fora do limite; preservar caps e anti-jump.
6. `guard_marketplace_save`: early return quando não há listings vendidos e o starter já está correto; uma passagem pelos 5 arrays; preservar remoção/anti-dupe.
7. `guard_server_bonus`: early skip quando o grant/buffs já estão no estado esperado.
8. `active_sessions`/`party_members`: `WHERE`/threshold de 45–60 s para no-op, preservando as janelas de 90 s.

### Fase 2C — estrutural, alto risco

9. `checkpoint_save`: detectar snapshot idêntico e evitar UPDATE/triggers/idempotency desnecessários; validar semântica de versão/retry com o `saveManager`.
10. Consolidar os 9 triggers em 1–2 funções, preservando a ordem e cada regra; testes por domínio.

---

## 8. Testes necessários (antes de qualquer correção)

| Domínio | Casos |
|---|---|
| Caps/anti-cheat | nível >1M, jump >5.000, gold/crystal/emerald/sapphire acima do teto, item >999.999, coleção >500, time/bench nível >1M |
| Skins | goku/one/vegeta autorizado, não autorizado, voucher reivindicado/não, remoção de skin indevida, entitlement red crystal |
| Marketplace | starter lock, Pokémon vendido removido de team/bench/party/activeTeam/collection, save antigo replay, comprador com UID novo, sem listings |
| VIP/server bonus | grant concedido, buff ativo preservado, mapa do Professor fechado, hub laboratório |
| Jornada | reset aplicado, versão v1 (early return), versão antiga (erro `journey_reset_requires_reload`) |
| ARV | autorizado, não autorizado, mapa anterior, não-ARV (early return) |
| Save | snapshot idêntico, retry mesmo/diferente `action_id`, versão esperada, rollback, leader election, múltiplas abas |
| Sessão | mesma aba, segunda aba, takeover após 90 s, rate limit 45 s, logout |
| Party | online/offline na janela de 90 s, heartbeat 30 s, múltiplas abas, convites |
| Segurança | RLS `players` e `game_saves`, definer/search_path, service_role |

**Nunca executar teste de carga em produção.** Usar transações com rollback para SQL e staging para o cliente.

---

## 9. Estratégia de rollback

- Cada alteração de função/trigger deve ser `CREATE OR REPLACE` com o corpo antigo preservado em `supabase/rollbacks/`.
- Nenhuma remoção de trigger na primeira rodada: manter os triggers e apenas otimizar seus corpos (early exits) para rollback trivial.
- Se consolidar triggers, manter os originais desativados por flag/ordem e um script de restauração; testar a ordem de execução.
- `checkpoint_save`: manter a versão antiga pronta para restauração; no-op detection deve ser feature-flag (GUC/tabela de config) para desligar sem deploy.
- `active_sessions`/`party_members`: reverter o `WHERE`/threshold restaura o comportamento anterior sem perda de dados.
- Nenhum rollback apaga progresso/economia; nenhum `DROP TABLE`/`TRUNCATE`.

---

## 10. Conclusão

- **Maior consumidor:** o caminho `checkpoint_save` + 9 triggers — 96 MB de WAL/3 h e 12,15 ms/save.
- **Maiores custos de CPU por trigger:** `enforce_game_save_caps` e `guard_marketplace_save`; depois `preserve_goku` (4 consultas) e `guard_server_bonus`.
- **Checkpoint regrava sim** o snapshot inteiro e roda todos os triggers mesmo sem mudança; não há no-op detection.
- **Fora dos triggers:** `party_members` (158 autovacuums/3 h) e `active_sessions` (19,4 mil updates/3 h) são os maiores churns.
- **Otimizações seguras** existem (early exits, índices, no-op detection), mas a consolidação dos triggers é de alto risco e exige testes por domínio.
- **Nada foi alterado.** Aguardo sua autorização para implementar a Fase 2.
