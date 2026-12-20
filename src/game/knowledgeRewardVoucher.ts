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
const CHARIZARD_ANCESTRAL_BUNDLE = {} as const;
const LAND_TICKETS_12 = { ticket_land_superior: 12 } as const;
const ANCESTRAL_TICKETS_4 = { ticket_ancestral: 4 } as const;
export const isKnowledgeRewardVoucher = (code: string) => /^(?:YHYWH[0-9]{6}|LANDPACK[A-F0-9]{24}|DUOCRISTAL[A-F0-9]{20}|NATALYHWH|NATALRYUH|NATALCHAR|NATALLAND12|NATALANC4)$/.test(code);

const GOLD_TRAIT_IDS = new Set([
  "aniquilador", "primordial", "temporal", "astral", "perpetuo", "ourobranco", "divino", "soberano",
]);

export type VoucherAncestralPet = {
  uid: string;
  species: "mewtwo_ancestral" | "lucario" | "charizard";
  level: 100;
  rarity: "mythic_shiny";
  capturedAt: number;
  traits: string[];
  event: "ancestral";
};

export type KnowledgeVoucherReceipt = {
  ok: true;
  server_version: number;
  saved_at: number;
  reward_kind: "knowledge_bundle" | "land_bundle" | "crystal_pair" | "natal_mewtwo" | "lucario_egg" | "charizard_ancestral" | "land_tickets_12" | "ancestral_tickets_4";
  bank_crystals?: number;
  collection_entry?: VoucherAncestralPet | null;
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
        : r?.reward_kind === "lucario_egg" ? LUCARIO_EGG_BUNDLE
          : r?.reward_kind === "charizard_ancestral" ? CHARIZARD_ANCESTRAL_BUNDLE
            : r?.reward_kind === "land_tickets_12" ? LAND_TICKETS_12
              : r?.reward_kind === "ancestral_tickets_4" ? ANCESTRAL_TICKETS_4 : KNOWLEDGE_VOUCHER_REWARDS;
  const pet = r?.collection_entry;
  const readyPet = !!pet && typeof pet.uid === "string" && pet.uid.length >= 16
    && pet.level === 100 && pet.rarity === "mythic_shiny" && pet.event === "ancestral"
    && Number.isSafeInteger(pet.capturedAt) && pet.capturedAt > 0
    && Array.isArray(pet.traits) && pet.traits.length === 13
    && pet.traits.every(id => typeof id === "string" && GOLD_TRAIT_IDS.has(id));
  const natalPetOk = r?.reward_kind === "natal_mewtwo" && readyPet && pet?.species === "mewtwo_ancestral";
  const lucarioPetOk = r?.reward_kind === "lucario_egg" && readyPet && pet?.species === "lucario";
  const charizardPetOk = r?.reward_kind === "charizard_ancestral" && readyPet && pet?.species === "charizard";
  return !!r && r.ok === true && (r.reward_kind === "knowledge_bundle" || r.reward_kind === "land_bundle" || r.reward_kind === "land_tickets_12" || r.reward_kind === "ancestral_tickets_4"
    || (r.reward_kind === "crystal_pair" && typeof r.bank_crystals === "number" && Number.isSafeInteger(r.bank_crystals) && r.bank_crystals >= 50000 && r.bank_crystals <= 1000000)
    || natalPetOk || lucarioPetOk || charizardPetOk)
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
  idle?: {
    bank?: { crystals?: number };
    items?: Record<string, number>;
    collection?: VoucherAncestralPet[];
    caughtSpecies?: string[];
    seenSpecies?: string[];
    redeemedCodes?: Record<string, boolean>;
    [key: string]: unknown;
  };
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
  const grant = receipt.collection_entry ?? null;
  return {
    ...current,
    savedAt: Math.max(current.savedAt ?? 0, receipt.saved_at),
    idle: {
      ...current.idle,
      ...(grant ? {
        collection: [
          ...(current.idle.collection ?? []).filter(entry => entry.uid !== grant.uid),
          grant,
        ],
        caughtSpecies: [...new Set([...(current.idle.caughtSpecies ?? []), grant.species])],
        seenSpecies: [...new Set([...(current.idle.seenSpecies ?? []), grant.species])],
      } : {}),
      ...(receipt.reward_kind === "crystal_pair" ? { bank: { ...current.idle.bank, crystals: Math.max(0, Math.min(1000000,
        receipt.bank_crystals! + (current.idle.bank?.crystals ?? 0) - (base.idle.bank?.crystals ?? 0))) } } : {}),
      items,
      redeemedCodes: { ...(current.idle.redeemedCodes ?? {}), [code]: true },
    },
  };
}
