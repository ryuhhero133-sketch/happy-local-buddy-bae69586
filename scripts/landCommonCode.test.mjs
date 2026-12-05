import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const idle = read("src/routes/idle.tsx");
const migration = read("supabase/migrations/20261205160000_land_common_ticket.sql");

test("ticket único cria Land Comum mesmo com a conta no limite", () => {
  assert.match(migration, /if p_action='ticket'/);
  assert.match(migration, /insert into private\.land_properties\(user_id,land_id,property,level,category\)/);
  assert.match(migration, /'status','ready'/);
  assert.match(migration, /LANDCOMUM\[A-Z2-9\]\{20\}/);
});

test("cliente resgata o ticket pela ação oficial da Land", () => {
  assert.match(idle, /\^LANDCOMUM\[A-Z2-9\]\{20\}\$/);
  assert.match(idle, /runLandAction\("", "ticket", \{ code: raw \}\)/);
  assert.match(idle, /Land Comum nível 1 criada/);
});
