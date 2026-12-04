import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";
const source = readFileSync(new URL("../src/lib/saveManager.ts", import.meta.url), "utf8");
const start = source.indexOf("export async function adoptServerIfNewer(");
const end = source.indexOf("/** Fetch oficial", start);
const js = ts.transpileModule(source.slice(start, end).replace("export ", ""), {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;
function fixture({ serverFence = "new", localFence = "old", serverVersion = 7, localVersion = 6 } = {}) {
  const official = { idle: { landCheckpoint: serverFence }, savedAt: 100 };
  const local = { idle: { landCheckpoint: localFence }, savedAt: 99999999 };
  const adopted = [], recovery = [];
  const db = { maybeSingle: async () => ({ data: { data: official, save_version: serverVersion }, error: null }) };
  const deps = {
    supabase: { from: () => ({ select: () => ({ eq: () => db }) }) },
    isValidSnapshot: value => !!value?.idle,
    readSnapshotSavedAt: value => value.savedAt,
    loadVersion: () => localVersion,
    localProgressMeta: () => ({ hasProgress: true, newestSavedAt: local.savedAt }),
    commitAdopt: (_uid, value, version) => { adopted.push({ value, version, direct: true }); return value; },
    storeRecovery: (...args) => recovery.push(args),
    readJson: key => key === "pending" ? { snapshot: local, expectedVersion: localVersion } : null,
    pendingKey: () => "pending", lastGoodKey: () => "lastGood", memSnapshot: null,
    adoptAuthoritativeCheckpoint: async (_uid, value, version) => adopted.push({ value, version, authoritative: true }),
  };
  const run = new Function(...Object.keys(deps), `${js}; return adoptServerIfNewer;`)(...Object.values(deps));
  return { run, official, local, adopted, recovery };
}
test("server Land receipt wins over a future device clock on reload, keeping local recovery", async () => {
  const f = fixture();
  assert.equal(await f.run("owner"), f.official);
  assert.equal(f.adopted[0].authoritative, true);
  assert.equal(f.adopted[0].version, 7);
  assert.equal(f.recovery[0][1], f.local);
});
test("matching Land receipts retain normal unsent-progress protection", async () => {
  const f = fixture({ localFence: "new" });
  assert.equal(await f.run("owner"), null);
  assert.equal(f.adopted.length, 0);
  assert.equal(f.recovery[0][1], f.official);
});
test("an older remote chain never replaces a newer acknowledged local version", async () => {
  const f = fixture({ serverVersion: 5 });
  assert.equal(await f.run("owner"), null);
  assert.equal(f.adopted.length, 0);
});
