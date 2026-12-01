import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const read = file => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const moduleUrl = source => `data:text/javascript;base64,${Buffer.from(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText).toString("base64")}`;
const sagaUrl = moduleUrl(read("src/game/saga.ts"));
const { SAGA_STAGES, freshSaga } = await import(sagaUrl);
const presentation = await import(moduleUrl(read("src/components/main-quest/mainQuestPresentation.ts")
  .replace('"@/game/saga"', JSON.stringify(sagaUrl))));
const {
  MAIN_QUEST_PREVIEW_ACCOUNT_ID, MAIN_QUEST_CHAPTERS, MAIN_QUEST_PAGE_SIZE,
  canPreviewMainQuest, currentMainQuestChapter, mainQuestStages, mainQuestAction,
} = presentation;
const snapshot = (stage = 0, count = 0, extras = {}) => ({
  progress: { ...freshSaga(), stage, count },
  currentMap: "mapinha6", items: {}, ...extras,
});

test("prévia aceita somente o UUID, nunca nome, outra conta ou visitante", () => {
  assert.equal(canPreviewMainQuest(MAIN_QUEST_PREVIEW_ACCOUNT_ID), true);
  for (const id of [undefined, null, "", "Nissan Klow", "nissan klow", "other-account"]) {
    assert.equal(canPreviewMainQuest(id), false);
  }
});

test("paginação mantém as vinte etapas, os IDs, a ordem e os prêmios reais", () => {
  const displayed = MAIN_QUEST_CHAPTERS.flatMap(chapter => {
    const entries = mainQuestStages(snapshot(), chapter.npc);
    assert.equal(entries.length, 4);
    const pages = [];
    for (let at = 0; at < entries.length; at += MAIN_QUEST_PAGE_SIZE) {
      const page = entries.slice(at, at + MAIN_QUEST_PAGE_SIZE);
      assert.ok(page.length <= 3);
      pages.push(...page);
    }
    return pages.map(entry => entry.stage);
  });
  assert.equal(MAIN_QUEST_PAGE_SIZE, 3);
  assert.deepEqual(displayed, SAGA_STAGES);
  for (let i = 0; i < displayed.length; i++) assert.equal(displayed[i], SAGA_STAGES[i]);
});

test("barras concluída, ativa e bloqueada vêm do estágio atual", () => {
  const entries = mainQuestStages(snapshot(1, 3), "boby");
  assert.deepEqual(entries.map(entry => entry.status), ["complete", "active", "locked", "locked"]);
  assert.deepEqual(entries.map(entry => entry.current), [1, 3, 0, 0]);
  assert.equal(entries[0].percent, 100);
  assert.equal(entries[1].percent, 60);
  assert.equal(entries[2].percent, 0);
  assert.equal(entries[1].ready, false);
});

test("objetivos de batalha, captura e alimentação usam o contador da etapa ativa", () => {
  for (const [index, stage] of SAGA_STAGES.entries()) {
    if (!["kill", "capture", "feed_pet", "feed_trainer"].includes(stage.objective.kind)) continue;
    const entries = mainQuestStages(snapshot(index, 1), stage.npc);
    const active = entries.find(entry => entry.stage.id === stage.id);
    assert.equal(active.current, 1);
    assert.equal(active.target, stage.objective.count);
    assert.equal(active.ready, stage.objective.count === 1);
    assert.ok(entries.filter(entry => entry.status === "locked").every(entry => entry.current === 0));
  }
});

test("contador fica no intervalo, sem NaN, valores negativos ou excedentes", () => {
  for (const [count, expected] of [[-5, 0], [NaN, 0], [Infinity, 0], [2.8, 2], [999, 5]]) {
    const active = mainQuestStages(snapshot(1, count), "boby")[1];
    assert.equal(active.current, expected);
    assert.ok(active.percent >= 0 && active.percent <= 100);
  }
});

test("item usa a mochila real, não o contador da batalha ou progresso futuro", () => {
  const hasItem = snapshot(17, 999, { items: { potion: 2 } });
  const entry = mainQuestStages(hasItem, "pan")[1];
  assert.equal(entry.current, 1);
  assert.equal(entry.ready, true);
  assert.equal(mainQuestStages(snapshot(17, 999), "pan")[1].ready, false);
  assert.equal(mainQuestStages(snapshot(16, 999, { items: { potion: 20 } }), "pan")[1].current, 0);
});

test("visita só está pronta no mapa exigido; diálogos nunca são autoconcluídos", () => {
  assert.equal(mainQuestStages(snapshot(18), "pan")[2].ready, false);
  assert.equal(mainQuestStages(snapshot(18, 0, { currentMap: "valley_plume" }), "pan")[2].ready, true);
  const talk = mainQuestStages(snapshot(0, 999), "boby")[0];
  assert.equal(talk.current, 0);
  assert.equal(talk.ready, false);
  assert.equal(talk.requiresDialogue, true);
});

test("flags de resgate são respeitadas e não alteradas pela apresentação", () => {
  const state = snapshot(1, 5);
  state.progress.claimed.boby2 = true;
  const before = JSON.stringify(state);
  const entry = mainQuestStages(state, "boby")[1];
  assert.equal(entry.status, "complete");
  assert.equal(mainQuestAction(state, entry).disabled, true);
  assert.equal(JSON.stringify(state), before);
});

test("continuar ou entregar apenas encaminha ao NPC, sem conceder recompensa", () => {
  for (const count of [3, 5]) {
    const state = snapshot(1, count);
    const entries = mainQuestStages(state, "boby");
    const action = mainQuestAction(state, entries[1]);
    assert.equal(action.target, "boby");
    assert.equal(action.disabled, false);
    assert.match(action.label, count === 5 ? /ENTREGAR A BOBY/ : /CONTINUAR JORNADA/);
    assert.equal(mainQuestAction(state, entries[0]).disabled, true);
    assert.equal(mainQuestAction(state, entries[2]).disabled, true);
  }
});

test("escolha final e saga concluída mantêm fluxos distintos sem novo resgate", () => {
  const final = snapshot(20);
  assert.equal(currentMainQuestChapter(final.progress), "pan");
  assert.equal(mainQuestAction(final).target, "choice");
  assert.equal(mainQuestAction(final).disabled, false);
  final.progress.finished = true;
  final.progress.stage = 21;
  assert.equal(mainQuestAction(final).target, null);
  assert.equal(mainQuestAction(final).disabled, true);
  assert.match(mainQuestAction(final).label, /CONCLUÍDA/);
  assert.ok(mainQuestStages(final, "pan").every(entry => entry.status === "complete"));
});

test("ausência de save usa saga inicial, sem mutação ou progresso fabricado", () => {
  const state = { progress: undefined, items: {}, currentMap: "mapinha6" };
  assert.equal(currentMainQuestChapter(state.progress), "boby");
  assert.equal(mainQuestStages(state, "boby")[0].status, "active");
  assert.equal(state.progress, undefined);
});

test("isolamento duplo, importação sob demanda e caminho público preservado", () => {
  const hud = read("src/components/hud/CaptureQuestHud.tsx");
  const idle = read("src/routes/idle.tsx");
  assert.match(hud, /canPreviewMainQuest\(accountId\) && !!mainQuest/);
  assert.match(hud, /lazy\(\(\) => import\("@\/components\/main-quest\/QuestJournalPreview"\)\)/);
  assert.match(hud, /open && !preview/);
  assert.match(hud, /As 20 missões de captura/);
  assert.match(hud, /eventNoticeStatus\(now, lastOpenedAt\)\.due/);
  assert.match(idle, /mainQuest=\{canPreviewMainQuest\(identity\?\.id\) \?/);
  assert.match(idle, /onSagaLocate=\{locateSagaNpc\}/);
  assert.match(idle, /else locateSagaNpc\(npc\)/);
});

test("painel não salva, sorteia, consulta backend nem chama resgate da saga", () => {
  for (const file of ["MainQuestPanel.tsx", "QuestJournalPreview.tsx", "mainQuestPresentation.ts"]) {
    const source = read(`src/components/main-quest/${file}`);
    assert.doesNotMatch(source, /supabase|setInterval|setTimeout|setIdle|claimSagaReward|Math\.random|\.rpc\(|fetch\(/);
  }
  const panel = read("src/components/main-quest/MainQuestPanel.tsx");
  assert.match(panel, /inventoryRarity\(itemId\)/);
  assert.match(panel, /visible\.flatMap\(entry => entry\.stage\.reward/);
  assert.match(panel, /onContinue\(action\.target\)/);
});

test("seis banners individuais transparentes em WebP, com fonte hospedada localmente", () => {
  for (const id of ["sunset", "forest", "guardian", "safari", "ancestral", "ruby"]) {
    const image = readFileSync(new URL(`../src/assets/main-quest/banner-${id}.webp`, import.meta.url));
    assert.equal(image.subarray(0, 4).toString(), "RIFF");
    assert.equal(image.subarray(8, 12).toString(), "WEBP");
    assert.ok(image.length > 100_000 && image.length < 1_000_000);
    const chunk = image.subarray(12, 16).toString();
    const hasAlpha = chunk === "VP8L" ? (image.readUInt32LE(21) >>> 28) & 1 : image[20] & 0x10;
    assert.ok(hasAlpha, `${id} must preserve alpha`);
  }
  const css = read("src/components/main-quest/main-quest.css");
  assert.match(css, /pixelify-sans-latin\.woff2/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /image-rendering: pixelated/);
  assert.match(css, /:focus-visible/);
  assert.doesNotMatch(css, /https?:\/\//);
});
