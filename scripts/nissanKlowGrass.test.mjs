import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);
const read = (file) => readFileSync(new URL(file, root), "utf8");
const maps = read("src/game/grassZoneMaps.ts");
const zones = read("src/game/grassZones.ts");
const catalog = read("src/game/nissanKlowMaps.ts");

const privateMaps = [
  ["nissan_klow_florest_r3", 10],
  ["nissan_klow_l", 11],
  ["nissan_klow_pantano_1", 12],
  ["nissan_klow_pantano_3", 13],
  ["nissan_klow_c", 14],
  ["nissan_klow_d", 15],
  ["nissan_klow_p", 16],
  ["nissan_klow_geluh_pass", 17],
  ["nissan_klow_i", 18],
  ["nissan_klow_f", 19],
  ["nissan_klow_j", 20],
];

test("mapas privados com mato GBA estão ligados às zonas 10–20", () => {
  for (const [id, zone] of privateMaps) {
    assert.ok(maps.includes(`${id}: ${zone},`), `${id} -> zona ${zone}`);
  }
});

test("zonas privadas somam 100%, vão até 280 e têm shiny para todos", () => {
  for (let zone = 10; zone <= 20; zone++) {
    const block = zones.match(new RegExp(`\\n  ${zone}: \\[([\\s\\S]*?)\\n  \\],`));
    assert.ok(block, `zona ${zone} existe`);
    const entries = [...block[1].matchAll(/species: "([^"]+)", min: (\d+), max: (\d+), pct: ([\d.]+)/g)]
      .map((m) => ({ species: m[1], min: Number(m[2]), max: Number(m[3]), pct: Number(m[4]) }));
    assert.ok(entries.length >= 8, `zona ${zone} tem pelo menos 8 espécies`);
    const total = entries.reduce((sum, entry) => sum + entry.pct, 0);
    assert.ok(Math.abs(total - 100) < 0.01, `zona ${zone} soma ${total}`);
    assert.ok(entries.every((entry) => entry.min >= 100 && entry.max <= 280), `zona ${zone} níveis 100–280`);
    for (const entry of entries) {
      assert.ok(existsSync(new URL(`src/ambiente/map/zonas/${entry.species}_shiny.png`, root)), `${entry.species}_shiny`);
    }
    if (zone === 20) assert.ok(entries.some((entry) => entry.max === 280), "zona 20 chega ao 280");
  }
});

test("o Mapa Mundial mostra a faixa de nível real de cada zona", () => {
  for (const [id, zone] of privateMaps) {
    if (id === "nissan_klow_f") continue; // fora do Mapa Mundial
    const block = zones.match(new RegExp(`\\n  ${zone}: \\[([\\s\\S]*?)\\n  \\],`));
    assert.ok(block, `zona ${zone} existe`);
    const entries = [...block[1].matchAll(/species: "([^"]+)", min: (\d+), max: (\d+), pct: ([\d.]+)/g)]
      .map((m) => ({ min: Number(m[2]), max: Number(m[3]) }));
    const min = Math.min(...entries.map((entry) => entry.min));
    const max = Math.max(...entries.map((entry) => entry.max));
    assert.ok(catalog.includes(`${id}: [${min}, ${max}]`), `${id} faixa ${min}-${max}`);
  }
});
