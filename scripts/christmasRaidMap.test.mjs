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
const skills = read("supabase/migrations/20261215014015_christmas_raid_skills_rank.sql");
const seq = read("supabase/migrations/20261215014454_christmas_raid_skill_seq.sql");
const areaFix = read("supabase/migrations/20261215014829_christmas_raid_skill_area.sql");
const entries = read("supabase/migrations/20261215020446_christmas_raid_entries_cheat.sql");
const coop = read("supabase/migrations/20261215022356_christmas_raid_coop_damage.sql");
const ownerFree = read("supabase/migrations/20261215023524_christmas_raid_owner_free_entry.sql");
const avatarsBlack = read("supabase/migrations/20261215024211_christmas_raid_avatars_black.sql");
const midnightLocal = read("supabase/migrations/20261215030150_christmas_raid_midnight_local.sql");
const feeSchedule = read("supabase/migrations/20261216012245_christmas_raid_fee_schedule.sql");
const css = read("src/components/christmas-raid/raid.css");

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
  assert.match(world, /const preview = true/);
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

test("só o boss é gigante e menor; ondas normais nível líder +100; arena sem árvores procedurais", () => {
  assert.match(route, /level:\(teamRef\.current\[0\]\?\.level\?\?1\)\+100/);
  assert.match(route, /giant:r!\.wave===4/);
  assert.match(route, /editorSizePercent:r!\.wave===4\?160:100/);
  assert.match(route, /"map_0077",RAID_MAP, \.\.\.NISSAN_KLOW_MAP_IDS\]/);
  assert.match(route, /"gengar_shiny", "dragonite_shiny", "gyarados_shiny"/);
});

test("boss recebe 10x HP, skill em área com crítico para 30%, Black Mítica, timer 20min, ranking e prêmio 7 dias", () => {
  assert.match(route, /const leaderHp=leader\?Math\.max\(1,Math\.round\(calcIdleMaxHp\(leader\)\)\):1/);
  assert.match(route, /raidTransaction\("join",`\$\{mode\}\|\$\{leaderHp\}`\)/);
  assert.match(balance, /success := random\(\) < 0\.60/);
  assert.match(skills, /expires_at timestamptz/);
  assert.match(skills, /expires_at = t \+ interval '20 minutes'|expires_at.*'20 minutes'/);
  assert.match(skills, /wave := 6/);
  assert.match(skills, /success := random\(\) < \(case when r\.id like d \|\| ':solo:%' then 0\.50 else 0\.60 end\)/);
  assert.match(skills, /skill_until := t \+ interval '4500 milliseconds'/);
  assert.match(skills, /update private\.christmas_raid_members set hp_pct = 30, skill_hit_seq = r\.skill_seq/);
  assert.match(skills, /jsonb_build_object\('name', name, 'hp', 30\)/);
  assert.match(skills, /Onda Black Mitica liberada/);
  assert.match(skills, /charizard_shiny.*gengar_shiny.*dragonite_shiny.*gyarados_shiny/);
  assert.match(skills, /ranking/);
  assert.match(skills, /private\.christmas_raid_weekly_claims/);
  assert.match(skills, /interval '7 days'/);
  assert.match(skills, /case when r\.wave = 4 then greatest\(1, round\(mob_max \* 0\.0068\)\) else 47 end/);
  assert.match(seq, /skill_hit_seq/);
  assert.match(route, /xr-skill-zone/);
  assert.match(route, /xr-world-hud__feed/);
  assert.match(route, /xr-weekly-btn/);
  assert.match(route, /seenRaidSkillSeq/);
  assert.match(route, /calcIdleMaxHp\(leader\)\*hp\/100/);
  assert.match(route, /CRÍTICO! Seu Pokémon ficou na área/);
  assert.match(route, /Ranking do evento/);
  assert.match(route, /r\.wave===6/);
});

test("HUD compacta no topo, área redonda com temas, luz vermelha de morrendo, ouro e ícones bonitos", () => {
  assert.match(areaFix, /interval '3000 milliseconds'/);
  assert.match(areaFix, /\(\(y - r\.skill_y\) \* 0\.75\)\^2/);
  assert.match(route, /const p=followerStateRef\.current\?\?trainerPosRef\.current/);
  assert.match(route, /xr-skill-zone--\$\{tone\}/);
  assert.match(route, /tone==="ice"\?"❄":tone==="fire"\?"🔥":tone==="black"\?"🖤":"✨"/);
  assert.match(route, /xr-dying-glow/);
  assert.match(route, /currentGold-goldLost/);
  assert.match(route, /Perdeu .* de ouro do treinador/);
  assert.match(route, /chestClosedImg:o\.kind==="cr_red"\?DROP_IMG_BY_MAT\.cr_red:o\.kind==="knowledge_fruit"\?knowledgeFruitImg:DROP_IMG_BY_MAT\.fibra/);
  assert.match(css, /\.xr-world-hud\{top:4px!important;width:min\(590px/);
  assert.match(css, /\.xr-skill-zone\{aspect-ratio:1\/1!important/);
  assert.match(css, /\.xr-skill-zone--ice/);
  assert.match(css, /\.xr-skill-zone--fire/);
  assert.match(css, /\.xr-skill-zone--black/);
  assert.match(css, /\.xr-skill-zone--ancestral/);
  assert.match(css, /\.xr-dying-glow/);
  assert.match(css, /\.xr-drop-world img/);
});

test("entradas 20/1.000/2.000, limite diário, ancestral raro e apelação do servidor", () => {
  assert.match(entries, /add column if not exists entries integer not null default 1/);
  assert.match(entries, /raise exception 'daily_limit'/);
  assert.match(entries, /v_fee := case when v_next = 2 then 1000 else 2000 end/);
  assert.match(entries, /'dragonite_ancestral' else 'lugia_shiny_ancestral'/);
  assert.match(entries, /case when random\(\) < 0\.15 then/);
  assert.match(entries, /resisted := random\(\) < 0\.20/);
  assert.match(entries, /dmg := greatest\(1, floor\(dmg \* 0\.5\)\)/);
  assert.match(entries, /r\.skill_radius := case when random\(\) < 0\.25 then 27 else 20 end/);
  assert.match(entries, /SKILL FURIA/);
  assert.match(entries, /rid := d \|\| ':public:' \|\| gen_random_uuid\(\)/);
  assert.match(route, /"dragonite_ancestral", "lugia_shiny_ancestral"/);
  assert.match(route, /Pokémon \$\{p\.hp\}% HP/);
  assert.match(route, /cada entrada custa 300 💎 vermelhos/);
  assert.match(hook, /daily_limit:"Limite de 3 entradas/);
  assert.match(hook, /Cada entrada custa 300 Cristais Vermelhos/);
});

test("ataque cooperativo na mesma sala soma o dano de todos os jogadores ativos", () => {
  assert.match(coop, /0\.75 \+ 0\.25 \* m\.power::numeric \/ active_power/);
  assert.match(route, /mesmos Pokémon e cada golpe acelera a queda de vida em tempo real/);
});

test("conta Nissan Klow entra grátis em todas as tentativas do evento", () => {
  assert.match(ownerFree, /16d47359-8fbb-4a81-9596-918b2d53b75b/);
  assert.match(ownerFree, /u <> '16d47359-8fbb-4a81-9596-918b2d53b75b'::uuid and q < fee/);
  assert.match(ownerFree, /u <> '16d47359-8fbb-4a81-9596-918b2d53b75b'::uuid and q < v_fee/);
  assert.match(ownerFree, /then '\{\}'::jsonb else jsonb_build_object\('cr_red'/);
  assert.match(route, /Conta Nissan Klow: entrada grátis em todas as tentativas/);
});

test("jogadores da mesma sala veem avatar real e a onda Black Mítica é garantida", () => {
  assert.match(avatarsBlack, /v_new_wave constant text := 'when r\.wave = 2 then 3'/);
  assert.doesNotMatch(avatarsBlack, /v_old_wave constant text := 'when r\.wave = 2 then 3/);
  assert.match(avatarsBlack, /avatar'', coalesce\(nullif\(avatar/);
  assert.match(avatarsBlack, /leader'', coalesce\(leader/);
  assert.match(avatarsBlack, /avatar_url from public\.profiles/);
  assert.match(avatarsBlack, /gs\.data #>> '\{team,0,species\}'/);
  assert.match(route, /const raidAvatarSrc =/);
  assert.match(route, /className=\{`xr-world-avatar\$\{p\.name===identity\?\.name\?" is-self":""\}`\}/);
  assert.match(route, /<img src=\{raidAvatarSrc\(p\.avatar\)\}/);
  assert.match(css, /\.xr-world-avatar__frame/);
});

test("reset diário usa meia-noite de Brasília (America/Sao_Paulo)", () => {
  assert.match(midnightLocal, /America\/Sao_Paulo/);
  assert.match(midnightLocal, /:local:public:/);
  assert.match(midnightLocal, /:local:solo:/);
  assert.match(midnightLocal, /:local:party:/);
  assert.match(midnightLocal, /where wave < 5/);
  assert.match(route, /reset à meia-noite de Brasília/);
});

test("erros reais do RPC são propagados em vez de virarem falha genérica de sincronização", () => {
  assert.match(route, /if\(error\)return \{ok:false,reason:String\(error\.message\?\?"mutation_failed"\)\}/);
  assert.match(hook, /daily_limit:"Limite de 3 entradas por dia atingido\. Volte depois da meia-noite de Brasília\./);
  assert.match(hook, /save_conflict:"Seu save mudou em outra aba/);
  assert.match(hook, /confirmation_unknown:"Não foi possível confirmar a ação no servidor/);
  assert.match(hook, /const friendly=Object\.entries\(/);
});

test("cada uma das 3 entradas custa 300 cristais e a abertura é 17h/20h/22h de Brasília", () => {
  assert.match(feeSchedule, /fee constant int := 300;/);
  assert.match(feeSchedule, /v_fee := 300;/);
  assert.match(feeSchedule, /extract\(hour from \(t at time zone 'America\/Sao_Paulo'\)\)::int not in \(17, 20, 22\)/);
  assert.match(feeSchedule, /raise exception 'outside_schedule'/);
  assert.match(hook, /outside_schedule:"O evento abre das 17h às 18h, das 20h às 21h e das 22h às 23h/);
  assert.match(route, /O evento abre das 17h às 18h, das 20h às 21h e das 22h às 23h/);
});


