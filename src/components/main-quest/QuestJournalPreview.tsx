import { useEffect, useId, useRef, useState } from "react";
import type { CaptureQuestView } from "@/components/hud/CaptureQuestHud";
import { CAPTURE_QUEST_MILESTONES, type CaptureChestReward, type CaptureChestView } from "@/game/captureQuests";
import ballIcon from "@/assets/items/icon-pokeball.webp";
import chestGreen from "@/ambiente/map/bb/bau_verde.webp";
import chestEpic from "@/ambiente/map/bb/bau_epic.webp";
import foliage from "@/assets/main-quest/foliage.svg";
import { MainQuestPanel, QuestPixelIcon, type MainQuestPanelData } from "./MainQuestPanel";
import { ShinyMainQuestPanel } from "./ShinyMainQuestPanel";
import { captureQuestLocation } from "@/game/grassZoneMaps";
import type { ShinyQuestReceipt } from "@/game/shinyMainQuest";
import "./main-quest.css";

type Props = {
  mainQuest: MainQuestPanelData;
  quests: CaptureQuestView[];
  milestones: number[];
  chests?: CaptureChestView[];
  pokemonImages?: Record<string, string>;
  pokemonSheets?: Record<string, string>;
  reward: CaptureChestReward | ShinyQuestReceipt | null;
  onOpenChest: (chest: CaptureChestView) => void;
  onDismissReward: () => void;
  onClose: () => void;
};
const speciesName = (species: string) => species.replaceAll("_", " ").replace(/\b\w/g, letter => letter.toUpperCase());

export default function QuestJournalPreview(props: Props) {
  const [tab, setTab] = useState<"main" | "captures">("main");
  const root = useRef<HTMLElement>(null);
  const close = useRef(props.onClose);
  const reward = useRef(props.reward);
  const dismissReward = useRef(props.onDismissReward);
  const hadReward = useRef(false);
  close.current = props.onClose;
  reward.current = props.reward;
  dismissReward.current = props.onDismissReward;
  const prefix = useId();
  const completed = props.quests.filter(quest => quest.done).length;
  const total = props.quests.length;

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    root.current?.querySelector<HTMLElement>("[data-mq-close]")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault(); event.stopImmediatePropagation();
        if (reward.current) dismissReward.current(); else close.current();
      }
      if (event.key !== "Tab") return;
      const scope = root.current?.querySelector("[data-mq-reward-dialog]") ?? root.current;
      const elements = Array.from(scope?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), select, [tabindex="0"]',
      ) ?? []).filter(element => element.getClientRects().length > 0);
      const first = elements[0], last = elements[elements.length - 1];
      if (!first) return;
      if (event.shiftKey && (document.activeElement === first || !scope?.contains(document.activeElement))) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !scope?.contains(document.activeElement))) {
        event.preventDefault(); first.focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  useEffect(() => {
    if (props.reward) root.current?.querySelector<HTMLElement>("[data-mq-reward-dialog] button")?.focus();
    else if (hadReward.current) root.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    hadReward.current = !!props.reward;
  }, [props.reward]);

  const changeTab = (next: "main" | "captures") => {
    setTab(next);
    root.current?.querySelector(".mq-journal__scroll")?.scrollTo({ top: 0 });
  };
  return <div className="mq-backdrop" onClick={event => { if (event.target === event.currentTarget) props.onClose(); }}>
    <section ref={root} className={`mq-journal${tab === "main" ? " mq-journal--main" : ""}`} role="dialog" aria-modal="true" aria-labelledby={`${prefix}-title`}
      onKeyDown={event => { if (!event.ctrlKey && !event.metaKey && !event.altKey) event.stopPropagation(); }}
      onKeyUp={event => { if (!event.ctrlKey && !event.metaKey && !event.altKey) event.stopPropagation(); }}>
      <div className="mq-journal__frame" aria-hidden="true" />
      <div className="mq-corner mq-corner--tl" aria-hidden="true"><img src={foliage} alt="" /></div>
      <div className="mq-corner mq-corner--tr" aria-hidden="true"><img src={foliage} alt="" /></div>
      <div className="mq-corner mq-corner--bl" aria-hidden="true"><img src={foliage} alt="" /></div>
      <div className="mq-corner mq-corner--br" aria-hidden="true"><img src={foliage} alt="" /></div>
      <header className="mq-header">
        <div className="mq-header__ribbon" id={`${prefix}-title`}><QuestPixelIcon kind="scroll" /><span>MAIN QUEST</span></div>
        <div className="mq-header__crest" aria-hidden="true"><img src={ballIcon} alt="" draggable={false} /></div>
        <span className="mq-header__edition">POKE EMERALD SAGA</span>
        <button type="button" data-mq-close className="mq-close" onClick={props.onClose} aria-label="Fechar diário de missões"><QuestPixelIcon kind="close" /></button>
      </header>
      <div className="mq-tabs" role="tablist" aria-label="Diário de missões">
        <button type="button" role="tab" aria-selected={tab === "main"} id={`${prefix}-tab-main`}
          aria-controls={`${prefix}-panel-main`} tabIndex={tab === "main" ? 0 : -1}
          onClick={() => changeTab("main")} onKeyDown={event => {
            if (["ArrowLeft", "ArrowRight", "End"].includes(event.key)) {
              event.preventDefault(); changeTab("captures"); document.getElementById(`${prefix}-tab-captures`)?.focus();
            } else if (event.key === "Home") {
              event.preventDefault();
            }
          }}><QuestPixelIcon kind="scroll" />Main Quest<span className="mq-tabs__new">PRÉVIA</span></button>
        <button type="button" role="tab" aria-selected={tab === "captures"} id={`${prefix}-tab-captures`}
          aria-controls={`${prefix}-panel-captures`} tabIndex={tab === "captures" ? 0 : -1}
          onClick={() => changeTab("captures")} onKeyDown={event => {
            if (["ArrowLeft", "ArrowRight", "Home"].includes(event.key)) {
              event.preventDefault(); changeTab("main"); document.getElementById(`${prefix}-tab-main`)?.focus();
            } else if (event.key === "End") {
              event.preventDefault();
            }
          }}><img src={ballIcon} width={22} height={22} alt="" />Capturas 20<b>{completed}/{total}</b></button>
      </div>
      <div className="mq-journal__scroll" key={tab} role="tabpanel" tabIndex={0}
        id={`${prefix}-panel-${tab}`} aria-labelledby={`${prefix}-tab-${tab}`}>
        {tab === "main" ? props.mainQuest.shiny
          ? <ShinyMainQuestPanel key={props.mainQuest.shiny.state ? "ready" : "loading"} {...props.mainQuest.shiny} onHunt={props.onClose} />
          : <MainQuestPanel {...props.mainQuest} onContinue={npc => { props.onClose(); props.mainQuest.onContinue(npc); }} />
          : <div className="mq-captures">
            <div className="mq-title-ribbon"><span aria-hidden="true">✦</span><h2>As 20 Capturas</h2><span aria-hidden="true">✦</span></div>
            <p className="mq-narrative">Cada encontro escreve uma nova memória na sua jornada.</p>
            <div className="mq-captures__summary"><span>{completed} de {total} concluídas</span><span>Um baú a cada 5 missões</span></div>
            <div className="mq-captures__meter" role="progressbar" aria-label="Capturas concluídas"
              aria-valuemin={0} aria-valuemax={total} aria-valuenow={completed}>
              <span style={{ width: `${completed / Math.max(1, total) * 100}%` }} />
            </div>
            <section className="mq-capture-chests" aria-labelledby={`${prefix}-chests`}>
              <h3 className="mq-section-label mq-section-label--gold" id={`${prefix}-chests`}><QuestPixelIcon kind="gift" />SEUS BAÚS DE JORNADA</h3>
              <div className="mq-capture-chests__grid">
                {(props.chests ?? []).map(chest => <button type="button" key={chest.id}
                  className={`mq-chest is-${chest.kind} ${chest.opened ? "is-opened" : chest.ready ? "is-ready" : "is-locked"}`}
                  disabled={!chest.ready} onClick={() => { if (chest.ready) props.onOpenChest(chest); }}>
                  <span className="mq-chest__at">{chest.at} capturas</span>
                  <img src={chest.kind === "epic" ? chestEpic : chestGreen} width={68} height={68} alt="" draggable={false} />
                  <strong>Baú {chest.kind === "epic" ? "Épico" : "Verde"}</strong>
                  <small>{chest.opened ? "Já recebido" : chest.ready ? "ABRIR BRINDE" : `Faltam ${Math.max(0, chest.at - completed)}`}</small>
                </button>)}
              </div>
            </section>
            <div className="mq-capture-milestones" aria-label="Pacotes de captura">
              {CAPTURE_QUEST_MILESTONES.map(milestone => <span key={milestone.at}
                className={props.milestones.includes(milestone.at) ? "is-complete" : ""}>
                {props.milestones.includes(milestone.at) ? "✓" : "◇"} {milestone.label}
              </span>)}
            </div>
            <div className="mq-capture-list">
              {props.quests.map((quest, index) => <article key={quest.id} className={`mq-capture ${quest.done ? "is-complete" : ""}`}>
                <span className="mq-capture__number">{String(index + 1).padStart(2, "0")}</span>
                <span className="mq-capture__sprite">
                  {props.pokemonImages?.[quest.species]
                    ? <img src={props.pokemonImages[quest.species]} width={42} height={42} alt="" loading="lazy" />
                    : props.pokemonSheets?.[quest.species]
                      ? <span style={{ backgroundImage: `url("${props.pokemonSheets[quest.species]}")` }} />
                      : <QuestPixelIcon kind={quest.done ? "check" : "crystal"} />}
                </span>
                <span className="mq-capture__copy"><strong>{quest.title}</strong><small>{speciesName(quest.species)} · {captureQuestLocation(quest.map)} · Nv. {quest.level} · {quest.chance}</small></span>
                <QuestPixelIcon kind={quest.done ? "check" : "crystal"} />
              </article>)}
            </div>
            <p className="mq-captures__footnote">Cada captura: +50 Cristais Vermelhos e +250 XP · a cada 3: 1 ticket da Nevezinha. Os pacotes e os baús seguem as regras originais.</p>
          </div>}
      </div>
      {props.reward && <div className="mq-receipt-backdrop">
        <div className="mq-receipt" data-mq-reward-dialog role="dialog" aria-modal="true" aria-labelledby={`${prefix}-reward`}>
          <span>UMA NOVA MEMÓRIA</span>
          <img src={props.reward.chestKind === "epic" ? chestEpic : chestGreen} width={100} height={100} alt="" />
          <h2 id={`${prefix}-reward`}>Baú aberto!</h2><strong>{props.reward.label}</strong>
          <p>{props.reward.ticket ? "Somado aos seus tiros da Nevezinha." : "species" in props.reward && props.reward.species ? "Pokémon entregue na sua Coleção." : "Entregue na sua mochila."}</p>
          <button type="button" className="mq-continue" onClick={props.onDismissReward}>CONTINUAR JORNADA<QuestPixelIcon kind="arrow" /></button>
        </div>
      </div>}
    </section>
  </div>;
}
