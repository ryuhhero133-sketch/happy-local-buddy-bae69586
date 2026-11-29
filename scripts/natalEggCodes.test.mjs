import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const migration = read("supabase/migrations/20261129150000_reward_code_natal_eggs.sql");
const idle = read("src/routes/idle.tsx");
const eggComponent = read("src/components/BlackMiticEggPet.tsx");

test("NATALEGG01/02 entregam 1 ticket e 1 black egg por conta", () => {
  assert.match(migration, /redeem_natal_egg_code/);
  assert.match(migration, /v_code not in \('NATALEGG01', 'NATALEGG02'\)/);
  assert.match(migration, /'ticket_ancestral'.*\+ 1/s);
  assert.match(migration, /'black_mitic_egg'.*\+ 1/s);
  assert.match(migration, /v_max_uses constant integer := 1/);
  assert.match(migration, /grant execute on function public\.redeem_natal_egg_code\(text\) to authenticated/);
});

test("cliente prepara ovo normal pronto e não revela a espécie", () => {
  const start = idle.indexOf('raw === "NATALEGG01"');
  const end = idle.indexOf("const codeKey = scopedCodeKey(raw);", start);
  assert.ok(start >= 0 && end > start);
  const branch = idle.slice(start, end);
  assert.match(branch, /rpc\("redeem_natal_egg_code"/);
  assert.match(branch, /seedReadyMythicEggs/);
  assert.match(branch, /Pokémon surpresa/);
  assert.doesNotMatch(branch, /raichu/i);
});

test("ovo de código é normal, já ativado, com 7 traits no hatch", () => {
  assert.match(eggComponent, /export function seedReadyMythicEggs/);
  assert.match(eggComponent, /ne\.forcePlus = false/);
  assert.match(eggComponent, /ne\.activatedAt = Date\.now\(\) - HATCH_MS - 1000/);
  assert.match(eggComponent, /rollBlackMiticTraits\(selected, arch, 7\)/);
});
