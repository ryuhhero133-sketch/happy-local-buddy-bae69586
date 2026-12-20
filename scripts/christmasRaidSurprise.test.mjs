import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const migration = read("supabase/migrations/20261219030000_surprise_snow_boss_event.sql");
const route = read("src/routes/idle.tsx");
const hook = read("src/components/christmas-raid/useRaidWorld.ts");
const css = read("src/components/christmas-raid/raid.css");

test("surpresa do evento: neve de 30 minutos, Pokemon extra e aura ancestral/black mitic", () => {
  assert.match(migration, /weather text not null default 'clear'/);
  assert.match(migration, /weather_until/);
  assert.match(migration, /new\.weather_until := coalesce\(new\.started, now\(\)\) \+ interval '30 minutes'/);
  assert.match(migration, /'dragonite_primitive'/);
  assert.match(migration, /'variant', surprise_mode, 'surprise', true/);
  assert.match(migration, /surprise_mode := case when random\(\) < 0\.5 then 'ancestral' else 'black_mitic' end/);
  assert.match(migration, /floor\(p_total \* 0\.20\)/);
  assert.match(hook, /variant\?:"ancestral"\|"black_mitic"; surprise\?:boolean/);
  assert.match(hook, /weather\?:string;weather_until\?:string\|null/);
  assert.match(route, /className="xr-snowfall"/);
  assert.match(route, /raidVariant === "ancestral" \? "anc-aura xr-mob-surprise"/);
  assert.match(route, /<AncestralOrbitAura \/>/);
  assert.match(route, /SURPRESA: \{surpriseMob\.sp/);
  assert.match(css, /\.xr-snowfall/);
  assert.match(css, /\.xr-mob-surprise\.is-black \.bmp-aura-glow/);
});

test("evento derruba materiais da Land e mostra o balao de Ferro na cabeca", () => {
  const drops = read("supabase/migrations/20261219040000_boss_land_drops_metal_signal.sql");
  assert.match(drops, /'metal_drop', true/);
  assert.match(drops, /'kind', 'ferro'/);
  assert.match(drops, /when k = 'ferro' then 1 \+ floor\(random\(\) \* 2\)/);
  assert.match(drops, /'pedra','lenha'/);
  assert.match(hook, /metal_drop\?:boolean/);
  assert.match(hook, /ferro:"Ferro \(metal\)"/);
  assert.match(route, /xr-mob-metal/);
  assert.match(route, /DROP_IMG_BY_MAT\.ferro/);
  assert.match(route, /raidMetalDrop/);
  assert.match(css, /\.xr-mob-metal\{/);
  assert.match(css, /\.xr-mob-metal span/);
});

test("baus do evento mostram os sprites reais do Bau Roxo e Bau Verde", () => {
  const chest = read("supabase/migrations/20261220020000_boss_chest_sprites_green_chest.sql");
  assert.match(chest, /chest_green/);
  assert.match(chest, /shiny_main_roll_chest\('green'\)/);
  assert.match(chest, /shiny_main_roll_chest\('epic'\)/);
  assert.match(route, /o\.kind==="chest"\?bauEpicUrl:o\.kind==="chest_green"\?bauVerdeUrl/);
  assert.match(route, /is-chest/);
  assert.match(css, /\.xr-drop-world\.is-chest\{/);
  assert.match(hook, /chest_green:"Baú Verde"/);
});
