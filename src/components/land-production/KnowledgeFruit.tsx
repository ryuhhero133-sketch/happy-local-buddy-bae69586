import { useEffect, useRef, useState } from "react";
import { KNOWLEDGE_FRUITS, KNOWLEDGE_FUSION, activeFruitBuff, type KnowledgeFruitId } from "@/game/knowledgeFruit";
import type { LandPet } from "@/game/landProduction";
import fruit from "@/assets/icons/knowledge-fruit.svg";
import superiorFruit from "@/assets/icons/knowledge-fruit-superior.svg";
import "./knowledge-fruit.css";

const KNOWLEDGE_FRUIT_ART = { knowledge_fruit: fruit, knowledge_fruit_superior: superiorFruit };
type ControlsProps = {
  inventory: Record<string, number>; gold: number; pets: LandPet[];
  initialFruit?: KnowledgeFruitId; disabled?: boolean;
  onAction: (action: "fruit" | "fuse", payload: Record<string, unknown>) => Promise<unknown>;
};

export function KnowledgeFruitControls(p: ControlsProps) {
  const [kind, setKind] = useState<KnowledgeFruitId>(p.initialFruit ?? "knowledge_fruit");
  const [target, setTarget] = useState("trainer");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const [confirmFusion, setConfirmFusion] = useState(false);
  const pets = [...new Map(p.pets.map(pet => [pet.uid, pet])).values()];
  const run = async (action: "fruit" | "fuse") => {
    if (inFlight.current || p.disabled) return;
    inFlight.current = true; setBusy(true); setError(""); setMessage("");
    try {
      await p.onAction(action, action === "fruit" ? { fruit: kind, target, qty: 1 } : {});
      setMessage(action === "fruit" ? `Buff +${Math.round(KNOWLEDGE_FRUITS[kind].bonus * 100)}% XP ativado por 1 hora!` : "Fusão confirmada: 1 Fruta Superior na mochila.");
      setConfirmFusion(false);
    } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível confirmar a ação."); }
    finally { inFlight.current = false; setBusy(false); }
  };
  return <div className="kf-controls">
    <div className="kf-types">{(Object.keys(KNOWLEDGE_FRUITS) as KnowledgeFruitId[]).map(id =>
      <button type="button" key={id} aria-pressed={id === kind} onClick={() => setKind(id)} disabled={busy}>
        <img src={KNOWLEDGE_FRUIT_ART[id]} alt="" /><b>{id === "knowledge_fruit" ? "Comum" : "Superior"}</b>
        <span>+{KNOWLEDGE_FRUITS[id].bonus * 100}% XP · 1h</span><small>{p.inventory[id] ?? 0} na mochila</small>
      </button>)}</div>
    <label className="kf-target">Aplicar o buff em
      <select value={target} disabled={busy} onChange={e => setTarget(e.target.value)}>
        <option value="trainer">Treinador</option>
        {pets.map(pet => <option key={pet.uid} value={pet.uid}>{pet.species.replaceAll("_", " ")} · Nv. {pet.level}</option>)}
      </select>
    </label>
    <p>Consome 1 fruta. Só concede buff de XP de aventura por 60 minutos: não dá XP instantâneo nem alimenta. Não acumula com outra fruta no mesmo alvo.</p>
    <button type="button" className="kf-apply" disabled={busy || p.disabled || !(p.inventory[kind] > 0)} onClick={() => void run("fruit")}>
      {busy ? "Confirmando…" : `Ativar +${KNOWLEDGE_FRUITS[kind].bonus * 100}% XP · 1 hora`}
    </button>
    <section className="kf-fusion">
      <strong>Fusão da Fruta Superior</strong>
      <p>{KNOWLEDGE_FUSION.input} frutas comuns + {KNOWLEDGE_FUSION.gold.toLocaleString("pt-BR")} ouro → 1 Superior (+30% XP / 1h).</p>
      {confirmFusion ? <div className="kf-confirm" role="group" aria-label="Confirmar gasto da fusão">
        <p>Consumir 3 frutas e queimar 5.000 de ouro? Saldo: {Math.floor(p.gold).toLocaleString("pt-BR")}.</p>
        <button type="button" disabled={busy} onClick={() => setConfirmFusion(false)}>Cancelar</button>
        <button type="button" disabled={busy || p.disabled || (p.inventory.knowledge_fruit ?? 0) < 3 || p.gold < 5000} onClick={() => void run("fuse")}>Confirmar fusão · 5.000 ouro</button>
      </div> : <button type="button" disabled={busy || p.disabled || (p.inventory.knowledge_fruit ?? 0) < 3 || p.gold < 5000} onClick={() => setConfirmFusion(true)}>Fundir 3 frutas</button>}
    </section>
    {error && <p className="kf-error" role="alert">{error}</p>}
    {message && <p className="kf-success" role="status">{message}</p>}
  </div>;
}

export function KnowledgeFruitDialog(p: ControlsProps & { onClose: () => void }) {
  const dialog = useRef<HTMLElement>(null);
  const close = useRef(p.onClose); close.current = p.onClose;
  const locked = useRef(p.disabled); locked.current = p.disabled;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const scope = dialog.current;
    scope?.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault(); event.stopImmediatePropagation();
        if (!locked.current) close.current();
      }
      if (event.key !== "Tab" || !scope) return;
      const controls = [...scope.querySelectorAll<HTMLElement>("button:not(:disabled),input:not(:disabled),select:not(:disabled)")].filter(el => el.getClientRects().length);
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    window.addEventListener("keydown", key, true);
    return () => { window.removeEventListener("keydown", key, true); if (previous?.isConnected) previous.focus(); };
  }, []);
  return <div className="kf-backdrop" onClick={e => { if (e.target === e.currentTarget && !p.disabled) p.onClose(); }}
    onKeyDown={e => e.stopPropagation()}>
    <section ref={dialog} className="kf-dialog" role="dialog" aria-modal="true" aria-label="Buff da Fruta do Conhecimento">
      <header><h2>Fruta do Conhecimento</h2><button type="button" autoFocus disabled={p.disabled} aria-label="Fechar" onClick={p.onClose}>×</button></header>
      <KnowledgeFruitControls {...p} />
    </section>
  </div>;
}

/** The server-issued expiry, not a new timer on every render/reload. */
export function KnowledgeFruitBuff({ value, now }: { value?: { fruitXpUntil?: number; fruitXpMult?: number }; now: number }) {
  const active = activeFruitBuff(value, now);
  if (!active) return null;
  const minutes = Math.ceil(active.remaining / 60000);
  const label = `Fruta: +${Math.round(active.bonus * 100)}% XP · ${minutes} min restantes`;
  return <span className={`kf-overhead${active.superior ? " is-superior" : ""}`} title={label} aria-label={label}>
    <img src={active.superior ? superiorFruit : fruit} alt="" />
    <small>+{Math.round(active.bonus * 100)}% · {minutes}m</small>
  </span>;
}
