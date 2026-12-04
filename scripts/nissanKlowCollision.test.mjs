import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const root = new URL("../", import.meta.url);
const read = (file) => readFileSync(new URL(file, root), "utf8");
const idle = read("src/routes/idle.tsx");
const collision = read("src/game/collision.ts");

const maps = [
  ["nissan_klow_e", "nissan_klow_e.png", 1024, 1535],
  ["nissan_klow_n", "nissan_klow_n.png", 1086, 1448],
  ["nissan_klow_pantano_1", "nissan_klow_pantano_1.png", 1254, 1254],
  ["nissan_klow_55", "nissan_klow_55.png", 1448, 1086],
  ["nissan_klow_i", "nissan_klow_i.png", 1408, 1117],
  ["nissan_klow_j", "nissan_klow_j.png", 1024, 1536],
];

function pngSize(buffer) {
  assert.equal(buffer.toString("ascii", 1, 4), "PNG", "mask must be PNG");
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

test("máscaras privadas da Nissan Klow estão ligadas e têm o tamanho certo", () => {
  for (const [id, file, width, height] of maps) {
    const buffer = readFileSync(new URL(`src/ambiente/map/colisao/${file}`, root));
    assert.deepEqual(pngSize(buffer), { width, height }, file);
    assert.ok(idle.includes(`ensureCollision("${id}"`), `${id} ensureCollision`);
    assert.ok(idle.includes(`@/ambiente/map/colisao/${file}`), `${id} import`);
    assert.ok(collision.includes(`"${id}"`), `${id} collision set`);
  }
  assert.ok(collision.includes("const black = r < 35 && g < 35 && b < 35"));
  assert.ok(collision.includes("NISSAN_KLOW_MASK_MAPS.has(mapId)"));
  assert.ok(collision.includes("export function usesPinkMaskCollision"));
  assert.ok(idle.includes("usesPinkMaskCollision(idle.currentMap)"), "movement must consult the pink mask");
});
