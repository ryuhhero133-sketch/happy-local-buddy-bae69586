import { useId, useState, type CSSProperties } from "react";
import { publicMapName } from "@/game/mapLabels";
import {
  SHINY_CHEST_ODDS, SHINY_MAIN_QUESTS, SHINY_MAIN_QUEST_BONUS, SHINY_MAIN_QUEST_CHAPTERS,
  shinyQuestSpeciesName, type ShinyQuestDef, type ShinyQuestState, type ShinyQuestReceipt,
} from "@/game/shinyMainQuest";
import chestGreen from "@/ambiente/map/bb/bau_verde.webp";
import chestEpic from "@/ambiente/map/bb/bau_epic.webp";
import { QuestPixelIcon } from "./MainQuestPanel";
import { MAIN_QUEST_PAGE_SIZE, MAIN_QUEST_ROMANS, type MainQuestThemeId } from "./mainQuestPresentation";
import { MAIN_QUEST_THEMES } from "./mainQuestThemes";
import { SHINY_MAIN_QUEST_SPRITES } from "./shinyMainQuestSprites";
import { MAIN_QUEST_SEALS } from "@/game/mainQuestSeals";
import { MAIN_QUEST_SEAL_SPRITES } from "./mainQuestSealSprites";
import redCrystal from "@/assets/materials/cristal-red.png";

export type ShinyMainQuestPanelData = {
  state: ShinyQuestState | null;
  loading: boolean;
  busy: boolean;
  message: string;
  vip: boolean;
  sealInventory: Record<string, number>;
  readyCaptureUid?: string;
  onComplete: (questId: string) => void;
  onOpenChest: (questId: string) => Promise<ShinyQuestReceipt | null>;
  onRetry: () => void;
};
type Status = "complete" | "active" | "locked";
const questStatus = (quest: ShinyQuestDef, state: ShinyQuestState | null): Status =>
  state?.completed[quest.id] ? "complete" : SHINY_MAIN_QUESTS[state?.stage ?? -1]?.id === quest.id ? "active" : "locked";
const chestName = (kind: "green" | "epic") => `Baú ${kind === "epic" ? "Épico" : "Verde"}`;

function ShinyChest({ quest, state, selected, busy, onSelect }: {
  quest: ShinyQuestDef; state: ShinyQuestState | null; selected: boolean; busy: boolean; onSelect: () => void;
}) {
  const id = useId();
  const completion = state?.completed[quest.id];
  const odds = SHINY_CHEST_ODDS[quest.chestKind];
  const epic = quest.chestKind === "epic";
  return <button type="button"
    className={`mq-reward mq-shiny-chest is-${epic ? "epic" : "uncommon"}${completion?.opened ? " is-received" : completion ? " is-ready" : " is-locked"}${selected ? " is-selected" : ""}`}
    style={{ "--reward-glow": epic ? "#dc99ff" : "#a7eb77" } as CSSProperties}
    onClick={onSelect} aria-pressed={selected} disabled={busy}
    aria-label={`Missão ${SHINY_MAIN_QUESTS.indexOf(quest) + 1}: ${chestName(quest.chestKind)}${completion?.opened ? ", já aberto" : completion ? ", pronto para abrir" : ", bloqueado"}`}
    aria-describedby={id}>
    <span className="mq-reward__inner">
      <span className="mq-reward__stage">{String(SHINY_MAIN_QUESTS.indexOf(quest) + 1).padStart(2, "0")}</span>
      <span className="mq-reward__quantity">×1</span>
      <span className="mq-reward__art"><img src={epic ? chestEpic : chestGreen} width={64} height={64} alt="" draggable={false} /></span>
      <strong>{chestName(quest.chestKind)}</strong>
      <span className="mq-reward__note">{completion?.opened ? "✓ Recebido" : completion ? "Baú liberado" : "Ao capturar"}</span>
    </span>
    <span className="mq-reward__tooltip" role="tooltip" id={id}>
      <strong>{chestName(quest.chestKind)} · 1 prêmio</strong>
      <span>Master Ball: {odds.masterball}% · 20 Ultra Balls: {odds.ultraball}%</span>
      <span>1 Orb XP {epic ? "Maior" : "Menor"}: {odds.orb}%</span>
      <span>1 Livro ATK {epic ? "Arcano" : ""}: {odds.book}%</span>
      <span>Montaria 30 dias: {odds.mount}%</span>
      <span>Inicial/Eevee normal, nv.1: {odds.pokemon}%</span>
      <span>1 Stone elemental aleatória: {odds.stone}%</span>
      {completion?.reward && <span>Recebido: {completion.reward.label}</span>}
    </span>
  </button>;
}

/** Presentation only. All progress, crystal credit and chest RNG come from the server. */
export function ShinyMainQuestPanel(props: ShinyMainQuestPanelData & { onHunt: () => void }) {
  const initial = Math.min(4, Math.floor((props.state?.stage ?? 0) / 4));
  const [chapter, setChapter] = useState(initial);
  const [page, setPage] = useState(() => Math.floor(((props.state?.stage ?? 0) % 4) / MAIN_QUEST_PAGE_SIZE));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [themeOverride, setThemeOverride] = useState<MainQuestThemeId | "auto">("auto");
  const quests = SHINY_MAIN_QUESTS.filter(quest => quest.chapter === chapter);
  const visible = quests.slice(page * MAIN_QUEST_PAGE_SIZE, (page + 1) * MAIN_QUEST_PAGE_SIZE);
  const selected = visible.find(quest => quest.id === selectedId)
    ?? visible.find(quest => questStatus(quest, props.state) === "active") ?? visible[0];
  const status = selected ? questStatus(selected, props.state) : "locked";
  const completion = props.state?.completed[selected?.id];
  const captureReady = status === "active" && !!props.readyCaptureUid;
  const seal = selected ? MAIN_QUEST_SEALS[selected.map] : null;
  const sealUsed = !!props.state?.seals?.[selected?.map ?? ""];
  const sealCount = props.sealInventory[selected?.map ?? ""] ?? 0;
  const sealReady = !seal || sealUsed || sealCount > 0;
  const ready = captureReady && sealReady;
  const themeId = themeOverride === "auto" ? SHINY_MAIN_QUEST_CHAPTERS[chapter].theme : themeOverride;
  const theme = MAIN_QUEST_THEMES[themeId];
  const bonus = props.vip ? SHINY_MAIN_QUEST_BONUS.vip : SHINY_MAIN_QUEST_BONUS.standard;
  const unavailable = !props.state && !props.loading;
  const actionLabel = props.loading ? "CARREGANDO CAMPANHA…" : props.busy ? "CONFIRMANDO…"
    : unavailable ? "TENTAR NOVAMENTE"
      : completion ? completion.opened ? "RECOMPENSA RECEBIDA" : "ABRIR BAÚ"
        : status === "locked" ? "MISSÃO BLOQUEADA"
          : captureReady && !sealReady ? "OBTER SELO DO MATO"
            : ready ? "CONCLUIR CAPTURA" : "CONTINUAR CAÇADA";
  const disabled = props.loading || props.busy || (!unavailable && (status === "locked" || !!completion?.opened));
  const changeChapter = (next: number) => {
    setChapter(next); setSelectedId(null);
    const active = questsForChapter(next).findIndex(quest => questStatus(quest, props.state) === "active");
    setPage(Math.floor(Math.max(0, active) / MAIN_QUEST_PAGE_SIZE));
  };
  return <div className="mq-main mq-main--shiny" data-theme={themeId}
    style={{ "--mq-theme-accent": theme.accent, "--mq-theme-muted": theme.muted } as CSSProperties}
    aria-busy={props.loading || props.busy}>
    <div className="mq-chapter-nav" aria-label="Capítulos de captura shiny">
      {SHINY_MAIN_QUEST_CHAPTERS.map((entry, index) => <button key={entry.label} type="button"
        className={chapter === index ? "is-current" : ""} aria-pressed={chapter === index}
        onClick={() => changeChapter(index)}><span>{MAIN_QUEST_ROMANS[index]}</span>{entry.label}</button>)}
    </div>
    <div className="mq-hero">
      <div className="mq-banner">
        <img key={themeId} src={theme.banner} width={1536} height={theme.bannerHeight} alt={`Banner ${theme.title}`} draggable={false} />
        <span className="mq-banner__spark mq-banner__spark--one" aria-hidden="true">✦</span>
        <span className="mq-banner__spark mq-banner__spark--two" aria-hidden="true">✧</span>
      </div>
      <div className="mq-hero__copy">
        <div className="mq-title-ribbon"><span aria-hidden="true">❧</span><h2>{theme.title}</h2><span aria-hidden="true">❧</span></div>
        <p className="mq-narrative">Shinies reais dos matos GBA · dificuldade de mítico</p>
        <div className="mq-saga-caption"><span>CAÇADORES DO BRILHO</span><span>{props.state?.stage ?? 0}/20 capturas concluídas</span></div>
      </div>
    </div>
    <section className="mq-progress" aria-labelledby="mq-shiny-progress">
      <h3 className="mq-section-label" id="mq-shiny-progress"><QuestPixelIcon kind="scroll" />CAPTURAS SHINY<span aria-hidden="true">◆</span></h3>
      <div className="mq-progress__stages">
        {visible.map(quest => {
          const entryStatus = questStatus(quest, props.state);
          const captured = entryStatus === "complete" || entryStatus === "active" && !!props.readyCaptureUid;
          const label = entryStatus === "complete" ? "Concluída" : entryStatus === "locked" ? "Bloqueada" : captured ? "Pronta para concluir" : "Em caçada";
          return <button type="button" key={quest.id} onClick={() => setSelectedId(quest.id)}
            className={`mq-stage mq-shiny-stage is-${entryStatus}${selected.id === quest.id ? " is-selected" : ""}`}
            aria-pressed={selected.id === quest.id} aria-label={`${shinyQuestSpeciesName(quest.species)} em ${publicMapName(quest.map)}: ${label}`}>
            <span className={`mq-stage__portrait${captured ? " is-caught" : ""}`} aria-hidden="true"
              style={{ backgroundImage: `url("${SHINY_MAIN_QUEST_SPRITES[quest.species]}")` }} />
            <span className="mq-stage__body">
              <span className="mq-stage__heading"><strong>{String(SHINY_MAIN_QUESTS.indexOf(quest) + 1).padStart(2, "0")} · {shinyQuestSpeciesName(quest.species)}</strong><span className="mq-stage__crystal" title={`Recompensa: ${props.state?.completed[quest.id]?.bonus ?? bonus} Cristais Vermelhos`}><img src={redCrystal} alt="" />+{props.state?.completed[quest.id]?.bonus ?? bonus}</span><span className="mq-stage__status">{label}</span></span>
              <span className="mq-stage__objective"><span>Capture no mato de <b>{publicMapName(quest.map)}</b></span><b>{captured ? 1 : 0} <span>/</span> 1</b></span>
              <span className="mq-stage__meter" role="progressbar" aria-label={`Captura de ${shinyQuestSpeciesName(quest.species)}`}
                aria-valuemin={0} aria-valuemax={1} aria-valuenow={captured ? 1 : 0}>
                <span style={{ width: captured ? "100%" : "0%" }} />
              </span>
            </span>
          </button>;
        })}
      </div>
      <div className="mq-stage-pagination">
        <button type="button" disabled={page === 0} aria-label="Etapas anteriores" onClick={() => { setPage(page - 1); setSelectedId(null); }}>‹</button>
        <span>Missões {chapter * 4 + page * MAIN_QUEST_PAGE_SIZE + 1}–{chapter * 4 + Math.min((page + 1) * MAIN_QUEST_PAGE_SIZE, quests.length)} de 20</span>
        <button type="button" disabled={(page + 1) * MAIN_QUEST_PAGE_SIZE >= quests.length} aria-label="Próximas etapas" onClick={() => { setPage(page + 1); setSelectedId(null); }}>›</button>
      </div>
    </section>
    <section className="mq-rewards" aria-labelledby="mq-shiny-rewards">
      <h3 className="mq-section-label mq-section-label--gold" id="mq-shiny-rewards"><QuestPixelIcon kind="gift" />BAÚS & CRISTAIS<span aria-hidden="true">✦</span></h3>
      <p className="mq-rewards__caption">1 baú por missão · Master Ball 3%</p>
      <div className="mq-rewards__grid">
        {visible.map(quest => <ShinyChest key={quest.id} quest={quest} state={props.state} busy={props.busy}
          selected={selected.id === quest.id} onSelect={() => setSelectedId(quest.id)} />)}
      </div>
      <p className="mq-shiny-bonus"><img className="mq-crystal-icon" src={redCrystal} alt="Cristal Vermelho" /><strong>+{completion?.bonus ?? bonus} Cristais Vermelhos</strong><span>{completion ? "Já creditados nesta missão" : "VIP: 200 · sem VIP: 25 por missão"}
        {seal && <span title={seal.sealLabel}> · <img className="mq-seal-icon" src={MAIN_QUEST_SEAL_SPRITES[seal.itemId]} alt="" /> Selo: {sealUsed ? "liberado" : `${sealCount}/1`}</span>}
      </span></p>
    </section>
    <footer className="mq-main__footer">
      <p className="mq-next-step" role="status" aria-live="polite">
        {props.message || (props.loading ? "Buscando seu progresso salvo…"
          : props.state?.stage === 20 ? "20 shinies conquistados! Abra os baús restantes nos capítulos."
            : captureReady && !sealReady && seal ? <>Capture concluída! Agora farme o <b>{seal.sealLabel}</b> no mato de <b>{publicMapName(selected.map)}</b> (2% por abate).</>
              : selected.special ? <>{selected.special} Capture somente com a missão ativa.</>
                : <>Capture um novo <b>{shinyQuestSpeciesName(selected.species)}</b> em <b>{publicMapName(selected.map)}</b>. Compras, ovos e capturas anteriores não contam.</>)}
      </p>
      <button type="button" className="mq-continue" disabled={disabled} onClick={() => {
        if (disabled) return;
        if (unavailable) props.onRetry();
        else if (completion && !completion.opened) props.onOpenChest(selected.id);
        else if (captureReady && !sealReady) props.onHunt();
        else if (ready) { setSelectedId(selected.id); props.onComplete(selected.id); }
        else props.onHunt();
      }}><span className="mq-continue__ornament" aria-hidden="true">◈</span><strong>{actionLabel}</strong><QuestPixelIcon kind="arrow" /><span className="mq-continue__ornament" aria-hidden="true">◈</span></button>
      <div className="mq-theme-picker">
        <span><i aria-hidden="true" />PRÉVIA PESSOAL · NISSAN KLOW</span>
        <label>Tema visual<select aria-label="Tema visual da Main Quest" value={themeOverride}
          onChange={event => setThemeOverride(event.target.value as MainQuestThemeId | "auto")}>
          <option value="auto">Do capítulo</option>
          {Object.entries(MAIN_QUEST_THEMES).map(([id, value]) => <option key={id} value={id}>{value.title}</option>)}
        </select></label>
      </div>
    </footer>
  </div>;
}
const questsForChapter = (chapter: number) => SHINY_MAIN_QUESTS.filter(quest => quest.chapter === chapter);
