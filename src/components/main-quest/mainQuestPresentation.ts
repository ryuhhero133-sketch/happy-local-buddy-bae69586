// Read-only presentation of the existing saga. Never grants or saves anything.
import {
  SAGA_NPCS, SAGA_STAGES, freshSaga,
  type SagaNpcId, type SagaObjective, type SagaProgress, type SagaStage,
} from "@/game/saga";

export const MAIN_QUEST_PREVIEW_ACCOUNT_ID = "16d47359-8fbb-4a81-9596-918b2d53b75b";
export const canPreviewMainQuest = (accountId?: string | null) =>
  accountId === MAIN_QUEST_PREVIEW_ACCOUNT_ID;

export type MainQuestThemeId = "sunset" | "forest" | "guardian" | "safari" | "ancestral" | "ruby";
export const MAIN_QUEST_CHAPTERS: { npc: SagaNpcId; theme: MainQuestThemeId }[] = [
  { npc: "boby", theme: "sunset" },
  { npc: "san", theme: "forest" },
  { npc: "nanizinha", theme: "guardian" },
  { npc: "payka", theme: "safari" },
  { npc: "pan", theme: "ancestral" },
];
export const MAIN_QUEST_PAGE_SIZE = 3;
export const MAIN_QUEST_ROMANS = ["I", "II", "III", "IV", "V"];
export type MainQuestSnapshot = {
  progress?: SagaProgress | null;
  items: Readonly<Record<string, number>>;
  currentMap: string;
};
export type MainQuestStageView = {
  stage: SagaStage;
  globalIndex: number;
  chapterIndex: number;
  status: "complete" | "active" | "locked";
  current: number;
  target: number;
  percent: number;
  ready: boolean;
  requiresDialogue: boolean;
};

const nonnegative = (value: number | undefined) =>
  typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;

function objectiveProgress(objective: SagaObjective, snapshot: MainQuestSnapshot) {
  const progress = snapshot.progress ?? freshSaga();
  switch (objective.kind) {
    case "kill": case "capture": case "feed_pet": case "feed_trainer":
      return { current: nonnegative(progress.count), target: objective.count, requiresDialogue: false };
    case "item":
      return { current: nonnegative(snapshot.items[objective.itemId]), target: objective.qty, requiresDialogue: false };
    case "visit":
      return { current: snapshot.currentMap === objective.map ? 1 : 0, target: 1, requiresDialogue: false };
    default:
      // A conversation is not completed just because its window was inspected.
      return { current: 0, target: 1, requiresDialogue: true };
  }
}

export function mainQuestStages(snapshot: MainQuestSnapshot, npc: SagaNpcId): MainQuestStageView[] {
  const progress = snapshot.progress ?? freshSaga();
  return SAGA_STAGES.map((stage, globalIndex) => ({ stage, globalIndex }))
    .filter(entry => entry.stage.npc === npc)
    .map(({ stage, globalIndex }, chapterIndex) => {
      const complete = progress.finished || !!progress.claimed?.[stage.id] || globalIndex < progress.stage;
      const active = !complete && globalIndex === progress.stage;
      const values = objectiveProgress(stage.objective, snapshot);
      const current = complete ? values.target : active ? Math.min(values.current, values.target) : 0;
      return {
        stage, globalIndex, chapterIndex, status: complete ? "complete" : active ? "active" : "locked",
        current, target: values.target, percent: Math.min(100, current / Math.max(1, values.target) * 100),
        ready: active && !values.requiresDialogue && current >= values.target,
        requiresDialogue: values.requiresDialogue,
      };
    });
}

export function currentMainQuestChapter(progress?: SagaProgress | null): SagaNpcId {
  return SAGA_STAGES[progress?.stage ?? 0]?.npc ?? "pan";
}

export function mainQuestAction(snapshot: MainQuestSnapshot, selected: MainQuestStageView | undefined) {
  const progress = snapshot.progress ?? freshSaga();
  if (progress.finished) return { label: "JORNADA CONCLUÍDA", disabled: true, target: null };
  if (progress.stage >= SAGA_STAGES.length) {
    return { label: "FAZER A ESCOLHA FINAL", disabled: false, target: "choice" as const };
  }
  if (!selected || selected.status === "locked") return { label: "ETAPA BLOQUEADA", disabled: true, target: null };
  if (selected.status === "complete") return { label: "RECOMPENSA RECEBIDA", disabled: true, target: null };
  // Only navigates to the existing NPC flow. No direct claim callback here.
  return {
    label: selected.ready ? `ENTREGAR A ${SAGA_NPCS[selected.stage.npc].name}` : "CONTINUAR JORNADA",
    disabled: false, target: selected.stage.npc,
  };
}

export const MAIN_QUEST_ITEM_NAMES: Record<string, string> = {
  pokeball: "Pokébola", greatball: "Great Ball", ultraball: "Ultra Ball", masterball: "Master Ball",
  orb_xp_minor: "Orb Menor", orb_xp_major: "Orb Maior", orb_xp_supreme: "Orb Supremo",
  orb_team: "Orb de Time", fruta: "Fruta", suco: "Suco", refeicao: "Refeição Completa",
  morango: "Morango", potion: "Poção", revive: "Revive",
};
