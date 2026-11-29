/** Farm Offline — exclusivo VIP GOLD, até 4 horas com o jogo fechado. */

export type OfflineFarmState = {
  active: boolean;
  /** Quando o jogador ativou o farm (informativo). */
  startedAt: number;
  /** Última atividade; o servidor também exige o horário do último checkpoint. */
  activeAt: number;
  leaderUid?: string;
  map: string;
  killsPerMin: number;
  goldPerKill: number;
  petXpPerKill: number;
  trainerXpPerKill: number;
  lastClaimAt?: number;
  lastReport?: OfflineFarmReport;
};

export type OfflineFarmReport = {
  /** Minutos efetivamente pagos (máx. 240). */
  minutes: number;
  /** Minutos reais desde o último checkpoint. */
  elapsedMinutes: number;
  /** True quando o período passou do limite de 4h. */
  capped: boolean;
  kills: number;
  gold: number;
  trainerXp: number;
  trainerLevelFrom: number;
  trainerLevelTo: number;
  petXp: number;
  petSpecies: string | null;
  petLevelFrom: number;
  petLevelTo: number;
  items: Record<string, number>;
};

export const OFFLINE_FARM_MAX_MINUTES = 240;

/** Tetos espelhados no RPC claim_offline_farm. */
export const OFFLINE_FARM_CAPS = {
  killsPerMin: 15,
  goldPerKill: 80,
  petXpPerKill: 400,
  trainerXpPerKill: 120,
} as const;

/**
 * Sem abates observados não há recompensa. O ritmo é medido ao batalhar.
 */
export const OFFLINE_FARM_DEFAULT_RATES = {
  killsPerMin: 0,
  goldPerKill: 0,
  petXpPerKill: 0,
  trainerXpPerKill: 0,
} as const;

export function roundOfflineRate(value: number, cap: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.round(Math.min(cap, value) * 100) / 100;
}

export function formatOfflineMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h <= 0) return `${m}min`;
  return m > 0 ? `${h}h ${m}min` : `${h}h`;
}
