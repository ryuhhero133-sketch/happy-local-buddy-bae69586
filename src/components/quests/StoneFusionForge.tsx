import { useId, useState } from "react";
import chestGrass from "@/assets/chest-grass.webp";
import chestFire from "@/assets/chest-fire.webp";
import chestWater from "@/assets/chest-water.webp";
import chestElectric from "@/assets/chest-electric.webp";
import chestDark from "@/assets/chest-dark.webp";
import chestDragon from "@/assets/chest-dragon.webp";
import redCrystal from "@/assets/materials/cristal-red.png";
import purpleCrystal from "@/assets/materials/cristal-purple.webp";
import {
  STONE_FUSION_CHANCE, STONE_FUSION_IDS, STONE_FUSION_INPUT, STONE_FUSION_META,
  STONE_FUSION_PURPLE_COST, STONE_FUSION_RED_COST, checkStoneFusion,
  type StoneFusionId, type StoneFusionResult,
} from "@/game/stoneFusion";
import "./stone-fusion.css";

const STONE_IMAGES: Record<StoneFusionId, string> = {
  stone_grass: chestGrass,
  stone_fire: chestFire,
  stone_water: chestWater,
  stone_electric: chestElectric,
  stone_dark: chestDark,
  stone_dragon: chestDragon,
};
const n = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
const reasonText: Record<string, string> = {
  missing_stones: `Você precisa de ${STONE_FUSION_INPUT} stones iguais.`,
  missing_red_crystal: `Você precisa de ${STONE_FUSION_RED_COST} Cristais Vermelhos.`,
  missing_purple_crystal: `Você precisa de ${STONE_FUSION_PURPLE_COST} Cristal Roxo.`,
  busy: "A forja ainda está respondendo. Aguarde um instante.",
} as const;

export function StoneFusionForge({ items, onFuse }: {
  items: Record<string, number>;
  onFuse: (input: StoneFusionId) => StoneFusionResult;
}) {
  const [selected, setSelected] = useState<StoneFusionId>("stone_grass");
  const [result, setResult] = useState<StoneFusionResult | null>(null);
  const [busy, setBusy] = useState(false);
  const titleId = useId();
  const selectedMeta = STONE_FUSION_META[selected];
  const stoneCount = n(items[selected]);
  const redCount = n(items.cr_red);
  const purpleCount = n(items.cr_purple);
  const check = checkStoneFusion(items, selected);
  const missing = Math.max(0, STONE_FUSION_INPUT - stoneCount);
  const canFuse = check.ok && !busy;
  const fuse = () => {
    if (!canFuse) return;
    setBusy(true);
    setResult(null);
    try {
      const next = onFuse(selected);
      setResult(next);
    } finally {
      setBusy(false);
    }
  };
  return <section className="sf-forge" aria-labelledby={titleId}>
    <div className="sf-forge__aura" aria-hidden="true" />
    <header className="sf-forge__head">
      <span className="sf-forge__kicker">✦ LABORATÓRIO DE CRISTAIS ✦</span>
      <h3 id={titleId}>Forja de Stones</h3>
      <p>Transforme 10 stones iguais em outra Stone elemental.</p>
    </header>
    <div className="sf-forge__layout">
      <div className="sf-stones" role="group" aria-label="Escolha a Stone de entrada">
        {STONE_FUSION_IDS.map(id => {
          const meta = STONE_FUSION_META[id];
          const count = n(items[id]);
          const active = selected === id;
          return <button key={id} type="button" className={`sf-stone${active ? " is-selected" : ""}`}
            style={{ "--sf-stone": meta.color, "--sf-glow": meta.glow } as React.CSSProperties}
            aria-pressed={active} onClick={() => { setSelected(id); setResult(null); }}>
            <span className="sf-stone__art"><img src={STONE_IMAGES[id]} alt="" draggable={false} /></span>
            <span className="sf-stone__copy"><strong>{meta.short}</strong><small>{count}/{STONE_FUSION_INPUT}</small></span>
            <span className="sf-stone__meter" aria-hidden="true"><i style={{ width: `${Math.min(100, count / STONE_FUSION_INPUT * 100)}%` }} /></span>
            {active && <span className="sf-stone__check" aria-hidden="true">◆</span>}
          </button>;
        })}
      </div>
      <div className="sf-core">
        <div className="sf-core__halo" aria-hidden="true"><span /><span /><span /></div>
        <div className="sf-core__stone" style={{ "--sf-stone": selectedMeta.color, "--sf-glow": selectedMeta.glow } as React.CSSProperties}>
          <img src={STONE_IMAGES[selected]} alt={selectedMeta.label} draggable={false} />
          <span className="sf-core__spark sf-core__spark--a" aria-hidden="true">✦</span>
          <span className="sf-core__spark sf-core__spark--b" aria-hidden="true">✧</span>
        </div>
        <div className="sf-costs" aria-label="Custo da fusão">
          <span className={stoneCount >= STONE_FUSION_INPUT ? "is-ok" : "is-missing"}><img src={STONE_IMAGES[selected]} alt="" /> {STONE_FUSION_INPUT}× Stone</span>
          <b aria-hidden="true">+</b>
          <span className={redCount >= STONE_FUSION_RED_COST ? "is-ok" : "is-missing"}><img src={redCrystal} alt="" /> {STONE_FUSION_RED_COST}× Vermelho</span>
          <b aria-hidden="true">+</b>
          <span className={purpleCount >= STONE_FUSION_PURPLE_COST ? "is-ok" : "is-missing"}><img src={purpleCrystal} alt="" /> {STONE_FUSION_PURPLE_COST}× Roxo</span>
        </div>
        <div className="sf-chance"><span>CHANCE DE SUCESSO</span><strong>{Math.round(STONE_FUSION_CHANCE * 100)}%</strong><i aria-hidden="true">✦</i></div>
        <button type="button" className="sf-fuse" disabled={!canFuse} onClick={fuse}>
          <span aria-hidden="true">◈</span>{busy ? "FORJANDO…" : "FUNDIR STONES"}<span aria-hidden="true">◈</span>
        </button>
        {!check.ok && <p className="sf-hint">{reasonText[check.reason]}{check.reason === "missing_stones" ? ` Faltam ${missing}.` : ""}</p>}
        <p className="sf-warning">A tentativa consome as stones e os dois cristais, mesmo se falhar.</p>
        <div className="sf-result" role="status" aria-live="polite">
          {result?.ok === false && <p className="is-error">{reasonText[result.reason] ?? "Não foi possível fundir."}</p>}
          {result?.ok && result.success && result.output && <div className="sf-result__win">
            <span>✦ A FORJA BRILHOU! ✦</span>
            <img src={STONE_IMAGES[result.output]} alt={STONE_FUSION_META[result.output].label} />
            <strong>{STONE_FUSION_META[result.output].label}</strong>
            <small>Uma nova Stone nasceu.</small>
          </div>}
          {result?.ok && !result.success && <div className="sf-result__fail">
            <span>✧ A FORJA SILENCIOU ✧</span>
            <strong>A pedra rachou.</strong>
            <small>As stones e os cristais foram consumidos.</small>
          </div>}
        </div>
      </div>
    </div>
  </section>;
}
