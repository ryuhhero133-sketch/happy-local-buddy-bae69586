// Fixtures are seeded in a LOCAL PostgreSQL engine; the normal app never loads it.
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { LandProductionPanel } from "../../src/components/land-production/LandProductionPanel";
import type { LandProductionResult, LandAction } from "../../src/game/landProduction";
const sprites = import.meta.glob("../../src/assets/*.gif", { eager: true, query: "?url", import: "default" }) as Record<string, string>;
const portraits = Object.fromEntries(Object.entries(sprites).map(([path, url]) => [path.split("/").pop()!.replace(".gif", ""), url]));
function QA() {
  const [bootstrap, setBootstrap] = useState<{ landId: string; snapshot: LandProductionResult["snapshot"]; serverVersion: number } | null>(null);
  const [open, setOpen] = useState(true);
  const [error, setError] = useState("");
  const version = useRef(0);
  useEffect(() => { void fetch("/__land-test").then(r => r.json()).then(data => { version.current = data.serverVersion; setBootstrap(data); }).catch(e => setError(String(e))); }, []);
  const onAction = async (_id: string, action: LandAction, payload = {}) => {
    const response = await fetch("/__land-test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, payload, expectedVersion: version.current }) });
    const result: LandProductionResult & { error?: string } = await response.json();
    if (!result.ok) throw new Error(result.error ?? result.reason ?? "Falha na confirmação local");
    version.current = result.server_version;
    setBootstrap(cur => cur && ({ ...cur, snapshot: result.snapshot, serverVersion: result.server_version }));
    return result.state;
  };
  return <>{error || (!bootstrap && "Inicie scripts/landProduction.preview.mjs para consultar o banco local.")}{bootstrap && (open ? <LandProductionPanel landId={bootstrap.landId} name="LAND FRUTO 3" collection={bootstrap.snapshot.idle.collection ?? []} inventory={bootstrap.snapshot.idle.items} gold={Number(bootstrap.snapshot.idle.bank.gold)} crystals={bootstrap.snapshot.idle.bank.crystals} portraits={portraits} onClose={() => setOpen(false)} onLegacy={() => setError("Plantações e evolução permanecem no painel existente do jogo.")} onAction={onAction} /> : <button onClick={() => setOpen(true)}>Reabrir Land</button>)}<span className="qa-label">QA LOCAL · dados sintéticos · regras SQL reais · sem contas de jogadores</span></>;
}
createRoot(document.getElementById("root")!).render(<QA />);
