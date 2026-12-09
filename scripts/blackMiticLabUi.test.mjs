import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const shop = read("src/components/BlackMiticLabShop.tsx");
const css = read("src/components/BlackMiticLabShop.css");
const icons = read("src/components/ItemPixelIcon.tsx");
const idle = read("src/routes/idle.tsx");
const migration = read("supabase/migrations/20261129155200_black_mitic_thirty_limit.sql");
const priceMigration = read("supabase/migrations/20261208120000_black_mitic_lab_price_20000.sql");

test("loja usa o ovo Black Mitic e o ícone ball-ultra do projeto", () => {
  assert.match(shop, /BLACK_MITIC_TICKET_PRICE/);
  assert.match(priceMigration, /20000/);
  assert.match(priceMigration, /v_red := v_red - 20000/);
  assert.match(shop, /black-mitic-lab-shell/);
  assert.match(shop, /black-mitic-lab\/black-mitic-egg\.webp/);
  assert.match(shop, /black-mitic-lab\/ball-ultra\.webp/);
  assert.match(icons, /ticket_black_mitic: blackMiticBallImage/);
  assert.match(icons, /egg_black_mitic_lab: blackMiticEggImage/);
  assert.match(icons, /black-mitic-lab\/black-mitic-egg\.webp/);
});
test("cards mostram +20% ouro, +20% XP e poder base reais", () => {
  assert.match(shop, /SPECIES_BASE/);
  assert.match(shop, /BLACK_MITIC_LEADER_BONUS_PCT/);
  assert.match(shop, /base\.hp \+ base\.atk/);
  assert.match(shop, /<span>OURO<\/span><b>\+{BLACK_MITIC_LEADER_BONUS_PCT}%<\/b>/);
  assert.match(shop, /<span>XP<\/span><b>\+{BLACK_MITIC_LEADER_BONUS_PCT}%<\/b>/);
  assert.match(shop, /<span>PODER<\/span>/);
  assert.match(shop, /antes de traits e sinergias/);
  assert.match(idle, /mythic_shiny: 0\.20/);
  assert.match(css, /\.black-mitic-lab__stats \{ display: grid; grid-template-columns: repeat\(3/);
});
test("cards não exibem as duas espécies retiradas", () => {
  assert.doesNotMatch(shop, /dragonite_shiny|venusaur/);
});
test("layout compacto, última linha centralizada, foco visível e movimento reduzido", () => {
  assert.match(css, /\.black-mitic-lab-shell \{ container-type: inline-size;/);
  assert.match(css, /@container \(max-width: 540px\)/);
  assert.match(css, /\.black-mitic-lab__grid \{ display: flex; flex-wrap: wrap; justify-content: center;/);
  assert.match(css, /\.black-mitic-lab__card \{\s*flex: 1 1 165px; max-width: 215px;/);
  assert.match(css, /flex: 0 1 calc\(50% - 5px\)/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /prefers-reduced-motion/);
});
test("limite de 30 é vitalício por conta e vem do servidor", () => {
  assert.match(migration, /black_mitic_limit/);
  assert.match(migration, /v_purchased >= 30/);
  assert.match(migration, /'purchased', v_purchased, 'limit', 30/);
  assert.match(shop, /BLACK_MITIC_LAB_LIMIT/);
  assert.match(shop, /props\.purchased/);
  assert.match(shop, /limitReached/);
  assert.match(shop, /black-mitic-lab__status--limit/);
  assert.match(shop, /is-limit/);
  assert.match(css, /\.black-mitic-lab__section-heading > span\.is-limit/);
  assert.match(css, /\.black-mitic-lab__status--limit/);
});
test("imagens otimizadas são WebP com transparência e tamanho razoável", () => {
  for (const name of ["ball-ultra.webp", "black-mitic-egg.webp"]) {
    const image = readFileSync(new URL(`../src/assets/black-mitic-lab/${name}`, import.meta.url));
    assert.equal(image.subarray(0, 4).toString(), "RIFF");
    assert.equal(image.subarray(8, 12).toString(), "WEBP");
    assert.ok(image.length > 2_000 && image.length < 80_000, `${name} has ${image.length} bytes`);
  }
});
