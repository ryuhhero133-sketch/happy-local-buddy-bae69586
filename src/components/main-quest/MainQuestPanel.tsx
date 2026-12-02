import { useId, useState, type CSSProperties } from "react";
import { SAGA_NPCS, SAGA_STAGES, type SagaNpcId } from "@/game/saga";
import { publicMapName } from "@/game/mapLabels";
import { INVENTORY_TIERS, inventoryRarity } from "@/components/inventory/inventoryModel";
import {
  MAIN_QUEST_CHAPTERS, MAIN_QUEST_ITEM_NAMES, MAIN_QUEST_PAGE_SIZE, MAIN_QUEST_ROMANS,
  currentMainQuestChapter, mainQuestAction, mainQuestStages,
  type MainQuestSnapshot, type MainQuestStageView, type MainQuestThemeId,
} from "./mainQuestPresentation";
import { MAIN_QUEST_THEMES } from "./mainQuestThemes";
import { MAIN_QUEST_REWARD_SPRITES } from "./mainQuestRewardSprites";
import type { ShinyMainQuestPanelData } from "./ShinyMainQuestPanel";

export type MainQuestPanelData = MainQuestSnapshot & {
  itemImages?: Record<string, string>;
  onContinue: (npc: SagaNpcId | "choice") => void;
  /** Independent capture campaign; the original saga remains untouched. */
  shiny?: ShinyMainQuestPanelData;
};

type Glyph = "scroll" | "gift" | "check" | "lock" | "crystal" | "arrow" | "sword" | "coin" | "close";
const GLYPHS: Record<Glyph, string> = {
  scroll: "M3 1h8v2h1v10H4v1H1v-3h2V3H1V1h2zm2 2v8h4V3zm1 1h3v1H6zm0 3h3v1H6z",
  gift: "M2 5h10v3h-1v5H3V8H2zm4 0V3H4V1h3v2h1V1h3v2H9v2H7V3H6zm0 2v5h2V7z",
  check: "M5 1h4v1h2v2h1v6h-1v2H9v1H5v-1H3v-2H2V4h1V2h2zm-1 6v2h1v1h2V8h1V7h1V5H7v2H6v1H5V7z",
  lock: "M4 1h6v1h1v4h1v7H2V6h1V2h1zm1 2v3h4V3zM6 8v3h2V8z",
  crystal: "M7 0h1v1h1v2h1v2h2v2h1v1h-1v2h-2v2H9v1H8v1H7v-1H6v-2H4V9H2V7h1V5h2V3h1V1h1zm0 3v7h1V3z",
  arrow: "M4 2h2v1h1v1h1v1h1v1h1v2H9v1H8v1H7v1H6v1H4v-2h1V9h1V8h1V6H6V5H5V4H4z",
  sword: "M10 1h3v3h-1v1h-1v1h-1v1H9v1H8v1h1v2H7v-1H6v1H5v1H4v1H2v-2h1v-1h1V9h1V8H4V6h2v1h1V6h1V5h1V4h1z",
  coin: "M5 1h4v1h2v2h1v6h-1v2H9v1H5v-1H3v-2H2V4h1V2h2zm1 2v1H5v5h1v1h3V8H7V6h2V4H7V3z",
  close: "M2 1h2v1h1v1h1v1h1V3h1V2h1V1h2v2h-1v1H9v1H8v1h1v1h1v1h1v2H9V9H8V8H7V7H6v1H5v1H4v1H2V8h1V7h1V6h1V5H4V4H3V3H2z",
};

export function QuestPixelIcon({ kind, className = "" }: { kind: Glyph; className?: string }) {
  return <svg className={`mq-glyph ${className}`} viewBox="0 0 14 14" aria-hidden="true" focusable="false" shapeRendering="crispEdges">
    <path d={GLYPHS[kind]} fill="currentColor" fillRule="evenodd" />
  </svg>;
}

const number = (value: number) => value.toLocaleString("pt-BR");
const statusLabel = (entry: MainQuestStageView) => entry.status === "complete"
  ? "Concluído" : entry.status === "locked" ? "Bloqueado" : entry.ready ? "Pronto para entregar" : "Em andamento";

function QuestStage({ entry, selected, onSelect }: {
  entry: MainQuestStageView; selected: boolean; onSelect: () => void;
}) {
  return <button type="button" className={`mq-stage is-${entry.status}${selected ? " is-selected" : ""}`}
    onClick={onSelect} aria-pressed={selected}
    aria-label={`${entry.stage.title}: ${statusLabel(entry)}, ${entry.current} de ${entry.target}`}>
    <span className={`mq-stage__seal is-${entry.status}`}>
      <QuestPixelIcon kind={entry.status === "complete" ? "check" : entry.status === "locked" ? "lock" : "crystal"} />
    </span>
    <span className="mq-stage__body">
      <span className="mq-stage__heading">
        <strong><span>{MAIN_QUEST_ROMANS[entry.chapterIndex]}</span> — {entry.stage.title}</strong>
        <span className="mq-stage__status">{statusLabel(entry)}</span>
      </span>
      <span className="mq-stage__objective">
        <span>{entry.stage.objectiveLabel}</span>
        <b>{number(entry.current)} <span>/</span> {number(entry.target)}</b>
      </span>
      <span className="mq-stage__meter" role="progressbar" aria-label={`Progresso: ${entry.stage.title}`}
        aria-valuemin={0} aria-valuemax={entry.target} aria-valuenow={entry.current}
        aria-valuetext={`${entry.current} de ${entry.target} — ${statusLabel(entry)}`}>
        <span style={{ width: `${entry.percent}%` } as CSSProperties} />
        {entry.status === "active" && <i aria-hidden="true">✦</i>}
      </span>
    </span>
  </button>;
}

function RewardSlot({ itemId, quantity, image, entry, selected, onSelect }: {
  itemId: string; quantity: number; image?: string; entry: MainQuestStageView; selected: boolean; onSelect: () => void;
}) {
  const tooltipId = useId();
  const claimed = entry.status === "complete";
  const locked = entry.status === "locked";
  const name = itemId === "gold" ? "Ouro" : MAIN_QUEST_ITEM_NAMES[itemId] ?? itemId.replaceAll("_", " ");
  const rarity = inventoryRarity(itemId);
  const tier = INVENTORY_TIERS[rarity];
  const sprite = MAIN_QUEST_REWARD_SPRITES[itemId] ?? image;
  return <button type="button" className={`mq-reward is-${rarity}${claimed ? " is-received" : ""}${locked ? " is-locked" : ""}${selected ? " is-selected" : ""}`}
    style={{ "--reward-glow": tier.color } as CSSProperties}
    onClick={onSelect} aria-pressed={selected}
    aria-label={`Etapa ${MAIN_QUEST_ROMANS[entry.chapterIndex]}: ${name}, quantidade ${quantity}${claimed ? ", já recebido" : ""}`} aria-describedby={tooltipId}>
    <span className="mq-reward__inner">
      <span className="mq-reward__stage">{MAIN_QUEST_ROMANS[entry.chapterIndex]}</span>
      <span className="mq-reward__quantity">×{number(quantity)}</span>
      <span className="mq-reward__art">
        {itemId === "gold" ? <QuestPixelIcon kind="coin" />
          : sprite ? <img src={sprite} width={64} height={64} alt="" draggable={false} />
            : <QuestPixelIcon kind="gift" />}
      </span>
      <strong>{name}</strong>
      <span className="mq-reward__note">{claimed ? "✓ Recebido" : locked ? "Bloqueado" : "Etapa atual"}</span>
    </span>
    <span className="mq-reward__tooltip" role="tooltip" id={tooltipId}>
      <strong>{name} ×{number(quantity)}</strong>
      <span className="mq-reward__rarity">{itemId === "gold" ? "Moeda" : tier.label}</span>
      <span>Etapa {MAIN_QUEST_ROMANS[entry.chapterIndex]} — {entry.stage.title}</span>
      <span>{claimed ? "Esta recompensa já foi recebida." : locked ? "Conclua as etapas anteriores para liberar." : "Entregue o objetivo e converse com o NPC para receber."}</span>
    </span>
  </button>;
}

export function MainQuestPanel({ progress, currentMap, items, itemImages, onContinue }: MainQuestPanelData) {
  const currentChapter = currentMainQuestChapter(progress);
  const [chapter, setChapter] = useState<SagaNpcId>(currentChapter);
  const [page, setPage] = useState(() => {
    const current = mainQuestStages({ progress, currentMap, items }, currentChapter).find(entry => entry.status === "active");
    return Math.floor((current?.chapterIndex ?? 0) / MAIN_QUEST_PAGE_SIZE);
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [themeOverride, setThemeOverride] = useState<MainQuestThemeId | "auto">("auto");
  const snapshot = { progress, currentMap, items };
  const entries = mainQuestStages(snapshot, chapter);
  const visible = entries.slice(page * MAIN_QUEST_PAGE_SIZE, (page + 1) * MAIN_QUEST_PAGE_SIZE);
  const selected = visible.find(entry => entry.stage.id === selectedId)
    ?? visible.find(entry => entry.status === "active") ?? visible[0];
  const themeId = themeOverride === "auto"
    ? MAIN_QUEST_CHAPTERS.find(entry => entry.npc === chapter)!.theme : themeOverride;
  const theme = MAIN_QUEST_THEMES[themeId];
  const action = mainQuestAction(snapshot, selected);
  const claimedCount = SAGA_STAGES.filter((stage, index) =>
    progress?.finished || progress?.claimed?.[stage.id] || index < (progress?.stage ?? 0)).length;
  const changeChapter = (npc: SagaNpcId) => {
    setChapter(npc);
    setSelectedId(null);
    const active = mainQuestStages(snapshot, npc).find(entry => entry.status === "active");
    setPage(Math.floor((active?.chapterIndex ?? 0) / MAIN_QUEST_PAGE_SIZE));
  };
  return <div className="mq-main" data-theme={themeId}
    style={{ "--mq-theme-accent": theme.accent, "--mq-theme-muted": theme.muted } as CSSProperties}>
    <div className="mq-chapter-nav" aria-label="Capítulos da saga">
      {MAIN_QUEST_CHAPTERS.map((entry, index) => <button type="button" key={entry.npc}
        className={chapter === entry.npc ? "is-current" : ""} aria-pressed={chapter === entry.npc}
        onClick={() => changeChapter(entry.npc)}>
        <span>{MAIN_QUEST_ROMANS[index]}</span>{SAGA_NPCS[entry.npc].name}
      </button>)}
    </div>
    <div className="mq-hero">
      <div className="mq-banner">
        <img key={themeId} src={theme.banner} width={1536} height={theme.bannerHeight} alt={`Banner ${theme.title}`} draggable={false} />
        <span className="mq-banner__spark mq-banner__spark--one" aria-hidden="true">✦</span>
        <span className="mq-banner__spark mq-banner__spark--two" aria-hidden="true">✧</span>
      </div>
      <div className="mq-hero__copy">
        <div className="mq-title-ribbon">
          <span aria-hidden="true">❧</span>
          <h2>{theme.title}</h2>
          <span aria-hidden="true">❧</span>
        </div>
        <p className="mq-narrative"><span aria-hidden="true">✦</span>{theme.subtitle}<span aria-hidden="true">✦</span></p>
        <div className="mq-saga-caption">
          <span>AS MEMÓRIAS APAGADAS</span>
          <span>{claimedCount}/{SAGA_STAGES.length} etapas concluídas</span>
        </div>
      </div>
    </div>

    <section className="mq-progress" aria-labelledby="mq-progress-title">
      <h3 className="mq-section-label" id="mq-progress-title"><QuestPixelIcon kind="scroll" />PROGRESSO DA MISSÃO<span aria-hidden="true">◆</span></h3>
      <div className="mq-progress__stages">
        {visible.map(entry => <QuestStage key={entry.stage.id} entry={entry}
          selected={selected?.stage.id === entry.stage.id} onSelect={() => setSelectedId(entry.stage.id)} />)}
      </div>
      <div className="mq-stage-pagination">
        <button type="button" disabled={page === 0} aria-label="Etapas anteriores" onClick={() => { setPage(page - 1); setSelectedId(null); }}>‹</button>
        <span>Etapas {page * MAIN_QUEST_PAGE_SIZE + 1}–{Math.min((page + 1) * MAIN_QUEST_PAGE_SIZE, entries.length)} de {entries.length}</span>
        <button type="button" disabled={(page + 1) * MAIN_QUEST_PAGE_SIZE >= entries.length} aria-label="Próximas etapas" onClick={() => { setPage(page + 1); setSelectedId(null); }}>›</button>
      </div>
    </section>

    <section className="mq-rewards" aria-labelledby="mq-rewards-title">
      <h3 className="mq-section-label mq-section-label--gold" id="mq-rewards-title"><QuestPixelIcon kind="gift" />RECOMPENSAS EXCLUSIVAS<span aria-hidden="true">✦</span></h3>
      <p className="mq-rewards__caption">Recompensas reais destas etapas · selecione um slot para ver a etapa</p>
      <div className="mq-rewards__grid">
        {visible.flatMap(entry => entry.stage.reward.map((reward, index) => <RewardSlot key={`${entry.stage.id}-${index}`}
          itemId={reward.kind === "gold" ? "gold" : reward.itemId} quantity={reward.qty}
          image={reward.kind === "item" ? itemImages?.[reward.itemId] : undefined}
          entry={entry} selected={selected?.stage.id === entry.stage.id}
          onSelect={() => setSelectedId(entry.stage.id)} />))}
      </div>
    </section>

    <footer className="mq-main__footer">
      <p className="mq-next-step">
        {progress?.finished ? "Suas escolhas e recompensas continuam preservadas."
          : action.target === "choice" ? "Cinco começaram. Dois continuarão. Faça sua escolha no diálogo original."
            : selected ? <><span className="mq-next-step__objective">{selected.stage.objectiveLabel} · </span>Fale com <b>{SAGA_NPCS[selected.stage.npc].name}</b> em {publicMapName(SAGA_NPCS[selected.stage.npc].map)}.</> : null}
      </p>
      <button type="button" className="mq-continue" disabled={action.disabled}
        onClick={() => { if (!action.disabled && action.target) onContinue(action.target); }}>
        <span className="mq-continue__ornament" aria-hidden="true">◈</span>
        <strong>{action.label}</strong><QuestPixelIcon kind="arrow" />
        <span className="mq-continue__ornament" aria-hidden="true">◈</span>
      </button>
      <div className="mq-theme-picker">
        <span><i aria-hidden="true" />PRÉVIA PESSOAL · NISSAN KLOW</span>
        <label>Tema visual
          <select aria-label="Tema visual da Main Quest" value={themeOverride}
            onChange={event => setThemeOverride(event.target.value as MainQuestThemeId | "auto")}>
            <option value="auto">Do capítulo</option>
            {Object.entries(MAIN_QUEST_THEMES).map(([id, value]) => <option key={id} value={id}>{value.title}</option>)}
          </select>
        </label>
      </div>
    </footer>
  </div>;
}
