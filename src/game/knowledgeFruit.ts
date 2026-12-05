export const KNOWLEDGE_FRUITS = {
  knowledge_fruit: { name: "Fruta do Conhecimento", bonus: 0.20, minutes: 60 },
  knowledge_fruit_superior: { name: "Fruta do Conhecimento Superior", bonus: 0.30, minutes: 60 },
} as const;
export type KnowledgeFruitId = keyof typeof KNOWLEDGE_FRUITS;
export const isKnowledgeFruit = (id: string): id is KnowledgeFruitId => Object.hasOwn(KNOWLEDGE_FRUITS, id);
export const KNOWLEDGE_FUSION = { input: 3, gold: 5_000, output: 1 } as const;
export const LAND_SUPPLY_PACKS = [
  { id: "tools", name: "Kit de Ferramentas", price: 2_000, detail: "2.000 unidades de suprimento operacional" },
  { id: "rations", name: "Ração de Trabalho", price: 5_000, detail: "5.000 unidades de suprimento operacional" },
  { id: "maintenance", name: "Caixa de Manutenção", price: 10_000, detail: "10.000 unidades de suprimento operacional" },
] as const;

export function activeFruitBuff(value: { fruitXpUntil?: number; fruitXpMult?: number } | undefined, now: number) {
  if (!value || !Number.isFinite(value.fruitXpUntil) || (value.fruitXpUntil ?? 0) <= now) return null;
  const bonus = Math.max(0, Math.min(.30, Number(value.fruitXpMult) || 0));
  return bonus > 0 ? { bonus, remaining: Math.max(0, (value.fruitXpUntil ?? 0) - now), superior: bonus >= .30 } : null;
}
