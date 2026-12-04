// ============================================================
// SaveManager — persistência segura e econômica (Supabase Free)
// Fluxo: MEMORY → DIRTY → QUEUE → CHECKPOINT → BACKEND
//
// - Uma gravação por checkpoint (debounce 10s; imediata em hide/unload/Salvar).
// - Versionamento otimista: servidor só aceita expected_version == atual
//   (anti-rollback, anti duas-abas, anti replay de save antigo).
// - Idempotência: cada checkpoint tem actionId estável; replay não duplica.
// - Retry seguro com backoff + fila durável (sobrevive reload/offline).
// - Leader election entre abas: só 1 aba empurra (sem concorrência).
// - Nunca substitui estado válido por estado antigo/inválido.
// - Zero polling, zero realtime, zero heartbeat de rede.
// ============================================================
import { supabase } from "@/integrations/supabase/client";
import { flushMintQueue } from "@/lib/pokemonMint";

export type CheckpointStatus =
  | "idle"
  | "local-only"
  | "dirty"
  | "pushing"
  | "ok"
  | "conflict"
  | "offline"
  | "backend-missing"
  | "error";

const DEBOUNCE_MS = 10_000;
// Alterações contínuas não podem adiar o checkpoint indefinidamente.
const MAX_DIRTY_WAIT_MS = 120_000;
const RETRY_BASE_MS = 5000;
const RETRY_MAX_MS = 60000;
const LOCK_TTL_MS = 8000;
const LOCK_BEAT_MS = 2500;

const versionKey = (uid: string) => `rubym.save.version.${uid}`;
const lastGoodKey = (uid: string) => `rubym.checkpoint.lastgood.${uid}`;
const pendingKey = (uid: string) => `rubym.checkpoint.pending.${uid}`;
const recoveryKey = (uid: string) => `rubym.checkpoint.recovery.${uid}`;
const LOCK_KEY = "rubym.save.leader";

type PendingSlot = {
  expectedVersion: number;
  snapshot: unknown;
  actionId: string;
  hash: string;
  at: number;
  attempts: number;
};

type LastGood = { version: number; snapshot: unknown; hash: string; at: number };

// ---------- utils puras ----------
export function snapshotHash(snapshot: unknown): string {
  let json = "";
  try {
    json = JSON.stringify(snapshot) ?? "";
  } catch {
    return "unserializable";
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < json.length; i++) {
    const c = json.charCodeAt(i);
    h1 = ((h1 ^ c) * 0x01000193) >>> 0;
    h2 = (((h2 + c) * 0x85ebca6b) ^ (h2 >>> 13)) >>> 0;
  }
  return `${h1.toString(36)}.${h2.toString(36)}.${json.length.toString(36)}`;
}

/** Snapshot mínimo viável: objeto com `idle` objeto. Nunca adota nada fora disso. */
export function isValidSnapshot(data: unknown): data is { idle: Record<string, unknown> } {
  if (!data || typeof data !== "object" || Array.isArray(data)) return false;
  const idle = (data as Record<string, unknown>)["idle"];
  return !!idle && typeof idle === "object" && !Array.isArray(idle);
}

/** Marca o snapshot com o instante da escrita. Usado para nunca adotar um
 * save da nuvem mais antigo quando já existe progresso local mais recente. */
export function stampSnapshot(snapshot: unknown, now = Date.now()): unknown {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return snapshot;
  const s = snapshot as Record<string, unknown>;
  const existing = Number(s.savedAt);
  // Use o tempo maior: preserva a gravação anterior em vez de "envelhecer"
  // o save local quando uma função auxiliar não tinha carimbo.
  const value = Number.isFinite(existing) && existing > 0 ? Math.max(existing, now) : now;
  return { ...s, savedAt: value };
}

/** Tetos (espelham o trigger no banco — última palavra é do servidor). */
const CAPS = {
  trainerLevel: 1_000_000,
  pokemonLevel: 1_000_000,
  gold: 50_000_000,
  crystal: 1_000_000,
  esmeralda: 1_000_000,
  safira: 1_000_000,
  collection: 500,
  itemQty: 999_999,
} as const;

function clampNum(v: unknown, max: number, min = 0): number | null {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

/** Sanitiza snapshot antes de subir (defesa em profundidade; servidor revalida). */
export function sanitizeSnapshot(snapshot: unknown): unknown {
  if (!snapshot || typeof snapshot !== "object") return snapshot;
  const root = { ...(snapshot as Record<string, unknown>) };
  const idle = root["idle"];
  if (idle && typeof idle === "object") {
    const s = { ...(idle as Record<string, unknown>) };
    const caps: Array<[string, number]> = [
      ["trainerLevel", CAPS.trainerLevel],
      ["trainer_level", CAPS.trainerLevel],
      ["gold", CAPS.gold],
      ["crystal", CAPS.crystal],
      ["esmeralda", CAPS.esmeralda],
      ["safira", CAPS.safira],
    ];
    for (const [key, max] of caps) {
      if (s[key] === undefined) continue;
      const v = clampNum(s[key], max);
      if (v !== null) s[key] = v;
      else delete s[key];
    }
    const bank = s["bank"];
    if (bank && typeof bank === "object" && !Array.isArray(bank)) {
      const b = { ...(bank as Record<string, unknown>) };
      const bg = clampNum(b["gold"], CAPS.gold);
      if (bg !== null) b["gold"] = bg;
      const bc = clampNum(b["crystals"], CAPS.crystal);
      if (bc !== null) b["crystals"] = bc;
      s["bank"] = b;
    }
    const items = s["items"];
    if (items && typeof items === "object" && !Array.isArray(items)) {
      const out: Record<string, number> = {};
      for (const [k, v] of Object.entries(items as Record<string, unknown>)) {
        const n = clampNum(v, CAPS.itemQty);
        if (n !== null) out[k] = n;
      }
      s["items"] = out;
    }
    const col = s["collection"];
    if (Array.isArray(col) && col.length > CAPS.collection) s["collection"] = col.slice(0, CAPS.collection);
    root["idle"] = s;
  }
  for (const key of ["team", "restingBench"] as const) {
    const arr = root[key];
    if (!Array.isArray(arr)) continue;
    root[key] = arr.slice(0, 200).map((mon) => {
      if (!mon || typeof mon !== "object") return mon;
      const m = { ...(mon as Record<string, unknown>) };
      if (m["level"] !== undefined) {
        const lv = clampNum(m["level"], CAPS.pokemonLevel, 1);
        if (lv !== null) m["level"] = lv;
      }
      return m;
    });
  }
  return root;
}

// ---------- estado interno ----------
let memSnapshot: unknown = null;
// Anti-clobber (isolamento de contas): uid dono do snapshot em memória.
// Só hidratações legítimas (bootstrap/fetch, confirm de onboarding) podem
// reivindicá-lo via claimSnapshotOwner(). Push com sessão divergente é
// abortado — nunca sobrescreve B com memória de A.
let snapshotOwnerUid: string | null = null;
export function claimSnapshotOwner(uid: string | null) {
  if (uid !== snapshotOwnerUid) memSnapshot = null;
  snapshotOwnerUid = uid;
}
export function getSnapshotOwner(): string | null {
  return snapshotOwnerUid;
}
/** Solta o dono (ex.: wipe local na troca de conta). O próximo flush
 * exige nova reivindicação via claimSnapshotOwner(). */
export function clearSnapshotOwner() {
  snapshotOwnerUid = null;
  memSnapshot = null;
}
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
let maxDirtyTimer: ReturnType<typeof setTimeout> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let pushing = false;
let needsFlush = false;
let needsRebase = false;
let serverMutationBusy = false;
let authoritativeEpoch = 0;
let retryCount = 0;
let status: CheckpointStatus = "idle";
let lastError: string | null = null;
const listeners = new Set<(s: CheckpointStatus) => void>();
const tabId = `${Date.now().toString(36)}-${Math.floor(Math.random() * 1e9).toString(36)}`;
let isLeader = false;
let beatTimer: ReturnType<typeof setTimeout> | null = null;
let listenersBound = false;

function setStatus(s: CheckpointStatus, err: string | null = null) {
  status = s;
  if (err !== null) lastError = err;
  listeners.forEach((cb) => {
    try {
      cb(s);
    } catch {
      /* ignore */
    }
  });
}

export function onCheckpointStatus(cb: (s: CheckpointStatus) => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function getCheckpointStatus(): CheckpointStatus {
  return status;
}

/** Read-only guard for safe client reloads; never interrupt a save or purchase. */
export function isCheckpointBusy(): boolean {
  return pushing || serverMutationBusy;
}

export function getLastError(): string | null {
  return lastError;
}

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function loadVersion(uid: string): number {
  try {
    const v = Number(localStorage.getItem(versionKey(uid)));
    if (Number.isFinite(v) && v >= 0) return Math.floor(v);
  } catch {
    /* ignore */
  }
  const lg = readJson<LastGood>(lastGoodKey(uid));
  return lg && Number.isFinite(lg.version) ? Math.max(0, Math.floor(lg.version)) : 0;
}

function storeVersion(uid: string, v: number) {
  try {
    localStorage.setItem(versionKey(uid), String(Math.max(0, Math.floor(v))));
  } catch {
    /* ignore */
  }
}

function readLock(): { tab: string; beat: number } | null {
  try {
    const raw = localStorage.getItem(LOCK_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw) as { tab?: unknown; beat?: unknown };
    if (typeof o.tab !== "string" || typeof o.beat !== "number") return null;
    return { tab: o.tab, beat: o.beat };
  } catch {
    return null;
  }
}

/** Eleição de líder entre abas (só o líder empurra checkpoints). */
function ensureLeadership(): boolean {
  if (typeof window === "undefined") return false;
  const now = Date.now();
  const lock = readLock();
  if (!lock || lock.tab === tabId || now - lock.beat > LOCK_TTL_MS) {
    try {
      localStorage.setItem(LOCK_KEY, JSON.stringify({ tab: tabId, beat: now }));
    } catch {
      /* ignore */
    }
    if (!isLeader) {
      isLeader = true;
      startBeat();
      // Ao assumir a liderança, rebaseia: busca versão do servidor antes de empurrar.
      void rebaseOnLeadership();
    }
    return true;
  }
  if (isLeader) {
    isLeader = false;
    if (beatTimer) {
      clearInterval(beatTimer);
      beatTimer = null;
    }
  }
  return false;
}

function startBeat() {
  if (beatTimer) clearInterval(beatTimer);
  beatTimer = setInterval(() => {
    if (!isLeader) return;
    try {
      localStorage.setItem(LOCK_KEY, JSON.stringify({ tab: tabId, beat: Date.now() }));
    } catch {
      /* ignore */
    }
  }, LOCK_BEAT_MS);
}

async function currentUid(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    const id = data.session?.user?.id;
    return typeof id === "string" && id.length > 0 ? id : null;
  } catch {
    return null;
  }
}

function isBackendMissingError(e: unknown): boolean {
  const msg = e instanceof Error ? `${e.message} ${(e as { code?: unknown }).code ?? ""}` : String(e);
  return /PGRST202|not found|Could not find the function|404/i.test(msg);
}

/**
 * Normaliza a resposta do RPC checkpoint_save (a fundação do banco pode
 * usar outros nomes de campos). Desconhecido = rejeitado com segurança
 * (nunca assume sucesso).
 */
function normalizeCheckpointResponse(data: unknown): {
  ok: boolean;
  server_version?: number;
  reason?: string;
} {
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, reason: "bad_response" };
  }
  const r = data as Record<string, unknown>;
  const pickBool = (...keys: string[]): boolean | undefined => {
    for (const k of keys) if (typeof r[k] === "boolean") return r[k] as boolean;
    return undefined;
  };
  const pickNum = (...keys: string[]): number | undefined => {
    for (const k of keys) {
      const v = r[k];
      if (typeof v === "number" && Number.isFinite(v)) return v;
    }
    return undefined;
  };
  const pickStr = (...keys: string[]): string | undefined => {
    for (const k of keys) if (typeof r[k] === "string") return r[k] as string;
    return undefined;
  };
  const ok = pickBool("ok", "success", "applied");
  return {
    ok: ok === true,
    server_version: pickNum("server_version", "version", "new_version"),
    reason: pickStr("reason", "error", "message"),
  };
}

function isDuplicateReason(reason?: string): boolean {
  return !!reason && /duplicate|already_applied|idempotent/i.test(reason);
}

function isStaleReason(reason?: string): boolean {
  return !!reason && /stale|conflict|version_mismatch|outdated/i.test(reason);
}

function isRateReason(reason?: string): boolean {
  return !!reason && /rate_limited|rate|too_fast|suspicious/i.test(reason);
}

function isNetworkError(e: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  const msg = e instanceof Error ? e.message : String(e);
  return /Failed to fetch|NetworkError|Network request failed|timeout|AbortError|Load failed/i.test(msg);
}

function scheduleRetry(uid: string) {
  if (retryTimer) return;
  retryCount += 1;
  const wait = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * Math.pow(2, Math.min(3, retryCount - 1)));
  setStatus("offline");
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void flushInternal(uid);
  }, wait);
}

function bindGlobalListeners(getUid: () => Promise<string | null>) {
  if (listenersBound || typeof window === "undefined") return;
  listenersBound = true;
  const kick = async () => {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    const uid = await getUid();
    if (uid && memSnapshot) void flushInternal(uid, true);
  };
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void kick();
  });
  window.addEventListener("pagehide", () => {
    void kick();
  });
  window.addEventListener("beforeunload", () => {
    void kick();
  });
  window.addEventListener("online", async () => {
    retryCount = 0;
    const uid = await getUid();
    if (!uid) return;
    // Retoma fila durável que sobreviveu ao reload/offline.
    const pend = readJson<PendingSlot>(pendingKey(uid));
    if (pend) void flushInternal(uid);
    else if (memSnapshot) void flushInternal(uid);
  });
  window.addEventListener("storage", (e) => {
    if (e.key === LOCK_KEY) ensureLeadership();
  });
}

/** Marca snapshot como dirty (debounce de rede; fila durável é gravada na hora). */
export function markDirty(snapshot: unknown) {
  if (typeof window === "undefined" || !isValidSnapshot(snapshot)) return;
  memSnapshot = snapshot;
  bindGlobalListeners(currentUid);
  // Grava antes de retornar: uma captura seguida de F5 não espera getSession().
  // A autenticação e a propriedade são novamente verificadas no flush.
  const uid = snapshotOwnerUid;
  if (uid) {
    if (serverMutationBusy) {
      storeRecovery(uid, snapshot, loadVersion(uid), "local");
    } else {
      try {
        const expected = loadVersion(uid);
        const hash = snapshotHash(snapshot);
        localStorage.setItem(pendingKey(uid), JSON.stringify({
          expectedVersion: expected, snapshot,
          actionId: `${uid}:v${expected + 1}:${hash}`, hash, at: Date.now(), attempts: 0,
        } satisfies PendingSlot));
      } catch { /* memória e save local permanecem disponíveis */ }
    }
  }
  setStatus("dirty");
  if (!maxDirtyTimer) {
    maxDirtyTimer = setTimeout(() => {
      maxDirtyTimer = null;
      void currentUid().then((uid) => {
        if (uid) void flushInternal(uid);
      });
    }, MAX_DIRTY_WAIT_MS);
  }
  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    void currentUid().then((uid) => {
      if (uid) void flushInternal(uid);
    });
  }, DEBOUNCE_MS);
}

/** Força tentativa imediata (botão Salvar, level-up, hide/unload). */
export async function flushNow(snapshot?: unknown): Promise<boolean> {
  if (serverMutationBusy) return false;
  if (snapshot !== undefined && isValidSnapshot(snapshot)) memSnapshot = snapshot;
  const uid = await currentUid();
  if (serverMutationBusy) return false;
  if (!uid || !memSnapshot) return true; // local-only: nada a fazer
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  return flushInternal(uid, true);
}

/** Serialize a server-side inventory/currency mutation with local checkpoints.
 * Never advance the local version or show success unless the RPC commits. */
export async function runCheckpointMutation(
  snapshot: unknown,
  mutate: (expectedVersion: number) => Promise<{ ok: boolean; server_version?: number; reason?: string; value?: number }>,
  patchSnapshot: (current: unknown, value: number, checkpoint: unknown) => unknown,
): Promise<{ ok: boolean; reason?: string; value?: number }> {
  const uid = await currentUid();
  if (!uid || snapshotOwnerUid !== uid || !isValidSnapshot(snapshot) || serverMutationBusy) {
    return { ok: false, reason: "save_unavailable" };
  }
  if (needsRebase) {
    // Travado por um checkpoint stale (versão local atrás da oficial).
    // Tenta alinhar a versão SEM sobrescrever nada; se o oficial for mais
    // novo que o local, rebaseForPush recusa e devolvemos conflito explícito
    // (em vez do genérico "save_unavailable", que não diz o que fazer).
    if (!(await rebaseForPush(readSnapshotSavedAt(snapshot)))) {
      return { ok: false, reason: "save_conflict" };
    }
  }
  serverMutationBusy = true;
  let rpcStarted = false;
  try {
    memSnapshot = sanitizeSnapshot(snapshot);
    if (!(await flushInternal(uid, true, true))) {
      // flush tentou (e pode ter tentado sozinho) destravar o rebase; se ainda
      // está travado é conflito de versão, não falha genérica de save.
      return { ok: false, reason: needsRebase ? "save_conflict" : "save_failed" };
    }
    const expected = loadVersion(uid);
    if (needsRebase) return { ok: false, reason: "save_conflict" };
    const checkpoint = readJson<LastGood>(lastGoodKey(uid));
    const checkpointSnapshot = checkpoint?.snapshot;
    if (checkpoint?.version !== expected || !isValidSnapshot(checkpointSnapshot)) {
      return { ok: false, reason: "checkpoint_unavailable" };
    }
    rpcStarted = true;
    const result = await mutate(expected);
    if (!result.ok) {
      if (result.reason === "stale") {
        needsRebase = true;
        setStatus("conflict", "save alterado em outro lugar; recarregue antes de tentar novamente");
      }
      return { ok: false, reason: result.reason ?? "mutation_failed" };
    }
    if (result.server_version !== expected + 1 || typeof result.value !== "number" || !Number.isFinite(result.value)) {
      needsRebase = true;
      setStatus("conflict", "resposta inesperada do servidor; recarregue antes de tentar novamente");
      return { ok: false, reason: "confirmation_unknown" };
    }
    const committed = sanitizeSnapshot(patchSnapshot(checkpointSnapshot, result.value, checkpointSnapshot));
    const patched = sanitizeSnapshot(patchSnapshot(memSnapshot, result.value, checkpointSnapshot));
    if (!isValidSnapshot(committed) || !isValidSnapshot(patched)) throw new Error("invalid_mutation_snapshot");
    memSnapshot = patched;
    storeVersion(uid, result.server_version);
    const hash = snapshotHash(patched);
    try {
      localStorage.setItem(lastGoodKey(uid), JSON.stringify({
        version: result.server_version, snapshot: committed, hash: snapshotHash(committed), at: Date.now(),
      } satisfies LastGood));
      localStorage.setItem(pendingKey(uid), JSON.stringify({
        expectedVersion: result.server_version, snapshot: patched,
        actionId: `${uid}:v${result.server_version + 1}:${hash}`, hash, at: Date.now(), attempts: 0,
      } satisfies PendingSlot));
    } catch { /* keep memory copy; database mutation already committed */ }
    setStatus("dirty");
    return { ok: true, value: result.value };
  } catch (e) {
    if (rpcStarted) {
      needsRebase = true;
      setStatus("conflict", "Não foi possível confirmar a transação. Recarregue para consultar o estado oficial.");
      return { ok: false, reason: "confirmation_unknown" };
    }
    return { ok: false, reason: e instanceof Error ? e.message : "mutation_failed" };
  } finally {
    serverMutationBusy = false;
  }
}

/**
 * Alinha a base local com a versão oficial DEVOLVIDA por um RPC que já
 * commitou no servidor (ex.: resgate de voucher). Só adota o número de
 * versão e solta o bloqueio de rebase — NUNCA toca no conteúdo do save.
 * Usa quando o caminho direto do resgate bypassa o guarda do
 * runCheckpointMutation (uid/dono/busy), que recusava com save_unavailable.
 */
export function alignServerCheckpoint(uid: string, serverVersion: number) {
  if (!uid || typeof serverVersion !== "number" || !Number.isFinite(serverVersion) || serverVersion < 0) return;
  const v = Math.floor(serverVersion);
  needsRebase = false;
  storeVersion(uid, v);
  try {
    const lg = readJson<LastGood>(lastGoodKey(uid));
    if (lg && isValidSnapshot(lg.snapshot)) {
      localStorage.setItem(lastGoodKey(uid), JSON.stringify({ ...lg, version: v, at: Date.now() } satisfies LastGood));
    }
  } catch {
    /* ignore */
  }
  setStatus("dirty");
}

async function rebaseOnLeadership() {
  const uid = await currentUid();
  if (!uid) return;
  try {
    const { data, error } = await supabase
      .from("game_saves")
      .select("save_version")
      .eq("user_id", uid)
      .maybeSingle();
    if (error) return; // backend ausente/tabela ausente: mantém local
    const sv = (data as { save_version?: unknown } | null)?.save_version;
    if (typeof sv === "number" && sv > loadVersion(uid)) {
      // Servidor à frente e esta aba tem base antiga: TRAVA pushes até
      // recarregar (nunca sobrescreve o oficial com estado defasado).
      // O estado local fica guardado como recuperação.
      needsRebase = true;
      try {
        if (memSnapshot && isValidSnapshot(memSnapshot)) {
          storeRecovery(uid, memSnapshot, loadVersion(uid), "local");
        }
      } catch {
        /* ignore */
      }
      setStatus("conflict", "outra aba atualizou o save — recarregue para sincronizar");
    }
  } catch {
    /* offline/backend ausente: mantém local */
  }
}

/** true = save do servidor à frente da base local (push bloqueado). */
export function isRebaseBlocked(): boolean {
  return needsRebase;
}

/**
 * Destrava o push quando o servidor está à frente: adota o número de versão
 * oficial só quando o save do servidor NÃO é mais novo no tempo que o local
 * (versão + relógio juntos — relógio sozinho nunca decide). Se o servidor
 * for mais novo, não sobrescreve e devolve false.
 * `localSavedAt` opcional: savedAt do snapshot que está sendo gravado AGORA
 * (conta como progresso local mais recente na comparação).
 */
export async function rebaseForPush(localSavedAt?: number | null): Promise<boolean> {
  const uid = await currentUid();
  if (!uid) return false;
  try {
    const { data, error } = await supabase
      .from("game_saves")
      .select("data,save_version")
      .eq("user_id", uid)
      .maybeSingle();
    if (error) return false;
    const row = data as { data?: unknown; save_version?: unknown } | null;
    if (!row) return false;
    const sv =
      typeof row.save_version === "number" && Number.isFinite(row.save_version)
        ? Math.floor(row.save_version)
        : null;
    if (sv === null) return false;
    const serverSavedAt = readSnapshotSavedAt(row.data);
    // Land receipts are a server-issued concurrency fence. A newer local
    // wall-clock is never permission to overwrite inventory from before one.
    const officialLandFence = (row.data as { idle?: { landCheckpoint?: unknown } } | null)?.idle?.landCheckpoint;
    const localLandFence = (memSnapshot as { idle?: { landCheckpoint?: unknown } } | null)?.idle?.landCheckpoint;
    if (typeof officialLandFence === "string" && officialLandFence !== localLandFence) return false;
    const memSavedAt = readSnapshotSavedAt(memSnapshot);
    const local = localProgressMeta(uid);
    let newestLocal = memSavedAt;
    for (const t of [local.newestSavedAt, localSavedAt ?? null]) {
      if (t !== null && (newestLocal === null || t > newestLocal)) newestLocal = t;
    }
    // Só alinha a versão quando dá para PROVAR que o save oficial não é mais
    // novo que o local. Sem os dois relógios não há como decidir: mantém o
    // bloqueio (nunca sobrescreve nem arrisca perder progresso) e o chamador
    // informa "recarregue para sincronizar".
    if (serverSavedAt === null || newestLocal === null) return false;
    if (serverSavedAt > newestLocal) {
      return false; // oficial mais novo: preserva, não empurra por cima.
    }
    storeVersion(uid, sv);
    // Relabela o checkpoint local com a versão adotada: sem isto o próximo
    // runCheckpointMutation cairia em checkpoint_unavailable na hora seguinte.
    try {
      const lg = readJson<LastGood>(lastGoodKey(uid));
      if (lg && isValidSnapshot(lg.snapshot)) {
        localStorage.setItem(lastGoodKey(uid), JSON.stringify({ ...lg, version: sv } satisfies LastGood));
      }
    } catch { /* memória/localStorage indisponível: flush regrava o lastGood */ }
    needsRebase = false;
    setStatus("ok");
    return true;
  } catch {
    return false;
  }
}

async function flushInternal(uid: string, immediate = false, fromMutation = false): Promise<boolean> {
  if (serverMutationBusy && !fromMutation) return false;
  bindGlobalListeners(currentUid);
  if (uid !== snapshotOwnerUid) {
    // Sessão trocou sem nova hidratação: ABORTA. Conteúdo da memória
    // pertence a outra conta — empurrar seria sobrescrever B com dados de A.
    setStatus("conflict", "conta trocada — aguardando nova hidratação");
    return false;
  }
  if (needsRebase) {
    // Base defasada + servidor à frente. Tenta rebase SEGURO: alinha o
    // número de versão só quando o save oficial NÃO é mais novo que o local
    // (rebaseForPush recusa e mantém o bloqueio caso contrário). Sem este
    // passo o cliente ficava travado para sempre em "save_unavailable" —
    // e o autosave também nunca mais subia.
    if (await rebaseForPush()) {
      // Destravado: segue o fluxo normal do checkpoint.
    } else {
      setStatus("conflict", "save oficial mais novo — recarregue para sincronizar");
      return false;
    }
  }
  if (!memSnapshot) {
    // Sem snapshot em memória: tenta a fila durável (reload/offline anterior),
    // verificando integridade (hash) antes de usar.
    const pend = readJson<PendingSlot>(pendingKey(uid));
    if (!pend || !isValidSnapshot(pend.snapshot) || pend.hash !== snapshotHash(pend.snapshot)) {
      if (pend) {
        try {
          localStorage.removeItem(pendingKey(uid));
        } catch {
          /* ignore */
        }
      }
      return true;
    }
    memSnapshot = pend.snapshot;
  }
  if (pushing) {
    needsFlush = true;
    return false;
  }
  if (!ensureLeadership()) {
    // Outra aba é líder: não empurra (sem concorrência).
    // A fila durável já foi gravada em markDirty — o líder usa a própria
    // base ao assumir; nada se perde.
    setStatus("dirty", "outra aba está responsável pelo salvamento");
    return false;
  }
  pushing = true;
  setStatus("pushing");
  try {
    // Registra criações novas antes do checkpoint (best-effort; nunca bloqueia).
    try {
      await flushMintQueue(memSnapshot);
    } catch {
      /* ignore */
    }
    const snap = sanitizeSnapshot(memSnapshot);
    const expected = loadVersion(uid);
    const hash = snapshotHash(snap);
    const actionId = `${uid}:v${expected + 1}:${hash}`;
    try {
      localStorage.setItem(
        pendingKey(uid),
        JSON.stringify({ expectedVersion: expected, snapshot: snap, actionId, hash, at: Date.now(), attempts: 0 } satisfies PendingSlot),
      );
    } catch {
      /* ignore */
    }
    let res: { ok: boolean; server_version?: number; reason?: string };
    const startedEpoch = authoritativeEpoch;
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data, error } = await (supabase as any).rpc("checkpoint_save", {
        p_expected_version: expected,
        p_data: snap,
        p_action_id: actionId,
      });
      if (error) throw error;
      res = normalizeCheckpointResponse(data);
    } catch (e) {
      if (isBackendMissingError(e)) {
        setStatus("backend-missing", "checkpoint_save ausente — rode a migration no Supabase");
        return false;
      }
      throw e;
    }
    // Uma conclusão autoritativa da jornada pode ter substituído a base
    // enquanto este request estava em voo. A resposta velha não manda nela.
    if (startedEpoch !== authoritativeEpoch) return false;
    if (res.ok) {
      const sv = typeof res.server_version === "number" ? res.server_version : expected + 1;
      storeVersion(uid, sv);
      try {
        localStorage.setItem(lastGoodKey(uid), JSON.stringify({ version: sv, snapshot: snap, hash, at: Date.now() } satisfies LastGood));
        const pending = readJson<PendingSlot>(pendingKey(uid));
        // Outro estado pode ter sido enfileirado enquanto a rede respondia.
        if (pending?.hash === hash) localStorage.removeItem(pendingKey(uid));
      } catch {
        /* ignore */
      }
      retryCount = 0;
      setStatus("ok");
      lastError = null;
      return true;
    }
    if (res.reason === "duplicate" || (!res.ok && isDuplicateReason(res.reason))) {
      // Replay seguro: já aplicado antes. Adota versão do servidor.
      if (typeof res.server_version === "number") storeVersion(uid, Math.max(expected, res.server_version));
      try {
        const pending = readJson<PendingSlot>(pendingKey(uid));
        if (pending?.hash === hash) localStorage.removeItem(pendingKey(uid));
      } catch {
        /* ignore */
      }
      retryCount = 0;
      setStatus("ok");
      return true;
    }
    if (res.reason === "stale" || res.reason === "rate_limited" || res.reason === "rejected" || (!res.ok && (isStaleReason(res.reason) || isRateReason(res.reason)))) {
      // Não trocar a base de um estado em uso; manter as duas cópias para
      // reconciliação explícita no próximo login, sem sobrescrever progresso.
      needsRebase = true;
      if (isValidSnapshot(memSnapshot)) storeRecovery(uid, memSnapshot, expected, "local");
      setStatus("conflict", `checkpoint rejeitado (${res.reason}) — estado oficial preservado`);
      return false;
    }
    setStatus("error", `checkpoint rejeitado (${res.reason ?? "unknown"})`);
    return false;
  } catch (e) {
    if (e && typeof e === "object" && "message" in e && String(e.message).includes("land_checkpoint_conflict")) {
      needsRebase = true;
      if (isValidSnapshot(memSnapshot)) storeRecovery(uid, memSnapshot, loadVersion(uid), "local");
      setStatus("conflict", "uma transação da Land atualizou o save — recarregue para sincronizar");
      return false;
    }
    if (isNetworkError(e)) {
      scheduleRetry(uid);
      return false;
    }
    setStatus("error", e instanceof Error ? e.message : String(e));
    return false;
  } finally {
    pushing = false;
    if (needsFlush) {
      needsFlush = false;
      if (memSnapshot) void flushInternal(uid);
    }
  }
}

/** savedAt raiz do snapshot: número finito ou null (ausente/inválido).
 * Nunca é usado sozinho para autorizar sobrescrita — apenas junto da
 * versão e da integridade (clock local não confiável não decide sozinho). */
function readSnapshotSavedAt(snapshot: unknown): number | null {
  if (!snapshot || typeof snapshot !== "object") return null;
  const v = (snapshot as { savedAt?: unknown }).savedAt;
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

type LocalProgressMeta = { hasProgress: boolean; newestSavedAt: number | null };

/** Metadados do progresso LOCAL para decidir adoção do servidor:
 * - há progresso local? (lastGood/pending válidos OU saves de gameplay
 *   com conteúdo real — rubym.idle.v1 / rubym.save.v2);
 * - qual o savedAt mais novo conhecido (lastGood/pending, se válido).
 * Saves sem timestamp contribuem apenas com "tem progresso" — a ausência
 * de relógio nunca autoriza sobrescrever o local (só bloqueia adoção). */
function localProgressMeta(uid: string): LocalProgressMeta {
  let newest: number | null = null;
  let hasSnapshot = false;
  const consider = (snap: unknown) => {
    const t = readSnapshotSavedAt(snap);
    if (t !== null && (newest === null || t > newest)) newest = t;
  };
  const lg = readJson<LastGood>(lastGoodKey(uid));
  if (lg && isValidSnapshot(lg.snapshot)) {
    hasSnapshot = true;
    consider(lg.snapshot);
  }
  const pend = readJson<PendingSlot>(pendingKey(uid));
  if (pend && isValidSnapshot(pend.snapshot) && pend.hash === snapshotHash(pend.snapshot)) {
    hasSnapshot = true;
    consider(pend.snapshot);
  }
  if (hasSnapshot) return { hasProgress: true, newestSavedAt: newest };
  // Sem checkpoints do saveManager: considera saves de gameplay apenas se
  // tiverem conteúdo real (o default recém-salvo por autosave não conta).
  return { hasProgress: hasGameplayProgress(), newestSavedAt: null };
}

/** Progresso de gameplay em localStorage sem passar pelo saveManager. */
function hasGameplayProgress(): boolean {
  try {
    const raw = localStorage.getItem("rubym.idle.v1");
    if (raw) {
      const o = JSON.parse(raw) as {
        trainerLevel?: unknown;
        trainerXp?: unknown;
        bank?: { gold?: unknown };
        collection?: unknown[];
      } | null;
      if (
        o &&
        ((typeof o.trainerLevel === "number" && o.trainerLevel > 1) ||
          (typeof o.trainerXp === "number" && o.trainerXp > 0) ||
          (typeof o.bank?.gold === "number" && o.bank.gold > 0) ||
          (Array.isArray(o.collection) && o.collection.length > 0))
      ) {
        return true;
      }
    }
  } catch {
    /* ignore */
  }
  try {
    const raw = localStorage.getItem("rubym.save.v2");
    if (raw) {
      const o = JSON.parse(raw) as { party?: unknown[] } | null;
      if (o && Array.isArray(o.party) && o.party.length > 0) return true;
    }
  } catch {
    /* ignore */
  }
  return false;
}

/** Guarda cópia recuperável do save divergente (nunca é aplicada sozinha). */
function storeRecovery(
  uid: string,
  snapshot: unknown,
  version: number | null,
  origin: "server" | "local-pending" | "local",
) {
  try {
    localStorage.setItem(
      recoveryKey(uid),
      JSON.stringify({ version, snapshot, at: Date.now(), origin }),
    );
  } catch {
    /* ignore */
  }
}

/** Adoção confirmada: grava versão/lastGood e neutraliza bases locais
 * de chains antigas (sem apagar: pendente obsoleto vai para recuperação). */
function commitAdopt(uid: string, data: unknown, sv: number): unknown {
  storeVersion(uid, sv);
  // Base local sincronizada com o servidor → destrava os pushes. Sem isto a
  // aba ficaria bloqueada até um reload, mesmo já com a versão adotada.
  needsRebase = false;
  try {
    localStorage.setItem(
      lastGoodKey(uid),
      JSON.stringify({
        version: sv,
        snapshot: data,
        hash: snapshotHash(data),
        at: Date.now(),
      } satisfies LastGood),
    );
  } catch {
    /* ignore */
  }
  // Snapshot em memória de base antiga: servidor confirmado à frente →
  // solta a memória para o próximo flush não empurrar estado defasado.
  if (memSnapshot && isValidSnapshot(memSnapshot)) {
    const memSavedAt = readSnapshotSavedAt(memSnapshot);
    const srvSavedAt = readSnapshotSavedAt(data);
    if (
      memSavedAt !== null &&
      srvSavedAt !== null &&
      srvSavedAt >= memSavedAt &&
      snapshotHash(memSnapshot) !== snapshotHash(data)
    ) {
      memSnapshot = null;
    }
  }
  // Fila durável de base anterior à versão adotada: preserva a cópia em
  // recuperação e retira do slot de push (impede sobrescrita do servidor
  // com estado defasado sem perder a cópia local).
  try {
    const pend = readJson<PendingSlot>(pendingKey(uid));
    if (pend && isValidSnapshot(pend.snapshot) && pend.expectedVersion < sv) {
      storeRecovery(uid, pend.snapshot, pend.expectedVersion, "local-pending");
      localStorage.removeItem(pendingKey(uid));
    }
  } catch {
    /* ignore */
  }
  return data;
}

/** Adoção de um checkpoint confirmado por RPC (jornada, evento etc.):
 * preserva a base anterior em recuperação e neutraliza pushes antigos. */
export async function adoptAuthoritativeCheckpoint(
  uid: string, snapshot: unknown, serverVersion: number, origin = "before-authoritative",
) {
  if ((await currentUid()) !== uid || !isValidSnapshot(snapshot)
    || !Number.isSafeInteger(serverVersion) || serverVersion < 1) throw new Error("invalid_authoritative_checkpoint");
  if (memSnapshot && isValidSnapshot(memSnapshot)) storeRecovery(uid, memSnapshot, loadVersion(uid), origin);
  authoritativeEpoch++;
  if (debounceTimer) clearTimeout(debounceTimer);
  if (maxDirtyTimer) clearTimeout(maxDirtyTimer);
  if (retryTimer) clearTimeout(retryTimer);
  debounceTimer = null; maxDirtyTimer = null; retryTimer = null;
  needsFlush = false;
  const pending = readJson<PendingSlot>(pendingKey(uid));
  if (pending?.snapshot) {
    storeRecovery(uid, pending.snapshot, pending.expectedVersion, origin + "-pending");
    try { localStorage.removeItem(pendingKey(uid)); } catch { /* storage unavailable */ }
  }
  memSnapshot = null;
  claimSnapshotOwner(uid);
  commitAdopt(uid, snapshot, serverVersion);
  memSnapshot = snapshot;
  setStatus("ok");
}
export async function adoptJourneyCheckpoint(uid: string, snapshot: unknown, serverVersion: number) {
  return adoptAuthoritativeCheckpoint(uid, snapshot, serverVersion, "before-journey");
}

/**
 * Busca o snapshot oficial e adota SOMENTE quando é seguro:
 * - integridade válida (isValidSnapshot) e conta igual (uid do select);
 * - sem progresso local → servidor é a única cópia (adota);
 * - com progresso local → exige versão + savedAt confirmando que o
 *   servidor não é mais antigo; relógio ausente/inválido, versão ausente
 *   ou conflito NÃO autorizam sobrescrita.
 * Em qualquer conflito: preserva as duas versões (cópia do divergente vai
 * para rubym.checkpoint.recovery.${uid}) e retorna null (local prevalece).
 */
export async function adoptServerIfNewer(uid: string): Promise<unknown | null> {
  try {
    const { data, error } = await supabase
      .from("game_saves")
      .select("data,save_version")
      .eq("user_id", uid)
      .maybeSingle();
    if (error) return null;
    const row = data as { data?: unknown; save_version?: unknown } | null;
    if (!row || !isValidSnapshot(row.data)) return null;
    const svNum =
      typeof row.save_version === "number" && Number.isFinite(row.save_version)
        ? Math.floor(row.save_version)
        : null;
    const serverSavedAt = readSnapshotSavedAt(row.data);
    const localVersion = loadVersion(uid);
    const local = localProgressMeta(uid);

    // A) Sem progresso local conhecido: nada a perder, servidor adota.
    if (!local.hasProgress) return commitAdopt(uid, row.data, svNum ?? 0);

    // B) Versão do servidor ausente/inválida: não autoriza sobrescrita.
    if (svNum === null) {
      storeRecovery(uid, row.data, null, "server");
      return null;
    }
    // C) Servidor com versão menor: cadeia local vencedora; guarda cópia.
    if (svNum < localVersion) {
      storeRecovery(uid, row.data, svNum, "server");
      return null;
    }
    // Land transactions have a server-issued fence independent of device
    // clocks. On reload, adopt that confirmed chain even if an offline device
    // saved a later local timestamp; retain its full snapshot for recovery.
    const officialFence = (row.data as { idle?: { landCheckpoint?: unknown } }).idle?.landCheckpoint;
    const pending = readJson<PendingSlot>(pendingKey(uid));
    const lastGood = readJson<LastGood>(lastGoodKey(uid));
    const localSnapshot = memSnapshot && isValidSnapshot(memSnapshot) ? memSnapshot
      : pending?.snapshot && isValidSnapshot(pending.snapshot) ? pending.snapshot : lastGood?.snapshot;
    const localFence = (localSnapshot as { idle?: { landCheckpoint?: unknown } } | null)?.idle?.landCheckpoint;
    if (typeof officialFence === "string" && localSnapshot && officialFence !== localFence) {
      if (isValidSnapshot(localSnapshot)) storeRecovery(uid, localSnapshot, localVersion, "local");
      await adoptAuthoritativeCheckpoint(uid, row.data, svNum, "local");
      return row.data;
    }
    // D) Mesma versão = mesma cadeia; salvo conflito de relógio local.
    if (svNum === localVersion) {
      if (
        serverSavedAt !== null &&
        local.newestSavedAt !== null &&
        serverSavedAt < local.newestSavedAt
      ) {
        storeRecovery(uid, row.data, svNum, "server");
        return null;
      }
      return commitAdopt(uid, row.data, svNum);
    }
    // E) Servidor à frente (svNum > localVersion): só adota com evidência
    //    de que o save do servidor não é mais antigo que o local.
    if (
      local.newestSavedAt !== null &&
      serverSavedAt !== null &&
      serverSavedAt >= local.newestSavedAt
    ) {
      return commitAdopt(uid, row.data, svNum);
    }
    // F) Impossível determinar com segurança: preserva as duas versões.
    storeRecovery(uid, row.data, svNum, "server");
    return null;
  } catch {
    return null;
  }
}

/** Fetch oficial para hydrate de boot (valida antes de devolver). */
export async function fetchServer(uid: string): Promise<{ snapshot: unknown; version: number } | null> {
  const adopted = await adoptServerIfNewer(uid);
  if (!adopted) return null;
  return { snapshot: adopted, version: loadVersion(uid) };
}

/** Último checkpoint válido local (recuperação sem rede). */
export function loadLastGood(uid: string): { snapshot: unknown; version: number } | null {
  const lg = readJson<LastGood>(lastGoodKey(uid));
  if (!lg || !isValidSnapshot(lg.snapshot)) return null;
  return { snapshot: lg.snapshot, version: lg.version };
}

/** Cópia de recuperação guardada em conflito (nunca aplicada sozinha). */
export function loadRecovery(uid: string): unknown | null {
  try {
    const raw = localStorage.getItem(recoveryKey(uid));
    if (!raw) return null;
    const o = JSON.parse(raw) as { snapshot?: unknown };
    return o?.snapshot ?? null;
  } catch {
    return null;
  }
}

export async function deleteServerSave(): Promise<void> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { error } = await (supabase as any).rpc("delete_own_save");
  if (error) throw new Error(isBackendMissingError(error) ? "backend sem migração aplicada" : error.message);
}
