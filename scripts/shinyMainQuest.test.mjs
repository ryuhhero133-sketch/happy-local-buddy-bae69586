import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const read = file => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const url = source => `data:text/javascript;base64,${Buffer.from(ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText).toString("base64")}`;
const model = await import(url(read("src/game/shinyMainQuest.ts")));
const labels = url(read("src/game/mapLabels.ts"));
const mapsUrl = url(read("src/game/grassZoneMaps.ts").replace('"@/game/mapLabels"', JSON.stringify(labels)));
const maps = await import(mapsUrl);
const zones = await import(url(read("src/game/grassZones.ts").split("// Sheets 4x4")[0]
  .replaceAll('"@/game/grassZoneMaps"', JSON.stringify(mapsUrl))));
const { SHINY_MAIN_QUESTS: quests, SHINY_CHEST_ODDS, shinyQuestCandidate, patchShinyQuestSnapshot, validShinyQuestState } = model;
const sql = read("supabase/migrations/20261202002449_shiny_main_quest_capture_chests.sql");
const sealSql = read("supabase/migrations/20261202112629_shiny_main_quest_map_seals.sql");
const seals = await import(url(read("src/game/mainQuestSeals.ts")));
const idle = read("src/routes/idle.tsx");
const pet = { uid: "10000000-0000-4000-8000-000000000001", species: "pikachu_shiny", capturedAt: Date.now() - 10, captureMap: "rota1", captureSource: "gba_grass" };
const state = { stage: 0, startedAt: pet.capturedAt - 200, stepStartedAt: pet.capturedAt - 100, completed: {} };
const result = extras => ({ ok: true, server_version: 2, saved_at: Date.now(), items: { cr_red: 125 }, state: { ...state, stage: 1,
  completed: { shiny_01: { captureUid: pet.uid, bonus: 25, opened: false } } }, ...extras });

test("20 alvos shiny reais, mapas vinculados, sprites GBA e catálogo SQL idênticos", () => {
  assert.equal(quests.length, 20);
  assert.equal(new Set(quests.map(q => q.species)).size, 20);
  const sqlRows = [...sql.matchAll(/\('(shiny_\d+)',(\d+),'([^']+)','([^']+)','(green|epic)'\)/g)]
    .map(([, id, ordinal, species, map, chestKind]) => ({ id, ordinal: Number(ordinal), species, map, chestKind }));
  assert.equal(sqlRows.length, 20);
  for (const [index, quest] of quests.entries()) {
    const zone = maps.GRASS_ZONE_BY_MAP[quest.map];
    assert.ok(zone, quest.map);
    const base = quest.species.replace(/_shiny$/, "");
    const ordinary = zones.GRASS_ZONES[zone].some(entry => entry.species === base);
    const special = Object.values(zones.GRASS_RARE_SPAWNS[quest.map] ?? {}).flat().some(entry => entry.species === quest.species);
    assert.ok(ordinary || special, quest.species);
    assert.ok(new RegExp(`\\b${quest.species}:\\s*\\{`).test(read("src/game/systems.tsx")), `stats missing for ${quest.species}`);
    const path = new URL(`../src/ambiente/map/zonas/${quest.species}.png`, import.meta.url);
    assert.ok(existsSync(path), quest.species);
    const image = readFileSync(path);
    assert.equal(image.readUInt32BE(16) % 4, 0);
    assert.equal(image.readUInt32BE(20) % 4, 0);
    assert.ok(read("src/components/main-quest/shinyMainQuestSprites.ts").includes(`/${quest.species}.png"`));
    assert.deepEqual(sqlRows[index], { id: quest.id, ordinal: index, species: quest.species, map: quest.map, chestKind: quest.chestKind });
    assert.equal(quest.chapter, Math.floor(index / 4));
    assert.equal(quest.chestKind, index % 4 === 3 ? "epic" : "green");
  }
  assert.equal(quests.some(q => q.species === "dragonite_primitive"), false);
});

test("cada mapa tem um selo próprio, com item existente e 2% de drop", () => {
  assert.equal(seals.MAIN_QUEST_SEAL_DROP_CHANCE, 0.02);
  const expected = {
    rota1: "cr_green", bobo_rota2: "cr_yellow", bobo_uuid: "cog_brown",
    bobo_transicao: "cr_purple", bobo_g11ds: "cog_orange", bobo_rota_gelo: "cr_blue",
    bobo_transicao_gelo: "cr_prisma", bobo_mmmm: "cog_red",
  };
  assert.deepEqual(Object.fromEntries(Object.entries(seals.MAIN_QUEST_SEALS).map(([map, def]) => [map, def.itemId])), expected);
  assert.equal(new Set(Object.values(expected)).size, 8);
  for (const [map, def] of Object.entries(seals.MAIN_QUEST_SEALS)) {
    assert.equal(def.map, map);
    assert.ok(def.sealLabel.length > 3);
  }
  assert.equal(seals.canDropMainQuestSeal("rota1", 0, false), true);
  assert.equal(seals.canDropMainQuestSeal("rota1", 1, false), false);
  assert.equal(seals.canDropMainQuestSeal("rota1", 0, true), false);
  assert.equal(seals.canDropMainQuestSeal("arena", 0, false), false);
  assert.match(sealSql, /seal_required/);
  assert.match(sealSql, /mainQuestSeals/);
  assert.match(sealSql, /seals jsonb not null default '\{\}'/);
  assert.match(sealSql, /v_run\.seals/);
  assert.match(sealSql, /seal_used/);
  assert.match(idle, /canDropMainQuestSeal/);
  assert.match(idle, /MAIN_QUEST_SEAL_DROP_CHANCE/);
  assert.match(idle, /mainQuestSeals/);
});

test("mapas públicos corrigem a confusão entre zonas 01–08 e MP1–MP8", () => {
  for (const [zone, expected] of [["1", "MP38"], ["3", "MP43"], ["4", "MP39"], ["5", "MP50"], ["6", "MP40"], ["7", "MP45"], ["8", "MP49"], ["9", "MP41"]]) {
    assert.equal(maps.captureQuestLocation(zone), expected);
  }
  assert.match(maps.captureQuestLocation("2"), /sem mapa GBA vinculado/);
  assert.deepEqual(maps.gbaCaptureProvenance("rota1", 0), { captureMap: "rota1", captureSource: "gba_grass" });
  assert.deepEqual(maps.gbaCaptureProvenance("rota1"), {});
  assert.deepEqual(maps.gbaCaptureProvenance("arena", 1), {});
});

test("dificuldade mítica só nos shinies GBA e nunca facilita chances especiais menores", () => {
  const chance = maps.gbaShinyCaptureChance;
  for (const map of Object.keys(maps.GRASS_ZONE_BY_MAP)) {
    assert.equal(chance(.85, map, "pikachu_shiny", "common"), .02);
    assert.equal(chance(.003, map, "dragonair_shiny", "mythic"), .003);
    assert.equal(chance(0, map, "pikachu_shiny", "common"), 0);
    assert.equal(chance(.85, map, "pikachu", "common"), .85);
    assert.equal(chance(.85, map, "dragonite_primitive", "mythic"), .85);
  }
  assert.equal(chance(.85, "arena", "pikachu_shiny", "mythic"), .85);
  assert.equal(chance(.85, undefined, "pikachu_shiny", "common"), .85);
  assert.ok(Math.abs(chance(.85, "rota1", "pikachu_shiny", "common") * .7 * .5 - .007) < 1e-12);
  assert.match(idle, /usedBall\.id === "masterball" && !target\.menace[\s\S]{0,250}captured = true/);
  assert.match(idle, /usedBall\.id === "masterball" && !target\.menace[\s\S]{0,150}chance = 1/);
  assert.match(idle, /gbaShinyCaptureChance\(chance, s\.currentMap, target\.sp, target\.rarity\)/);
  assert.match(idle, /gbaShinyCaptureChance\(chance, curMap, target\.sp, target\.rarity\)/);
  assert.equal((idle.match(/gbaCaptureProvenance\((s\.currentMap|curMap), target\.grassPatchId\)/g) ?? []).length, 2);
});

test("baús: total 100%, Master Ball 3%, iniciais/Eevee e bônus por missão", () => {
  for (const odds of Object.values(SHINY_CHEST_ODDS)) {
    assert.equal(Object.values(odds).reduce((a, b) => a + b, 0), 100);
    assert.equal(odds.masterball, 3);
    assert.ok(Object.entries(odds).filter(([key]) => key !== "masterball").every(([, value]) => value > 3));
  }
  assert.deepEqual(model.SHINY_MAIN_QUEST_BONUS, { vip: 200, standard: 25 });
});

test("apenas uma captura fresca, da espécie e mato da etapa ativa conta", () => {
  assert.equal(shinyQuestCandidate(state, [pet]), pet);
  for (const changed of [
    { species: "pikachu" }, { captureMap: "arena" }, { captureSource: "reward" },
    { event: "egg" }, { purchasedAt: 1 }, { capturedAt: 0 }, { capturedAt: Date.now() + 999999 },
    { uid: "bought-1" }, { uid: "not-a-uuid" }, { species: "bulbasaur_shiny" },
  ]) assert.equal(shinyQuestCandidate(state, [{ ...pet, ...changed }]), undefined, JSON.stringify(changed));
  assert.equal(shinyQuestCandidate(null, [pet]), undefined);
  assert.equal(shinyQuestCandidate({ ...state, stage: 20 }, [pet]), undefined);
  assert.equal(shinyQuestCandidate({ ...state, completed: { used: { captureUid: pet.uid } } }, [pet]), undefined);
});

test("patch usa saldo do servidor + delta concorrente e preserva saga/20 capturas", () => {
  const base = { idle: { items: { cr_red: 100, ultraball: 4 }, mainQuestSeals: { rota1: 1 }, saga: { stage: 7 }, captureQuests: { completed: ["bulbasaur"] }, collection: [] }, team: [], savedAt: 1 };
  const current = structuredClone(base);
  current.idle.items.cr_red += 10;
  current.idle.items.ultraball -= 1;
  const patched = patchShinyQuestSnapshot(current, base, result());
  assert.equal(patched.idle.items.cr_red, 135);
  assert.equal(patched.idle.items.ultraball, 3);
  assert.deepEqual(patched.idle.saga, { stage: 7 });
  assert.deepEqual(patched.idle.captureQuests, base.idle.captureQuests);
  assert.equal(base.idle.items.cr_red, 100);
  assert.equal(current.idle.items.cr_red, 110);
  assert.throws(() => patchShinyQuestSnapshot(current, base, result({ items: { gold: 999 } })));
  assert.throws(() => patchShinyQuestSnapshot(current, base, result({ items: { cr_red: NaN } })));
  assert.throws(() => patchShinyQuestSnapshot(current, base, result({ saved_at: -1 })));
});

test("patch consome só o selo do mapa e preserva o saldo restante", () => {
  const base = { idle: { items: { cr_red: 100 }, mainQuestSeals: { rota1: 2 }, collection: [] } };
  const patched = patchShinyQuestSnapshot(base, base, result({ seal_used: "rota1", seal_balance: 1 }));
  assert.equal(patched.idle.mainQuestSeals.rota1, 1);
  assert.equal(patched.idle.items.cr_red, 125);
  assert.equal(base.idle.mainQuestSeals.rota1, 2);
  assert.throws(() => patchShinyQuestSnapshot(base, base, result({ seal_used: "rota1", seal_balance: -1 })));
  assert.throws(() => patchShinyQuestSnapshot(base, base, result({ seal_used: "rota1" })));
  assert.equal(validShinyQuestState({ ...state, seals: { rota1: true } }), true);
});

test("Pokémon-premiação idempotente no patch; não permite shiny ou nível extra", () => {
  const base = { idle: { items: {}, collection: [] } };
  const entry = { uid: pet.uid, species: "eevee", level: 1, rarity: "uncommon", traits: [], capturedAt: Date.now(), event: "shiny_main_quest_reward", captureSource: "reward" };
  const response = result({ items: {}, entry });
  const patched = patchShinyQuestSnapshot(base, base, response);
  assert.equal(patched.idle.collection.length, 1);
  assert.deepEqual(patched.idle.seenSpecies, ["eevee"]);
  assert.equal(patchShinyQuestSnapshot(patched, base, response).idle.collection.length, 1);
  assert.equal(patchShinyQuestSnapshot({ ...base, team: [entry] }, base, response).idle.collection.length, 0);
  assert.throws(() => patchShinyQuestSnapshot(base, base, result({ entry: { ...entry, species: "eevee_shiny" } })));
  assert.throws(() => patchShinyQuestSnapshot(base, base, result({ entry: { ...entry, level: 100 } })));
  assert.equal(shinyQuestCandidate(state, [entry]), undefined);
});

test("estados inválidos falham fechado e UI não sorteia nem salva recompensas", () => {
  assert.equal(validShinyQuestState(state), true);
  for (const invalid of [null, {}, { ...state, stage: -1 }, { ...state, stage: 21 }, { ...state, completed: [] }, { ...state, completed: { shiny_01: null } }]) assert.equal(validShinyQuestState(invalid), false);
  const panel = read("src/components/main-quest/ShinyMainQuestPanel.tsx");
  assert.doesNotMatch(panel, /supabase|Math\.random|fetch\(|\.rpc\(|setIdle|localStorage/);
  assert.doesNotMatch(panel, /SAGA_NPCS|Fale com|converse/);
  assert.match(panel, /onComplete\(selected\.id\)/);
  assert.match(panel, /onOpenChest\(selected\.id\)/);
  assert.match(sql, /p_expected_version bigint/);
  assert.doesNotMatch(sql, /p_vip|p_reward|p_species|p_user_id/);
  assert.match(sql, /security definer set search_path = ''/);
  assert.match(sql, /unique\(user_id,capture_uid\)/);
});
