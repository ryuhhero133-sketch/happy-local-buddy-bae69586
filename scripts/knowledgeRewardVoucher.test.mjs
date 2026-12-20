import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const read = file => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const module = read("src/game/knowledgeRewardVoucher.ts");
const js = ts.transpileModule(module, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText;
const voucher = await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
const rewards = {
  knowledge_fruit: 10, fibra: 30,
  stone_grass: 10, stone_fire: 10, stone_water: 10,
  stone_electric: 10, stone_dark: 10, stone_dragon: 10,
  ultraball: 99, masterball: 2, esfera_safira: 400, ticket_ancestral: 4,
};
const code = "YHYWH" + "775577";
const migration = read("supabase/migrations/20261209223727_knowledge_bundle_global_voucher.sql");
const receipt = () => ({
  ok: true, server_version: 8, saved_at: 5000, reward_kind: "knowledge_bundle",
  items: Object.fromEntries(Object.entries(rewards).map(([id, qty]) => [id, qty + 3])),
  rewards: { ...rewards }, uses_remaining: 0,
});

test("pacote de expansão exige seis tickets superiores e trinta mil vermelhos juntos", () => {
  const prizes = { ticket_land_superior: 6, cr_red: 30000 };
  const r = { ...receipt(), reward_kind: "land_bundle", items: { ...prizes, cr_red: 30015 }, rewards: prizes };
  assert.ok(voucher.validKnowledgeVoucherReceipt(r, 7));
  assert.ok(!voucher.validKnowledgeVoucherReceipt({ ...r, rewards: { cr_red: 30000 } }, 7));
  const patched = voucher.patchKnowledgeVoucherSnapshot({ idle: { items: { cr_red: 17 } } }, { idle: { items: { cr_red: 15 } } }, r, "TEST");
  assert.deepEqual(patched.idle.items, { cr_red: 30017, ticket_land_superior: 6 });
});

test("NATALYHWH entrega 100 mil cristais vermelhos e Mewtwo Ancestral direto na Coleção", () => {
  const code = "NATALYHWH";
  const rewards = { cr_red: 100000 };
  const pet = { uid: "11111111-2222-4333-8444-555555555555", species: "mewtwo_ancestral", level: 100,
    rarity: "mythic_shiny", capturedAt: 5000, traits: Array(13).fill("divino"), event: "ancestral" };
  const r = { ok: true, server_version: 8, saved_at: 5000, reward_kind: "natal_mewtwo", collection_entry: pet,
    items: { cr_red: 100010 }, rewards, uses_remaining: 0 };
  assert.equal(voucher.isKnowledgeRewardVoucher(code), true);
  assert.equal(voucher.validKnowledgeVoucherReceipt(r, 7), true);
  assert.equal(voucher.validKnowledgeVoucherReceipt({ ...r, collection_entry: { ...pet, species: "darkrai" } }, 7), false);
  assert.equal(voucher.validKnowledgeVoucherReceipt({ ...r, collection_entry: null }, 7), false);
  assert.equal(voucher.validKnowledgeVoucherReceipt({ ...r, collection_entry: { ...pet, traits: ["divino"] } }, 7), false);
  const patched = voucher.patchKnowledgeVoucherSnapshot(
    { idle: { items: { cr_red: 15 }, collection: [{ uid: "old" }], caughtSpecies: [], seenSpecies: [], redeemedCodes: {} } },
    { idle: { items: { cr_red: 10 }, redeemedCodes: {} } }, r, code,
  );
  assert.equal(patched.idle.items.cr_red, 100015);
  assert.deepEqual(patched.idle.collection.map(entry => entry.uid), ["old", pet.uid]);
  assert.equal(patched.idle.collection[1].species, "mewtwo_ancestral");
  assert.deepEqual(patched.idle.caughtSpecies, ["mewtwo_ancestral"]);
  assert.deepEqual(patched.idle.seenSpecies, ["mewtwo_ancestral"]);
  assert.equal(patched.idle.sealedEgg, undefined);
  assert.equal(patched.idle.redeemedCodes[code], true);
});
test("NATALRYUH entrega apenas Lucario Ancestral direto na Coleção, sem cristais", () => {
  const code = "NATALRYUH";
  const pet = { uid: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", species: "lucario", level: 100,
    rarity: "mythic_shiny", capturedAt: 5000, traits: Array(13).fill("astral"), event: "ancestral" };
  const r = { ok: true, server_version: 8, saved_at: 5000, reward_kind: "lucario_egg", collection_entry: pet,
    items: {}, rewards: {}, uses_remaining: 0 };
  assert.equal(voucher.isKnowledgeRewardVoucher(code), true);
  assert.equal(voucher.isKnowledgeRewardVoucher("LUCARIOANCA56BDCF684B2"), false);
  assert.equal(voucher.validKnowledgeVoucherReceipt(r, 7), true);
  assert.equal(voucher.validKnowledgeVoucherReceipt({ ...r, collection_entry: { ...pet, species: "mewtwo_ancestral" } }, 7), false);
  assert.equal(voucher.validKnowledgeVoucherReceipt({ ...r, rewards: { cr_red: 1 }, items: { cr_red: 1 } }, 7), false);
  const patched = voucher.patchKnowledgeVoucherSnapshot(
    { idle: { items: { cr_red: 15 }, collection: [], caughtSpecies: ["pikachu"], seenSpecies: ["pikachu"], redeemedCodes: {} } },
    { idle: { items: { cr_red: 10 }, redeemedCodes: {} } }, r, code,
  );
  assert.equal(patched.idle.items.cr_red, 15);
  assert.equal(patched.idle.collection.length, 1);
  assert.equal(patched.idle.collection[0].species, "lucario");
  assert.equal(patched.idle.collection[0].event, "ancestral");
  assert.deepEqual(patched.idle.caughtSpecies, ["pikachu", "lucario"]);
  assert.deepEqual(patched.idle.seenSpecies, ["pikachu", "lucario"]);
  assert.equal(patched.idle.sealedEgg, undefined);
  assert.equal(patched.idle.redeemedCodes[code], true);
});
test("NATALCHAR entrega apenas Charizard Ancestral direto na Coleção, sem cristais", () => {
  const code = "NATALCHAR";
  const pet = { uid: "bbbbbbbb-cccc-4ddd-8eee-ffffffffffff", species: "charizard", level: 100,
    rarity: "mythic_shiny", capturedAt: 5000, traits: Array(13).fill("temporal"), event: "ancestral" };
  const r = { ok: true, server_version: 8, saved_at: 5000, reward_kind: "charizard_ancestral", collection_entry: pet,
    items: {}, rewards: {}, uses_remaining: 0 };
  assert.equal(voucher.isKnowledgeRewardVoucher(code), true);
  assert.equal(voucher.validKnowledgeVoucherReceipt(r, 7), true);
  assert.equal(voucher.validKnowledgeVoucherReceipt({ ...r, collection_entry: { ...pet, species: "lucario" } }, 7), false);
  assert.equal(voucher.validKnowledgeVoucherReceipt({ ...r, rewards: { cr_red: 1 }, items: { cr_red: 1 } }, 7), false);
  const patched = voucher.patchKnowledgeVoucherSnapshot(
    { idle: { items: { cr_red: 15 }, collection: [], caughtSpecies: [], seenSpecies: [], redeemedCodes: {} } },
    { idle: { items: { cr_red: 10 }, redeemedCodes: {} } }, r, code,
  );
  assert.equal(patched.idle.items.cr_red, 15);
  assert.equal(patched.idle.collection.length, 1);
  assert.equal(patched.idle.collection[0].species, "charizard");
  assert.equal(patched.idle.collection[0].event, "ancestral");
  assert.equal(patched.idle.collection[0].level, 100);
  assert.deepEqual(patched.idle.caughtSpecies, ["charizard"]);
  assert.equal(patched.idle.redeemedCodes[code], true);
});
test("NATALLAND12 entrega 12 Tickets de Land Superior na mochila", () => {
  const code = "NATALLAND12";
  const rewards = { ticket_land_superior: 12 };
  const r = { ok: true, server_version: 8, saved_at: 5000, reward_kind: "land_tickets_12",
    items: { ticket_land_superior: 15 }, rewards, uses_remaining: 0 };
  assert.equal(voucher.isKnowledgeRewardVoucher(code), true);
  assert.equal(voucher.validKnowledgeVoucherReceipt(r, 7), true);
  assert.equal(voucher.validKnowledgeVoucherReceipt({ ...r, rewards: { ticket_land_superior: 6 } }, 7), false);
  assert.equal(voucher.validKnowledgeVoucherReceipt({ ...r, rewards: { cr_red: 1 }, items: { cr_red: 1 } }, 7), false);
  const patched = voucher.patchKnowledgeVoucherSnapshot(
    { idle: { items: { ticket_land_superior: 3 }, redeemedCodes: {} } },
    { idle: { items: { ticket_land_superior: 1 }, redeemedCodes: {} } }, r, code,
  );
  assert.equal(patched.idle.items.ticket_land_superior, 17);
  assert.equal(patched.idle.redeemedCodes[code], true);
});
test("NATALANC4 entrega 4 Tickets Ancestrais na mochila", () => {
  const code = "NATALANC4";
  const rewards = { ticket_ancestral: 4 };
  const r = { ok: true, server_version: 8, saved_at: 5000, reward_kind: "ancestral_tickets_4",
    items: { ticket_ancestral: 6 }, rewards, uses_remaining: 0 };
  assert.equal(voucher.isKnowledgeRewardVoucher(code), true);
  assert.equal(voucher.validKnowledgeVoucherReceipt(r, 7), true);
  assert.equal(voucher.validKnowledgeVoucherReceipt({ ...r, rewards: { ticket_ancestral: 2 } }, 7), false);
  assert.equal(voucher.validKnowledgeVoucherReceipt({ ...r, rewards: { cr_red: 1 }, items: { cr_red: 1 } }, 7), false);
  const patched = voucher.patchKnowledgeVoucherSnapshot(
    { idle: { items: { ticket_ancestral: 2 }, redeemedCodes: {} } },
    { idle: { items: { ticket_ancestral: 1 }, redeemedCodes: {} } }, r, code,
  );
  assert.equal(patched.idle.items.ticket_ancestral, 7);
  assert.equal(patched.idle.redeemedCodes[code], true);
});
test("um único voucher existente entrega exatamente o pacote pedido, sem código legível no bundle", () => {
  assert.deepEqual(voucher.KNOWLEDGE_VOUCHER_REWARDS, rewards);
  assert.equal(voucher.isKnowledgeRewardVoucher(code), true);
  assert.equal(voucher.isKnowledgeRewardVoucher("YHYWH12345"), false);
  assert.equal(voucher.isKnowledgeRewardVoucher("YHYWH1234567"), false);
  for (const source of [module, migration, read("src/routes/idle.tsx")]) {
    assert.ok(!source.includes(code), "o código completo só deve existir como hash");
  }
  assert.ok(migration.includes(createHash("sha256").update(code).digest("hex")));
  assert.doesNotMatch(migration, /create table/i);
  assert.match(migration, /update private\.global_reward_vouchers/);
  assert.match(migration, /where code_hash = v_hash and claimed_at is null/);
  assert.match(migration, /private\.land_write_permits/);
  assert.match(migration, /global_voucher_reward_not_saved/);
  assert.match(migration, /from public, anon/);
  for (const [id, qty] of Object.entries(rewards)) {
    assert.match(migration, new RegExp(`'${id}', ${qty}\\b`));
  }
});

test("recibo parcial, item inesperado, quantidade adulterada ou versão errada não confirma resgate", () => {
  assert.equal(voucher.validKnowledgeVoucherReceipt(receipt(), 7), true);
  const missing = receipt();
  delete missing.items.fibra;
  const wrongQty = receipt();
  wrongQty.rewards.knowledge_fruit = 20;
  const extra = receipt();
  extra.items.gold = 100000;
  const low = receipt();
  low.items.masterball = 1;
  for (const r of [
    null, {}, missing, wrongQty, extra, low,
    { ...receipt(), server_version: 7 },
    { ...receipt(), uses_remaining: 1 },
    { ...receipt(), reward_kind: "ancestral_tickets" },
    { ...receipt(), saved_at: NaN },
  ]) assert.equal(voucher.validKnowledgeVoucherReceipt(r, 7), false);
});

test("o merge preserva Pokémon, XP, Lands, materiais coletados e itens consumidos durante a RPC", () => {
  const base = {
    savedAt: 1000,
    idle: {
      trainerLevel: 30, trainerXp: 200, currentMap: "rota1",
      bank: { gold: 5000 }, lands: [{ id: "land-1" }],
      items: { ...Object.fromEntries(Object.keys(rewards).map(id => [id, 3])), potion: 50 },
      collection: [{ uid: "collection", xp: 100 }],
      redeemedCodes: { OLD: true },
    },
    team: [{ uid: "leader", xp: 100 }], restingBench: [{ uid: "bench", xp: 200 }],
  };
  const current = structuredClone(base);
  current.savedAt = 6000;
  current.idle.trainerXp += 70;
  current.idle.bank.gold += 30;
  current.idle.items.fibra += 1;
  current.idle.items.esfera_safira += 2;
  current.idle.items.ultraball -= 2;
  current.idle.items.knowledge_fruit -= 1;
  current.team[0].xp += 100;
  const original = structuredClone(current);
  const result = voucher.patchKnowledgeVoucherSnapshot(current, base, receipt(), code);
  assert.equal(result.idle.items.fibra, 34);
  assert.equal(result.idle.items.esfera_safira, 405);
  assert.equal(result.idle.items.ultraball, 100);
  assert.equal(result.idle.items.knowledge_fruit, 12);
  assert.equal(result.idle.items.ticket_ancestral, 7);
  assert.equal(result.idle.items.masterball, 5);
  assert.equal(result.idle.items.potion, 50);
  assert.equal(result.idle.redeemedCodes[code], true);
  assert.equal(result.idle.redeemedCodes.OLD, true);
  assert.equal(result.savedAt, 6000);
  assert.deepEqual(result.team, original.team);
  assert.deepEqual(result.restingBench, original.restingBench);
  assert.deepEqual(result.idle.lands, original.idle.lands);
  assert.equal(result.idle.trainerXp, 270);
  assert.deepEqual(result.idle.bank, original.idle.bank);
  assert.deepEqual(current, original, "não altera o objeto original");
  const route = read("src/routes/idle.tsx");
  assert.match(route, /isKnowledgeRewardVoucher\(raw\)/);
  assert.match(route, /value: data\.server_version/);
  assert.match(route, /patchKnowledgeVoucherSnapshot/);
});

test("todas as zonas GBA têm Bulbasaur a 1%, sprites e níveis válidos, somando 100%", () => {
  const zones = read("src/game/grassZones.ts");
  const maps = read("src/game/grassZoneMaps.ts");
  const linked = [...maps.matchAll(/^\s+\w+: (\d+),/gm)].map(m => Number(m[1]));
  assert.ok(linked.length >= 18);
  const ranges = [
    [1, 8], [8, 18], [18, 28], [28, 38], [38, 48], [48, 60], [60, 75], [75, 90],
    [4, 12], [100, 130], [130, 154], [155, 175], [175, 195], [195, 212],
    [212, 226], [226, 240], [240, 252], [252, 262], [262, 272], [272, 280],
  ];
  for (let zone = 1; zone <= 20; zone++) {
    const block = zones.match(new RegExp(`\\n  ${zone}: \\[([\\s\\S]*?)\\n  \\],`));
    assert.ok(block, `zona ${zone}`);
    const entries = [...block[1].matchAll(/species: "([^"]+)", min: (\d+), max: (\d+), pct: ([\d.]+)/g)]
      .map(m => ({ species: m[1], min: +m[2], max: +m[3], pct: +m[4] }));
    const bulb = entries.filter(e => e.species === "bulbasaur");
    assert.equal(bulb.length, 1, `zona ${zone}: apenas um Bulbasaur na tabela`);
    assert.equal(bulb[0].pct, 1);
    assert.ok(Math.abs(entries.reduce((sum, e) => sum + e.pct, 0) - 100) < 1e-8);
    const [min, max] = ranges[zone - 1];
    assert.ok(entries.every(e => e.min >= min && e.max <= max && e.min <= e.max), `zona ${zone}: níveis ${min}–${max}`);
  }
  for (const name of ["bulbasaur", "bulbasaur_shiny"]) {
    assert.ok(existsSync(new URL(`../src/ambiente/map/zonas/${name}.png`, import.meta.url)));
  }
  assert.match(zones, /return zone \? GRASS_ZONES\[zone\] \?\? null : null/);
});

test("Fibra mantém 3,5% por Bulbasaur/Ivysaur, inclui shiny e só cai no chão", async () => {
  const drops = read("src/game/drops.ts");
  const runnable = drops
    .replace(/^import type .*;\r?\n/gm, "")
    .replace(/^import \{ elementsOf, type Element \}.*;\r?\n/m, 'const elementsOf = () => [];\n')
    .replace(/^import (\w+) from "[^"]+";\r?\n/gm, 'const $1 = "test-asset";\n');
  const js = ts.transpileModule(runnable, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
  }).outputText;
  const model = await import(`data:text/javascript;base64,${Buffer.from(js).toString("base64")}`);
  const rule = model.DROP_RULES.find(r => r.id === "fibra-bulba");
  assert.equal(rule.mat, "fibra");
  assert.equal(rule.qty, 1);
  assert.equal(rule.chance, 0.10);
  assert.ok(Math.abs(rule.chance * 0.35 - 0.035) < 1e-10);
  const originalRandom = Math.random;
  try {
    for (const sp of ["bulbasaur", "bulbasaur_shiny", "ivysaur", "ivysaur_shiny"]) {
      Math.random = () => 0.0349;
      assert.equal(model.rollDropsFor(sp, "rota1").filter(r => r.mat === "fibra").length, 1);
      Math.random = () => 0.0351;
      assert.equal(model.rollDropsFor(sp, "rota1").filter(r => r.mat === "fibra").length, 0);
    }
  } finally { Math.random = originalRandom; }
  assert.match(read("src/routes/idle.tsx"), /rollDropsFor\(/);
  assert.match(drops, /Tudo cai no CHÃO/);
});
