// Local-only QuestBook fixture: no auth, save, backend or real reward.
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { QuestBookPanel } from "../../src/components/QuestBookPanel";
import { SAGA_NPCS, SAGA_STAGES, freshSaga, sagaRewardText } from "../../src/game/saga";
import { SIDE_QUESTS, freshSideQuests } from "../../src/game/sidequests";
import { attemptStoneFusion, type StoneFusionId, type StoneFusionResult } from "../../src/game/stoneFusion";

function Preview() {
  const [items, setItems] = useState<Record<string, number>>({ stone_water: 10, cr_red: 5, cr_purple: 1 });
  const onFuseStone = (input: StoneFusionId): StoneFusionResult => {
    const result = attemptStoneFusion(items, input, () => 0.1);
    if (result.ok) setItems(result.items);
    return result;
  };
  return <QuestBookPanel
    idle={{ items, saga: freshSaga(), sideQuests: freshSideQuests(), currentMap: "mapinha6", tasks: [] }}
    tasks={[]}
    crystalGreenImg=""
    npcPng={{}}
    SIDE_QUESTS={SIDE_QUESTS}
    SAGA_NPCS={SAGA_NPCS}
    SAGA_STAGES={SAGA_STAGES}
    SAGA_TOTAL_STAGES={SAGA_STAGES.length}
    IDLE_MAPS={{ mapinha6: { name: "Revoland" } }}
    freshSaga={freshSaga}
    freshSideQuests={freshSideQuests}
    sagaRewardText={sagaRewardText}
    sagaProgressTextPure={() => "0/1"}
    sideObjectiveDone={() => false}
    sideProgressText={() => "0/1"}
    npcThemeFor={() => ({ accent: "#f5cf6b" })}
    starsFor={() => 0}
    onSagaLocate={() => undefined}
    onSagaTalk={() => undefined}
    onClaimTask={() => undefined}
    cycleQuests={[]}
    onClaimCycleQuest={() => undefined}
    cycleResetIn="—"
    vip={false}
    onFuseStone={onFuseStone}
    onClose={() => undefined}
  />;
}
createRoot(document.getElementById("root")!).render(<Preview />);
