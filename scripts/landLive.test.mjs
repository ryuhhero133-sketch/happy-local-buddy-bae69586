import assert from "node:assert/strict";
import test from "node:test";
import ts from "typescript";
import { readFileSync, existsSync } from "node:fs";
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
async function load(path) {
  const js = ts.transpileModule(read(path), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  return import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
}
const land = await load("src/game/landProduction.ts");
const fruit = await load("src/game/knowledgeFruit.ts");
const bag = await load("src/components/inventory/inventoryModel.ts");
const market = await load("src/components/marketplace/marketplaceModel.ts");
test("fruits are buff-only consumables with correct art, market names and 1h timers", () => {
  for (const id of ["knowledge_fruit", "knowledge_fruit_superior"]) {
    assert.equal(bag.inventoryCategory(id), "usable");
    assert.ok(market.MARKET_ITEM_NAMES[id]);
  }
  assert.equal(fruit.KNOWLEDGE_FRUITS.knowledge_fruit.bonus, .20);
  assert.equal(fruit.KNOWLEDGE_FRUITS.knowledge_fruit_superior.bonus, .30);
  assert.equal(fruit.KNOWLEDGE_FRUITS.knowledge_fruit.minutes, 60);
  assert.equal(fruit.activeFruitBuff({ fruitXpMult: .2, fruitXpUntil: 3600000 }, 3600000), null);
  assert.deepEqual(fruit.activeFruitBuff({ fruitXpMult: .3, fruitXpUntil: 3600000 }, 1800000),
    { bonus: .3, remaining: 1800000, superior: true });
  assert.ok(existsSync(new URL("../src/assets/icons/knowledge-fruit.svg", import.meta.url)));
  assert.ok(existsSync(new URL("../src/assets/icons/knowledge-fruit-superior.svg", import.meta.url)));
});
test("rare individuals only mine gold or rest; all workers can use irrigation when eligible", () => {
  assert.deepEqual(land.landAllowedActivities({ rarity: "rare" }), ["mining", "rest"]);
  assert.equal(land.landPetClass({ rarity: "common" }), null);
  assert.ok(land.landAllowedActivities({ rarity: "epic" }).includes("irrigation"));
  assert.match(land.landWorkerCondition({ work: { restReason: "fuel" } }, true), /suprimentos/);
  assert.deepEqual(fruit.LAND_SUPPLY_PACKS.map(pack => pack.price), [2000, 5000, 10000]);
  assert.deepEqual(fruit.KNOWLEDGE_FUSION, { input: 3, gold: 5000, output: 1 });
});
test("gold expenditure and fruit buffs merge without erasing battle progress", () => {
  const pet = { uid: "leader", species: "pikachu", rarity: "epic", level: 20, xp: 100 };
  const base = { idle: { bank: { gold: 10000, crystals: 100 }, items: { knowledge_fruit: 5 }, lands: [], collection: [], trainerLevel: 1, trainerXp: 0 }, team: [pet], restingBench: [] };
  const current = structuredClone(base);
  current.idle.bank.gold += 50;
  current.team[0].xp += 100;
  const snapshot = structuredClone(base);
  snapshot.idle.bank.gold -= 5000;
  snapshot.idle.items.knowledge_fruit -= 3;
  snapshot.team[0].fruitXpMult = .3;
  snapshot.team[0].fruitXpUntil = 9999999;
  const receipt = { ok: true, server_version: 3, saved_at: 1000, snapshot, state: null };
  assert.equal(land.validLandReceipt(receipt), true);
  assert.equal(land.validLandResult(receipt), false);
  const merged = land.patchLandSnapshot(current, base, receipt);
  assert.equal(merged.idle.bank.gold, 5050);
  assert.equal(merged.idle.items.knowledge_fruit, 2);
  assert.equal(merged.team[0].xp, 200);
  assert.equal(merged.team[0].fruitXpMult, .3);
});
test("red crystal codes are global single-use and never stored as plaintext in the repo", () => {
  const migration = read("supabase/migrations/20261205210000_red_crystal_reward_codes.sql");
  assert.match(migration, /reward_qty in \(200, 12000\)/);
  assert.match(migration, /max_uses integer not null default 1/);
  assert.match(migration, /\^\(CRISTAL200\|CRISTAL12K\)\[A-Z2-9\]\{20\}\$/);
  assert.match(migration, /'cr_red'/);
  assert.doesNotMatch(migration, /'CRISTAL(?:200|12K)[A-Z2-9]{20}'/);
  const route = read("src/routes/idle.tsx");
  assert.match(route, /redeem_red_crystal_code/);
  assert.match(route, /\(CRISTAL200\|CRISTAL12K\)\[A-Z2-9\]\{20\}/);
});
test("shiny or plus Pinsir counts as the Pinsir Land evolution requirement", () => {
  const worlds = read("src/game/lands.ts");
  assert.match(worlds, /isPinsirSpecies/);
  assert.match(worlds, /shiny_plus\|shiny\|plus/);
  assert.match(read("src/components/land-production/LandMissionGuide.tsx"), /activePets/);
  const migration = read("supabase/migrations/20261218050000_pinsir_variants_land_requirement.sql");
  assert.match(migration, /regexp_replace\(e,'_\(shiny_plus\|shiny\|plus\)\$',''\)='pinsir'/);
  assert.match(migration, /idle,collection/);
});
test("coleta do resgate seguro usa cast integer e variável sem ambiguidade", () => {
  const cast = read("supabase/migrations/20261218160000_fix_collect_rescue_energy_cast.sql");
  const loop = read("supabase/migrations/20261218161000_fix_collect_rescue_ambiguous_pet.sql");
  assert.match(cast, /land_int\(pet->'energy',100\),100\)::integer/);
  assert.match(loop, /for rescued in select c\.pet/);
  assert.match(loop, /c\.pet_uid=rescued->>'uid'/);
  assert.match(loop, /private\.land_return_pet\(rescued,/);
});
test("Land has its own shop purchase path, evolution missions and farmable material drops", () => {
  const panel = read("src/components/land-production/LandProductionPanel.tsx");
  const drops = read("src/game/drops.ts");
  assert.match(panel, /Missões da Land/);
  assert.match(panel, /Comprar outra Land/);
  assert.match(panel, /landLimit/);
  assert.match(drops, /id: "lenha".*WOOD_SPECIES/s);
  assert.match(drops, /id: "pedra".*ROCK_SPECIES/s);
  assert.match(drops, /id: "fibra-bulba"/);
  assert.match(read("src/components/land-production/LandMissionGuide.tsx"), /Como evoluir/);
});
test("the existing Land panel connects tutorial, real forecasts, supplies and animation", () => {
  const panel = read("src/components/land-production/LandProductionPanel.tsx");
  assert.match(panel, /Como funciona/);
  assert.match(panel, /Loja e suprimentos/);
  assert.match(panel, /Previsão\/ciclo/);
  assert.match(panel, /Cristais Vermelhos/);
  assert.match(panel, /is-\$\{w\.work\.activity/);
  assert.match(panel, /run\("shop"/);
  assert.match(panel, /run\("supply"/);
  assert.match(panel, /PRÓXIMO CICLO/);
  assert.match(panel, /Reservado até o ciclo terminar/);
  assert.doesNotMatch(panel, /Cancelar troca/);
  assert.doesNotMatch(panel, /Consumir e aplicar XP oficial|knowledge_trainer_xp} XP/);
  const route = read("src/routes/idle.tsx");
  assert.match(route, /knowledge_fruit_superior: knowledgeFruitSuperiorImg/);
  assert.match(route, /<KnowledgeFruitBuff value=\{idle\.buffs\}/);
  assert.match(route, /<KnowledgeFruitBuff value=\{leader\}/);
  assert.match(route, /runLandTransaction\("", action, payload\)/);
});
test("a buff follows the individual through an in-flight team swap without duplicating or resetting XP", () => {
  const pet = { uid: "moving", species: "pikachu", rarity: "epic", level: 20, xp: 100 };
  const base = { idle: { bank: { gold: 10000, crystals: 100 }, items: {}, lands: [], collection: [], trainerLevel: 1, trainerXp: 0 }, team: [pet], restingBench: [] };
  const current = structuredClone(base), snapshot = structuredClone(base);
  current.team = [];
  current.restingBench = [{ ...pet, xp: 175 }];
  snapshot.team[0].fruitXpMult = .2;
  snapshot.team[0].fruitXpUntil = 9999999;
  const merged = land.patchLandSnapshot(current, base, { ok: true, server_version: 3, saved_at: 1000, snapshot, state: null });
  assert.equal(merged.team.length, 0);
  assert.equal(merged.restingBench.length, 1);
  assert.equal(merged.restingBench[0].xp, 175);
  assert.equal(merged.restingBench[0].fruitXpMult, .2);
  assert.equal(merged.restingBench[0].fruitXpUntil, 9999999);
});
test("a confirmed Land reservation wins over an in-flight collection to team move", () => {
  const worker = { uid: "worker", species: "pikachu", rarity: "epic", level: 20, xp: 100 };
  const base = { idle: { bank: { gold: 10000, crystals: 100 }, items: {}, lands: [], collection: [worker], trainerLevel: 1, trainerXp: 0 }, team: [], restingBench: [] };
  const current = structuredClone(base), snapshot = structuredClone(base);
  current.idle.collection = [];
  current.team = [worker];
  snapshot.idle.collection = [];
  const merged = land.patchLandSnapshot(current, base, { ok: true, server_version: 3, saved_at: 1000, snapshot, state: null });
  assert.equal(merged.team.length, 0);
  assert.equal(merged.idle.collection.length, 0);
});
