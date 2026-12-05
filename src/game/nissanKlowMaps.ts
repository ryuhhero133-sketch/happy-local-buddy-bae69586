import type { NissanKlowMapId } from "@/game/nissanKlowIds";

export type NissanKlowMap = {
  id: NissanKlowMapId;
  name: string;
  /** Nome curto exibido no Mapa Mundial. Apenas os mapas visíveis usam numeral romano. */
  displayName?: string;
  /** Arte completa, usada quando o jogador viaja para o mapa. */
  bg: string;
  /** Miniatura leve para o pino e a grade do Mapa Mundi. */
  thumb: string;
};

const assets = import.meta.glob("../assets/nissan-klow/*.webp", {
  eager: true,
  import: "default",
}) as Record<string, string>;

const asset = (file: string) => assets[`../assets/nissan-klow/${file}`] ?? "";

const DEFS = [
  ["nissan_klow_0", "Rotas Continental 0", "nissan-klow-0"],
  ["nissan_klow_1", "Rotas Continental 1", "nissan-klow-1"],
  ["nissan_klow_2", "Rotas Continental 2", "nissan-klow-2"],
  ["nissan_klow_3", "Rotas Continental 3", "nissan-klow-3"],
  ["nissan_klow_4", "Rotas Continental 4", "nissan-klow-4"],
  ["nissan_klow_5", "Rotas Continental 5", "nissan-klow-5"],
  ["nissan_klow_0055", "Rotas Continental 0055", "nissan-klow-0055"],
  ["nissan_klow_55", "Rotas Continental 55", "nissan-klow-55"],
  ["nissan_klow_a", "Rotas Continental A", "nissan-klow-a"],
  ["nissan_klow_b", "Rotas Continental B", "nissan-klow-b"],
  ["nissan_klow_c", "Rotas Continental C", "nissan-klow-c"],
  ["nissan_klow_d", "Rotas Continental D", "nissan-klow-d"],
  ["nissan_klow_e", "Rotas Continental E", "nissan-klow-e"],
  ["nissan_klow_f", "Rotas Continental F", "nissan-klow-f"],
  ["nissan_klow_g", "Rotas Continental G", "nissan-klow-g"],
  ["nissan_klow_h", "Rotas Continental H", "nissan-klow-h"],
  ["nissan_klow_i", "Rotas Continental I", "nissan-klow-i"],
  ["nissan_klow_j", "Rotas Continental J", "nissan-klow-j"],
  ["nissan_klow_k", "Rotas Continental K", "nissan-klow-k"],
  ["nissan_klow_l", "Rotas Continental L", "nissan-klow-l"],
  ["nissan_klow_m", "Rotas Continental M", "nissan-klow-m"],
  ["nissan_klow_n", "Rotas Continental N", "nissan-klow-n"],
  ["nissan_klow_o", "Rotas Continental O", "nissan-klow-o"],
  ["nissan_klow_p", "Rotas Continental P", "nissan-klow-p"],
  ["nissan_klow_q", "Rotas Continental Q", "nissan-klow-q"],
  ["nissan_klow_florest_r3", "Rotas Continental · Florest R3", "nissan-klow-florest-r3"],
  ["nissan_klow_geluh_pass", "Rotas Continental · Geluh Pass", "nissan-klow-geluh-pass"],
  ["nissan_klow_pantano_1", "Rotas Continental · Pântano 1", "nissan-klow-pantano-1"],
  ["nissan_klow_pantano_2", "Rotas Continental · Pântano 2", "nissan-klow-pantano-2"],
  ["nissan_klow_pantano_3", "Rotas Continental · Pântano 3", "nissan-klow-pantano-3"],
] as const satisfies ReadonlyArray<readonly [NissanKlowMapId, string, string]>;

export const NISSAN_KLOW_MAPS: NissanKlowMap[] = DEFS.map(([id, name, file]) => ({
  id,
  name,
  bg: asset(`${file}.webp`),
  thumb: asset(`${file}-thumb.webp`),
}));

export const NISSAN_KLOW_MAPS_BY_ID = Object.fromEntries(
  NISSAN_KLOW_MAPS.map((map) => [map.id, map]),
) as Record<NissanKlowMapId, NissanKlowMap>;

/**
 * Lista aprovada pelo dono: somente estes mapas aparecem no Mapa Mundial.
 * h, f, 0, q, 55, m e os demais ficam fora da grade pública.
 */
export const NISSAN_KLOW_VISIBLE_MAP_IDS = new Set<string>([
  "nissan_klow_c",
  "nissan_klow_d",
  "nissan_klow_florest_r3",
  "nissan_klow_geluh_pass",
  "nissan_klow_i",
  "nissan_klow_j",
  "nissan_klow_l",
  "nissan_klow_p",
  "nissan_klow_pantano_1",
  "nissan_klow_pantano_3",
]);
const ROMAN_NUMERALS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"] as const;

/** No Mapa Mundial os nomes somem: cada mapa aprovado vira um numeral romano. */
export const NISSAN_KLOW_VISIBLE_MAPS: NissanKlowMap[] = [...NISSAN_KLOW_VISIBLE_MAP_IDS]
  .map((id, index): NissanKlowMap | null => {
    const map = NISSAN_KLOW_MAPS_BY_ID[id as NissanKlowMapId];
    return map
      ? { ...map, displayName: ROMAN_NUMERALS[index] ?? String(index + 1) }
      : null;
  })
  .filter((map): map is NissanKlowMap => map !== null);
