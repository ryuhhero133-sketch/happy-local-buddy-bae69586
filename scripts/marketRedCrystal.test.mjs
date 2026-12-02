import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const read = file => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const model = await import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(read("src/components/marketplace/marketplaceModel.ts"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
}).outputText).toString("base64")}`);
const sql = read("supabase/migrations/20261202112635_market_red_crystal_currency.sql");

test("mercado lista ouro, cristal azul e Cristal Vermelho; Safira foi removida", () => {
  assert.deepEqual(Object.keys(model.MARKET_CURRENCIES), ["gold", "crystal", "redcrystal"]);
  assert.equal(model.MARKET_CURRENCIES.redcrystal.label, "Cristais Vermelhos");
  assert.equal(model.MARKET_CURRENCIES.safira, undefined);
  const panel = read("src/components/marketplace/MarketplacePanel.tsx");
  assert.match(panel, /props\.items\.cr_red/);
  assert.match(panel, /cristal-red\.png/);
  assert.match(panel, /market-currency-icon/);
  assert.doesNotMatch(panel, /safira_verde/);
});

test("migração aceita só redcrystal e devolve a custódia antiga em Safira", () => {
  assert.match(sql, /p_currency not in \('gold','crystal','redcrystal'\)/);
  assert.match(sql, /v_listing\.currency not in \('gold', 'crystal', 'redcrystal'\)/);
  assert.match(sql, /currency = 'safira' and sold_at is null/);
  assert.match(sql, /delete from public\.market_listings/);
  assert.match(sql, /v_items := jsonb_set\(v_items, array\[l\.item_id\]/);
  assert.doesNotMatch(sql, /where currency = 'safira' and sold_at is null\s*\)/);
});

test("mercado no jogo usa cr_red e não movimenta safira_verde", () => {
  const idle = read("src/routes/idle.tsx");
  const start = idle.indexOf("type MarketServerMutation");
  const end = idle.indexOf("const sellItem = (id", start);
  assert.ok(start > 0 && end > start);
  const block = idle.slice(start, end);
  assert.match(block, /cr_red/);
  assert.doesNotMatch(block, /safira_verde/);
  assert.ok((block.match(/"safira"/g) ?? []).length <= 1, "only the legacy offline migration may mention safira");
  assert.match(block, /\(row\.currency as string \| undefined\) === "safira" \? "redcrystal"/);
  assert.match(block, /redcrystal/);
});
