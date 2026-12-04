import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";

const root = new URL("../", import.meta.url);
const read = (file) => readFileSync(new URL(file, root), "utf8");
const requireFromRoot = createRequire(new URL("package.json", root));
void requireFromRoot;

const idle = read("src/routes/idle.tsx");
const rootRoute = read("src/routes/__root.tsx");
const gate = read("src/components/ClientUpdateGate.tsx");
const clientBuild = read("src/lib/clientBuild.ts");
const versionFile = JSON.parse(read("public/version.json"));
const heartbeatMigration = read("supabase/migrations/20261129120000_phase1_pvp_heartbeat_v2.sql");
const presenceMigration = read("supabase/migrations/20261129120100_phase1_presence_sync.sql");
const checkpointMigration = read(
  "supabase/migrations/20261129120200_phase1_checkpoint_cleanup.sql",
);
const playersGuardMigration = read(
  "supabase/migrations/20261129120400_phase1_players_presence_guard.sql",
);
const legacyRateMigration = read(
  "supabase/migrations/20261129120500_phase1_legacy_heartbeat_rate_limit.sql",
);
const idempotencyBatchMigration = read(
  "supabase/migrations/20261129120600_phase1_idempotency_batch_250.sql",
);
const playersRlsMigration = read(
  "supabase/migrations/20261129130000_phase1_players_rls.sql",
);
const clientBuildMigration = read(
  "supabase/migrations/20261129130100_phase1_adoption_client_build.sql",
);
const presenceLegacyBuildHotfix = read(
  "supabase/migrations/20261129171615_phase1_presence_allow_legacy_build.sql",
);
const presenceActiveFallback = read(
  "supabase/migrations/20261130174808_presence_active_fallback.sql",
);

const transpile = (source) =>
  ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;

function loadNetGuard() {
  const mod = { exports: {} };
  new Function("exports", "module", transpile(read("src/lib/netGuard.ts")))(mod.exports, mod);
  return mod.exports;
}

test("version.json usa o build atual e o cliente não fica atrás dos gates", () => {
  const local = Number(clientBuild.match(/CLIENT_BUILD = (\d+)/)?.[1]);
  assert.ok(Number.isSafeInteger(local) && local > 0);
  assert.equal(versionFile.minBuild, local);
  assert.equal(versionFile.latestBuild, local);
  const gates = [
    ...heartbeatMigration.matchAll(/p_client_build < (\d+)/g),
    ...presenceMigration.matchAll(/p_client_build < (\d+)/g),
  ];
  assert.ok(gates.length >= 2);
  // Os gates são mínimos históricos; o build atual pode ser mais novo.
  // A presença usa um hotfix próprio que removeu o gate das RPCs de mapa.
  for (const gateMatch of gates) assert.ok(local >= Number(gateMatch[1]));
});

test("presença continua em segundo plano e builds antigos não ficam invisíveis", () => {
  const start = idle.indexOf("const syncPresence = async");
  const end = idle.indexOf("void syncPresence();", start);
  assert.ok(start >= 0 && end > start);
  const presenceBlock = idle.slice(start, end);
  assert.doesNotMatch(presenceBlock, /document\.visibilityState === "hidden"/);
  assert.match(presenceBlock, /aba em segundo plano/);
  assert.match(presenceLegacyBuildHotfix, /presence_sync/);
  assert.match(presenceLegacyBuildHotfix, /pvp_heartbeat_v2/);
  assert.match(presenceLegacyBuildHotfix, /replace\(v_def, v_gate, ''\)/);
});

test("netGuard classifica 522/503/504/429, auth e erros permanentes", () => {
  const net = loadNetGuard();
  for (const status of [522, 503, 504, 429, 520, 525]) {
    const info = net.classifyError({ status });
    assert.equal(info.retryable, true, `status ${status} deve ser retryable`);
  }
  assert.equal(net.classifyError({ status: 401 }).kind, "auth");
  assert.equal(net.classifyError({ status: 403 }).kind, "auth");
  assert.equal(net.classifyError({ code: "PGRST202" }).kind, "permanent");
  assert.equal(net.classifyError({ code: "PGRST202" }).retryable, false);
  assert.equal(net.classifyError(new TypeError("Failed to fetch")).kind, "transient");
  assert.equal(
    net.classifyError(new Error("Could not find the function public.x")).retryable,
    false,
  );
});

test("backoff é exponencial, limitado e com jitter", () => {
  const net = loadNetGuard();
  for (let attempt = 1; attempt <= 10; attempt += 1) {
    const delay = net.backoffDelayMs(attempt, 1_000, 60_000);
    assert.ok(delay >= 500, `attempt ${attempt} abaixo do piso`);
    assert.ok(delay <= 60_000, `attempt ${attempt} acima do teto`);
  }
  assert.ok(net.backoffDelayMs(1, 1_000, 60_000) >= 500);
  assert.ok(net.backoffDelayMs(20, 1_000, 60_000) <= 60_000);
});

test("circuit breaker abre, espera e fecha no sucesso", () => {
  const net = loadNetGuard();
  let now = 1_000_000;
  const breaker = new net.CircuitBreaker({
    threshold: 2,
    openMs: 1_000,
    maxOpenMs: 4_000,
    now: () => now,
    random: () => 0.5,
  });
  assert.equal(breaker.state(), "closed");
  breaker.onFailure();
  assert.equal(breaker.state(), "closed");
  breaker.onFailure();
  assert.equal(breaker.state(), "open");
  assert.equal(breaker.canAttempt(), false);
  now += 700;
  assert.equal(breaker.canAttempt(), false);
  now += 200;
  assert.equal(breaker.state(), "half-open");
  assert.equal(breaker.canAttempt(), true);
  breaker.onSuccess();
  assert.equal(breaker.state(), "closed");
});

test("dedupe compartilha a mesma promise e executa uma vez", async () => {
  const net = loadNetGuard();
  let calls = 0;
  const task = () =>
    new Promise((resolve) =>
      setTimeout(() => {
        calls += 1;
        resolve(42);
      }, 15),
    );
  const [a, b] = await Promise.all([net.dedupe("same", task), net.dedupe("same", task)]);
  assert.equal(calls, 1);
  assert.equal(a, 42);
  assert.equal(b, 42);
});

test("heartbeat v2 aplica build/rate limit e legado mantém escrita limitada", () => {
  assert.match(heartbeatMigration, /create or replace function public\.pvp_heartbeat_v2/);
  assert.match(heartbeatMigration, /p_client_build is null or p_client_build < 2026112901/);
  assert.match(heartbeatMigration, /result\.updated_at > v_now - interval '5 seconds'/);
  assert.match(heartbeatMigration, /security definer/);
  assert.match(heartbeatMigration, /grant execute on function public\.pvp_heartbeat_v2/);
  assert.match(heartbeatMigration, /last_death_at < v_now - interval '3 minutes'/);

  // O legado precisa continuar escrevendo para o SELECT do cliente antigo
  // não voltar vazio (isso causou uma cascata em produção), mas com rate limit.
  assert.match(legacyRateMigration, /create or replace function public\.pvp_heartbeat\(/);
  assert.match(legacyRateMigration, /result\.updated_at > v_now - interval '5 seconds'/);
  assert.match(legacyRateMigration, /insert into public\.pvp_presence/);
  assert.match(legacyRateMigration, /last_death_at < v_now - interval '3 minutes'/);
});

test("trigger de players limita posse e frequência sem alterar RLS", () => {
  assert.match(playersGuardMigration, /create or replace function private\.players_presence_guard/);
  assert.match(playersGuardMigration, /security invoker/);
  assert.match(playersGuardMigration, /new\.id not like v_uid::text \|\| ':%'/);
  assert.match(playersGuardMigration, /interval '10 seconds'/);
  assert.match(playersGuardMigration, /return null/);
  assert.match(playersGuardMigration, /before insert or update on public\.players/);
  assert.doesNotMatch(playersGuardMigration, /disable row level security/i);
  assert.doesNotMatch(playersGuardMigration, /drop policy/i);
});

test("presence_sync mantém RLS, valida posse e limita escrita por conta", () => {
  assert.match(presenceMigration, /security invoker/);
  assert.match(presenceMigration, /split_part\(p_id, ':', 1\) <> v_uid::text/);
  assert.match(presenceMigration, /interval '10 seconds'/);
  assert.match(presenceMigration, /limit 50/);
  assert.match(presenceMigration, /updated_at = now\(\)/);
  assert.doesNotMatch(presenceMigration, /disable row level security/i);
  assert.doesNotMatch(presenceMigration, /drop policy/i);
});

test("RLS de players restringe escrita/exclusão à própria sessão", () => {
  assert.match(playersRlsMigration, /create policy players_authenticated_read/);
  assert.match(playersRlsMigration, /create policy players_own_insert/);
  assert.match(playersRlsMigration, /create policy players_own_update/);
  assert.match(playersRlsMigration, /create policy players_own_delete/);
  assert.match(
    playersRlsMigration,
    /split_part\(id, ':', 1\) = \(select auth\.uid\(\)\)::text/,
  );
  assert.match(playersRlsMigration, /for delete\s+to authenticated/);
  assert.match(playersRlsMigration, /revoke all on public\.players from anon/);
  assert.match(
    playersRlsMigration,
    /grant select, insert, update, delete on public\.players to authenticated/,
  );
  assert.doesNotMatch(playersRlsMigration, /to public/i);
  assert.doesNotMatch(playersRlsMigration, /disable row level security/i);
});

test("client_build identifica a versão sem criar escrita nova", () => {
  assert.match(
    clientBuildMigration,
    /add column if not exists client_build integer not null default 0/,
  );
  assert.match(clientBuildMigration, /client_build = excluded\.client_build/);
  assert.match(clientBuildMigration, /client_build = 0/);
  assert.match(clientBuildMigration, /p_client_build/);
  assert.match(clientBuildMigration, /pvp_heartbeat_v2/);
  assert.match(clientBuildMigration, /pvp_heartbeat\(/);
});

test("checkpoint_save não limpa idempotência no caminho quente e cron usa lotes", () => {
  const start = checkpointMigration.indexOf("create or replace function public.checkpoint_save(");
  const end = checkpointMigration.indexOf("do $$", start);
  assert.ok(start >= 0 && end > start);
  const checkpoint = checkpointMigration.slice(start, end);
  assert.doesNotMatch(checkpoint, /delete from public\.idempotency_keys/i);
  assert.match(checkpoint, /insert into public\.idempotency_keys/);
  assert.match(checkpoint, /player_balances/);
  assert.match(checkpointMigration, /cleanup_idempotency_batch/);
  assert.match(checkpointMigration, /limit v_batch/);
  assert.match(checkpointMigration, /cron\.schedule/);
  assert.match(checkpointMigration, /interval '7 days'|make_interval\(days => v_days\)/);
  assert.match(idempotencyBatchMigration, /cleanup_idempotency_batch\(7, 250\)/);
  assert.doesNotMatch(checkpointMigration, /drop table|truncate/i);
});

test("cliente usa heartbeat v2, sem SELECT por heartbeat e sem canal por mapa", () => {
  const pvp = idle.slice(
    idle.indexOf("Presença de combate é separada"),
    idle.indexOf("A vítima vê o Pokémon"),
  );
  assert.match(pvp, /pvp_heartbeat_v2/);
  assert.match(pvp, /p_client_build: CLIENT_BUILD/);
  assert.match(pvp, /pvp-combat:/);
  assert.doesNotMatch(pvp, /pvp-presence:/);
  assert.doesNotMatch(pvp, /\.gte\("updated_at"/);
  assert.doesNotMatch(pvp, /filter: `map_id=eq/);
  assert.match(pvp, /filter: `user_id=eq\.\$\{me\}`/);
  assert.match(pvp, /filter: `user_id=eq\.\$\{target\}`/);
});

test("presença visual usa presença_sync e fallback único", () => {
  const presence = idle.slice(
    idle.indexOf("Presença visual: uma única RPC"),
    idle.indexOf("const visibleMapPlayers"),
  );
  assert.match(presence, /rpc\("presence_sync"/);
  assert.match(presence, /p_client_build: CLIENT_BUILD/);
  assert.match(presence, /setInterval\(\(\) => void syncPresence\(\), 15_000\)/);
  assert.doesNotMatch(presence, /lastPresenceWriteAt/);
  assert.equal([...presence.matchAll(/Date\.now\(\) - 90_000/g)].length, 2, "TTL de 90s no servidor e no cliente");
  const upserts = [...presence.matchAll(/from\("players"\)\.upsert/g)];
  assert.equal(upserts.length, 1, "só o fallback legado pode fazer upsert");
});

test("presença usa sessões ativas como fallback sem revelar dados privados", () => {
  assert.match(presenceActiveFallback, /security definer/);
  assert.match(presenceActiveFallback, /set search_path = ''/);
  assert.match(presenceActiveFallback, /public\.active_sessions/);
  assert.match(presenceActiveFallback, /a\.last_seen_at > now\(\) - interval '2 minutes'/);
  assert.match(presenceActiveFallback, /p\.updated_at > now\(\) - interval '90 seconds'/);
  assert.match(presenceActiveFallback, /user_id::text \|\| ':active'/);
  assert.match(presenceActiveFallback, /a\.user_id <> v_uid/);
  assert.match(presenceActiveFallback, /split_part\(p\.id, ':', 1\) <> v_uid::text/);
  assert.match(presenceActiveFallback, /limit 50/);
  assert.match(presenceActiveFallback, /revoke all on function public\.presence_sync/);
  assert.match(presenceActiveFallback, /grant execute on function public\.presence_sync[\s\S]*to authenticated/);
  assert.doesNotMatch(presenceActiveFallback, /session_id/);
  assert.doesNotMatch(presenceActiveFallback, /disable row level security/i);
  assert.match(idle, /realUserIds/);
  assert.match(idle, /endsWith\(":active"\)/);
});

test("gate de versão não usa banco e evita loop de reload", () => {
  assert.match(gate, /fetch\("\/version\.json"/);
  assert.match(gate, /cache: "no-store"/);
  assert.match(gate, /AUTO_RELOAD_GUARD_KEY/);
  assert.match(gate, /sessionStorage/);
  assert.match(gate, /manualRequired/);
  assert.doesNotMatch(gate, /supabase/);
  assert.doesNotMatch(gate, /\.rpc\(/);
});

test("service worker força uma única migração para o bundle novo", () => {
  const sw = read("public/sw.js");
  assert.match(sw, /poke-emerald-shell-v3/);
  assert.match(sw, /MIGRATION_FLAG/);
  assert.match(sw, /caches\.has\(MIGRATION_FLAG\)/);
  assert.match(sw, /client\.navigate\(client\.url\)/);
});

test("HTML nunca fica em cache com chunks antigos", () => {
  const server = read("src/server.ts");
  assert.match(server, /withFreshHtmlHeaders/);
  assert.match(server, /Cache-Control", "no-store, max-age=0, must-revalidate/);
  assert.match(server, /CDN-Cache-Control", "no-store/);
  assert.match(server, /contentType\.includes\("text\/html"\)/);
});

test("presença não cai no fallback legado em sessão inválida", () => {
  const presence = idle.slice(
    idle.indexOf("Presença visual: uma única RPC"),
    idle.indexOf("const visibleMapPlayers"),
  );
  assert.match(presence, /reason === "unauthenticated" \|\| result\?\.reason === "forbidden"/);
  assert.match(presence, /blockedUntil = now \+ 60_000/);
});

test("domínio de preview redireciona para o domínio oficial", () => {
  assert.match(rootRoute, /officialUrlFor/);
  assert.match(rootRoute, /window\.location\.replace/);
  assert.match(clientBuild, /happy-local-buddy\.lovable\.app/);
  assert.match(clientBuild, /https:\/\/pokeemerald\.app/);
});
