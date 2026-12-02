import { publicMapName } from "@/game/mapLabels";

/** Stable GBA encounter zones; the zone number is NOT the public MP number. */
export const GRASS_ZONE_BY_MAP: Record<string, number> = {
  rota1: 1,
  bobo_rota2: 3,
  bobo_uuid: 4,
  bobo_transicao: 5,
  bobo_g11ds: 6,
  bobo_rota_gelo: 7,
  bobo_transicao_gelo: 8,
  bobo_mmmm: 9,
};

export function captureQuestLocation(zone: string): string {
  const maps = Object.entries(GRASS_ZONE_BY_MAP).filter(([, value]) => value === Number(zone));
  return maps.length ? maps.map(([id]) => publicMapName(id)).join(" / ")
    : `Zona ${zone} — sem mapa GBA vinculado`;
}

/** Cap before the existing global/shiny modifiers. Never makes a rare boss easier. */
export function gbaShinyCaptureChance(chance: number, map: string | undefined, species: string, rarity: string): number {
  if (!map || !GRASS_ZONE_BY_MAP[map] || (!species.includes("shiny") && rarity !== "mythic_shiny")) return chance;
  return Math.min(chance, 0.02);
}

/** Only encounters spawned on an actual grass patch can advance the campaign. */
export function gbaCaptureProvenance(map: string, grassPatchId?: number) {
  return GRASS_ZONE_BY_MAP[map] && Number.isFinite(grassPatchId)
    ? { captureMap: map, captureSource: "gba_grass" as const } : {};
}
