/** Catálogo visual. Preço, saldo e entrega são revalidados pela RPC. */
export const BLACK_MITIC_TICKET_PRICE = 20_000;
export const BLACK_MITIC_TICKET_QUANTITY = 2;
/** Limite vitalício por conta, incluindo ovos já ativados. */
export const BLACK_MITIC_LAB_LIMIT = 30;
/** Bônus de líder da raridade Black Mitic (mythic_shiny): +20% ouro e +20% XP. */
export const BLACK_MITIC_LEADER_BONUS_PCT = 20;
export const BLACK_MITIC_LAB_CATALOG = [
  { species: "charizard", label: "Charizard" },
  { species: "charizard_shiny", label: "Charizard Shiny" },
  { species: "raichu", label: "Raichu" },
  { species: "dragonite", label: "Dragonite" },
  { species: "lapras", label: "Lapras" },
  { species: "gengar", label: "Gengar" },
  { species: "blastoise", label: "Blastoise" },
] as const;

export type BlackMiticLabSpecies = typeof BLACK_MITIC_LAB_CATALOG[number]["species"];
/** Espécies retiradas não podem ser compradas, mas ovos antigos continuam válidos. */
export type BlackMiticLabOwnedSpecies = BlackMiticLabSpecies | "dragonite_shiny" | "venusaur";
export type BlackMiticLabEgg = { id: string; species: BlackMiticLabOwnedSpecies };
export function blackMiticLabSpeciesLabel(species: BlackMiticLabOwnedSpecies): string {
  const current = BLACK_MITIC_LAB_CATALOG.find((pokemon) => pokemon.species === species);
  if (current) return current.label;
  return species === "dragonite_shiny" ? "Dragonite Shiny" : "Venusaur";
}
export type BlackMiticLabAction = "buy_ticket" | "choose_egg" | "activate_egg";
export type BlackMiticLabEntry = {
  uid: string; species: BlackMiticLabOwnedSpecies; level: number; xp: number;
  rarity: "mythic_shiny"; traits: string[]; capturedAt: number; event: string;
};
export type BlackMiticLabResult = {
  ok?: boolean; reason?: string; server_version?: number;
  red_crystals: number; tickets: number; eggs: BlackMiticLabEgg[];
  purchased: number; limit: number;
  entry?: BlackMiticLabEntry | null;
};
export type BlackMiticLabStatus = {
  tickets: number; eggs: BlackMiticLabEgg[];
  purchased: number; limit: number;
};

/** Preserva ganhos online ocorridos enquanto a compra aguardava o servidor. */
export function patchBlackMiticLabSnapshot(
  snapshot: unknown, checkpoint: unknown, result: BlackMiticLabResult,
) {
  const save = snapshot as { idle: {
    items: Record<string, number>; collection?: { uid: string }[];
    seenSpecies: string[]; caughtSpecies: string[]; totals: { captured: number };
  } };
  const base = checkpoint as typeof save;
  const entry = result.entry;
  const hasEntry = !!entry && (save.idle.collection ?? []).some((pet) => pet.uid === entry.uid);
  return {
    ...save,
    idle: {
      ...save.idle,
      items: {
        ...save.idle.items,
        cr_red: Math.max(0, Math.min(999_999, result.red_crystals
          + (save.idle.items.cr_red ?? 0) - (base.idle.items.cr_red ?? 0))),
        ticket_black_mitic: result.tickets,
        egg_black_mitic_lab: result.eggs.length,
      },
      ...(entry && !hasEntry ? {
        collection: [...(save.idle.collection ?? []), entry],
        seenSpecies: [...new Set([...(save.idle.seenSpecies ?? []), entry.species])],
        caughtSpecies: [...new Set([...(save.idle.caughtSpecies ?? []), entry.species])],
        totals: { ...save.idle.totals, captured: (save.idle.totals?.captured ?? 0) + 1 },
      } : {}),
    },
  };
}
