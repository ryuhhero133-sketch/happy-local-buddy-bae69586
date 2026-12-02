import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const read = file => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const url = source => `data:text/javascript;base64,${Buffer.from(ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText).toString("base64")}`;
const fusion = await import(url(read("src/game/stoneFusion.ts")));
const {
  STONE_FUSION_IDS, STONE_FUSION_INPUT, STONE_FUSION_RED_COST, STONE_FUSION_PURPLE_COST,
  STONE_FUSION_CHANCE, STONE_FUSION_OUTPUTS, checkStoneFusion, attemptStoneFusion,
} = fusion;
const enough = { stone_water: 12, cr_red: 7, cr_purple: 2, stone_fire: 1 };
const costs = (before, after, input = "stone_water") => ({
  stones: before[input] - after[input],
  red: before.cr_red - after.cr_red,
  purple: before.cr_purple - after.cr_purple,
});

test("10 stones, 5 Cristais Vermelhos, 1 Cristal Roxo e 60%", () => {
  assert.equal(STONE_FUSION_INPUT, 10);
  assert.equal(STONE_FUSION_RED_COST, 5);
  assert.equal(STONE_FUSION_PURPLE_COST, 1);
  assert.equal(STONE_FUSION_CHANCE, 0.6);
  assert.equal(STONE_FUSION_IDS.length, 6);
  for (const input of STONE_FUSION_IDS) {
    assert.equal(STONE_FUSION_OUTPUTS[input].length, 5);
    assert.ok(!STONE_FUSION_OUTPUTS[input].includes(input));
  }
});

test("falta de qualquer material bloqueia sem alterar a mochila", () => {
  for (const [items, reason] of [
    [{ ...enough, stone_water: 9 }, "missing_stones"],
    [{ ...enough, cr_red: 4 }, "missing_red_crystal"],
    [{ ...enough, cr_purple: 0 }, "missing_purple_crystal"],
  ]) {
    assert.deepEqual(checkStoneFusion(items, "stone_water"), { ok: false, reason });
    assert.deepEqual(attemptStoneFusion(items, "stone_water"), { ok: false, reason });
  }
});

test("sucesso consome materiais e entrega outra Stone", () => {
  const result = attemptStoneFusion(enough, "stone_water", () => 0.01);
  assert.equal(result.ok, true);
  assert.equal(result.success, true);
  assert.equal(result.output, "stone_grass");
  assert.deepEqual(costs(enough, result.items), { stones: 10, red: 5, purple: 1 });
  assert.equal(result.items.stone_grass, 1);
  assert.equal(result.items.stone_fire, 1);
  assert.equal(enough.stone_water, 12);
  assert.equal(enough.cr_red, 7);
});

test("falha consome tudo e não entrega Stone", () => {
  const result = attemptStoneFusion(enough, "stone_water", () => 0.99);
  assert.equal(result.ok, true);
  assert.equal(result.success, false);
  assert.equal(result.output, undefined);
  assert.deepEqual(costs(enough, result.items), { stones: 10, red: 5, purple: 1 });
  assert.equal(result.items.stone_fire, 1);
});

test("não cria contagem negativa nem NaN", () => {
  const result = attemptStoneFusion({ stone_dark: "10", cr_red: NaN, cr_purple: -1 }, "stone_dark");
  assert.equal(result.ok, false);
  const safe = attemptStoneFusion({ stone_dark: 10, cr_red: 5, cr_purple: 1 }, "stone_dark", () => 0.2);
  assert.ok(Object.values(safe.items).every(value => Number.isInteger(value) && value >= 0));
});

test("UI da forja usa imagens existentes, acessibilidade e movimento reduzido", () => {
  const component = read("src/components/quests/StoneFusionForge.tsx");
  const css = read("src/components/quests/stone-fusion.css");
  const questPanel = read("src/components/QuestBookPanel.tsx");
  assert.match(questPanel, /id: "fusion"/);
  assert.match(questPanel, /StoneFusionForge/);
  assert.match(questPanel, /onFuseStone/);
  const idle = read("src/routes/idle.tsx");
  assert.match(idle, /onForge=\{\(\) => \{ playClick\(\); setStoneForgeOpen\(true\)/);
  assert.match(idle, /className="sf-modal-backdrop"/);
  assert.match(idle, /<StoneFusionForge items=\{idle\.items\} onFuse=\{fuseStones\}/);
  assert.match(css, /\.sf-modal__close/);
  assert.match(component, /aria-live="polite"/);
  assert.match(component, /aria-pressed/);
  assert.match(component, /cristal-purple/);
  assert.match(component, /STONE_FUSION_CHANCE/);
  const drops = read("src/game/drops.ts");
  assert.match(drops, /cr_purple_fusion/);
  assert.match(drops, /maps: \["bobo_transicao"\]/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /image-rendering: pixelated/);
  assert.doesNotMatch(css, /https?:\/\//);
});
