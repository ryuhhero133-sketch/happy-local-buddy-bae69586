import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);
const read = (file) => readFileSync(new URL(file, root), "utf8");
const access = read("src/game/mapAccess.ts");
const world = read("src/components/WorldMapV2.tsx");
const idle = read("src/routes/idle.tsx");

test("mapas Nissan Klow ficam visíveis para todos", () => {
  assert.match(access, /canSeeNissanKlowMaps[^=]*=\s*\([^)]*\)\s*=>\s*true/);
  assert.ok(world.includes("Teleporte · 5.000 ouro"));
  assert.ok(world.includes("5.000 ouro"));
});

test("viagem pelo mapa mundial cobra 5.000 de ouro nos mapas Nissan Klow", () => {
  assert.ok(idle.includes("const NISSAN_KLOW_TRAVEL_GOLD = 5_000"));
  assert.ok(idle.includes("const travelToWorldMap = (mapId: string, goldCost = 0)"));
  assert.ok(idle.includes("setWorldTravelConfirm({ mapId, name:"));
  assert.ok(idle.includes("gold: Math.max(0, next.bank.gold - goldCost)"));
  assert.ok(idle.includes("VIAJAR · {trip.gold.toLocaleString(\"pt-BR\")} OURO"));
});
