import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const idle = read("src/routes/idle.tsx");
const status = read("src/components/StatusOverlay.tsx");
const menu = read("src/components/hud/MainMenu.tsx");

test("o menu oferece Status e não tem mais o atalho de Party", () => {
  assert.match(menu, /label: "Status", icon: iconStatus/);
  assert.match(menu, /label: "Status".*hud\.onProfile/);
  assert.doesNotMatch(menu, /label: "Party"/);
  assert.match(menu, /import iconStatus from "@\/ambiente\/aba\/men ic\/Perfil\.webp"/);
});

test("a aba de livros mostra ataque, defesa, EXP, quantidade e ativação", () => {
  assert.match(status, /Livros de Ataque/);
  assert.match(status, /Livros de Defesa/);
  assert.match(status, /Livros de EXP/);
  assert.match(status, /ATIVAR TODOS/);
  assert.match(status, /Tenho <b>\{quantity\}<\/b>/);
  assert.match(status, /book_atk_purple/);
  assert.match(status, /book_atk_gold/);
  assert.match(status, /onActivateBook/);
});

test("livro de ataque aplica os 10% no dano total, sem cortar pela metade", () => {
  assert.match(idle, /const atkBookEffective = idle\.buffs\.atk;/);
  assert.doesNotMatch(idle, /idle\.buffs\.atk \* 0\.5/);
  assert.match(idle, /const perBook = id === "book_atk" \? 0\.10/);
  assert.match(idle, /buffs: \{ \.\.\.s\.buffs, atk: s\.buffs\.atk \+ gain \}/);
  assert.match(idle, /buffs: \{ \.\.\.s\.buffs, def: s\.buffs\.def \+ gain \}/);
});
