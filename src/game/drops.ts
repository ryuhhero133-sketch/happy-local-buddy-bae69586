import type { Species } from "@/game/systems";
import { elementsOf, type Element } from "@/game/synergies";
import type { MaterialId } from "@/components/MercadorMateriaisOverlay";

// Sprites dos recursos — assets já existentes em src/material land.
import aguaUrl from "@/material land/agua.webp";
import bronzeUrl from "@/material land/bronze.webp";
import buqueUrl from "@/material land/buque.webp";
import chicoteUrl from "@/material land/chicote.webp";
import cogBlueUrl from "@/material land/cogumelo-blue.webp";
import cogOrangeUrl from "@/material land/cogumelo-orange.webp";
import cogRedUrl from "@/material land/cogumelo-red.webp";
import cogBrownUrl from "@/assets/materials/cogumelo-brown.webp";
import sucataUrl from "@/assets/materials/sucata.webp";
import lenhaUrl from "@/assets/materials/lenha.webp";
import pedraUrl from "@/assets/materials/pedra.webp";
import oleoUrl from "@/assets/materials/oleo.webp";
import crPrismaUrl from "@/assets/materials/cristal-prisma.webp";
import crRedUrl from "@/assets/materials/cristal-red.png";
import crBlueUrl from "@/assets/materials/cristal-blue.webp";
import crYellowUrl from "@/assets/materials/cristal-yellow.webp";
import crGreenUrl from "@/assets/materials/cristal-green.webp";
import crPurpleUrl from "@/assets/materials/cristal-purple.webp";
import escamasUrl from "@/material land/escamas.webp";
import ferroUrl from "@/material land/ferro.webp";
import fibraUrl from "@/material land/fibra.webp";
import florBlueUrl from "@/material land/flor-blue.png";
import florPurpleUrl from "@/material land/flor-purple.webp";
import florRedUrl from "@/material land/flor-red.webp";
import pepitaUrl from "@/material land/Pepita de ouro.webp";
import esferaSafiraUrl from "@/ambiente/Esfera de Safira.png";
import perolaUrl from "@/material land/perola.png";

// ===== Configuração central de drops de recurso =====
// Filosofia: RECURSO NÃO É GRATUITO. Comum = 30–40%; especial/raro/quest = baixo.
// Tudo cai no CHÃO (drop de mundo) — nunca direto na mochila.
export interface DropRule {
  id: string;
  mat: MaterialId;
  label: string;
  img: string;
  chance: number; // 0..1 por abate
  qty: number;
  species?: string[]; // espécies-base (vale p/ shiny/plus da mesma base)
  elements?: Element[]; // elementos (synergies) da espécie abatida
  maps?: string[]; // mapas permitidos (undefined = qualquer mapa)
  quest?: boolean; // item de quest (não é farm comum)
}

export const DROP_GROUND_TTL_MS = 90_000;
export const DROP_COLLECT_PX = 260;

// Espécies de AÇO (ferro + especial raro). Sem "aço" nos elementos do jogo:
// lista explícita por espécie-base.
const STEEL_SPECIES = ["magnemite", "magneton"];
// Espécies de TERRA (bronze). Sem "terra" nos elementos: lista explícita.
const GROUND_SPECIES = [
  "diglett", "cubone", "sandshrew", "sandslash", "marowak", "rhyhorn",
];
const VENUSAUR = ["venusaur", "venusaur_shiny"];
const BULBA_IVY = ["bulbasaur", "bulbasaur_shiny", "ivysaur", "ivysaur_shiny"];
// Recursos de evolução da Land: fontes explícitas para as quests do painel.
const WOOD_SPECIES = ["pinsir", "scyther"];
const ROCK_SPECIES = ["onix", "graveler", "rhyhorn", "rhydon", "sandshrew", "sandslash", "geodude", "golem"];

const COG_MATS: MaterialId[] = ["cog_red", "cog_brown", "cog_blue", "cog_orange"];

// ===== Esfera de Safira (alimento do Ovo Selado Ancestral) =====
// Spec do jogador: cai de QUALQUER pokémon, 4× mais rara que a Pepita.
// Fonte única de verdade da razão 4× — mexa só aqui.
export const PEPITA_CHANCE = 0.12; // drops.ts (pepita)
export const SAFIRA_OVER_PEPITA = 4; // 4× mais rara
export const SAFIRA_CHANCE = PEPITA_CHANCE / SAFIRA_OVER_PEPITA; // = 0.03 (3%)

export const DROP_RULES: DropRule[] = [
  // NERF GERAL DE MATERIAIS — antes ficava fácil demais (≈2x mais raro).
  // Fibra — linha evolutiva de Bulbasaur (inclui Venusaur). 15% (+ 10% para os estágios menores).
  { id: "fibra", mat: "fibra", label: "Fibra", img: fibraUrl, chance: 0.15, qty: 1, species: VENUSAUR },
  { id: "fibra-bulba", mat: "fibra", label: "Fibra", img: fibraUrl, chance: 0.10, qty: 1, species: BULBA_IVY },
  // Ferro — Pokémon de aço. 15%.
  { id: "ferro", mat: "ferro", label: "Ferro", img: ferroUrl, chance: 0.15, qty: 1, species: STEEL_SPECIES },
  // Madeira — Pinsir/Scyther derrubam troncos nas Rotas Continental.
  { id: "lenha", mat: "lenha", label: "Lenha", img: lenhaUrl, chance: 0.18, qty: 1, species: WOOD_SPECIES },
  // Pedra — Pokémon de rocha das rotas altas.
  { id: "pedra", mat: "pedra", label: "Pedra", img: pedraUrl, chance: 0.12, qty: 1, species: ROCK_SPECIES },
  // Especial metálico — aço, raro e independente. 3% sucata.
  { id: "sucata", mat: "sucata", label: "Sucata", img: sucataUrl, chance: 0.03, qty: 1, species: STEEL_SPECIES },
  // Buquê — Bulbasaur/Ivysaur, baixo, quest. 3%.
  { id: "buque", mat: "buque", label: "Buquê", img: buqueUrl, chance: 0.03, qty: 1, species: BULBA_IVY, quest: true },
  // Chicote — Bulbasaur/Ivysaur 14% + planta 12%.
  { id: "chicote-sp", mat: "chicote", label: "Chicote", img: chicoteUrl, chance: 0.14, qty: 1, species: BULBA_IVY },
  { id: "chicote-planta", mat: "chicote", label: "Chicote", img: chicoteUrl, chance: 0.12, qty: 1, elements: ["planta"] },
  // Cogumelo — qualquer mapa/espécie, raro. 2% (sorteia a cor).
  { id: "cogumelo", mat: "cog_red", label: "Cogumelo", img: cogRedUrl, chance: 0.02, qty: 1 },
  // Pérola — só aquáticos, baixa. 5%.
  { id: "perola", mat: "perola", label: "Pérola", img: perolaUrl, chance: 0.05, qty: 1, elements: ["agua"] },
  // Escamas — aquático/gelo. 13%.
  { id: "escamas", mat: "escamas", label: "Escamas", img: escamasUrl, chance: 0.13, qty: 1, elements: ["agua", "gelo"] },
  // Flor (pokémon) — planta/inseto. 12%.
  { id: "flor", mat: "flor", label: "Flor", img: florRedUrl, chance: 0.12, qty: 1, elements: ["planta", "inseto"] },
  // Cristal Vermelho — qualquer Pokémon, cai no chão como os demais recursos.
  // A chance usa a mesma fonte da Pepita: 12%.
  { id: "cr_red", mat: "cr_red", label: "Cristal Vermelho", img: crRedUrl, chance: PEPITA_CHANCE, qty: 1 },
  // Token público da Forja de Stones: 0,057 × 0,35 ≈ 2% por abate no MP50.
  // O selo da Main Quest é um drop separado e continua restrito à prévia.
  { id: "cr_purple_fusion", mat: "cr_purple", label: "Cristal Roxo", img: crPurpleUrl, chance: 0.057, qty: 1, maps: ["bobo_transicao"] },
  // Pepita de ouro — pedra. 12% (era 32%).
  { id: "pepita", mat: "pepita", label: "Pepita de Ouro", img: pepitaUrl, chance: PEPITA_CHANCE, qty: 1, elements: ["pedra"] },
  // Bronze — terra. 12% (era 32%).
  { id: "bronze", mat: "bronze", label: "Bronze", img: bronzeUrl, chance: 0.12, qty: 1, species: GROUND_SPECIES },
  // Esfera de Safira — QUALQUER pokémon (sem species/elements/maps).
  // Chance = pepita ÷ 4 (fonte única: SAFIRA_CHANCE). 3%.
  { id: "esfera_safira", mat: "esfera_safira", label: "Esfera de Safira", img: esferaSafiraUrl, chance: SAFIRA_CHANCE, qty: 1 },
];

// Água — SOMENTE pontos configurados (a definir: quais mapas). Lista vazia = nada ativo.
export interface WaterSpot {
  map: string;
  x: number;
  y: number;
}
export const WATER_SPOTS: WaterSpot[] = [
  // Ex.: { map: "mapinha5", x: 900, y: 700 },
];

/** Base da espécie (tolerante a shiny/plus): pinsir_shiny → pinsir. */
export const speciesBaseOf = (sp: string): string =>
  sp.replace(/_shiny_plus$/, "").replace(/_shiny$/, "").replace(/_plus$/, "");

export interface RolledDrop {
  rule: DropRule;
  mat: MaterialId;
  qty: number;
  img: string;
  label: string;
}

/** Rola os drops de recurso para uma espécie abatida num mapa. Rolls independentes. */
export function rollDropsFor(sp: Species, mapId: string): RolledDrop[] {
  const base = speciesBaseOf(String(sp));
  let els: Element[] = [];
  try {
    els = elementsOf(sp);
  } catch { els = []; }
  const out: RolledDrop[] = [];
  for (const r of DROP_RULES) {
    if (r.maps && !r.maps.includes(mapId)) continue;
    if (r.species && !r.species.includes(base) && !r.species.includes(String(sp))) continue;
    if (r.elements && !r.elements.some((e) => els.includes(e))) continue;
    // Escassez global: 65% menos drops no chão (pedido do dono).
    if (Math.random() >= r.chance * 0.35) continue;
    if (r.id === "cogumelo") {
      const pick = COG_MATS[Math.floor(Math.random() * COG_MATS.length)];
      const cogImgs: Record<string, string> = {
        cog_red: cogRedUrl, cog_blue: cogBlueUrl, cog_orange: cogOrangeUrl,
        cog_brown: cogBrownUrl,
      };
      out.push({
        rule: r, mat: pick, qty: r.qty,
        img: cogImgs[pick] ?? cogRedUrl,
        label: pick === "cog_red" ? "Cogumelo Vermelho" : pick === "cog_blue" ? "Cogumelo Azul" : pick === "cog_orange" ? "Cogumelo Laranja" : "Cogumelo Marrom",
      });
      continue;
    }
    out.push({ rule: r, mat: r.mat, qty: r.qty, img: r.img, label: r.label });
  }
  return out;
}

export const DROP_IMG_BY_MAT: Partial<Record<MaterialId, string>> = {
  fibra: fibraUrl, ferro: ferroUrl, agua: aguaUrl, bronze: bronzeUrl,
  buque: buqueUrl, chicote: chicoteUrl, escamas: escamasUrl,
  perola: perolaUrl, pepita: pepitaUrl, flor: florRedUrl, esfera_safira: esferaSafiraUrl,
  cog_blue: cogBlueUrl, cog_orange: cogOrangeUrl, cog_red: cogRedUrl,
  cog_brown: cogBrownUrl, sucata: sucataUrl,
  lenha: lenhaUrl, pedra: pedraUrl, oleo: oleoUrl,
  cr_prisma: crPrismaUrl, cr_red: crRedUrl, cr_blue: crBlueUrl,
  cr_yellow: crYellowUrl, cr_green: crGreenUrl, cr_purple: crPurpleUrl,
};
export const DROP_LABEL_BY_MAT: Partial<Record<MaterialId, string>> = {
  fibra: "Fibra", ferro: "Ferro", lenha: "Lenha", pedra: "Pedra", agua: "Água", bronze: "Bronze",
  buque: "Buquê", chicote: "Chicote", escamas: "Escamas",
  perola: "Pérola", pepita: "Pepita de Ouro", flor: "Flor",
  cr_purple: "Cristal Roxo",
  esfera_safira: "Esfera de Safira",
  cog_red: "Cogumelo Vermelho", cog_blue: "Cogumelo Azul",
  cog_orange: "Cogumelo Laranja", cog_brown: "Cogumelo Marrom",
};
export { florBlueUrl, florPurpleUrl };
