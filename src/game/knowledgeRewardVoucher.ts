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
const NATAL_MEWTWO_BUNDLE = { cr_red: 100000 } as const;
const LUCARIO_EGG_BUNDLE = {} as const;
export const isKnowledgeRewardVoucher = (code: string) => /^(?:YHYWH[0-9]{6}|LANDPACK[A-F0-9]{24}|DUOCRISTAL[A-F0-9]{20}|NATALYHWH|LUCARIOANC[A-F0-9]{12})$/.test(code);

export type VoucherSealedEgg =
  | { kind: "selado" | "plus" | "luck"; entryId: "mewtwo-ancestral"; species: "mewtwo_ancestral"; sealedAt: number; fed: number }
  | { kind: "selado" | "plus" | "luck"; entryId: "lucario"; species: "lucario"; sealedAt: number; fed: number };

export type KnowledgeVoucherReceipt = {
  ok: true;
  server_version: number;
  saved_at: number;
  reward_kind: "knowledge_bundle" | "land_bundle" | "crystal_pair" | "natal_mewtwo" | "lucario_egg";
  bank_crystals?: number;
  sealed_egg?: VoucherSealedEgg | null;
  items: Record<string, number>;
  rewards: Record<string, number>;
  uses_remaining: 0;
};

const amount = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 999_999;

export function validKnowledgeVoucherReceipt(value: unknown, expectedVersion: number): value is KnowledgeVoucherReceipt {
  const r = value as KnowledgeVoucherReceipt | null;
  const expected = r?.reward_kind === "crystal_pair" ? { cr_red: 20000 }
    : r?.reward_kind === "land_bundle" ? LAND_BUNDLE
      : r?.reward_kind === "natal_mewtwo" ? NATAL_MEWTWO_BUNDLE
        : r?.reward_kind === "lucario_egg" ? LUCARIO_EGG_BUNDLE : KNOWLEDGE_VOUCHER_REWARDS;
  const egg = r?.sealed_egg;
  const readyEgg = !!egg && egg.kind === "selado"
    && Number.isSafeInteger(egg.sealedAt) && egg.sealedAt > 0 && egg.fed === 300;
  const natalEggOk = r?.reward_kind === "natal_mewtwo" && readyEgg
    && egg?.entryId === "mewtwo-ancestral" && egg?.species === "mewtwo_ancestral";
  const lucarioEggOk = r?.reward_kind === "lucario_egg" && readyEgg
    && egg?.entryId === "lucario" && egg?.species === "lucario";
  return !!r && r.ok === true && (r.reward_kind === "knowledge_bundle" || r.reward_kind === "land_bundle"
    || (r.reward_kind === "crystal_pair" && typeof r.bank_crystals === "number" && Number.isSafeInteger(r.bank_crystals) && r.bank_crystals >= 50000 && r.bank_crystals <= 1000000)
    || natalEggOk || lucarioEggOk)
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
  idle?: { bank?: { crystals?: number }; items?: Record<string, number>; redeemedCodes?: Record<string, boolean> };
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
      ...(receipt.reward_kind === "crystal_pair" ? { bank: { ...current.idle.bank, crystals: Math.max(0, Math.min(1000000,
        receipt.bank_crystals! + (current.idle.bank?.crystals ?? 0) - (base.idle.bank?.crystals ?? 0))) } } : {}),
      ...((receipt.reward_kind === "natal_mewtwo" || receipt.reward_kind === "lucario_egg") && receipt.sealed_egg ? { sealedEgg: receipt.sealed_egg } : {}),
      items,
      redeemedCodes: { ...(current.idle.redeemedCodes ?? {}), [code]: true },
    },
  };
}
