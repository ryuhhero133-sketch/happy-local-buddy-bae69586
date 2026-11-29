import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const migration = read("supabase/migrations/20261129140000_reward_code_natal2026.sql");
const idle = read("src/routes/idle.tsx");

test("código NATAL2026 entrega 2 tickets, 10 stones de cada e 200 safiras", () => {
  assert.match(migration, /redeem_natal2026_code/);
  assert.match(migration, /v_code constant text := 'NATAL2026'/);
  assert.match(migration, /'ticket_ancestral', 2/);
  for (const stone of ["stone_grass", "stone_fire", "stone_water", "stone_electric", "stone_dark", "stone_dragon"]) {
    assert.match(migration, new RegExp(`'${stone}', 10`));
  }
  assert.match(migration, /'esfera_safira', 200/);
  assert.match(migration, /v_max_uses constant integer := 1/);
  assert.match(migration, /grant execute on function public\.redeem_natal2026_code\(\) to authenticated/);
});

test("cliente reconhece NATAL2026 e adota o checkpoint do servidor", () => {
  assert.match(idle, /raw === "NATAL2026"/);
  assert.match(idle, /rpc\("redeem_natal2026_code"\)/);
  assert.match(idle, /before-christmas-reward/);
  assert.match(idle, /2 Tickets Ancestrais, 10 Stones de cada elemento e 200 Esferas de Safira/);
});
