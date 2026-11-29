// ============================================================
// netGuard — proteção contra tempestade de retries
//
// Regras:
// - 522/521/520/525/503/504/502/408/425/429 e falhas de rede são
//   transitórias e usam backoff exponencial com jitter.
// - 401/403 tentam renovar a sessão uma vez; não entram em loop curto.
// - 404/PGRST202 (RPC ausente) e PGRST204/42703 (schema) são permanentes:
//   o chamador deve desabilitar a operação, não repetir.
// - Um circuit breaker por endpoint impede que todos os clientes
//   martelem o servidor quando ele está fora.
//
// Nenhuma função aqui escreve no banco. Só decide se/quando tentar.
// ============================================================

export type NetErrorKind = "transient" | "rate" | "auth" | "permanent" | "unknown";

export type NetErrorInfo = {
  kind: NetErrorKind;
  status?: number;
  code?: string;
  message: string;
  /** true quando vale a pena tentar mais tarde */
  retryable: boolean;
};

function toRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

function readStatus(err: Record<string, unknown>): number | undefined {
  for (const key of ["status", "statusCode", "httpStatus"]) {
    const value = Number(err[key]);
    if (Number.isSafeInteger(value) && value >= 100 && value <= 599) return value;
  }
  // Supabase functions sometimes wrap the HTTP error in `error`/`cause`.
  for (const key of ["error", "cause", "context"]) {
    const nested = toRecord(err[key]);
    const value = Number(nested.status ?? nested.statusCode);
    if (Number.isSafeInteger(value) && value >= 100 && value <= 599) return value;
  }
  return undefined;
}

function readMessage(err: unknown): string {
  if (typeof err === "string") return err;
  if (err instanceof Error) return `${err.name}: ${err.message}`;
  const rec = toRecord(err);
  if (typeof rec.message === "string") return rec.message;
  try {
    return JSON.stringify(err);
  } catch {
    return String(err);
  }
}

function readCode(err: Record<string, unknown>): string | undefined {
  for (const key of ["code", "errorCode", "statusText"]) {
    if (typeof err[key] === "string") return err[key] as string;
  }
  return undefined;
}

const TRANSIENT_STATUS = new Set([408, 425, 429, 500, 502, 503, 504, 520, 521, 522, 523, 524, 525]);
const PERMANENT_CODES = /^(PGRST202|PGRST204|42703|42P01|23505|23503|23514)$/i;
const PERMANENT_MESSAGE =
  /could not find the function|function .* does not exist|column .* does not exist|relation .* does not exist|duplicate key value|violates .* constraint/i;
const NETWORK_MESSAGE =
  /failed to fetch|networkerror|network request failed|load failed|connection (closed|reset|refused)|timeout|timed out|abort/i;

export function classifyError(error: unknown): NetErrorInfo {
  const rec = toRecord(error);
  const status = readStatus(rec);
  const code = readCode(rec);
  const message = readMessage(error);

  if (status === 401 || status === 403) {
    return { kind: "auth", status, code, message, retryable: true };
  }
  if (status === 429) {
    return { kind: "rate", status, code, message, retryable: true };
  }
  if (status !== undefined && TRANSIENT_STATUS.has(status)) {
    return { kind: "transient", status, code, message, retryable: true };
  }
  if (status !== undefined && status >= 500) {
    return { kind: "transient", status, code, message, retryable: true };
  }
  if (code && PERMANENT_CODES.test(code)) {
    return { kind: "permanent", status, code, message, retryable: false };
  }
  if (PERMANENT_MESSAGE.test(message)) {
    return { kind: "permanent", status, code, message, retryable: false };
  }
  if (NETWORK_MESSAGE.test(message)) {
    return { kind: "transient", status, code, message, retryable: true };
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { kind: "transient", status, code, message, retryable: true };
  }
  return { kind: "unknown", status, code, message, retryable: false };
}

export const BACKOFF_BASE_MS = 1_000;
export const BACKOFF_CAP_MS = 60_000;

/**
 * Backoff exponencial com "equal jitter":
 * metade do valor cresce deterministicamente, a outra metade é aleatória.
 * Evita o efeito manada sem deixar o primeiro retry em ~0 ms.
 */
export function backoffDelayMs(
  attempt: number,
  base = BACKOFF_BASE_MS,
  cap = BACKOFF_CAP_MS,
): number {
  const safeAttempt = Math.max(1, Math.floor(Number.isFinite(attempt) ? attempt : 1));
  const exponent = Math.min(10, safeAttempt - 1);
  const ceiling = Math.min(cap, base * 2 ** exponent);
  const half = ceiling / 2;
  return Math.round(half + Math.random() * half);
}

export type CircuitState = "closed" | "open" | "half-open";

export type CircuitBreakerOptions = {
  threshold?: number;
  openMs?: number;
  maxOpenMs?: number;
  now?: () => number;
  random?: () => number;
};

/**
 * Circuit breaker de um endpoint. Enquanto aberto, o chamador não faz rede.
 * Depois do cooldown, permite uma tentativa (half-open); se falhar, reabre
 * com backoff maior; se acertar, fecha.
 */
export class CircuitBreaker {
  private failures = 0;
  private openedUntil = 0;
  private openedCount = 0;
  private readonly threshold: number;
  private readonly openMs: number;
  private readonly maxOpenMs: number;
  private readonly now: () => number;
  private readonly random: () => number;

  constructor(options: CircuitBreakerOptions = {}) {
    this.threshold = Math.max(1, options.threshold ?? 5);
    this.openMs = Math.max(1_000, options.openMs ?? 30_000);
    this.maxOpenMs = Math.max(this.openMs, options.maxOpenMs ?? 120_000);
    this.now = options.now ?? Date.now;
    this.random = options.random ?? Math.random;
  }

  state(now = this.now()): CircuitState {
    if (this.openedUntil === 0) return "closed";
    return now < this.openedUntil ? "open" : "half-open";
  }

  canAttempt(now = this.now()): boolean {
    return this.state(now) !== "open";
  }

  remainingMs(now = this.now()): number {
    return Math.max(0, this.openedUntil - now);
  }

  onSuccess(): void {
    this.failures = 0;
    this.openedUntil = 0;
    this.openedCount = 0;
  }

  /** Retorna o timestamp em que uma nova tentativa é permitida. */
  onFailure(now = this.now()): number {
    this.failures += 1;
    if (this.failures < this.threshold) return now;
    this.openedCount += 1;
    const base = Math.min(this.maxOpenMs, this.openMs * 2 ** Math.min(4, this.openedCount - 1));
    const jittered = base / 2 + this.random() * (base / 2);
    this.openedUntil = now + Math.round(jittered);
    return this.openedUntil;
  }

  get failureCount(): number {
    return this.failures;
  }
}

const inFlight = new Map<string, Promise<unknown>>();

/**
 * Deduplica chamadas concorrentes da mesma operação. Uma segunda chamada
 * enquanto a primeira está em voo recebe a mesma Promise, sem nova rede.
 */
export function dedupe<T>(key: string, task: () => Promise<T>): Promise<T> {
  const existing = inFlight.get(key);
  if (existing) return existing as Promise<T>;
  const promise = task().finally(() => {
    if (inFlight.get(key) === promise) inFlight.delete(key);
  });
  inFlight.set(key, promise);
  return promise;
}

/** Visibilidade/online: útil para adiar o retry e não gastar em background. */
export function isPageHidden(): boolean {
  return typeof document !== "undefined" && document.visibilityState === "hidden";
}

export function isBrowserOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}
