import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const idle = readFileSync(new URL("../src/routes/idle.tsx", import.meta.url), "utf8");

test("mapas Nissan Klow dão XP alto (5x) e não sofrem region sync", () => {
  assert.ok(idle.includes("const NISSAN_KLOW_XP_MULT = 5"));
  assert.ok(idle.includes("if (isNissanKlowMap(mapId)) return NISSAN_KLOW_XP_MULT"));
  assert.ok(idle.includes("if (isNissanKlowMap(mapId)) return { synced: false, effLv: leaderLv, xpMult: 1 }"));
  assert.ok(idle.includes("isRiderKill || isNissanKlowMap(idle.currentMap)"));
  assert.ok(idle.includes("maxLevel: 280"));
});
test("treinador recebe bonus proprio nas Rotas Continental sem o corte de nivel", () => {
  assert.ok(idle.includes("const NISSAN_KLOW_TRAINER_XP_MULT = 1.5"));
  assert.ok(idle.includes("const continental = isNissanKlowMap(idle.currentMap)"));
  assert.ok(idle.includes("const lvScale = continental || lvDiff <= 0 ? 1"));
  assert.ok(idle.includes("const capPenalty = continental ? 1"));
  assert.ok(idle.includes("const trainerMapMult = continental ? NISSAN_KLOW_TRAINER_XP_MULT : 1"));
  assert.ok(idle.includes("* finalScale * trainerMapMult * (1 + (expActive ? idle.buffs.expMult : 0)) * 0.3"));
  assert.ok(idle.includes("* finalScale * trainerMapMult * 0.3 * trXpMult"));
});
