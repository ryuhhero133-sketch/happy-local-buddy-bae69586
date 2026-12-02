// Local-only fixture: synthetic data, no AuthGate, saves, accounts or Supabase.
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { CaptureQuestHud } from "../../src/components/hud/CaptureQuestHud";
import { MAIN_QUEST_PREVIEW_ACCOUNT_ID } from "../../src/components/main-quest/mainQuestPresentation";
import {
  CAPTURE_QUESTS, captureQuestChests, openCaptureQuestChest,
  type CaptureQuestProgress,
} from "../../src/game/captureQuests";
import { SAGA_STAGES, freshSaga } from "../../src/game/saga";
import { EVENT_NOTICE_STORAGE_KEY } from "../../src/game/eventNotice";
import mapImage from "../../src/assets/mapinha6.webp";
import pokeball from "../../src/assets/items/icon-pokeball.webp";
import greatball from "../../src/assets/items/icon-greatball.webp";
import potion from "../../src/assets/items/icon-potion.webp";
import pikachu from "../../src/assets/pikachu.gif";
import bulbasaur from "../../src/assets/bulbasaur.gif";
import { SHINY_MAIN_QUESTS, type ShinyQuestState, type ShinyQuestReceipt } from "../../src/game/shinyMainQuest";

const params = new URLSearchParams(location.search);
if (!params.has("event")) localStorage.setItem(EVENT_NOTICE_STORAGE_KEY, String(Date.now()));
else localStorage.removeItem(EVENT_NOTICE_STORAGE_KEY);

function Preview() {
  const stage = Math.min(21, Math.max(0, Number(params.get("stage") ?? 1)));
  const [action, setAction] = useState("nenhuma");
  const [claims, setClaims] = useState(0);
  const [gameKeys, setGameKeys] = useState(0);
  const initialShinyStage = Math.min(20, stage);
  const [shinyState, setShinyState] = useState<ShinyQuestState | null>(() => {
    if (params.has("error")) return null;
    if (params.has("persist")) {
      const saved = sessionStorage.getItem("fixture.shiny");
      if (saved) return JSON.parse(saved);
    }
    return {
      stage: initialShinyStage, startedAt: Date.now() - 20000, stepStartedAt: Date.now() - 10000,
      seals: {},
      completed: Object.fromEntries(SHINY_MAIN_QUESTS.slice(0, initialShinyStage).map((quest, i) => [quest.id, {
        captureUid: `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`,
        bonus: params.has("vip") ? 200 : 25, opened: params.has("opened"),
      }])),
    };
  });
  const shinyRef = useRef(shinyState);
  shinyRef.current = shinyState;
  const saveShiny = (next: ShinyQuestState) => {
    shinyRef.current = next;
    setShinyState(next);
    if (params.has("persist")) sessionStorage.setItem("fixture.shiny", JSON.stringify(next));
  };
  const [captureProgress, setCaptureProgress] = useState<CaptureQuestProgress>({
    completed: CAPTURE_QUESTS.slice(0, Number(params.get("captures") ?? 10)).map(quest => quest.id),
    milestones: [5, 10],
    openedChests: ["chest_5"],
  });
  const captureRef = useRef(captureProgress);
  captureRef.current = captureProgress;
  const saga = {
    ...freshSaga(), stage, count: Number(params.get("count") ?? 3), finished: stage === 21,
    claimed: Object.fromEntries(SAGA_STAGES.slice(0, stage).map(entry => [entry.id, true])),
  };
  useEffect(() => {
    const onKey = () => setGameKeys(value => value + 1);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return <main className="fixture-world" style={{ backgroundImage: `url("${mapImage}")` }}>
    <CaptureQuestHud
      accountId={params.has("public") ? "local-other-account" : MAIN_QUEST_PREVIEW_ACCOUNT_ID}
      quests={CAPTURE_QUESTS.map(quest => ({ ...quest, done: (captureProgress.completed ?? []).includes(quest.id) }))}
      milestones={captureProgress.milestones ?? []}
      pokemonImages={{ pikachu, bulbasaur }}
      chests={captureQuestChests(captureProgress)}
      onOpenChest={id => {
        const opened = openCaptureQuestChest(captureRef.current, id, () => 0);
        if (!opened) return null;
        captureRef.current = opened.progress;
        setCaptureProgress(opened.progress);
        setClaims(value => value + 1);
        return opened.reward;
      }}
      mainQuest={{
        progress: saga, currentMap: params.get("map") ?? "mapinha6",
        items: { potion: Number(params.get("potion") ?? 1) },
        itemImages: { pokeball, greatball, potion },
        onContinue: npc => setAction(npc),
        ...(params.has("shiny") ? { shiny: {
          state: shinyState, loading: params.has("loading"), busy: params.has("busy"), message: "",
          vip: params.has("vip"),
          sealInventory: (() => {
            const map = SHINY_MAIN_QUESTS[shinyState?.stage ?? 0]?.map;
            return map ? { [map]: params.has("noseal") ? 0 : 1 } : {};
          })(),
          readyCaptureUid: params.has("ready") ? "10000000-0000-4000-8000-000000000001" : undefined,
          onRetry: () => saveShiny({ stage: 0, startedAt: Date.now(), stepStartedAt: Date.now(), completed: {}, seals: {} }),
          onComplete: (id: string) => {
            const current = shinyRef.current;
            if (!current || !params.has("ready") || SHINY_MAIN_QUESTS[current.stage]?.id !== id || current.completed[id]) return;
            const quest = SHINY_MAIN_QUESTS.find(entry => entry.id === id);
            saveShiny({ ...current, stage: current.stage + 1, stepStartedAt: Date.now(),
              seals: { ...(current.seals ?? {}), ...(quest ? { [quest.map]: true } : {}) },
              completed: {
                ...current.completed, [id]: { captureUid: "10000000-0000-4000-8000-000000000001", bonus: params.has("vip") ? 200 : 25, opened: false },
              } });
            setAction("complete"); setClaims(value => value + 1);
          },
          onOpenChest: async (id: string): Promise<ShinyQuestReceipt | null> => {
            const current = shinyRef.current;
            const completion = current?.completed[id];
            if (!current || !completion || completion.opened) return null;
            const quest = SHINY_MAIN_QUESTS.find(quest => quest.id === id)!;
            const receipt: ShinyQuestReceipt = params.get("prize") === "pokemon"
              ? { chestKind: quest.chestKind, itemId: null, qty: 1, species: "eevee", label: "Eevee normal · nível 1 · sem estrelas extras" }
              : { chestKind: quest.chestKind, itemId: "ultraball", qty: 20, label: "20 Ultra Balls" };
            saveShiny({ ...current, completed: { ...current.completed, [id]: { ...completion, opened: true, reward: receipt } } });
            setAction("open_chest"); setClaims(value => value + 1);
            return receipt;
          },
        } } : {}),
      }}
    />
    <aside className="fixture-help">
      <b>PRÉVIA LOCAL · DADOS SINTÉTICOS</b>
      <p>Abra a Pokébola. Nenhuma conta ou recompensa real é alterada.</p>
      <output id="fixture-actions" data-action={action} data-claims={claims} data-game-keys={gameKeys}>
        Ação: {action} · baús: {claims}
      </output>
    </aside>
  </main>;
}
createRoot(document.getElementById("root")!).render(<Preview />);
