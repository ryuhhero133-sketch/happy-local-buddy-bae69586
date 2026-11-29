import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const banner = read("src/components/ChristmasEventBanner.tsx");
const idle = read("src/routes/idle.tsx");

test("banner de Natal usa a arte nova, aparece após entrar e fecha no canto direito", () => {
  assert.match(banner, /Login e reload\/w\.jpg/);
  assert.match(banner, /sessionStorage/);
  assert.match(banner, /FECHAR/);
  assert.match(banner, /position:\s*"absolute"/);
  assert.match(banner, /aria-label="Fechar banner de Natal"/);
  assert.match(idle, /<ChristmasEventBanner/);
  assert.match(idle, /enabled=\{[^}]*starterChosen/);
});
