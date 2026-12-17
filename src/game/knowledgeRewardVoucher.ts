/** Contrato visual do pacote; somente a RPC existente concede os itens. */
export const KNOWLEDGE_VOUCHER_REWARDS = {
  knowledge_fruit: 10,
  fibra: 30,
  stone_grass: 10,
  stone_fire: 10,
  stone_water: 10,
  stone_electric: 10,
  stone_dark: 10,
  stone_dragon: 10,
  ultraball: 99,
  masterball: 2,
  esfera_safira: 400,
  ticket_ancestral: 4,
} as const;

export const KNOWLEDGE_VOUCHER_ITEM_IDS = Object.keys(KNOWLEDGE_VOUCHER_REWARDS);
const LAND_BUNDLE = { ticket_land_superior: 6, cr_red: 30000 } as const;
export const isKnowledgeRewardVoucher = (code: string) => /^(?:YHYWH[0-9]{6}|LANDPACK[A-F0-9]{24})$/.test(code);

export type KnowledgeVoucherReceipt = {
  ok: true;
  server_version: number;
  saved_at: number;
  reward_kind: "knowledge_bundle" | "land_bundle";
  items: Record<string, number>;
  rewards: Record<string, number>;
  uses_remaining: 0;
};

const amount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 999_999;

export function validKnowledgeVoucherReceipt(value: unknown, expectedVersion: number): value is KnowledgeVoucherReceipt {
  const r = value as KnowledgeVoucherReceipt | null;
  const expected = r?.reward_kind === "land_bundle" ? LAND_BUNDLE : KNOWLEDGE_VOUCHER_REWARDS;
  return !!r && r.ok === true && (r.reward_kind === "knowledge_bundle" || r.reward_kind === "land_bundle")
    && r.server_version === expectedVersion + 1
    && Number.isSafeInteger(r.saved_at) && r.saved_at > 0
    && r.uses_remaining === 0
    && !!r.items && !!r.rewards
    && Object.keys(r.items).length === Object.keys(expected).length
    && Object.keys(r.rewards).length === Object.keys(expected).length
    && Object.entries(expected).every(([id, qty]) =>
      amount(r.items[id]) && r.items[id] >= qty && r.rewards[id] === qty);
}

type VoucherSnapshot = {
  savedAt?: number;
  idle?: { items?: Record<string, number>; redeemedCodes?: Record<string, boolean> };
};

/** Guarda ganhos/consumos e Pokémon da sessão que ocorreram durante o resgate. */
export function patchKnowledgeVoucherSnapshot(
  snapshot: unknown,
  checkpoint: unknown,
  receipt: KnowledgeVoucherReceipt,
  code: string,
) {
  const current = snapshot as VoucherSnapshot;
  const base = checkpoint as VoucherSnapshot;
  if (!current?.idle || !base?.idle) throw new Error("knowledge_voucher_snapshot_invalid");
  const items = { ...(current.idle.items ?? {}) };
  for (const id of Object.keys(receipt.rewards)) {
    const before = base.idle.items?.[id] ?? 0;
    const now = current.idle.items?.[id] ?? 0;
    if (!amount(receipt.items[id]) || !amount(before) || !amount(now)) {
      throw new Error("knowledge_voucher_item_invalid");
    }
    items[id] = Math.max(0, Math.min(999_999, receipt.items[id] + now - before));
  }
  return {
    ...current,
    savedAt: Math.max(current.savedAt ?? 0, receipt.saved_at),
    idle: {
      ...current.idle,
      items,
      redeemedCodes: { ...(current.idle.redeemedCodes ?? {}), [code]: true },
    },
  };
}
