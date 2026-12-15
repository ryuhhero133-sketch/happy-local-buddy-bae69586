import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const read = file => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const route = read("src/routes/idle.tsx");
const world = read("src/components/WorldMapV2.tsx");
const hook = read("src/components/christmas-raid/useRaidWorld.ts");
const maps = read("src/game/mapLabels.ts");
const timing = read("supabase/migrations/20261215005348_christmas_raid_wave_timing.sql");

test("a ilha natalina Ã© um mapa de verdade, nÃ£o uma janela de batalha", () => {
  assert.match(route, /\[RAID_MAP\]: \{name:"Ilha dos Boss Natalinos"/);
  assert.match(route, /idle\.currentMap === RAID_MAP/);
  assert.match(route, /useEditorTeleport\(RAID_MAP,724,790\)/);
  assert.match(route, /useRaidWorld\(/);
  assert.doesNotMatch(route, /ChristmasRaid|Componente.*raidOpen|Confirmar entrada.*combate/i);
  assert.doesNotMatch(route, /<ChristmasRaid/);
  assert.match(hook, /export const RAID_MAP = "christmas_boss_line"/);
  assert.match(maps, /christmas_boss_line.*Ilha dos Boss Natalinos/);
});

test("o prÃ©-visual do Mapa Mundi continua exclusivo Nissan Klow; entrada Ã© pÃºblica", () => {
  assert.match(world, /const preview = canSeeTestMaps\(identityId\)/);
  assert.match(world, /preview && panelOpen && atlasSeason/);
  assert.match(world, /onRaid && <button className="wm2-raid"/);
  assert.match(world, /wm2-preview/);
  const access = read("src/game/mapAccess.ts");
  assert.match(access, /TEST_MAP_OWNER_ID = "16d47359-8fbb-4a81-9596-918b2d53b75b"/);
});

test("o lÃ­der ataca o alvo no mapa e o servidor sincroniza vida, onda e drops", () => {
  assert.match(route, /if\(idle\.currentMap===RAID_MAP\)\{[\s\S]*?raid\.strike\(target\.id\)/);
  assert.match(route, /if\(mapId===RAID_MAP\)\{[\s\S]*?setRaidOpen\(true\)/);
  assert.match(route, /id=-1-\(r\.kills\*10\+r\.wave\)/);
  assert.match(route, /behavior:"passive"/);
  assert.match(route, /class.*xr-drop-world/);
  assert.match(route, /xr-egg/);
  assert.match(route, /if \(idleRef\.current\.currentMap === RAID_MAP \|\| prev\.length === 0\) return prev/);
  assert.match(route, /currentMap === RAID_MAP\) return;\s*\n\s*const trainerTarget/);
  assert.match(hook, /pendingHit/);
  assert.match(hook, /supabase\.channel\(`world-raid:/);
  assert.match(hook, /p_action:action,p_arg:arg/);
});

test("onda nÃ£o pode ser repetida antes dos cinco minutos", () => {
  assert.match(timing, /r\.hp=0 and r\.wave in \(1,2\) and elapsed>=300/);
  assert.match(timing, /else r\.hp:=0; end if/);
  assert.match(timing, /or r\.hp<=0 then raise exception ''not_fighting''/);
  assert.match(timing, /if p_action<>''status'' or advanced then/);
  assert.match(timing, /r\.stage_at:=t; r\.hp:=10000/);
});

