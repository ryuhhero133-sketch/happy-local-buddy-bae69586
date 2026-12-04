import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { elementsOf } from "@/game/synergies";
import type { Species } from "@/game/systems";
import { CrestGlyph, ShieldGlyph } from "@/components/StatusGlyph";
import { LandGlyph } from "./LandGlyph";
import {
  LAND_ACTIVITIES, LAND_ACTIVITY_NAMES, LAND_RARITY_NAMES, cycleClock, cycleProgress,
  landSpeciesName, landWorkerCondition, type LandAction, type LandActivity, type LandCaptureConfig,
  type LandPet, type LandProductionState,
} from "@/game/landProduction";
import crystalAsset from "@/assets/icon-crystal-blue-diamond.png.asset.json";
import { assetUrlFromJson } from "@/lib/assetUrl";
import rareCrystal from "@/assets/materials/cristal-prisma.webp";
import fruit from "@/assets/icons/knowledge-fruit.svg";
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
const ACTIVITY_ART: Record<LandActivity, string> = { mining: crystal, training: book, cultivation: fruit, defense: house, rest: house };
const OUTCOMES: Record<string, string> = { visited: "Visitou a propriedade", captured: "Captura confirmada", escaped: "Escapou da tentativa", no_balls: "Sem Pokébolas", rescue_full: "Resgate cheio · nenhuma bola gasta" };
const BIOME_NAMES: Record<string, string> = { forest: "Florestal", meadow: "Campo", mountain: "Montanha", water: "Aquático" };
type Props = {
  landId: string; name: string; collection: LandPet[]; inventory: Record<string, number>;
  portraits: Partial<Record<string, string>>; onClose: () => void; onLegacy: () => void;
  onAction: (id: string, action: LandAction, payload?: Record<string, unknown>) => Promise<LandProductionState>;
  onFeedAll?: () => void | Promise<void>;
};
const landPetNeedsCare = (pet: LandPet) =>
  Number(pet.fome ?? 100) <= 0 || pet.needFeeding === true || Number(pet.lealdade ?? 100) <= 0;
function OrnamentIcon({ children }: { children: ReactNode }) { return <span className="lp-ornament">{children}</span>; }
function Title({ children, icon, aside }: { children: ReactNode; icon: ReactNode; aside?: ReactNode }) {
  return <header className="lp-section-title"><OrnamentIcon>{icon}</OrnamentIcon><h2>{children}</h2>{aside}</header>;
}
function Sprite({ species, portraits }: { species: string; portraits: Props["portraits"] }) {
  return portraits[species] ? <img className="lp-pokemon-sprite" src={portraits[species]} alt={landSpeciesName(species)} loading="lazy" draggable={false} />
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
  const [fruitTarget, setFruitTarget] = useState("trainer");
  const [showHistory, setShowHistory] = useState(false);
  const [filter, setFilter] = useState("");
  const [careBusy, setCareBusy] = useState(false);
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
  const used = Object.values(state?.storage ?? {}).reduce((a, b) => a + b, 0);
  const warehouseFull = !!rules && used >= rules.capacity;
  const workers = state?.workers ?? [];
  const forecast = workers.reduce((out, w) => ({
    crystals: out.crystals + (w.work.crystals ?? 0), fruit: out.fruit + (w.work.knowledge_fruit ?? 0), xp: out.xp + (w.work.xp ?? 0),
  }), { crystals: 0, fruit: 0, xp: 0 });
  const visitors = state?.history.flatMap(h => h.visitors).slice(0, 12) ?? [];
  const latest = state?.history[0];
  const carePets = p.collection.filter(landPetNeedsCare);
  const foodStock = Number(p.inventory.morango ?? 0) + Number(p.inventory.limao ?? 0);
  const openPlan = () => { setPlan(Object.fromEntries(workers.map(w => [w.pet_uid, w.next_activity ?? w.activity]))); setModal("plan"); };
  const openTeam = (slot = 0) => { setSelectedSlot(slot); setSelectedPet(""); setModal("team"); };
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
        <span className={`lp-live${running && !warehouseFull ? " is-on" : ""}`}><i />{state?.has_more ? "Ciclos pendentes de conciliação" : running ? warehouseFull ? "Armazém cheio · atividades produtivas em espera" : state?.enabled ? "Sua Land está trabalhando por você!" : "Último ciclo em andamento · repetição desligada" : "Organize sua equipe e ative a produção"}</span>
        <span className="lp-countdown"><Clock3 /><small>PRÓXIMO CICLO EM</small><b>{running ? cycleClock(remaining) : "—"}</b></span>
      </div>
      <div inert={!!modal} className="lp-scroll">
        {error && <div className="lp-feedback is-error" role="alert"><ShieldCheck />{error}<button type="button" disabled={busy} onClick={() => void run("status")}>Tentar sincronizar</button></div>}
        {notice && <div className="lp-feedback" role="status"><Check />{notice}</div>}
        {!state && <div className="lp-loading"><CrestGlyph size={40} /><h2>{busy ? "Consultando sua propriedade…" : "Aguardando conexão"}</h2><p>Somente resultados confirmados pelo servidor aparecem aqui.</p></div>}
        {state && rules && <>
          {state.has_more && <div className="lp-feedback"><History />Há mais ciclos antigos. Cada lote processa até 7 dias com segurança.<button type="button" disabled={busy} onClick={() => void run("status")}>Sincronizar próximo lote</button></div>}
          <div className="lp-main-grid">
            <section className="lp-frame lp-team">
              <Title icon={<Users />} aside={<span>{workers.length}/{rules.slots}</span>}>Pokémon designados</Title>
              <div className="lp-team-grid">{Array.from({ length: 6 }, (_, slot) => {
                const w = workers.find(m => m.slot === slot);
                const locked = slot >= rules.slots;
                return w ? <article className={`lp-worker${w.work.activity === "rest" ? " is-resting" : ""}${landPetNeedsCare(w.pet) ? " is-hungry" : ""}`} key={slot}>
                  <div className="lp-worker__scene"><Sprite species={w.pet.species} portraits={p.portraits} /><small>{LAND_RARITY_NAMES[w.pet.rarity] ?? w.pet.rarity}</small></div>
                  <div className="lp-worker__copy"><strong>{landSpeciesName(w.pet.species)}</strong><span>Nível {w.pet.level} <b>{elementsOf(w.pet.species as Species).join(" / ")}</b></span>
                    <span className="lp-worker__energy"><Zap /> Energia <b>{w.energy}%</b></span>
                    <span className="lp-worker__food">🍖 Fome <b>{Math.round(Number(w.pet.fome ?? 100))}/100</b></span>
                    {landPetNeedsCare(w.pet) && <button type="button" className="lp-feed-worker" disabled={busy || ((p.inventory.morango ?? 0) + (p.inventory.limao ?? 0)) < 1} onClick={() => void run("feed", { uid: w.pet_uid, food: (p.inventory.morango ?? 0) > 0 ? "morango" : "limao" })}>🍖 Alimentar</button>}
                    <span className={w.injured ? "lp-condition is-warn" : "lp-condition"}>{landWorkerCondition(w, running)}</span>
                    <small>{LAND_ACTIVITY_NAMES[w.work.activity ?? w.activity]}</small>
                    {running && <small>Eficiência {Math.round((w.work.efficiency ?? 1) * 100)}% · {cycleClock(remaining)}</small>}
                    {w.next_activity && !state.team_plan.some(q => q.slot === slot) && <small className="lp-next">Próximo: {LAND_ACTIVITY_NAMES[w.next_activity]}</small>}
                  </div>
                </article> : <button type="button" key={slot} className={`lp-empty-slot${locked ? " is-locked" : ""}`} disabled={locked || pending} onClick={() => openTeam(slot)}>
                  {locked ? <LockKeyhole /> : <Plus />}<strong>{locked ? `Libera no nível ${slot >= 4 ? 3 : 2}` : "Designar Pokémon"}</strong><small>Espaço {slot + 1}</small>
                </button>;
              })}</div>
              <p className="lp-note">Pokémon designados ficam reservados aqui. Não podem ser usados em outra Land ou em combate.</p>
              {state.team_plan.length > 0 && <div className="lp-next-team">{state.team_plan.map(q => <p key={q.slot}>Próximo ciclo · espaço {q.slot + 1}: <b>{q.pet ? landSpeciesName(q.pet.species) : "retirar trabalhador"}</b></p>)}</div>}
            </section>
            <section className="lp-frame lp-activities">
              <Title icon={<Settings2 />}>Atividades disponíveis</Title>
              <div className="lp-activity-list">{LAND_ACTIVITIES.map(a => {
                const count = workers.filter(w => w.activity === a).length;
                return <button type="button" className={`lp-activity lp-activity--${a}${count ? " is-active" : ""}`} key={a} onClick={openPlan} disabled={pending || !workers.length}>
                  <span className="lp-activity__art">{a === "rest" ? <BedDouble /> : a === "defense" ? <ShieldGlyph size={42} /> : <img src={ACTIVITY_ART[a]} alt="" />}</span>
                  <span><strong>{LAND_ACTIVITY_NAMES[a]}</strong><small>{a === "mining" ? (rules.category ? "Cristal vermelho calculado pela raridade do time" : `${rules.mining} cristais / trabalhador`) : a === "training" ? (rules.category ? "XP calculado pela raridade e nível" : `${rules.training.toLocaleString("pt-BR")} XP base / trabalhador`) : a === "cultivation" ? (rules.category ? `Até ${rules.fruit_cap ?? rules.fruit} frutas/dia` : `${rules.fruit} fruta(s) / trabalhador`) : a === "rest" ? `Recupera +${rules.rest_gain} de energia` : "Defesa automática de eventos"}</small></span>
                  <b>{count || <Plus />}</b>
                </button>;
              })}</div>
            </section>
            <section className="lp-frame lp-monitor">
              <Title icon={<Pickaxe />}>Monitoramento da Land</Title>
              <div className="lp-parchment">
                <Meter label="Mineração de cristais" value={forecast.crystals ? progress * 100 : 0} caption={running ? `Previsão: ${forecast.crystals}` : "Aguardando ciclo"} color="purple" />
                <Meter label="Treinamento" value={forecast.xp ? progress * 100 : 0} caption={running ? `Previsão: ${forecast.xp.toLocaleString("pt-BR")} XP` : "Aguardando ciclo"} color="gold" />
                <Meter label="Cultivo do Conhecimento" value={forecast.fruit ? progress * 100 : 0} caption={running ? `Previsão: ${forecast.fruit} frutas` : "Aguardando ciclo"} />
                <Meter label="Integridade da propriedade" value={state.integrity} color="blue" />
                <div className="lp-monitor-total"><img src={crystal} alt="" /><span>Cristais prontos para coleta</span><b>{(state.storage.crystals ?? 0).toLocaleString("pt-BR")}</b></div>
                <p className="lp-note">As barras mostram o tempo do ciclo, não recompensas antecipadas. Produção e XP são confirmados na conclusão.</p>
              </div>
            </section>
          </div>

          <div className="lp-secondary-grid">
            <section className="lp-frame lp-cultivation">
              <Title icon={<Sprout />}>Cultivo da Fruta do Conhecimento</Title>
              <div className="lp-cultivation-scene" style={{ "--lp-garden": `url("${landGarden}")` } as CSSProperties}>
                <div className="lp-crop"><img src={progress > .75 ? mature : growing} alt="Área de cultivo" style={{ transform: `scale(${.6 + progress * .4})` }} />
                  {progress > .6 && <img className="lp-crop-fruit" src={fruit} alt="" />}
                </div>
                <div><b>{!running || !forecast.fruit ? "Área de cultivo" : ["Semente", "Broto", "Planta em crescimento", "Fruta madura", "Pronta para coleta"][Math.min(4, Math.floor(progress * 5))]}</b>
                  <p>Frutas prontas são guardadas automaticamente no armazém.</p><span>{state.storage.knowledge_fruit ?? 0} armazenadas</span></div>
              </div>
              <div className="lp-crop-stages">{["Semente", "Broto", "Crescimento", "Madura", "Coleta"].map((s, i) => <span className={running && forecast.fruit && progress * 5 >= i ? "is-on" : ""} key={s}><i />{s}</span>)}</div>
            </section>
            <section className="lp-frame lp-warehouse">
              <Title icon={<Boxes />} aside={<span>{used}/{rules.capacity}</span>}>Armazém da Land</Title>
              <div className="lp-parchment">
                <div className="lp-resources">
                  {[["Cristais", state.storage.crystals ?? 0, crystal], ["Frutas", state.storage.knowledge_fruit ?? 0, fruit], ["Cristais raros", state.storage.cr_prisma ?? 0, rareCrystal]].map(([name, value, image]) => <div key={String(name)}><img src={String(image)} alt="" /><span>{name}</span><b>{Number(value).toLocaleString("pt-BR")}</b></div>)}
                </div>
                <Meter label="Capacidade utilizada" value={used / rules.capacity * 100} caption={`${used} / ${rules.capacity}`} color={warehouseFull ? "purple" : "emerald"} />
                <div className="lp-rescue"><ShieldCheck /><span>{state.rescue.length} Pokémon no resgate seguro · limite de captura: {rules.rescue_capacity}</span></div>
                <button type="button" className="lp-button lp-button--emerald lp-collect" disabled={pending || (!used && !state.rescue.length && !state.has_secondary)} onClick={() => void run("collect")}><img src={crystal} alt="" /> COLETAR TUDO</button>
                <p className="lp-note">Sem espaço na Mochila/Banco/Coleção? O excedente permanece aqui. Nada é apagado.</p>
              </div>
            </section>
            <section className="lp-frame lp-capture">
              <Title icon={<img src={ball} alt="" />}>Estação de Captura</Title>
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
                  <p className="lp-note">1 bola por tentativa, mesmo se falhar. Capturas ficam no resgate até Coletar Tudo. Sem míticos ou ancestrais.</p>
                </div>}
            </section>
          </div>
          <div className="lp-bottom-grid">
            <section className="lp-frame lp-visitors">
              <Title icon={<Leaf />} aside={<span>{Number.isFinite(rules.attractiveness) ? `Atratividade ${rules.attractiveness}%` : visitors.length ? `${visitors.length} recentes` : "Aguardando"}</span>}>Visitantes da Land</Title>
              {visitors.length ? <div className="lp-visitor-grid">{visitors.map((v, i) => <article className={`lp-visitor${v.outcome === "captured" ? " is-captured" : ""}`} key={`${v.at}-${i}`}><Sprite species={v.species} portraits={p.portraits} /><div><strong>{landSpeciesName(v.species)}</strong><small>Nv. {v.level} · {LAND_RARITY_NAMES[v.rarity]}</small><time>{new Date(v.at).toLocaleString("pt-BR")}</time><span>{OUTCOMES[v.outcome]}</span>{v.ball && <small>{BALL_NAMES[v.ball]} · chance {(v.chance * 100).toFixed(2)}%</small>}</div></article>)}</div>
                : <div className="lp-empty"><Leaf /><p>As primeiras visitas aparecerão após um ciclo completo. O servidor guarda horários e resultados — atualizar a página não muda a sorte.</p></div>}
            </section>
            <section className="lp-frame lp-events">
              <Title icon={<History />} aside={<button type="button" className="lp-text-button" onClick={() => setShowHistory(v => !v)}>{showHistory ? "Recolher" : "Ver histórico"}</button>}>Acontecimentos</Title>
              <div className="lp-event-list">{(showHistory ? state.history : state.history.slice(0, 3)).map(h => <div key={h.cycle}>
                <h3>Ciclo #{h.cycle} <time>{new Date(h.endedAt).toLocaleString("pt-BR")}</time></h3>
                <p className="lp-event is-positive"><Check /> +{h.crystals} cristais · +{h.fruit} frutas · {h.xp.toLocaleString("pt-BR")} XP</p>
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
          <div className="lp-knowledge-use"><img src={fruit} alt="" /><span><b>{p.inventory.knowledge_fruit ?? 0} Frutas do Conhecimento na Mochila</b><small>{rules.knowledge_pet_xp} XP ao Pokémon ou {rules.knowledge_trainer_xp} XP ao treinador por fruta.</small></span><button type="button" className="lp-button lp-button--purple" disabled={pending || !(p.inventory.knowledge_fruit > 0)} onClick={() => { setQuantity(1); setModal("fruit"); }}>Usar frutas</button></div>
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
                  {running && <p className="lp-note">Trocas são aplicadas no final deste ciclo. O novo Pokémon fica reservado imediatamente; o anterior vai para o resgate seguro, com seu XP preservado.</p>}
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
                  <div className="lp-team-assigned">{workers.map(w => <div key={w.pet_uid}><Sprite species={w.pet.species} portraits={p.portraits} /><span>{landSpeciesName(w.pet.species)} · espaço {w.slot + 1}</span><button type="button" disabled={busy || state.team_plan.some(q => q.slot === w.slot)} onClick={() => void run(running ? "plan_team" : "release", running ? { slot: w.slot, activity: w.activity } : { uid: w.pet_uid })}>{running ? "Retirar no próximo" : "Retirar"}</button></div>)}</div>
                  {state.team_plan.map(q => <div className="lp-queued-change" key={q.slot}><span>Espaço {q.slot + 1}: {q.pet ? landSpeciesName(q.pet.species) : "retirada"} programada</span><button type="button" disabled={busy} onClick={() => void run("cancel_team", { slot: q.slot })}>Cancelar troca</button></div>)}
                  <label className="lp-field">Espaço de trabalho<select value={selectedSlot} onChange={e => setSelectedSlot(Number(e.target.value))}>{Array.from({ length: rules.slots }, (_, i) => <option key={i} value={i} disabled={state.team_plan.some(q => q.slot === i) || (!running && workers.some(w => w.slot === i))}>Espaço {i + 1}{workers.some(w => w.slot === i) ? running ? " · substituir no próximo" : " · ocupado" : " · livre"}</option>)}</select></label>
                  <input className="lp-search" placeholder="Buscar na Coleção…" aria-label="Buscar Pokémon na Coleção" value={filter} onChange={e => setFilter(e.target.value)} />
                  <div className="lp-picker">{p.collection.filter(pet => pet.species.toLowerCase().includes(filter.toLowerCase())).slice(0, 100).map(pet => <button type="button" key={pet.uid} aria-pressed={selectedPet === pet.uid} className={selectedPet === pet.uid ? "is-on" : ""} onClick={() => setSelectedPet(pet.uid)}><Sprite species={pet.species} portraits={p.portraits} /><strong>{landSpeciesName(pet.species)}</strong><small>Nv. {pet.level} · {LAND_RARITY_NAMES[pet.rarity]}{landPetNeedsCare(pet) ? " · 🍖 alimentar" : ""}</small></button>)}</div>
                  {!p.collection.length && <p className="lp-note">Não há Pokémon na Coleção. Envie um do time para a Coleção antes de designá-lo.</p>}
                  <label className="lp-field">Atividade<select value={selectedActivity} onChange={e => setSelectedActivity(e.target.value as LandActivity)}>{LAND_ACTIVITIES.map(a => <option key={a} value={a}>{LAND_ACTIVITY_NAMES[a]}</option>)}</select></label>
                  <button type="button" className="lp-button lp-button--emerald" disabled={busy || !selectedPet || state.team_plan.some(q => q.slot === selectedSlot) || (!running && workers.some(w => w.slot === selectedSlot))} onClick={() => void submit(running ? "plan_team" : "assign", { uid: selectedPet, slot: selectedSlot, activity: selectedActivity })}>{running ? "Programar equipe do próximo ciclo" : "Designar Pokémon"}</button>
                </>
            </>}
            {modal === "plan" && <>
              <p className="lp-note">{running ? "As mudanças entram no próximo ciclo. Nenhum trabalho atual é perdido ou reiniciado." : "Escolha uma atividade para cada trabalhador."} Bônus de EXP são avaliados no início de cada ciclo.</p>
              {workers.map(w => <label className="lp-plan-row" key={w.pet_uid}><Sprite species={w.pet.species} portraits={p.portraits} /><strong>{landSpeciesName(w.pet.species)}<small>Energia {w.energy}%</small></strong><select value={plan[w.pet_uid] ?? w.activity} onChange={e => setPlan({ ...plan, [w.pet_uid]: e.target.value as LandActivity })}>{LAND_ACTIVITIES.map(a => <option key={a} value={a}>{LAND_ACTIVITY_NAMES[a]}</option>)}</select></label>)}
              <button type="button" className="lp-button lp-button--purple" disabled={busy || !workers.length} onClick={() => void submit("plan", { assignments: Object.entries(plan).map(([uid, activity]) => ({ uid, activity })) })}>Confirmar atividades</button>
            </>}
            {modal === "balls" && <>
              <p className="lp-note">Transfira Pokébolas da Mochila para a Land ou retire as não utilizadas. Máximo: {rules.ball_capacity}.</p>
              <label className="lp-field">Pokébola<select value={ballType} onChange={e => setBallType(e.target.value)}>{rules.allowed_balls.map(b => <option key={b} value={b}>{BALL_NAMES[b]} · Mochila {p.inventory[b] ?? 0} · Land {state.ball_stock[b] ?? 0}</option>)}</select></label>
              <label className="lp-field">Quantidade<input type="number" min={1} max={rules.ball_capacity} value={quantity} onChange={e => setQuantity(Math.max(1, Math.floor(Number(e.target.value) || 1)))} /></label>
              <div className="lp-inline-actions"><button type="button" className="lp-button lp-button--emerald" disabled={busy || quantity > (p.inventory[ballType] ?? 0)} onClick={() => void submit("deposit", { ball: ballType, qty: quantity })}>Depositar na Land</button><button type="button" className="lp-button" disabled={busy || quantity > (state.ball_stock[ballType] ?? 0)} onClick={() => void submit("withdraw_balls", { ball: ballType, qty: quantity })}>Retirar para a Mochila</button></div>
            </>}
            {modal === "fruit" && <>
              <div className="lp-fruit-art"><img src={fruit} alt="Fruta do Conhecimento" /><b>{p.inventory.knowledge_fruit ?? 0} disponíveis</b></div>
              <label className="lp-field">Destinatário<select value={fruitTarget} onChange={e => setFruitTarget(e.target.value)}><option value="trainer">Treinador · {rules.knowledge_trainer_xp} XP por fruta</option>{p.collection.map(pet => <option key={pet.uid} value={pet.uid}>{landSpeciesName(pet.species)} · Nv. {pet.level} · {rules.knowledge_pet_xp} XP</option>)}</select></label>
              <label className="lp-field">Quantidade<input type="number" min={1} max={p.inventory.knowledge_fruit ?? 0} value={quantity} onChange={e => setQuantity(Math.max(1, Math.floor(Number(e.target.value) || 1)))} /></label>
              <button type="button" className="lp-button lp-button--purple" disabled={busy || quantity > (p.inventory.knowledge_fruit ?? 0)} onClick={() => void submit("fruit", { target: fruitTarget, qty: quantity })}>Consumir e aplicar XP oficial</button>
            </>}
            {modal === "report" && latest && <><p className="lp-report-date">Ciclo #{latest.cycle} · {new Date(latest.endedAt).toLocaleString("pt-BR")}</p><div className="lp-report-grid">
              {[[crystal, "Cristais minerados", latest.crystals], [fruit, "Frutas cultivadas", latest.fruit], [book, "XP dos trabalhadores", latest.xp], [ball, "Visitantes", latest.visitors.length], [ball, "Capturas", latest.visitors.filter(v => v.outcome === "captured").length], [house, "Integridade", `${latest.integrity}%`]].map(([image, label, value]) => <div key={String(label)}><img src={String(image)} alt="" /><span>{label}</span><b>{value}</b></div>)}</div><p className="lp-note">Valores reais do último ciclo completo. Ganhos de vários ciclos ficam acumulados no armazém; o XP já está nos Pokémon reservados.</p>{latest.events.map((e, i) => <p className="lp-event" key={i}>{e.text}</p>)}</>}
          </div>
        </section>
      </div>}
    </section>
  </div>;
}
