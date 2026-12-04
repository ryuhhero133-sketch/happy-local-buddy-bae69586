import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = file => readFileSync(new URL(file, import.meta.url), "utf8");
const idle = read("../src/routes/idle.tsx");
const hud = read("../src/components/hud/GameHud.tsx");
const migration = read("../supabase/migrations/20261125225747_land_certificate_code.sql");
const lands = read("../src/game/lands.ts");
const shop = read("../src/components/PokemarktNpcShop.tsx");
const panel = read("../src/components/land-production/LandProductionPanel.tsx");
const landCss = read("../src/components/land-production/land-production.css");

test("HUD expõe Minha Land e a colocação é debitada pelo servidor", () => {
  assert.ok(hud.includes('data-hud-id="land"'));
  assert.ok(hud.includes("Minha Land"));
  assert.ok(hud.includes('useHudCollapsed(hud.layoutAccountId, "land"'));
  assert.ok(idle.includes('idle.currentMap === "land_revo"'));
  assert.ok(idle.includes('setLandPanel({ mode: "build" })'));
  assert.ok(idle.includes('runLandAction("", "create"'));
  assert.ok(idle.includes('first ? { mode: "manage", id: first.id } : { mode: "build" }'));
  assert.ok(!idle.includes("certificado: s.items.certificado - 1"));
  assert.ok(lands.includes("LAND_MAX = 3"));
  assert.ok(lands.includes("LAND_MIN_SPACING = 250"));
});

test("compra de Land 3.0 não exige certificado e oferece as duas categorias", () => {
  assert.ok(!idle.includes("Certificado (Pokémarkt, 10k cristais)"));
  assert.ok(idle.includes('runLandAction("", "create", { x, y, category: landBuyCategory })'));
  assert.ok(idle.includes('setLandBuyCategory(c.id)'));
  assert.ok(idle.includes('"Land Comum"') && idle.includes('"Land Superior"'));
  assert.ok(idle.includes("price: 200"));
  assert.ok(idle.includes("price: 10000"));
  assert.ok(idle.includes("Modo demonstração"));
  assert.ok(hud.includes("redCrystals") && !hud.includes("certificateCount"));
  assert.ok(!shop.includes('id: "certificado"'), "Pokémarkt não vende mais certificado de Land");
});

test("Central oferece alimentar todos os Pokémon bloqueados para a Land", () => {
  assert.ok(panel.includes("onFeedAll"));
  assert.ok(panel.includes("landPetNeedsCare"));
  assert.ok(panel.includes("Alimentar todos"));
  assert.ok(panel.includes("Sem Morango/Limão"));
  assert.ok(panel.includes('run("feed"'));
  assert.ok(panel.includes("lp-feed-worker"));
  assert.ok(panel.includes("w.pet.fome"));
  assert.ok(idle.includes("feedAllLandPets"));
  assert.ok(idle.includes("onFeedAll={feedAllLandPets}"));
  assert.ok(idle.includes("Morango ou Limão na mochila"));
  assert.ok(landCss.includes(".lp-care-callout"));
});

test("código de certificado entrega 3 e tem um uso global", () => {
  assert.ok(idle.includes("/^LANDCERT[A-Z2-9]{20}$/"));
  assert.ok(idle.includes('rpc("redeem_land_certificate_code"'));
  assert.ok(migration.includes("max_uses integer not null default 1"));
  assert.ok(migration.includes("v_qty := v_qty + 3"));
  assert.ok(migration.includes("'certificado'"));
  assert.ok(migration.includes("'86cac20e5def551d4d81d8e52ca85f8c141968dba6da8d163e77f644f36fa94b'"));
  assert.ok(!idle.includes("LANDCERTR3CYVS7RTX3QSTQ8FSBG"));
  assert.ok(!migration.includes("LANDCERTR3CYVS7RTX3QSTQ8FSBG"));
});
