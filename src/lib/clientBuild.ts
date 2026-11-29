// ============================================================
// Identidade do build do cliente.
//
// CLIENT_BUILD é enviado ao servidor no heartbeat e comparado com
// /version.json (estático, sem banco). Quando o servidor aumenta o
// minBuild, clientes antigos salvam e recarregam uma única vez.
//
// Ao publicar uma mudança incompatível:
//   1. incremente CLIENT_BUILD aqui;
//   2. atualize public/version.json (minBuild/latestBuild);
//   3. atualize MIN_CLIENT_BUILD nas migrations do servidor.
// O teste scripts/phase1Optimization.test.mjs garante que os três
// números permanecem iguais.
// ============================================================

export const CLIENT_BUILD = 2026112901;

export const CLIENT_BUILD_LABEL = "2026.11.29.1";

/** Domínio oficial de produção. O host de preview da Lovable redireciona. */
export const OFFICIAL_ORIGIN = "https://pokeemerald.app";

export const LEGACY_PREVIEW_HOSTS = ["happy-local-buddy.lovable.app"] as const;

export type ClientVersionFile = {
  minBuild: number;
  latestBuild?: number;
  label?: string;
};

export function parseVersionFile(value: unknown): ClientVersionFile | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  const minBuild = Number(record.minBuild);
  if (!Number.isSafeInteger(minBuild) || minBuild <= 0) return null;
  const latestRaw = Number(record.latestBuild);
  return {
    minBuild,
    latestBuild: Number.isSafeInteger(latestRaw) && latestRaw > 0 ? latestRaw : undefined,
    label: typeof record.label === "string" ? record.label : undefined,
  };
}

export function isClientOutdated(minBuild: number | null | undefined): boolean {
  return Number.isSafeInteger(minBuild) && (minBuild as number) > CLIENT_BUILD;
}

export function shouldRedirectToOfficialHost(hostname: string): boolean {
  return (LEGACY_PREVIEW_HOSTS as readonly string[]).includes(hostname);
}

export function officialUrlFor(href: string): string | null {
  try {
    const url = new URL(href);
    if (!shouldRedirectToOfficialHost(url.hostname)) return null;
    return `${OFFICIAL_ORIGIN}${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}
