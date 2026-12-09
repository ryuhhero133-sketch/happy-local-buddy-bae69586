import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
const source = readFileSync(new URL("../src/game/blackMiticLab.ts", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { BLACK_MITIC_LAB_CATALOG: catalog, BLACK_MITIC_LAB_LIMIT: limit,
  BLACK_MITIC_LEADER_BONUS_PCT: leaderPct,
  BLACK_MITIC_TICKET_PRICE: price, BLACK_MITIC_TICKET_QUANTITY: quantity,
  patchBlackMiticLabSnapshot: patch, blackMiticLabSpeciesLabel: label } =
  await import(`data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`);

test("catálogo tem sete espécies compráveis e o pacote entrega 2 tickets por 20k", () => {
  assert.equal(price, 20000);
  assert.equal(quantity, 2);
  assert.equal(limit, 30);
  assert.equal(leaderPct, 20);
  assert.deepEqual(catalog.map((p) => p.species), [
    "charizard","charizard_shiny","raichu","dragonite",
    "lapras","gengar","blastoise",
  ]);
});
test("espécies retiradas não aparecem, mas ovos antigos continuam identificáveis", () => {
  assert.equal(catalog.some((p) => p.species === "dragonite_shiny" || p.species === "venusaur"), false);
  assert.equal(label("dragonite_shiny"), "Dragonite Shiny");
  assert.equal(label("venusaur"), "Venusaur");
  assert.equal(label("lapras"), "Lapras");
});
const makeSave = () => ({ team: [{ uid: "leader", xp: 100 }], restingBench: [],
  idle: { trainerXp: 50, currentMap: "emerald", items: { cr_red: 6000, ticket_ancestral: 4 },
    bank: { gold: 100 }, collection: [], seenSpecies: [], caughtSpecies: [], totals: { captured: 3 } } });
test("cobrança preserva ganhos online, ancestrais e o restante do save", () => {
  const base = makeSave();
  const current = structuredClone(base);
  current.idle.items.cr_red += 10;
  current.idle.trainerXp += 30;
  const result = patch(current, base, { red_crystals: 3000, tickets: 2, eggs: [], purchased: 2, limit: 30 });
  assert.equal(result.idle.items.cr_red, 3010);
  assert.equal(result.idle.items.ticket_black_mitic, 2);
  assert.equal(result.idle.items.ticket_ancestral, 4);
  assert.equal(result.idle.trainerXp, 80);
  assert.deepEqual(result.team, base.team);
  assert.deepEqual(result.idle.bank, base.idle.bank);
  assert.equal(base.idle.items.cr_red, 6000);
});
test("ativação usa o Pokémon confirmado pelo servidor, sem reroll nem duplicação", () => {
  const base = makeSave();
  const entry = { uid: "egg-id", species: "lapras", level: 100, rarity: "mythic_shiny",
    traits: ["alpha","eterno","dourado","esquivo","sabio","guardiao","colosso"], event: "black_mitic_plus:water:lab" };
  const response = { red_crystals: 3000, tickets: 0, eggs: [], purchased: 9, limit: 30, entry };
  const result = patch(base, base, response);
  assert.deepEqual(result.idle.collection, [entry]);
  assert.equal(result.idle.totals.captured, 4);
  const repeated = patch(result, result, response);
  assert.equal(repeated.idle.collection.length, 1);
  assert.equal(repeated.idle.totals.captured, 4);
  assert.deepEqual(repeated.idle.caughtSpecies, ["lapras"]);
});
