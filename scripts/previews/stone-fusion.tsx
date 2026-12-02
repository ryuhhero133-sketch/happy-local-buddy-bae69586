// Local-only fixture: synthetic items, deterministic RNG, no auth or backend.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { StoneFusionForge } from "../../src/components/quests/StoneFusionForge";
import { attemptStoneFusion, type StoneFusionId, type StoneFusionResult } from "../../src/game/stoneFusion";

function Preview() {
  const [items, setItems] = useState<Record<string, number>>({
    stone_water: 20, cr_red: 10, cr_purple: 2, stone_fire: 1,
  });
  const [outcome, setOutcome] = useState<"success" | "fail">("success");
  const onFuse = (input: StoneFusionId): StoneFusionResult => {
    const result = outcome === "success"
      ? attemptStoneFusion(items, input, () => 0.1)
      : attemptStoneFusion(items, input, () => 0.9);
    if (result.ok) setItems(result.items);
    setOutcome(value => value === "success" ? "fail" : "success");
    return result;
  };
  return <div className="fixture-shell">
    <StoneFusionForge items={items} onFuse={onFuse} />
    <p className="fixture-help">Primeira tentativa: sucesso · segunda: falha · dados sintéticos</p>
  </div>;
}
createRoot(document.getElementById("root")!).render(<Preview />);
