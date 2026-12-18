import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";
const source = readFileSync(new URL("../src/game/landProduction.ts", import.meta.url), "utf8");
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
const { patchLandSnapshot, validLandResult, cycleClock, cycleProgress, landWorkerCondition, serverLandFenceWins } = await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
const pet = uid => ({ uid, species: "pikachu", level: 1, xp: 0, rarity: "common" });
const snapshot = () => ({
  idle: { trainerLevel: 1, trainerXp: 200, landCheckpoint: "old", items: { pokeball: 10, knowledge_fruit: 0 },
    bank: { crystals: 100, gold: 500 }, collection: [pet("a"), pet("b")], lands: [{ id: "land" }],
    caughtSpecies: ["pikachu"], unrelated: { progress: 4 } },
  team: [pet("leader")], restingBench: [], savedAt: 100,
});
const response = () => ({
  ok: true, server_version: 3, saved_at: 200,
  snapshot: snapshot(),
  state: { land_id: "land", server_now: "2026-12-04T00:00:00Z", workers: [], history: [], team_plan: [], rules: {} },
});
test("server delta preserves battles, new catches and unrelated state in flight", () => {
  const base = snapshot(), cur = snapshot(), r = response();
  cur.idle.bank = { crystals: 107, gold: 520 };
  cur.idle.items.pokeball = 8;
  cur.idle.trainerLevel = 2; cur.idle.trainerXp = 20;
  cur.idle.collection.push(pet("caught-in-flight"));
  cur.idle.unrelated.progress = 9;
  r.snapshot.idle.bank.crystals = 140;
  r.snapshot.idle.items.pokeball = 5;
  r.snapshot.idle.collection = [pet("a")]; // b reserved by Land
  r.snapshot.idle.landCheckpoint = "server-receipt";
  r.snapshot.idle.trainerLevel = 2; r.snapshot.idle.trainerXp = 70;
  r.snapshot.idle.caughtSpecies.push("pidgey");
  const before = structuredClone(cur);
  const merged = patchLandSnapshot(cur, base, r);
  assert.deepEqual(merged.idle.bank, { crystals: 147, gold: 520 });
  assert.equal(merged.idle.items.pokeball, 3);
  assert.deepEqual(merged.idle.collection.map(p => p.uid), ["a", "caught-in-flight"]);
  assert.equal(merged.idle.trainerLevel, 2); assert.equal(merged.idle.trainerXp, 120);
  assert.equal(merged.idle.unrelated.progress, 9);
  assert.equal(merged.idle.landCheckpoint, "server-receipt");
  assert.deepEqual(merged.idle.caughtSpecies, ["pikachu", "pidgey"]);
  assert.deepEqual(merged.team, cur.team);
  assert.deepEqual(cur, before); // pure merge
});
test("new captures/releases preserve the original individual and official XP", () => {
  const base = snapshot(), cur = snapshot(), r = response();
  r.snapshot.idle.collection.push({ ...pet("released-worker"), level: 8, xp: 210 });
  r.snapshot.idle.items.knowledge_fruit = 4;
  const merged = patchLandSnapshot(cur, base, r);
  assert.equal(merged.idle.collection[2].level, 8);
  assert.equal(merged.idle.items.knowledge_fruit, 4);
  assert.equal(new Set(merged.idle.collection.map(p => p.uid)).size, merged.idle.collection.length);
});
test("temporary fruit effect is copied from the confirmed server delta", () => {
  const base = snapshot(), cur = snapshot(), r = response();
  cur.idle.buffs = { fruitXpUntil: 1 };
  r.snapshot.idle.buffs = { fruitXpMult: 0.2, fruitXpUntil: 9_999_999 };
  const merged = patchLandSnapshot(cur, base, r);
  assert.equal(merged.idle.buffs.fruitXpMult, 0.2);
  assert.equal(merged.idle.buffs.fruitXpUntil, 9_999_999);
});
test("lower Land snapshot cannot roll back trainer progress; pending server levels still apply", () => {
  const base = snapshot(), cur = snapshot(), r = response();
  base.idle.trainerLevel = 90; base.idle.trainerXp = 100;
  cur.idle.trainerLevel = 95; cur.idle.trainerXp = 50;
  r.snapshot.idle.trainerLevel = 1; r.snapshot.idle.trainerXp = 0;
  const kept = patchLandSnapshot(cur, base, r);
  assert.equal(kept.idle.trainerLevel, 95);
  assert.equal(kept.idle.trainerXp, 50);
  r.snapshot.idle.trainerLevel = 96; r.snapshot.idle.trainerXp = 20;
  const advanced = patchLandSnapshot(cur, base, r);
  const total = (lv, xp) => 150 * (lv - 1) + 40 * lv * (lv - 1) + xp;
  assert.equal(total(advanced.idle.trainerLevel, advanced.idle.trainerXp), total(96, 20) + total(95, 50) - total(90, 100));
});
test("malformed/ambiguous confirmation cannot apply rewards", () => {
  assert.equal(validLandResult({ ok: true }), false);
  const r = response(); r.server_version = NaN;
  assert.equal(validLandResult(r), false);
  assert.throws(() => patchLandSnapshot(snapshot(), snapshot(), r), /invalid_land_confirmation/);
});
test("visual clock is bounded, with no premature production", () => {
  const cycle = { cycle_started_at: "2026-12-04T00:00:00Z", cycle_ends_at: "2026-12-04T04:00:00Z" };
  assert.equal(cycleProgress(cycle, Date.parse("2026-12-04T02:00:00Z")), .5);
  assert.equal(cycleProgress(cycle, 0), 0);
  assert.equal(cycleProgress(cycle, Number.MAX_SAFE_INTEGER), 1);
  assert.equal(cycleProgress({ cycle_started_at: null, cycle_ends_at: null }, Date.now()), 0);
  assert.equal(cycleClock(-300), "00h 00min 00s");
  assert.equal(cycleClock(14400000), "04h 00min 00s");
  assert.equal(landWorkerCondition({ injured: false, energy: 80, work: { activity: "rest", restReason: "storage" } }, true), "Descansando · aguardando espaço");
});
test("Land transactions fence timestamp rebases and never mint from the local tick", () => {
  const save = readFileSync(new URL("../src/lib/saveManager.ts", import.meta.url), "utf8");
  assert.match(save, /officialLandFence !== localLandFence/);
  const route = readFileSync(new URL("../src/routes/idle.tsx", import.meta.url), "utf8");
  const start = route.indexOf("// Local presentation only. Construction/harvest rewards are RPC-owned.");
  const end = route.indexOf("// ===== Lands: ações", start);
  assert.ok(start > 0 && end > start);
  assert.doesNotMatch(route.slice(start, end), /fruitBag|fruitGains|collectingUntil.*now >=/);
  assert.equal(serverLandFenceWins("old", "new"), true);
  assert.equal(serverLandFenceWins(undefined, "new"), true);
  assert.equal(serverLandFenceWins("new", "new"), false);
  assert.equal(serverLandFenceWins("old", undefined), false);
  const auth = readFileSync(new URL("../src/components/AuthGate.tsx", import.meta.url), "utf8");
  assert.match(auth, /serverLandFenceWins\(localIdle\?\.landCheckpoint, cloudIdle\?\.landCheckpoint\)/);
  assert.match(auth, /rubym\.land\.recovery\.v1/);
});
