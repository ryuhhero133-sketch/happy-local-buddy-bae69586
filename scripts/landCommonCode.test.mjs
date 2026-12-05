import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const idle = read("src/routes/idle.tsx");
const migration = read("supabase/migrations/20261205170000_land_common_code_reward.sql");

test("código único de Land Comum entrega 200 Cristais Vermelhos", () => {
  assert.match(migration, /add column if not exists crystals integer not null default 200/i);
  assert.match(migration, /create or replace function public\.redeem_land_common_code/i);
  assert.match(migration, /v_code !~ '\^LANDCOMUM\[A-Z2-9\]\{20\}\$'/);
  assert.match(migration, /'item_id','cr_red'/);
  assert.match(migration, /v_new_qty := v_qty\+v_reward\.crystals/);
  assert.match(migration, /used_count=used_count\+1/);
});

test("cliente resgata o código pelo RPC e soma os cristais vermelhos", () => {
  assert.match(idle, /\^LANDCOMUM\[A-Z2-9\]\{20\}\$/);
  assert.match(idle, /rpc\("redeem_land_common_code"/);
  assert.match(idle, /cr_red: Math\.max\(0, Math\.min\(999_999, server \+ current - previous\)\)/);
  assert.match(idle, /Cristais Vermelhos entregues/);
});
