import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const migration = read("supabase/migrations/20261129185615_reward_code_black_mitic_4_tickets.sql");
const idle = read("src/routes/idle.tsx");

test("BLACKMITIC4 entrega 4 tickets na carteira privada, uma vez por conta", () => {
  assert.match(migration, /redeem_black_mitic_4_tickets/);
  assert.match(migration, /v_code constant text := 'BLACKMITIC4'/);
  assert.match(migration, /v_reward constant integer := 4/);
  assert.match(migration, /v_max_uses constant integer := 1/);
  assert.match(migration, /private\.black_mitic_lab_wallets/);
  assert.match(migration, /ticket_black_mitic/);
  assert.match(migration, /black_mitic_limit/);
  assert.match(migration, /inventory_cap/);
  assert.match(migration, /grant execute on function public\.redeem_black_mitic_4_tickets\(\) to authenticated/);
});

test("cliente reconhece o código e mantém a loja sincronizada", () => {
  assert.match(idle, /raw === "BLACKMITIC4"/);
  assert.match(idle, /rpc\("redeem_black_mitic_4_tickets"\)/);
  assert.match(idle, /before-black-mitic-ticket-code/);
  assert.match(idle, /setBlackMiticLabTickets\(result\.tickets\)/);
  assert.match(idle, /setBlackMiticLabPurchased\(result\.purchased\)/);
  assert.match(idle, /4 Tickets Black Mitic entregues/);
});
