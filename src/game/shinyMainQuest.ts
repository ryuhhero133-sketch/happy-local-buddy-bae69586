import type { MainQuestThemeId } from "@/components/main-quest/mainQuestPresentation";

export type ShinyQuestDef = {
  id: string; species: string; map: string; chapter: number;
  chestKind: "green" | "epic"; special?: string;
};
export const SHINY_MAIN_QUEST_CHAPTERS: { theme: MainQuestThemeId; label: string }[] = [
  { theme: "sunset", label: "PROMESSA" }, { theme: "forest", label: "FLORESTA" },
  { theme: "guardian", label: "GUARDIÃO" }, { theme: "safari", label: "SAFARI" },
  { theme: "ancestral", label: "ANCESTRAL" },
];
const TARGETS = [
  ["pikachu_shiny", "rota1"], ["bulbasaur_shiny", "rota1"],
  ["abra_shiny", "bobo_rota2"], ["squirtle_shiny", "bobo_rota2"],
  ["tauros_shiny", "bobo_uuid"], ["scyther_shiny", "bobo_uuid"],
  ["pinsir_shiny", "bobo_uuid"], ["kangaskhan_shiny", "bobo_uuid"],
  ["ditto_shiny", "bobo_transicao"], ["gengar_shiny", "bobo_transicao"],
  ["alakazam_shiny", "bobo_transicao"], ["arcanine_shiny", "bobo_g11ds"],
  ["dratini_shiny", "bobo_g11ds"], ["snorlax_shiny", "bobo_g11ds"],
  ["dragonair_shiny", "bobo_g11ds"], ["vaporeon_shiny", "bobo_rota_gelo"],
  ["lapras_shiny", "bobo_rota_gelo"], ["gyarados_shiny", "bobo_transicao_gelo"],
  ["charizard_shiny", "bobo_transicao_gelo"], ["dragonite_shiny", "bobo_transicao_gelo"],
] as const;
export const SHINY_MAIN_QUESTS: ShinyQuestDef[] = TARGETS.map(([species, map], index) => ({
  id: `shiny_${String(index + 1).padStart(2, "0")}`, species, map, chapter: Math.floor(index / 4),
  chestKind: index % 4 === 3 ? "epic" : "green",
  ...(species === "charizard_shiny" ? { special: "Encontro especial após o marco de 500 abates neste mapa." } : {}),
}));
export const shinyQuestSpeciesName = (species: string) => species.replaceAll("_", " ").replace(/\b\w/g, letter => letter.toUpperCase());
export const SHINY_MAIN_QUEST_BONUS = { vip: 200, standard: 25 } as const;
export const SHINY_CHEST_ODDS = {
  green: { masterball: 3, ultraball: 25, orb: 15, book: 10, mount: 5, pokemon: 4, stone: 38 },
  epic: { masterball: 3, ultraball: 25, orb: 20, book: 17, mount: 8, pokemon: 7, stone: 20 },
} as const;
export type ShinyQuestPet = {
  uid: string; species: string; capturedAt?: number; captureMap?: string;
  captureSource?: string; event?: string; purchasedAt?: number;
};
export type ShinyQuestReceipt = {
  chestKind: "green" | "epic"; label: string; itemId: string | null; qty: number;
  species?: string | null; ticket?: false;
};
export type ShinyQuestCompletion = {
  captureUid: string; bonus: number; opened: boolean; reward?: ShinyQuestReceipt | null;
};
export type ShinyQuestState = {
  startedAt: number; stepStartedAt: number; stage: number;
  completed: Record<string, ShinyQuestCompletion>;
  /** Mapas já liberados pelo Selo do mato. */
  seals?: Record<string, boolean>;
};
export type ShinyQuestStatus = { ok: boolean; reason?: string; state?: ShinyQuestState; vip?: boolean };
export type ShinyQuestResult = ShinyQuestStatus & {
  server_version: number; saved_at: number; items: Record<string, number>;
  entry?: (ShinyQuestPet & { level: number; rarity: string; traits: string[] }) | null;
  receipt?: ShinyQuestReceipt | null; bonus?: number;
  seal_used?: string | null;
  seal_balance?: number;
  map?: string;
};
export function shinyQuestCandidate(state: ShinyQuestState | null | undefined, pets: readonly ShinyQuestPet[]): ShinyQuestPet | undefined {
  const quest = SHINY_MAIN_QUESTS[state?.stage ?? -1];
  if (!state || !quest) return;
  const used = new Set(Object.values(state.completed).map(entry => entry.captureUid));
  return pets.find(pet => pet.species === quest.species && pet.captureMap === quest.map
    && pet.captureSource === "gba_grass" && !pet.event && !pet.purchasedAt
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pet.uid) && !used.has(pet.uid)
    && Number.isFinite(pet.capturedAt) && pet.capturedAt! >= state.stepStartedAt && pet.capturedAt! <= Date.now());
}
export function validShinyQuestState(value: unknown): value is ShinyQuestState {
  const state = value as ShinyQuestState | null;
  return !!state && Number.isInteger(state.stage) && state.stage >= 0 && state.stage <= SHINY_MAIN_QUESTS.length
    && Number.isFinite(state.startedAt) && Number.isFinite(state.stepStartedAt)
    && !!state.completed && typeof state.completed === "object" && !Array.isArray(state.completed)
    && Object.entries(state.completed).every(([id, entry]) => SHINY_MAIN_QUESTS.some(quest => quest.id === id)
      && entry && typeof entry.captureUid === "string" && [25, 200].includes(entry.bonus) && typeof entry.opened === "boolean")
    && (!state.seals || (typeof state.seals === "object" && !Array.isArray(state.seals)));
}
const amount = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 999_999;
/** Server totals + only the concurrent local delta; never roll a chest in the client. */
export function patchShinyQuestSnapshot(snapshot: unknown, checkpoint: unknown, result: ShinyQuestResult) {
  type Snapshot = { idle: { items: Record<string, number>; mainQuestSeals?: Record<string, number>; collection?: ShinyQuestPet[]; seenSpecies?: string[]; caughtSpecies?: string[] }; team?: ShinyQuestPet[]; restingBench?: ShinyQuestPet[]; savedAt?: number };
  const save = snapshot as Snapshot, base = checkpoint as Snapshot;
  if (!save?.idle || !base?.idle || !result.items || !validShinyQuestState(result.state)) throw new Error("invalid_shiny_quest_response");
  if (!Number.isSafeInteger(result.saved_at) || result.saved_at <= 0) throw new Error("invalid_shiny_quest_timestamp");
  if (result.seal_used != null && (typeof result.seal_used !== "string" || !Number.isSafeInteger(result.seal_balance) || (result.seal_balance ?? -1) < 0)) {
    throw new Error("invalid_shiny_quest_seal");
  }
  const items = { ...save.idle.items };
  for (const [id, server] of Object.entries(result.items)) {
    if (!/^(cr_red|masterball|ultraball|orb_xp_(minor|major)|book_atk(_purple)?|carta_montaria_30|stone_(grass|fire|water|electric|dark|dragon))$/.test(id) || !amount(server)) throw new Error("invalid_shiny_quest_item");
    items[id] = Math.max(0, Math.min(999_999, server + (items[id] ?? 0) - (base.idle.items[id] ?? 0)));
  }
  const entry = result.entry;
  if (entry && (!["bulbasaur", "charmander", "squirtle", "eevee"].includes(entry.species)
    || entry.level !== 1 || entry.rarity !== "uncommon" || entry.traits?.length !== 0
    || entry.event !== "shiny_main_quest_reward" || entry.captureSource !== "reward"
    || !/^[0-9a-f-]{36}$/i.test(entry.uid))) throw new Error("invalid_shiny_quest_pokemon");
  const hasEntry = entry && [...(save.idle.collection ?? []), ...(save.team ?? []), ...(save.restingBench ?? [])].some(pet => pet.uid === entry.uid);
  const seals = result.seal_used
    ? { ...(save.idle.mainQuestSeals ?? {}), [result.seal_used]: result.seal_balance ?? 0 }
    : save.idle.mainQuestSeals;
  return {
    ...save, savedAt: Math.max(save.savedAt ?? 0, result.saved_at),
    idle: { ...save.idle, items, ...(seals ? { mainQuestSeals: seals } : {}), ...(entry && !hasEntry ? {
      collection: [...(save.idle.collection ?? []), entry],
      seenSpecies: [...new Set([...(save.idle.seenSpecies ?? []), entry.species])],
      caughtSpecies: [...new Set([...(save.idle.caughtSpecies ?? []), entry.species])],
    } : {}) },
  };
}
