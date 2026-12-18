import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { elementsOf } from "@/game/synergies";
import type { Species } from "@/game/systems";
import { CrestGlyph, ShieldGlyph } from "@/components/StatusGlyph";
import { LandGlyph } from "./LandGlyph";
import { LandTutorial } from "./LandTutorial";
import { LandMissionGuide } from "./LandMissionGuide";
import { KnowledgeFruitControls } from "./KnowledgeFruit";
import { LAND_SUPPLY_PACKS } from "@/game/knowledgeFruit";
import { zoneSheet } from "@/game/grassZones";
import {
  LAND_ACTIVITIES, LAND_ACTIVITY_NAMES, LAND_RARITY_NAMES, cycleClock, cycleProgress,
  landSpeciesName, landWorkerCondition, landPetClass, landAllowedActivities, type LandAction, type LandActivity, type LandCaptureConfig,
  type LandPet, type LandProductionState,
} from "@/game/landProduction";
import crystalAsset from "@/assets/icon-crystal-blue-diamond.png.asset.json";
import { assetUrlFromJson } from "@/lib/assetUrl";
import rareCrystal from "@/assets/materials/cristal-prisma.webp";
import fruit from "@/assets/icons/knowledge-fruit.svg";
import superiorFruit from "@/assets/icons/knowledge-fruit-superior.svg";
import goldArt from "@/assets/emerald-coin.webp";
import redCrystal from "@/assets/materials/cristal-red.png";
import ball from "@/assets/items/icon-pokeball.webp";
import greatBall from "@/assets/icon-greatball.png";
import ultraBall from "@/assets/icon-ultraball.png";
import book from "@/assets/icons/book-exp.webp";
import landGarden from "@/lands/land revo.webp";
import house from "@/lands/land01/LAND FRUTO (3).webp";
import growing from "@/lands/land01/morango 00.png";
import mature from "@/lands/land01/Morango 1.webp";
import "./land-production.css";

const BALL_ART: Record<string, string> = { pokeball: ball, greatball: greatBall, ultraball: ultraBall };
const crystal = assetUrlFromJson(crystalAsset);
const BALL_NAMES: Record<string, string> = { pokeball: "Pokébola", greatball: "Great Ball", ultraball: "Ultra Ball" };
const BedDouble = () => <LandGlyph name="rest" />;
const Boxes = () => <LandGlyph name="warehouse" />;
const Check = () => <LandGlyph name="check" />;
const ChevronDown = () => <LandGlyph name="down" />;
const Clock3 = () => <LandGlyph name="clock" />;
const History = () => <LandGlyph name="history" />;
const Leaf = () => <LandGlyph name="leaf" />;
const LockKeyhole = () => <LandGlyph name="lock" />;
const Pickaxe = () => <LandGlyph name="mining" />;
const Play = () => <LandGlyph name="play" />;
const Plus = () => <LandGlyph name="plus" />;
const RefreshCw = ({ className }: { className?: string }) => <LandGlyph name="sync" className={className} />;
const Settings2 = () => <LandGlyph name="settings" />;
const ShieldCheck = () => <LandGlyph name="shield" />;
const Sprout = () => <LandGlyph name="sprout" />;
const Users = () => <LandGlyph name="team" />;
const X = () => <LandGlyph name="close" />;
const Zap = () => <LandGlyph name="energy" />;
const ACTIVITY_ART: Record<LandActivity, string> = { mining: redCrystal, training: book, cultivation: fruit, irrigation: fruit, defense: house, rest: house };
const OUTCOMES: Record<string, string> = { visited: "Visitou a propriedade", captured: "Captura confirmada", escaped: "Escapou da tentativa", no_balls: "Sem Pokébolas", rescue_full: "Resgate cheio · nenhuma bola gasta" };
const BIOME_NAMES: Record<string, string> = { forest: "Florestal", meadow: "Campo", mountain: "Montanha", water: "Aquático" };
type Props = {
  landId: string; name: string; collection: LandPet[]; inventory: Record<string, number>;
  gold?: number; crystals?: number; activePets?: LandPet[]; sheets?: Partial<Record<string, string>>;
  caughtSpecies?: string[]; landsCount?: number; landLimit?: number;
  portraits: Partial<Record<string, string>>; onClose: () => void; onLegacy: () => void;
  onBuyLand?: (category: "common" | "superior") => void;
  onAction: (id: string, action: LandAction, payload?: Record<string, unknown>) => Promise<LandProductionState>;
  onFeedAll?: () => void | Promise<void>;
};
const landPetNeedsCare = (pet: LandPet) =>
  Number(pet.fome ?? 100) <= 0 || pet.needFeeding === true || Number(pet.lealdade ?? 100) <= 0;
function OrnamentIcon({ children }: { children: ReactNode }) { return <span className="lp-ornament">{children}</span>; }
function Title({ children, icon, aside }: { children: ReactNode; icon: ReactNode; aside?: ReactNode }) {
  return <header className="lp-section-title"><OrnamentIcon>{icon}</OrnamentIcon><h2>{children}</h2>{aside}</header>;
}
const localGifs = import.meta.glob("../../assets/*.gif", { eager: true, import: "default" }) as Record<string, string>;
const animatedBySpecies = Object.fromEntries(Object.entries(localGifs).map(([path, url]) =>
  [path.split("/").pop()!.replace(".gif", "").replaceAll("-", "_"), url]));
function Sprite({ species, portraits, sheets }: { species: string; portraits: Props["portraits"]; sheets?: Props["sheets"] }) {
  const gif = animatedBySpecies[species];
  const sheet = sheets?.[species] ?? zoneSheet(species);
  if (!gif && sheet) return <span className="lp-pokemon-sprite lp-sheet-sprite" role="img" aria-label={landSpeciesName(species)} style={{ backgroundImage: `url("${sheet}")` }} />;
  const src = gif ?? portraits[species];
  return src ? <img className="lp-pokemon-sprite" src={src} alt={landSpeciesName(species)} loading="lazy" draggable={false} />
    : <span className="lp-sprite-fallback"><img src={ball} alt="" /><small>{landSpeciesName(species)}</small></span>;
}
function Meter({ label, value, caption, color = "emerald" }: { label: string; value: number; caption?: string; color?: string }) {
  return <div className={`lp-meter lp-meter--${color}`}>
    <div><strong>{label}</strong><span>{caption ?? `${Math.round(value)}%`}</span></div>
    <span className="lp-meter__track" role="progressbar" aria-label={label} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <i style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </span>
  </div>;
}

export function LandProductionPanel(p: Props) {
  const [state, setState] = useState<LandProductionState | null>(null);
  const [tab, setTab] = useState<"production" | "tutorial" | "missions" | "shop" | "mythic">("production");
  const [purchase, setPurchase] = useState<string | null>(null);
  const purchaseConfirmation = useRef<HTMLDivElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const [supplyCrystals, setSupplyCrystals] = useState(50);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [clock, setClock] = useState(() => performance.now());
  const anchor = useRef({ server: 0, local: 0 });
  const actionRef = useRef(p.onAction); actionRef.current = p.onAction;
  const closeRef = useRef(p.onClose); closeRef.current = p.onClose;
  const inFlight = useRef(false);
  const dialog = useRef<HTMLElement>(null);
  const [modal, setModal] = useState<"team" | "plan" | "balls" | "report" | "fruit" | null>(null);
  const [selectedSlot, setSelectedSlot] = useState(0);
  const [selectedPet, setSelectedPet] = useState("");
  const [selectedActivity, setSelectedActivity] = useState<LandActivity>("mining");
  const [plan, setPlan] = useState<Record<string, LandActivity>>({});
  const [capture, setCapture] = useState<LandCaptureConfig | null>(null);
  const [ballType, setBallType] = useState("pokeball");
  const [quantity, setQuantity] = useState(1);
  const [showHistory, setShowHistory] = useState(false);
  const [filter, setFilter] = useState("");
  const [careBusy, setCareBusy] = useState(false);
  useEffect(() => { scroll.current?.scrollTo({ top: 0 }); }, [tab]);
  useEffect(() => {
    if (!purchase) return;
    purchaseConfirmation.current?.scrollIntoView({ block: "nearest" });
    purchaseConfirmation.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, [purchase]);
  const run = useCallback(async (action: LandAction, payload: Record<string, unknown> = {}) => {
    if (inFlight.current) return false;
    inFlight.current = true; setBusy(true); setError(""); setNotice("");
    try {
      const next = await actionRef.current(p.landId, action, payload);
      setState(next);
      anchor.current = { server: Date.parse(next.server_now), local: performance.now() };
      setClock(performance.now());
      setCapture(next.capture_config);
      if (action !== "status") setNotice(action === "collect" ? "Coleta confirmada. O que não coube continua protegido na Land." : "Configuração confirmada pelo servidor.");
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível consultar a Land. Nenhum resultado foi simulado.");
      return false;
    } finally { inFlight.current = false; setBusy(false); }
  }, [p.landId]);
  useEffect(() => { void run("status"); }, [run]);
  // Local monotonic clock. Changing the device clock never changes production.
  useEffect(() => {
    if (!state?.cycle_ends_at) return;
    const timer = window.setInterval(() => setClock(performance.now()), 1000);
    return () => window.clearInterval(timer);
  }, [state?.cycle_ends_at]);
  const now = anchor.current.server + Math.max(0, clock - anchor.current.local);
  const running = !!state?.cycle_ends_at;
  const remaining = state?.cycle_ends_at ? Date.parse(state.cycle_ends_at) - now : 0;
  const progress = state ? cycleProgress(state, now) : 0;
  // Exactly one boundary request while this panel is open, never a polling loop.
  useEffect(() => {
    if (!state?.cycle_ends_at || state.has_more) return;
    const delay = Date.parse(state.cycle_ends_at) - anchor.current.server;
    if (delay <= 0) return;
    const timeout = window.setTimeout(() => { void run("status"); }, Math.min(2_147_483_647, delay + 150));
    return () => window.clearTimeout(timeout);
  }, [state?.cycle_ends_at, state?.has_more, run]);
  useEffect(() => {
    const readyAt = state?.property.readyAt;
    if (state?.property.status !== "building" || typeof readyAt !== "number") return;
    const timeout = window.setTimeout(() => { void run("status"); }, Math.max(100, readyAt - anchor.current.server + 150));
    return () => window.clearTimeout(timeout);
  }, [state?.property.status, state?.property.readyAt, run]);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const scope = modal ? dialog.current?.querySelector<HTMLElement>(".lp-modal") : dialog.current;
    scope?.querySelector<HTMLElement>("button:not(:disabled),select,input")?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault(); e.stopImmediatePropagation();
        if (modal) setModal(null); else closeRef.current();
      }
      if (e.key !== "Tab" || !scope) return;
      const controls = [...scope.querySelectorAll<HTMLElement>("button:not(:disabled),input:not(:disabled),select:not(:disabled),summary")].filter(el => el.getClientRects().length);
      const first = controls[0], last = controls[controls.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    };
    window.addEventListener("keydown", key, true);
    return () => { window.removeEventListener("keydown", key, true); if (previous?.isConnected) previous.focus(); };
  }, [modal]);
  const rules = state?.rules;
  const used = Object.entries(state?.storage ?? {}).reduce((a, [key, value]) => a + (["gold", "normalCrystals"].includes(key) ? 0 : value), 0);
  const warehouseFull = !!rules && used >= rules.capacity;
  const workers = state?.workers ?? [];
  const plansBySlot = new Map((state?.team_plan ?? []).map(q => [q.slot, q]));
  const plannedEmpty = (state?.team_plan ?? []).filter(q => q.pet && !workers.some(w => w.slot === q.slot)).length;
  const forecast = workers.reduce((out, w) => ({
    red: out.red + (w.work.red ?? w.work.crystals ?? 0),
    gold: out.gold + (w.work.gold ?? 0), normal: out.normal + (w.work.normalCrystals ?? 0),
    points: out.points + (w.work.points ?? 0), levels: out.levels + (w.work.trainingLevels ?? 0),
    costGold: out.costGold + (w.work.costGold ?? 0), costCrystals: out.costCrystals + (w.work.costCrystals ?? 0),
  }), { red: 0, gold: 0, normal: 0, points: 0, levels: 0, costGold: 0, costCrystals: 0 });
  const dryWorkers = workers.filter(w => w.work.restReason === "fuel");
  const fmt = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  const selected = p.collection.find(pet => pet.uid === selectedPet);
  const selectedPlan = plansBySlot.get(selectedSlot);
  const visitors = state?.history.flatMap(h => h.visitors).slice(0, 12) ?? [];
  const latest = state?.history[0];
  const carePets = p.collection.filter(landPetNeedsCare);
  const foodStock = Number(p.inventory.morango ?? 0) + Number(p.inventory.limao ?? 0);
  const openPlan = () => { setPlan(Object.fromEntries(workers.map(w => [w.pet_uid, w.next_activity ?? w.activity]))); setModal("plan"); };
  const openTeam = (slot = 0) => {
    const isEditable = (candidate: number) => !plansBySlot.has(candidate)
      && (running || !workers.some(worker => worker.slot === candidate));
    const firstEditable = Array.from({ length: rules?.slots ?? 0 }, (_, i) => i).find(isEditable);
    setSelectedSlot(isEditable(slot) ? slot : firstEditable ?? slot);
    setSelectedPet("");
    setModal("team");
  };
  const submit = async (action: LandAction, payload: Record<string, unknown>) => { if (await run(action, payload)) setModal(null); };
  const pending = busy || !state;

  return <div className="lp-backdrop" onClick={e => { if (e.target === e.currentTarget) p.onClose(); }}>
    <section ref={dialog} className="lp-window" role="dialog" aria-modal={!modal} aria-label="LAND — Central de Produção">
      <header inert={!!modal} className="lp-hero" style={{ "--lp-garden": `url("${landGarden}")` } as CSSProperties}>
        <div className="lp-hero__leaves" aria-hidden="true"><Leaf /><Leaf /><Leaf /></div>
        <span className="lp-hero__crest"><CrestGlyph size={54} /></span>
        <div className="lp-hero__copy"><span>POKE EMERALD SAGA · SUA PROPRIEDADE</span><h1>LAND <i>—</i> Central de Produção</h1><p>{p.name} <b>NV. {state?.level ?? "—"}</b><small>Bioma {state?.biome ? BIOME_NAMES[state.biome] ?? landSpeciesName(state.biome) : "Florestal"}</small></p></div>
        <button type="button" className="lp-close" onClick={p.onClose} aria-label="Fechar Central de Produção"><X /></button>
        <div className="lp-particles" aria-hidden="true">{Array.from({ length: 8 }, (_, i) => <i key={i} style={{ "--i": i } as CSSProperties} />)}</div>
      </header>
      <div inert={!!modal} className="lp-cycle-strip">
        <span className={`lp-live${running && !warehouseFull && workers.some(w => w.work.activity !== "rest") ? " is-on" : ""}`}><i />{state?.has_more ? "Ciclos pendentes de conciliação" : running ? warehouseFull ? "Armazém cheio · atividades produtivas em espera" : dryWorkers.length === workers.length && workers.length ? "Produção em espera · faltam suprimentos" : workers.every(w => w.work.activity === "rest") ? "Ciclo de descanso · confira os motivos na equipe" : state?.enabled ? "Sua Land está trabalhando por você!" : "Último ciclo em andamento · repetição desligada" : "Organize sua equipe e ative a produção"}</span>
        <span className="lp-countdown"><Clock3 /><small>PRÓXIMO CICLO EM</small><b>{running ? cycleClock(remaining) : "—"}</b></span>
      </div>
      <nav inert={!!modal} className="lp-tabs" aria-label="Abas da Land">
        {([["production", "Produção ao vivo"], ["mythic", "✦ Mítico"], ["missions", "Missões da Land"], ["tutorial", "Como funciona"], ["shop", "Loja e suprimentos"]] as const).map(([id, label]) =>
          <button type="button" key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>)}
      </nav>
      <div ref={scroll} inert={!!modal} className="lp-scroll">
        {error && <div className="lp-feedback is-error" role="alert"><ShieldCheck />{error}<button type="button" disabled={busy} onClick={() => void run("status")}>Tentar sincronizar</button></div>}
        {notice && <div className="lp-feedback" role="status"><Check />{notice}</div>}
        {!state && <div className="lp-loading"><CrestGlyph size={40} /><h2>{busy ? "Consultando sua propriedade…" : "Aguardando conexão"}</h2><p>Somente resultados confirmados pelo servidor aparecem aqui.</p></div>}
        {tab === "tutorial" && <LandTutorial />}
        {state && rules && tab === "mythic" && <section className="lp-frame lp-mythic">
          <Title icon={<img src={rareCrystal} alt="" />}>Gruta dos Míticos</Title>
          <p>Na mineração, um Mítico produz até <b>8 vermelhos, 500 de ouro e 10 cristais normais</b> por dia-base. Um Épico parte de 2, 200 e 4. Energia, suprimentos e eficiência da Land afetam a coleta.</p>
          {workers.filter(w => (w.pet_class ?? landPetClass(w.pet)) === "mythic").map(w => <p key={w.pet_uid}>✦ {landSpeciesName(w.pet.species)} · {LAND_ACTIVITY_NAMES[w.activity]} · {w.energy}% de energia</p>)}
          <h3>Míticos na sua coleção</h3>
          {p.collection.some(pet => landPetClass(pet) === "mythic") ? <div className="lp-picker">{p.collection.filter(pet => landPetClass(pet) === "mythic").map(pet =>
            <button type="button" key={pet.uid} disabled={busy} onClick={() => { openTeam(); setFilter(""); setSelectedPet(pet.uid); setSelectedActivity("mining"); }}>
              <Sprite species={pet.species} portraits={p.portraits} sheets={p.sheets} /><strong>{landSpeciesName(pet.species)}</strong><small>Escolher espaço · Nv. {pet.level}</small>
            </button>)}</div> : <p>Envie um Mítico do time para a Coleção para designá-lo aqui.</p>}
        </section>}
        {state && tab === "missions" && <LandMissionGuide
          level={state.level}
          inventory={p.inventory}
          caughtSpecies={p.caughtSpecies ?? []}
          collection={p.collection}
          activePets={p.activePets ?? []}
          onOpenEvolution={p.onLegacy}
        />}
        {state && rules && tab === "shop" && <section className="lp-land-shop">
          <header><span>EXPANDIR A CONTA</span><h2>Comprar outra Land</h2></header>
          <p>Use um ticket da mochila para construir uma Land de nível 1 na posição que você escolher. Tickets Comuns e Superiores também podem ser vendidos no Mercado.</p>
          <div className="lp-land-shop__status"><span>Suas Lands: <b>{p.landsCount ?? 1}/{p.landLimit ?? 6}</b></span><span>Cristais Vermelhos na mochila: <b>{fmt(Number(p.inventory.cr_red ?? 0))}</b></span></div>
          {(p.landsCount ?? 1) >= (p.landLimit ?? 6)
            ? <p className="lp-note">Limite de {p.landLimit ?? 6} Lands atingido. Seus tickets restantes continuam na mochila.</p>
            : <div className="lp-land-shop__actions">
              <button type="button" className="lp-button lp-button--emerald" disabled={!p.onBuyLand} onClick={() => p.onBuyLand?.("common")}><img src={house} alt="" />Comum · 200 vermelhos</button>
              <button type="button" className="lp-button lp-button--purple" disabled={!p.onBuyLand} onClick={() => p.onBuyLand?.("superior")}><img src={house} alt="" />Superior · 10.000 vermelhos</button>
            </div>}
          <p className="lp-note">🎟️ Na mochila: {p.inventory.ticket_land_common ?? 0} tickets comuns · {p.inventory.ticket_land_superior ?? 0} superiores.</p>
        </section>}
        {state && rules && tab === "shop" && <section className="lp-supply-shop">
          <h2>Loja da Land · ouro sai de circulação</h2>
          <p>Compre suprimentos operacionais para esta propriedade. Cada unidade cobre 1 de custo-ouro dos ciclos. Os custos atuais são mantidos; nunca há abastecimento automático escondido.</p>
          <div className="lp-fuel-summary"><span>Seu ouro: <b>{fmt(p.gold ?? 0)}</b></span><span>Suprimento da Land: <b>{fmt(state.fuel?.gold ?? 0)}</b> / {fmt(rules.fuel_gold_cap ?? 0)}</span><span>Cristais normais da Land: <b>{fmt(state.fuel?.crystals ?? 0)}</b></span></div>
          <div className="lp-supply-grid">{LAND_SUPPLY_PACKS.map(pack => <article key={pack.id}>
            <img src={pack.id === "tools" ? crystal : pack.id === "rations" ? fruit : house} alt="" />
            <h3>{pack.name}</h3><p>{pack.detail}</p><b>{fmt(pack.price)} ouro</b>
            <button type="button" className="lp-button" disabled={pending || (p.gold ?? 0) < pack.price || (state.fuel?.gold ?? 0) + pack.price > (rules.fuel_gold_cap ?? Infinity)} onClick={() => setPurchase(pack.id)}>Comprar</button>
          </article>)}</div>
          {purchase && (() => { const pack = LAND_SUPPLY_PACKS.find(item => item.id === purchase); return pack && <div ref={purchaseConfirmation} className="lp-purchase-confirm" role="group" aria-label="Confirmar compra">
            <strong>Queimar {fmt(pack.price)} de ouro para comprar {pack.name}?</strong>
            <p>O suprimento fica nesta Land e será consumido no trabalho. Não reinicia o ciclo atual.</p>
            <button type="button" className="lp-button" disabled={busy} onClick={() => setPurchase(null)}>Cancelar</button>
            <button type="button" className="lp-button lp-button--emerald" disabled={busy || (p.gold ?? 0) < pack.price} onClick={async () => { if (await run("shop", { product: pack.id })) setPurchase(null); }}>Confirmar · {fmt(pack.price)} ouro</button>
          </div>; })()}
          <section className="lp-crystal-supply"><h3>Abastecer cristais normais</h3><p>Necessários para mineração Épica ou superior. Vêm do seu Banco, não dos Cristais Vermelhos.</p>
            <label>Quantidade <input type="number" min={1} max={Math.min(100000, p.crystals ?? 0)} value={supplyCrystals} onChange={e => setSupplyCrystals(Math.max(1, Math.floor(Number(e.target.value) || 1)))} /></label>
            <button type="button" className="lp-button" disabled={busy || supplyCrystals > (p.crystals ?? 0)} onClick={() => void run("supply", { crystals: supplyCrystals, gold: 0 })}>Confirmar depósito · {supplyCrystals} cristais</button>
          </section>
        </section>}
        {state && rules && tab === "production" && <>
          {state.has_more && <div className="lp-feedback"><History />Há mais ciclos antigos. Cada lote processa até 7 dias com segurança.<button type="button" disabled={busy} onClick={() => void run("status")}>Sincronizar próximo lote</button></div>}
          <div className={`lp-fuel-status${dryWorkers.length ? " is-warning" : ""}`}>
            <span><b>Suprimentos</b> {fmt(state.fuel?.gold ?? 0)} · cristais normais {fmt(state.fuel?.crystals ?? 0)}</span>
            <span>Custo reservado neste ciclo: {fmt(forecast.costGold)} ouro + {fmt(forecast.costCrystals)} cristais</span>
            <button type="button" onClick={() => setTab("shop")}>Abastecer / comprar</button>
            {dryWorkers.length > 0 && <strong>{dryWorkers.length} Pokémon sem combustível. Compre suprimentos para os próximos ciclos.</strong>}
          </div>
          <div className="lp-main-grid">
            <section className="lp-frame lp-team">
              <Title icon={<Users />} aside={<span>{workers.length}/{rules.slots}{plannedEmpty ? ` · +${plannedEmpty} programado${plannedEmpty > 1 ? "s" : ""}` : ""}</span>}>Pokémon designados</Title>
              <div className="lp-team-grid">{Array.from({ length: 6 }, (_, slot) => {
                const w = workers.find(m => m.slot === slot);
                const planned = plansBySlot.get(slot);
                const locked = slot >= rules.slots;
                if (!w && planned?.pet) return <article className="lp-worker is-planned" key={slot}>
                  <div className="lp-worker__scene">
                    <Sprite species={planned.pet.species} portraits={p.portraits} sheets={p.sheets} />
                    <small>PRÓXIMO CICLO</small>
                  </div>
                  <div className="lp-worker__copy">
                    <strong>{landSpeciesName(planned.pet.species)}</strong>
                    <span>Nível {planned.pet.level} <b>{elementsOf(planned.pet.species as Species).join(" / ")}</b></span>
                    <span className="lp-condition">Programado · aguarde o ciclo</span>
                    <small>{LAND_ACTIVITY_NAMES[planned.activity]}</small>
                    <small className="lp-plan-lock">Reservado até o ciclo terminar</small>
                  </div>
                </article>;
                return w ? <article className={`lp-worker${w.work.activity === "rest" ? " is-resting" : ""}${landPetNeedsCare(w.pet) ? " is-hungry" : ""}${planned ? " has-plan" : ""}`} key={slot}>
                  <div className={`lp-worker__scene is-${w.work.activity ?? "idle"}${(w.pet_elements ?? elementsOf(w.pet.species as Species)).includes("agua") ? " has-water" : ""}${w.pet_shiny ? " has-shiny" : ""}`}>
                    <Sprite species={w.pet.species} portraits={p.portraits} sheets={p.sheets} />
                    {running && w.work.activity !== "rest" && <span className="lp-work-effects" aria-hidden="true">{[0,1,2].map(i =>
                      <i key={i} style={{ "--i": i } as CSSProperties}>{(w.pet_elements ?? []).includes("agua") && ["cultivation", "irrigation"].includes(w.work.activity ?? "") ? "💧" : w.work.activity === "mining" ? <img src={(w.pet_class ?? landPetClass(w.pet)) === "rare" ? goldArt : i === 0 ? redCrystal : i === 1 ? crystal : goldArt} alt="" /> : w.work.activity === "cultivation" ? "🌱" : "✦"}</i>)}</span>}
                    <button type="button" className="lp-worker-interact" aria-label={`Gerenciar ${landSpeciesName(w.pet.species)}`} onClick={() => openTeam(slot)} disabled={busy}>Gerenciar</button>
                    <small>{w.pet_shiny ? "✨ " : ""}{LAND_RARITY_NAMES[w.pet.rarity] ?? w.pet.rarity}</small>
                  </div>
                  <div className="lp-worker__copy"><strong>{landSpeciesName(w.pet.species)}</strong><span>Nível {w.pet.level} <b>{(w.pet_elements ?? elementsOf(w.pet.species as Species)).join(" / ")}</b></span>
                    <span className="lp-worker__energy"><Zap /> Energia <b>{w.energy}%</b></span>
                    <span className="lp-worker__food">🍖 Fome <b>{Math.round(Number(w.pet.fome ?? 100))}/100</b></span>
                    {landPetNeedsCare(w.pet) && <button type="button" className="lp-feed-worker" disabled={busy || ((p.inventory.morango ?? 0) + (p.inventory.limao ?? 0)) < 1} onClick={() => void run("feed", { uid: w.pet_uid, food: (p.inventory.morango ?? 0) > 0 ? "morango" : "limao" })}>🍖 Alimentar</button>}
                    <span className={w.injured ? "lp-condition is-warn" : "lp-condition"}>{landWorkerCondition(w, running)}</span>
                    <small>{LAND_ACTIVITY_NAMES[w.work.activity ?? w.activity]}</small>
                    {running && <small>Eficiência {Math.round((w.work.efficiency ?? 1) * 100)}% · {cycleClock(remaining)}</small>}
                    {running && w.work.activity !== "rest" && <small>Custo/ciclo: {fmt(w.work.costGold ?? 0)} ouro · {fmt(w.work.costCrystals ?? 0)} cristais normais</small>}
                    {w.work.restReason === "fuel" && <small className="lp-worker-yield">{typeof w.work.requiredGold === "number" ? `Para trabalhar: ${fmt(w.work.requiredGold)} suprimentos-ouro + ${fmt(w.work.requiredCrystals ?? 0)} cristais normais/ciclo` : "Abasteça para o próximo ciclo; o servidor atualizará os custos."}</small>}
                    {w.work.activity === "mining" && <small className="lp-worker-yield">Previsão/ciclo: {fmt(w.work.gold ?? 0)} ouro · {fmt(w.work.normalCrystals ?? 0)} cristais · {fmt(w.work.red ?? 0)} vermelhos</small>}
                    {w.work.activity === "cultivation" && <small>{fmt(w.work.points ?? 0)} pontos de cultivo · Superior {Math.round((w.work.superiorChance ?? 0) * 100)}%</small>}
                    {running && w.work.activity !== "rest" && <span className="lp-worker-progress" role="progressbar" aria-label={`Ciclo de ${landSpeciesName(w.pet.species)}`} aria-valuenow={Math.floor(progress * 100)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${progress * 100}%` }} /></span>}
                    {planned && <small className="lp-next">Próximo ciclo: {planned.pet ? `${landSpeciesName(planned.pet.species)} · ${LAND_ACTIVITY_NAMES[planned.activity]}` : "retirada programada"}</small>}
                    {!planned && w.next_activity && <small className="lp-next">Próximo: {LAND_ACTIVITY_NAMES[w.next_activity]}</small>}
                  </div>
                </article> : <button type="button" key={slot} className={`lp-empty-slot${locked ? " is-locked" : ""}`} disabled={locked || pending} onClick={() => openTeam(slot)}>
                  {locked ? <LockKeyhole /> : <Plus />}<strong>{locked ? `Libera no nível ${slot >= 4 ? 3 : 2}` : "Designar Pokémon"}</strong><small>Espaço {slot + 1}</small>
                </button>;
              })}</div>
               <p className="lp-note">Use Organizar equipe para programar ou cancelar uma troca. O trabalhador atual termina o ciclo.</p>
            </section>
            <section className="lp-frame lp-activities">
              <Title icon={<Settings2 />}>Atividades disponíveis</Title>
              <div className="lp-activity-list">{LAND_ACTIVITIES.map(a => {
                const count = workers.filter(w => w.activity === a).length;
                return <button type="button" className={`lp-activity lp-activity--${a}${count ? " is-active" : ""}`} key={a} onClick={openPlan} disabled={pending || !workers.length}>
                  <span className="lp-activity__art">{a === "rest" ? <BedDouble /> : a === "defense" ? <ShieldGlyph size={42} /> : <img src={ACTIVITY_ART[a]} alt="" />}</span>
                  <span><strong>{LAND_ACTIVITY_NAMES[a]}</strong><small>{a === "mining" ? "Raro: só ouro · Épico+: ouro e cristais" : a === "training" ? "XP calculado pela raridade e nível" : a === "cultivation" ? `Até ${rules.fruit_cap ?? rules.fruit} frutas/dia · Shiny pode gerar Superior` : a === "irrigation" ? "Água +15% crescimento · Shiny +25%" : a === "rest" ? `Recupera +${rules.rest_gain} de energia` : "Defesa automática de eventos"}</small></span>
                  <b>{count || <Plus />}</b>
                </button>;
              })}</div>
            </section>
            <section className="lp-frame lp-monitor">
              <Title icon={<Pickaxe />}>Monitoramento da Land</Title>
              <div className="lp-parchment">
                <Meter label="Cristais Vermelhos" value={forecast.red ? progress * 100 : 0} caption={running ? `Prev./ciclo: ${fmt(forecast.red)}` : "Aguardando ciclo"} color="purple" />
                <Meter label="Ouro" value={forecast.gold ? progress * 100 : 0} caption={running ? `Prev./ciclo: ${fmt(forecast.gold)}` : "Aguardando ciclo"} color="gold" />
                <Meter label="Cristais normais" value={forecast.normal ? progress * 100 : 0} caption={running ? `Prev./ciclo: ${fmt(forecast.normal)}` : "Aguardando ciclo"} color="blue" />
                <Meter label="Treinamento" value={forecast.levels ? progress * 100 : 0} caption={running ? `${fmt(forecast.levels)} níveis equivalentes/ciclo` : "Aguardando ciclo"} color="gold" />
                <Meter label="Cultivo do Conhecimento" value={forecast.points ? progress * 100 : 0} caption={running ? `${fmt(forecast.points)} pontos/ciclo` : "Aguardando ciclo"} />
                <Meter label="Integridade da propriedade" value={state.integrity} color="blue" />
                <div className="lp-monitor-total"><img src={redCrystal} alt="" /><span>Vermelhos prontos para coleta</span><b>{fmt(state.storage.crystals ?? 0)}</b></div>
                <p className="lp-note">As barras mostram o tempo do ciclo, não recompensas antecipadas. Produção e XP são confirmados na conclusão.</p>
              </div>
            </section>
          </div>

          <div className="lp-secondary-grid">
            <section className="lp-frame lp-cultivation">
              <Title icon={<Sprout />}>Cultivo da Fruta do Conhecimento</Title>
              <div className="lp-cultivation-scene" style={{ "--lp-garden": `url("${landGarden}")` } as CSSProperties}>
                <div className="lp-crop"><img src={forecast.points > 0 && progress > .75 ? mature : growing} alt="Área de cultivo" style={{ transform: `scale(${.6 + (forecast.points > 0 ? progress : 0) * .4})` }} />
                  {forecast.points > 0 && progress > .6 && <img className="lp-crop-fruit" src={fruit} alt="" />}
                </div>
                <div><b>{!running || !forecast.points ? "Área de cultivo" : ["Semente", "Broto", "Planta em crescimento", "Fruta madura", "Pronta para coleta"][Math.min(4, Math.floor(progress * 5))]}</b>
                  <p>Comum +20% XP / 1h · Superior +30% / 1h. Agricultor Shiny pode produzir a Superior.</p><span>{state.storage.knowledge_fruit ?? 0} comuns · {state.storage.knowledge_fruit_superior ?? 0} superiores</span></div>
              </div>
              <div className="lp-crop-stages">{["Semente", "Broto", "Crescimento", "Madura", "Coleta"].map((s, i) => <span className={running && forecast.points > 0 && progress * 5 >= i ? "is-on" : ""} key={s}><i />{s}</span>)}</div>
            </section>
            <section className="lp-frame lp-warehouse">
              <Title icon={<Boxes />} aside={<span>{used}/{rules.capacity}</span>}>Armazém da Land</Title>
              <div className="lp-parchment">
                <div className="lp-resources">
                  {[["Vermelhos", state.storage.crystals ?? 0, redCrystal], ["Ouro", state.storage.gold ?? 0, goldArt], ["Cristais normais", state.storage.normalCrystals ?? 0, crystal],
                    ["Frutas +20%", state.storage.knowledge_fruit ?? 0, fruit], ["Superiores +30%", state.storage.knowledge_fruit_superior ?? 0, superiorFruit], ["Cristais raros", state.storage.cr_prisma ?? 0, rareCrystal]].map(([name, value, image]) => <div key={String(name)}><img src={String(image)} alt="" /><span>{name}</span><b>{fmt(Number(value))}</b></div>)}
                </div>
                <Meter label="Capacidade utilizada" value={used / rules.capacity * 100} caption={`${used} / ${rules.capacity}`} color={warehouseFull ? "purple" : "emerald"} />
                <div className="lp-rescue"><ShieldCheck /><span>{state.rescue.length} Pokémon no resgate seguro · limite de captura: {rules.rescue_capacity}</span></div>
                <button type="button" className="lp-button lp-button--emerald lp-collect" disabled={pending || (!used && !state.rescue.length && !state.has_secondary)} onClick={() => void run("collect")}><img src={crystal} alt="" /> COLETAR TUDO</button>
                <p className="lp-note">Sem espaço na Mochila/Banco/Coleção? O excedente permanece aqui. Nada é apagado.</p>
              </div>
            </section>
            <section className="lp-frame lp-capture">
              <Title icon={<img src={ball} alt="" />}>Estação de Captura</Title>
              <ol className="lp-capture-steps">
                <li className={state.level >= 2 ? "is-done" : ""}>1 · Land Nv. 2</li>
                <li className={Object.values(state.ball_stock).some(n => n > 0) ? "is-done" : ""}>2 · Depositar bolas</li>
                <li className={state.capture_config.enabled ? "is-done" : ""}>3 · Ligar e salvar captura</li>
                <li className={running ? "is-done" : ""}>4 · Ativar produção</li>
              </ol>
              {state.level < 2 ? <div className="lp-station-locked"><LockKeyhole /><h3>Desbloqueia no nível 2</h3><p>Evolua a Land para capturar visitantes com Pokébolas do seu inventário.</p><button type="button" className="lp-button" onClick={p.onLegacy}>Ver evolução da Land</button></div>
                : capture && <div className="lp-parchment">
                  <label className="lp-toggle"><input type="checkbox" checked={capture.enabled} onChange={e => setCapture({ ...capture, enabled: e.target.checked })} /><span>Captura automática</span><b>{capture.enabled ? "LIGADA" : "DESLIGADA"}</b></label>
                  <label className="lp-field">Raridade mínima<select value={capture.minRarity} onChange={e => setCapture({ ...capture, minRarity: e.target.value })}>{["common", "uncommon", "rare"].map(r => <option value={r} key={r}>{LAND_RARITY_NAMES[r]}</option>)}</select></label>
                  <label className="lp-field">Prioridade das Pokébolas<select value={capture.priority.join(",")} onChange={e => setCapture({ ...capture, priority: e.target.value.split(",") })}>
                    <option value={rules.allowed_balls.join(",")}>Básicas primeiro</option>
                    {rules.allowed_balls.length > 1 && <option value={[...rules.allowed_balls].reverse().join(",")}>Mais fortes primeiro</option>}
                  </select></label>
                  <details className="lp-targets"><summary>Filtrar espécies <ChevronDown /></summary><p>Sem marcação: todos os visitantes autorizados.</p>
                    {state.visitors.map(v => <label key={v.species}><input type="checkbox" checked={capture.targets.includes(v.species)} onChange={e => setCapture({ ...capture, targets: e.target.checked ? [...capture.targets, v.species] : capture.targets.filter(s => s !== v.species) })} />{landSpeciesName(v.species)}</label>)}
                  </details>
                  <div className="lp-ball-stock">{rules.allowed_balls.map(b => <span key={b}><img src={BALL_ART[b]} alt={BALL_NAMES[b]} /><b>{state.ball_stock[b] ?? 0}</b></span>)}</div>
                  <div className="lp-inline-actions"><button type="button" className="lp-button lp-button--purple" disabled={pending} onClick={() => void run("capture", { ...capture })}>Salvar configuração</button><button type="button" className="lp-button" disabled={pending} onClick={() => { setBallType(rules.allowed_balls[0]); setQuantity(1); setModal("balls"); }}>Abastecer</button></div>
                  <button type="button" className="lp-button lp-capture-quick" disabled={pending || !Object.values(state.ball_stock).some(n => n > 0)} onClick={() => void run("capture", { enabled: true, minRarity: "common", targets: [], priority: rules.allowed_balls })}>Ligar captura de todos os visitantes</button>
                  <p className="lp-note">1 bola por tentativa, mesmo se falhar. Visitas acontecem no fim do ciclo; clique em Coletar Tudo para enviar as capturas à Coleção. Sem míticos ou ancestrais.</p>
                </div>}
            </section>
          </div>
          <div className="lp-bottom-grid">
            <section className="lp-frame lp-visitors">
              <Title icon={<Leaf />} aside={<span>{Number.isFinite(rules.attractiveness) ? `Atratividade ${rules.attractiveness}%` : visitors.length ? `${visitors.length} recentes` : "Aguardando"}</span>}>Visitantes da Land</Title>
              {visitors.length ? <div className="lp-visitor-grid">{visitors.map((v, i) => <article className={`lp-visitor${v.outcome === "captured" ? " is-captured" : ""}`} key={`${v.at}-${i}`}><Sprite species={v.species} portraits={p.portraits} /><div><strong>{landSpeciesName(v.species)}</strong><small>Nv. {v.level} · {LAND_RARITY_NAMES[v.rarity]}</small><time>{new Date(v.at).toLocaleString("pt-BR")}</time><span>{OUTCOMES[v.outcome]}</span>{v.ball && <small>{BALL_NAMES[v.ball]} · chance {(v.chance * 100).toFixed(2)}%</small>}</div></article>)}</div>
                : <div className="lp-empty"><Leaf /><p>As primeiras visitas aparecerão após um ciclo completo. Estes Pokémon podem visitar sua Land:</p></div>}
              <div className="lp-visitor-catalog">{state.visitors.slice(0, 12).map(v => <span key={v.species}>
                <Sprite species={v.species} portraits={p.portraits} sheets={p.sheets} /><b>{landSpeciesName(v.species)}</b>
                <small>{LAND_RARITY_NAMES[v.rarity]} · Nv. {v.level}</small>
              </span>)}</div>
            </section>
            <section className="lp-frame lp-events">
              <Title icon={<History />} aside={<button type="button" className="lp-text-button" onClick={() => setShowHistory(v => !v)}>{showHistory ? "Recolher" : "Ver histórico"}</button>}>Acontecimentos</Title>
              <div className="lp-event-list">{(showHistory ? state.history : state.history.slice(0, 3)).map(h => <div key={h.cycle}>
                <h3>Ciclo #{h.cycle} <time>{new Date(h.endedAt).toLocaleString("pt-BR")}</time></h3>
                <p className="lp-event is-positive"><Check /> +{fmt(h.crystals)} vermelhos · +{fmt(h.gold ?? 0)} ouro · +{fmt(h.normalCrystals ?? 0)} cristais · +{h.fruit} frutas · {h.xp.toLocaleString("pt-BR")} XP</p>
                {h.events.map((e, i) => <p className={`lp-event${e.kind === "plant_attack" ? " is-warning" : " is-positive"}`} key={i}><ShieldCheck />{e.text}</p>)}
                {h.storageFull && <p className="lp-event is-warning"><Boxes />Armazém cheio. Recursos já guardados foram preservados.</p>}
              </div>)}
                {!state.history.length && <div className="lp-empty"><History /><p>Nenhum ciclo concluído ainda. Seus acontecimentos serão registrados aqui.</p></div>}
              </div>
            </section>
          </div>
          <section className="lp-action-bar" aria-label="Ações da propriedade">
            <button type="button" className="lp-button lp-button--emerald" disabled={pending} onClick={() => openTeam()}><Users />Organizar equipe</button>
            <button type="button" className="lp-button lp-button--purple" disabled={pending || !workers.length} onClick={openPlan}><Settings2 />{running ? "Configurar próximo ciclo" : "Alterar atividades"}</button>
            <button type="button" className="lp-button lp-button--emerald" disabled={pending || !workers.length || state.property.status !== "ready"} onClick={() => void run(state.enabled ? "stop" : "start")}><Play />{state.enabled ? "Parar após este ciclo" : "Ativar produção automática"}</button>
            <button type="button" className="lp-button" disabled={!latest} onClick={() => setModal("report")}><History />Visualizar relatório</button>
            <button type="button" className="lp-button" onClick={p.onLegacy}><Sprout />Plantações e evolução</button>
          </section>
          <div className="lp-knowledge-use"><img src={fruit} alt="" /><span><b>Frutas na mochila: {p.inventory.knowledge_fruit ?? 0} comuns · {p.inventory.knowledge_fruit_superior ?? 0} superiores</b><small>Buff de XP +20% / +30% por 1 hora. Negociáveis no Mercado.</small></span><button type="button" className="lp-button lp-button--purple" disabled={pending} onClick={() => setModal("fruit")}>Usar / fundir</button></div>
        </>}
      </div>
      <footer inert={!!modal} className="lp-footer"><span><ShieldCheck /> Produção validada pelo servidor</span><span><Clock3 /> Ciclos persistidos de 4 horas</span><span><Check /> Sem consultas constantes</span><button type="button" disabled={busy} onClick={() => void run("status")} title="Sincronizar Land"><RefreshCw className={busy ? "lp-spinning" : ""} />{busy ? "Sincronizando" : "Sincronizar"}</button></footer>

      {modal && state && rules && <div className="lp-modal-backdrop" onClick={e => { if (e.target === e.currentTarget) setModal(null); }}>
        <section className="lp-modal" role="dialog" aria-modal="true" aria-label={{ team: "Organizar equipe", plan: "Alterar atividades", balls: "Abastecer Pokébolas", report: "Relatório da Land", fruit: "Usar Fruta do Conhecimento" }[modal]}>
          <header><h2>{{ team: "Organizar equipe", plan: running ? "Próximo ciclo" : "Alterar atividades", balls: "Estoque de Pokébolas", report: "Enquanto você esteve fora…", fruit: "Fruta do Conhecimento" }[modal]}</h2><button type="button" onClick={() => setModal(null)} aria-label="Fechar janela"><X /></button></header>
          <div className="lp-modal-body">
            {error && <p className="lp-feedback is-error" role="alert">{error}</p>}
            {modal === "team" && <>
              <>
                   {running && <p className="lp-note">Escolha o espaço ocupado e o substituto da Coleção. A troca entra ao fim deste ciclo; o anterior vai para o resgate com seu XP. Se mudar de ideia, cancele a programação abaixo.</p>}
                  {carePets.length > 0 && p.onFeedAll && <div className="lp-care-callout">
                    <span>🍖 <b>{carePets.length}</b> Pokémon da Coleção precisam de comida para trabalhar na Land.</span>
                    <button
                      type="button"
                      className="lp-button lp-button--emerald"
                      disabled={busy || careBusy || foodStock < 1}
                      onClick={async () => {
                        setError("");
                        setCareBusy(true);
                        try { await p.onFeedAll?.(); } finally { setCareBusy(false); }
                      }}
                    >
                      {foodStock > 0 ? "🍓 Alimentar todos" : "Sem Morango/Limão"}
                    </button>
                  </div>}
                  <div className="lp-team-assigned">{workers.map(w => {
                    const plan = plansBySlot.get(w.slot);
                    return <div key={w.pet_uid}><Sprite species={w.pet.species} portraits={p.portraits} sheets={p.sheets} /><span>{landSpeciesName(w.pet.species)} · espaço {w.slot + 1}</span>{plan ? <span className="lp-plan-lock">{plan.pet ? "Troca programada" : "Retirada programada"}</span> : <button type="button" disabled={busy} onClick={() => void run(running ? "plan_team" : "release", running ? { slot: w.slot, activity: w.activity } : { uid: w.pet_uid })}>{running ? "Retirar no próximo" : "Retirar"}</button>}</div>;
                  })}</div>
                   {state.team_plan.map(q => <div className="lp-queued-change" key={q.slot}><span>Espaço {q.slot + 1}: {q.pet ? landSpeciesName(q.pet.species) : "retirada"} programada</span><button type="button" disabled={busy} onClick={async () => { if (await run("cancel_team", { slot: q.slot })) { setSelectedSlot(q.slot); setNotice(q.pet ? "Troca cancelada. Use Coletar tudo para devolver o Pokémon reservado à Coleção." : "Retirada cancelada."); } }}>Cancelar programação</button></div>)}
                  <label className="lp-field">Espaço de trabalho<select value={selectedSlot} onChange={e => setSelectedSlot(Number(e.target.value))}>{Array.from({ length: rules.slots }, (_, i) => {
                    const plan = plansBySlot.get(i);
                    return <option key={i} value={i} disabled={!!plan || (!running && workers.some(w => w.slot === i))}>Espaço {i + 1}{plan ? " · programado" : workers.some(w => w.slot === i) ? running ? " · substituir no próximo" : " · ocupado" : " · livre"}</option>;
                  })}</select></label>
                   {selectedPlan && <p className="lp-note">Cancele a programação acima para escolher outro Pokémon para este espaço.</p>}
                  <input className="lp-search" placeholder="Buscar na Coleção…" aria-label="Buscar Pokémon na Coleção" value={filter} onChange={e => setFilter(e.target.value)} />
                  <div className="lp-picker">{p.collection.filter(pet => pet.species.toLowerCase().includes(filter.toLowerCase())).slice(0, 100).map(pet => <button type="button" key={pet.uid} disabled={!landPetClass(pet)} aria-pressed={selectedPet === pet.uid} className={selectedPet === pet.uid ? "is-on" : ""} onClick={() => { setSelectedPet(pet.uid); if (!landAllowedActivities(pet).includes(selectedActivity)) setSelectedActivity("mining"); }}><Sprite species={pet.species} portraits={p.portraits} sheets={p.sheets} /><strong>{landSpeciesName(pet.species)}</strong><small>Nv. {pet.level} · {LAND_RARITY_NAMES[pet.rarity]}{landPetClass(pet) === "rare" ? " · só ouro" : !landPetClass(pet) ? " · inelegível" : ""}{landPetNeedsCare(pet) ? " · 🍖 alimentar" : ""}</small></button>)}</div>
                  {!p.collection.length && <p className="lp-note">Não há Pokémon na Coleção. Envie um do time para a Coleção antes de designá-lo.</p>}
                  <label className="lp-field">Atividade<select value={selectedActivity} onChange={e => setSelectedActivity(e.target.value as LandActivity)}>{(selected ? landAllowedActivities(selected) : LAND_ACTIVITIES).map(a => <option key={a} value={a}>{LAND_ACTIVITY_NAMES[a]}</option>)}</select></label>
                  {selected && landPetClass(selected) === "rare" && <p className="lp-note">Raro: somente ouro (sem cristal, fruta, loot raro ou suporte elemental). Os mesmos limites de energia e descanso se aplicam.</p>}
                  <button type="button" className="lp-button lp-button--emerald" disabled={busy || !selectedPet || state.team_plan.some(q => q.slot === selectedSlot) || (!running && workers.some(w => w.slot === selectedSlot))} onClick={() => void submit(running ? "plan_team" : "assign", { uid: selectedPet, slot: selectedSlot, activity: selectedActivity })}>{running ? "Programar equipe do próximo ciclo" : "Designar Pokémon"}</button>
                </>
            </>}
            {modal === "plan" && <>
              <p className="lp-note">{running ? "As mudanças entram no próximo ciclo. Nenhum trabalho atual é perdido ou reiniciado." : "Escolha uma atividade para cada trabalhador."} Bônus de EXP são avaliados no início de cada ciclo.</p>
              {workers.map(w => <label className="lp-plan-row" key={w.pet_uid}><Sprite species={w.pet.species} portraits={p.portraits} sheets={p.sheets} /><strong>{landSpeciesName(w.pet.species)}<small>Energia {w.energy}%</small></strong><select value={plan[w.pet_uid] ?? w.activity} onChange={e => setPlan({ ...plan, [w.pet_uid]: e.target.value as LandActivity })}>{landAllowedActivities(w.pet).map(a => <option key={a} value={a}>{LAND_ACTIVITY_NAMES[a]}</option>)}</select></label>)}
              <button type="button" className="lp-button lp-button--purple" disabled={busy || !workers.length} onClick={() => void submit("plan", { assignments: Object.entries(plan).map(([uid, activity]) => ({ uid, activity })) })}>Confirmar atividades</button>
            </>}
            {modal === "balls" && <>
              <p className="lp-note">Transfira Pokébolas da Mochila para a Land ou retire as não utilizadas. Máximo: {rules.ball_capacity}.</p>
              <label className="lp-field">Pokébola<select value={ballType} onChange={e => setBallType(e.target.value)}>{rules.allowed_balls.map(b => <option key={b} value={b}>{BALL_NAMES[b]} · Mochila {p.inventory[b] ?? 0} · Land {state.ball_stock[b] ?? 0}</option>)}</select></label>
              <label className="lp-field">Quantidade<input type="number" min={1} max={rules.ball_capacity} value={quantity} onChange={e => setQuantity(Math.max(1, Math.floor(Number(e.target.value) || 1)))} /></label>
              <div className="lp-inline-actions"><button type="button" className="lp-button lp-button--emerald" disabled={busy || quantity > (p.inventory[ballType] ?? 0)} onClick={() => void submit("deposit", { ball: ballType, qty: quantity })}>Depositar na Land</button><button type="button" className="lp-button" disabled={busy || quantity > (state.ball_stock[ballType] ?? 0)} onClick={() => void submit("withdraw_balls", { ball: ballType, qty: quantity })}>Retirar para a Mochila</button></div>
            </>}
            {modal === "fruit" && <KnowledgeFruitControls inventory={p.inventory} gold={p.gold ?? 0} pets={[...(p.activePets ?? []), ...p.collection]} disabled={busy}
              onAction={async (action, payload) => { if (!await run(action, payload)) throw new Error("A ação não foi confirmada. Confira o aviso e sincronize."); }} />}
            {modal === "report" && latest && <><p className="lp-report-date">Ciclo #{latest.cycle} · {new Date(latest.endedAt).toLocaleString("pt-BR")}</p><div className="lp-report-grid">
              {[[redCrystal, "Vermelhos minerados", latest.crystals], [goldArt, "Ouro minerado", latest.gold ?? 0], [crystal, "Cristais normais", latest.normalCrystals ?? 0], [fruit, "Frutas comuns", latest.normalFruit ?? latest.fruit], [superiorFruit, "Frutas Superiores", latest.superiorFruit ?? 0], [book, "XP dos trabalhadores", latest.xp], [ball, "Visitantes", latest.visitors.length], [ball, "Capturas", latest.visitors.filter(v => v.outcome === "captured").length], [house, "Integridade", `${latest.integrity}%`]].map(([image, label, value]) => <div key={String(label)}><img src={String(image)} alt="" /><span>{label}</span><b>{value}</b></div>)}</div><p className="lp-note">Valores reais do último ciclo completo. Ganhos de vários ciclos ficam acumulados no armazém; o XP já está nos Pokémon reservados.</p>{latest.events.map((e, i) => <p className="lp-event" key={i}>{e.text}</p>)}</>}
          </div>
        </section>
      </div>}
    </section>
  </div>;
}
