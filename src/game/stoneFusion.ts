// Forja de Stones — regra pura, testável e independente da UI.
// 10 stones do mesmo elemento + 5 Cristais Vermelhos + 1 Cristal Roxo.
// 60% de sucesso; o resultado é outra Stone elemental aleatória.
export const STONE_FUSION_IDS = [
  "stone_grass", "stone_fire", "stone_water",
  "stone_electric", "stone_dark", "stone_dragon",
] as const;
export type StoneFusionId = typeof STONE_FUSION_IDS[number];

export const STONE_FUSION_INPUT = 10;
export const STONE_FUSION_RED_COST = 5;
export const STONE_FUSION_PURPLE_COST = 1;
export const STONE_FUSION_CHANCE = 0.6;

export const STONE_FUSION_META: Record<StoneFusionId, { label: string; short: string; color: string; glow: string }> = {
  stone_grass: { label: "Stone Verdejante", short: "Planta", color: "#65d37a", glow: "#2f9b4b" },
  stone_fire: { label: "Stone Ígnea", short: "Fogo", color: "#ff8a5c", glow: "#c23b1d" },
  stone_water: { label: "Stone Aquática", short: "Água", color: "#67bcff", glow: "#1d64b8" },
  stone_electric: { label: "Stone Elétrica", short: "Elétrica", color: "#ffe06e", glow: "#b8860b" },
  stone_dark: { label: "Stone Sombria", short: "Sombria", color: "#b084ff", glow: "#5b2e91" },
  stone_dragon: { label: "Stone Dracônica", short: "Dragão", color: "#ff9d8a", glow: "#8f2f3d" },
};

export const STONE_FUSION_OUTPUTS: Record<StoneFusionId, StoneFusionId[]> = Object.fromEntries(
  STONE_FUSION_IDS.map(input => [input, STONE_FUSION_IDS.filter(output => output !== input)]),
) as Record<StoneFusionId, StoneFusionId[]>;

const count = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;

export type StoneFusionFailureReason = "missing_stones" | "missing_red_crystal" | "missing_purple_crystal" | "busy";
export type StoneFusionCheck = { ok: true } | { ok: false; reason: StoneFusionFailureReason };

export function checkStoneFusion(items: Record<string, number> | null | undefined, input: StoneFusionId): StoneFusionCheck {
  if (count(items?.[input]) < STONE_FUSION_INPUT) return { ok: false, reason: "missing_stones" };
  if (count(items?.cr_red) < STONE_FUSION_RED_COST) return { ok: false, reason: "missing_red_crystal" };
  if (count(items?.cr_purple) < STONE_FUSION_PURPLE_COST) return { ok: false, reason: "missing_purple_crystal" };
  return { ok: true };
}

export type StoneFusionResult =
  | { ok: false; reason: StoneFusionFailureReason; items?: undefined }
  | { ok: true; success: boolean; input: StoneFusionId; output?: StoneFusionId; items: Record<string, number> };

/** Consome os materiais mesmo na falha; o sucesso entrega outra Stone. */
export function attemptStoneFusion(
  items: Record<string, number> | null | undefined,
  input: StoneFusionId,
  random: () => number = Math.random,
): StoneFusionResult {
  const check = checkStoneFusion(items, input);
  if (!check.ok) return check;
  const next: Record<string, number> = { ...(items ?? {}) };
  next[input] = count(next[input]) - STONE_FUSION_INPUT;
  next.cr_red = count(next.cr_red) - STONE_FUSION_RED_COST;
  next.cr_purple = count(next.cr_purple) - STONE_FUSION_PURPLE_COST;
  const success = random() < STONE_FUSION_CHANCE;
  const outputs = STONE_FUSION_OUTPUTS[input];
  const output = success ? outputs[Math.min(outputs.length - 1, Math.floor(Math.max(0, random()) * outputs.length))] : undefined;
  if (output) next[output] = count(next[output]) + 1;
  return { ok: true, success, input, output, items: next };
}

export const stoneFusionCostLabel = (input: StoneFusionId) =>
  `${STONE_FUSION_INPUT}× ${STONE_FUSION_META[input].label}`;
