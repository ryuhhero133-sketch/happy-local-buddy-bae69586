import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);
const read = (file) => readFileSync(new URL(file, root), "utf8");
const access = read("src/game/mapAccess.ts");
const world = read("src/components/WorldMapV2.tsx");
const idle = read("src/routes/idle.tsx");
const maps = read("src/game/nissanKlowMaps.ts");
const css = read("src/components/worldmap-v2.css");
const hunt = read("src/game/grassHunt.ts");

test("mapas Nissan Klow ficam visíveis para todos", () => {
  assert.match(access, /canSeeNissanKlowMaps[^=]*=\s*\([^)]*\)\s*=>\s*true/);
  assert.ok(world.includes("Teleporte · 5.000 ouro"));
  assert.ok(world.includes("5.000 ouro"));
});

test("só os mapas com mato GBA aparecem no Mapa Mundial", () => {
  const block = maps.slice(maps.indexOf("NISSAN_KLOW_VISIBLE_MAP_IDS"));
  for (const id of ["nissan_klow_c", "nissan_klow_d", "nissan_klow_florest_r3", "nissan_klow_geluh_pass", "nissan_klow_i", "nissan_klow_j", "nissan_klow_l", "nissan_klow_p", "nissan_klow_pantano_1", "nissan_klow_pantano_3"]) {
    assert.ok(block.includes(`"${id}"`), `${id} visível`);
  }
  for (const id of ["nissan_klow_h", "nissan_klow_f", "nissan_klow_0", "nissan_klow_q", "nissan_klow_55", "nissan_klow_m"]) {
    assert.ok(!block.includes(`"${id}"`), `${id} fora da grade`);
  }
  assert.ok(world.includes("NISSAN_KLOW_VISIBLE_MAPS.map"));
});

test("Rotas Continental usa numerais romanos e botões neon", () => {
  assert.ok(maps.includes("displayName"));
  assert.ok(maps.includes("ROMAN_NUMERALS"));
  assert.ok(world.includes("map.displayName ?? map.name"));
  assert.ok(world.includes("is-neon"));
  assert.ok(world.includes("Rotas Continental"));
  assert.ok(!world.includes("Nissan Klow"));
  assert.ok(!maps.includes("Nissan Klow"));
  assert.ok(idle.includes("ROTAS CONTINENTAL"));
  assert.ok(!idle.includes("TELEPORTE NISSAN KLOW"));
  assert.ok(css.includes("wm2-neon-breathe"));
  assert.ok(css.includes(".wm2-private__map strong"));
  assert.ok(world.includes("wm2-private__level"));
  assert.ok(world.includes("map.levelMin"));
  assert.ok(world.includes("map.levelMax"));
  assert.ok(maps.includes("LEVEL_RANGE_BY_ID"));
  assert.ok(idle.includes("Pokémon Nv."));
});

test("teleporte pelo mapa mundial chega dentro do mato do destino", () => {
  assert.ok(hunt.includes("export function bestGrassArrival"));
  assert.ok(idle.includes("bestGrassArrival(mapEditorObjectsRef.current[mapId] ?? [])"));
  assert.ok(idle.includes("houseArrivalRef.current = { map: mapId as IdleMapId"));
  assert.ok(idle.includes("grassArrival"));
});

test("viagem pelo mapa mundial cobra 5.000 de ouro nos mapas Nissan Klow", () => {
  assert.ok(idle.includes("const NISSAN_KLOW_TRAVEL_GOLD = 5_000"));
  assert.ok(idle.includes("const travelToWorldMap = (mapId: string, goldCost = 0)"));
  assert.ok(idle.includes("setWorldTravelConfirm({"));
  assert.ok(idle.includes("levelMin: mapInfo?.levelMin"));
  assert.ok(idle.includes("levelMax: mapInfo?.levelMax"));
  assert.ok(idle.includes("gold: Math.max(0, next.bank.gold - goldCost)"));
  assert.ok(idle.includes("VIAJAR · {trip.gold.toLocaleString(\"pt-BR\")} OURO"));
});
