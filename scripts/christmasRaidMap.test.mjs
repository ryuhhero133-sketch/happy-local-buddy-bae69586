import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
const read = file => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const route = read("src/routes/idle.tsx");
const world = read("src/components/WorldMapV2.tsx");
const hook = read("src/components/christmas-raid/useRaidWorld.ts");
const maps = read("src/game/mapLabels.ts");
const timing = read("supabase/migrations/20261215005348_christmas_raid_wave_timing.sql");
const mobs = read("supabase/migrations/20261215011433_christmas_wave_mobs.sql");
const balance = read("supabase/migrations/20261215013143_christmas_raid_balance.sql");

test("a ilha natalina é um mapa de verdade, não uma janela de batalha", () => {
  assert.match(route, /\[RAID_MAP\]: \{name:"Ilha dos Boss Natalinos"/);
  assert.match(route, /idle\.currentMap === RAID_MAP/);
  assert.match(route, /useEditorTeleport\(RAID_MAP,724,790\)/);
  assert.match(route, /useRaidWorld\(/);
  assert.doesNotMatch(route, /ChristmasRaid|Componente.*raidOpen|Confirmar entrada.*combate/i);
  assert.doesNotMatch(route, /<ChristmasRaid/);
  assert.match(hook, /export const RAID_MAP = "christmas_boss_line"/);
  assert.match(maps, /christmas_boss_line.*Ilha dos Boss Natalinos/);
});

test("o pré-visual do Mapa Mundi continua exclusivo Nissan Klow; entrada é pública", () => {
  assert.match(world, /const preview = canSeeTestMaps\(identityId\)/);
  assert.match(world, /preview && panelOpen && atlasSeason/);
  assert.match(world, /onRaid && <button className="wm2-raid"/);
  assert.match(world, /wm2-preview/);
  const access = read("src/game/mapAccess.ts");
  assert.match(access, /TEST_MAP_OWNER_ID = "16d47359-8fbb-4a81-9596-918b2d53b75b"/);
});

test("o líder ataca os mobs no mapa, eles se movem e atacam de volta, e os drops ficam no chão", () => {
  assert.match(route, /if\(idle\.currentMap===RAID_MAP\)\{[\s\S]*?raid\.strike\(target\.id\)/);
  assert.match(route, /if\(mapId===RAID_MAP\)\{[\s\S]*?setRaidOpen\(true\)/);
  assert.match(route, /const mobs=r\?\.mobs\?\?\[\]/);
  assert.match(route, /aggressive:true,behavior:"aggressive"/);
  assert.match(route, /idle\.currentMap === RAID_MAP \? 3000 : 900/);
  assert.match(route, /const playerMiss = idle\.currentMap === RAID_MAP \? false/);
  assert.match(route, /const enemyMiss = idle\.currentMap === RAID_MAP \? false/);
  assert.doesNotMatch(route, /if \(idleRef\.current\.currentMap === RAID_MAP \|\| prev\.length === 0\) return prev/);
  assert.match(route, /if \(idle\.currentMap === RAID_MAP\) return prev;/);
  assert.match(route, /if \(idle\.currentMap !== RAID_MAP\) setTimeout\(\(\) => \{/);
  assert.match(route, /animation: "xrMobWalk \.64s steps\(4, end\) infinite"/);
  assert.match(route, /xr-drop-world/);
  assert.match(route, /xr-egg/);
  assert.match(hook, /pendingHit/);
  assert.match(hook, /supabase\.channel\(`world-raid:/);
  assert.match(hook, /p_action:action,p_arg:arg/);
  assert.match(hook, /rpc\(ult\?"ultimate":"hit",String\(id\)\)/);
  assert.match(route, /if \(!starterChosenRef\.current\) return;\s*\n\s*const trainerTarget/);
});

test("onda tem quatro Pokémon animados, drops só no abate e não pode ser repetida antes dos cinco minutos", () => {
  assert.match(mobs, /array\['lapras', 'cloyster', 'dewgong', 'gyarados'\]/);
  assert.match(mobs, /array\['gengar', 'charizard', 'dragonite', 'arcanine'\]/);
  assert.match(mobs, /'sp', 'mewtwo_ancestral'/);
  assert.match(mobs, /'id', -\(100000000 \+ floor\(random\(\) \* 1900000000\)\)::bigint/);
  assert.match(mobs, /remain_hp <= 0 then/);
  assert.match(mobs, /r\.drops := r\.drops \|\|/);
  assert.match(mobs, /jsonb_array_length\(r\.mobs\) = 0/);
  assert.match(mobs, /r\.hp = 0 and r\.wave in \(1, 2\) and elapsed >= 300/);
  assert.match(mobs, /elsif elapsed >= 300 then/);
  assert.match(mobs, /mobs = r\.mobs/);
  assert.match(mobs, /'sp', 'mewtwo_ancestral', 'hp', p_total, 'max', p_total/);
  assert.match(timing, /if p_action<>''status'' or advanced then/);
  assert.match(route, /class.*xr-world-pick/);
});

test("só o boss é gigante; ondas são normais no nível do líder +100; arena sem árvores procedurais", () => {
  assert.match(route, /level:\(teamRef\.current\[0\]\?\.level\?\?1\)\+100/);
  assert.match(route, /giant:r!\.wave===3/);
  assert.match(route, /editorSizePercent:r!\.wave===3\?220:100/);
  assert.match(route, /"map_0077",RAID_MAP, \.\.\.NISSAN_KLOW_MAP_IDS\]/);
});

test("boss recebe 10x o HP do líder, dano proporcional e rolagem de 60% por onda", () => {
  assert.match(route, /const leaderHp=leader\?Math\.max\(1,Math\.round\(calcIdleMaxHp\(leader\)\)\):1/);
  assert.match(route, /raidTransaction\("join",`\$\{mode\}\|\$\{leaderHp\}`\)/);
  assert.match(balance, /boss_hp integer/);
  assert.match(balance, /least\(50000000, greatest\(1000, leader_hp \* 10\)\)/);
  assert.match(balance, /success := random\(\) < 0\.60/);
  assert.match(balance, /mob_max \* 0\.0047/);
  assert.match(balance, /array\['chest','chest','chest','knowledge_fruit','knowledge_fruit','cr_red','fibra'\]/);
  assert.match(balance, /array\['chest','chest','knowledge_fruit','cr_red','fibra'\]/);
  assert.match(balance, /r\.notice := 'A onda resistiu! Os inimigos voltaram - tente novamente\.'/);
  assert.match(balance, /if not success then[\s\S]*?r\.mobs := private\.christmas_wave_mobs\(r\.wave, total, r\.black\)/);
  assert.match(route, /r\.notice&&<div className="xr-world-hud__notice">/);
});
