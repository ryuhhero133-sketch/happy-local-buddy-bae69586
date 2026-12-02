// Selos dos matos GBA: cada item cai apenas no mapa dele.
// O token de progresso fica em idle.mainQuestSeals[mapa]; o item também entra
// na mochila, então o Cristal Roxo obtido no MP50 serve para a Forja de Stones.
export type MainQuestSealDef = {
  map: string;
  itemId: string;
  itemLabel: string;
  sealLabel: string;
  chapter: string;
};

export const MAIN_QUEST_SEALS: Record<string, MainQuestSealDef> = {
  rota1: {
    map: "rota1", itemId: "cr_green", itemLabel: "Cristal Verde",
    sealLabel: "Selo da Promessa", chapter: "Promessa",
  },
  bobo_rota2: {
    map: "bobo_rota2", itemId: "cr_yellow", itemLabel: "Cristal Amarelo",
    sealLabel: "Selo da Trilha", chapter: "Promessa",
  },
  bobo_uuid: {
    map: "bobo_uuid", itemId: "cog_brown", itemLabel: "Cogumelo Marrom",
    sealLabel: "Selo da Selva", chapter: "Floresta",
  },
  bobo_transicao: {
    map: "bobo_transicao", itemId: "cr_purple", itemLabel: "Cristal Roxo",
    sealLabel: "Selo Espectral", chapter: "Guardião",
  },
  bobo_g11ds: {
    map: "bobo_g11ds", itemId: "cog_orange", itemLabel: "Cogumelo Laranja",
    sealLabel: "Selo Ancestral", chapter: "Guardião",
  },
  bobo_rota_gelo: {
    map: "bobo_rota_gelo", itemId: "cr_blue", itemLabel: "Cristal Azul",
    sealLabel: "Selo da Geada", chapter: "Safari",
  },
  bobo_transicao_gelo: {
    map: "bobo_transicao_gelo", itemId: "cr_prisma", itemLabel: "Cristal Prismático",
    sealLabel: "Selo do Dragão Glacial", chapter: "Ancestral",
  },
  bobo_mmmm: {
    map: "bobo_mmmm", itemId: "cog_red", itemLabel: "Cogumelo Vermelho",
    sealLabel: "Selo da Caverna", chapter: "Reservado",
  },
};

export const MAIN_QUEST_SEAL_DROP_CHANCE = 0.02;
export const mainQuestSealForMap = (map: string | undefined | null): MainQuestSealDef | null =>
  (map && MAIN_QUEST_SEALS[map]) || null;

export function canDropMainQuestSeal(map: string, owned: number, used: boolean): boolean {
  return !!MAIN_QUEST_SEALS[map] && !used && owned < 1;
}
