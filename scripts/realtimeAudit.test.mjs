import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const idle = read("src/routes/idle.tsx");
const saveManager = read("src/lib/saveManager.ts");
const party = read("src/game/party.ts");

test("heartbeat de PvP usa v2, 10s/60s e não faz SELECT redundante", () => {
  const heartbeat = idle.slice(
    idle.indexOf("Presença de combate é separada"),
    idle.indexOf("Descoberta de adversários"),
  );
  assert.match(heartbeat, /rpc\("pvp_heartbeat_v2"/);
  assert.match(heartbeat, /p_client_build: CLIENT_BUILD/);
  assert.match(heartbeat, /const currentTeam = teamRef\.current/);
  assert.match(heartbeat, /waitingRevive \|\| Date\.now\(\) - lastSyncAt >= 60_000/);
  assert.match(heartbeat, /\}, 10_000\);/);
  assert.match(heartbeat, /\[identity\?\.id, identity\?\.name, idle\.currentMap, emeraldPvpActive\]/);
  assert.doesNotMatch(heartbeat, /\[identity\?\.id, identity\?\.name, idle\.currentMap, team,/);
  assert.doesNotMatch(heartbeat, /from\("pvp_presence"\)/);
});

test("descoberta de PvP consulta uma vez a cada 15s, com URL estável", () => {
  const discovery = idle.slice(
    idle.indexOf("Descoberta de adversários"),
    idle.indexOf("Realtime segmentado"),
  );
  assert.match(discovery, /\.eq\("map_id", mapId\)/);
  assert.match(discovery, /\.order\("updated_at", \{ ascending: false \}\)/);
  assert.match(discovery, /\.limit\(50\)/);
  assert.doesNotMatch(discovery, /\.gte\("updated_at"/);
  assert.match(discovery, /setInterval\(\(\) => void load\(\), 15_000\)/);
});

test("canal Realtime de combate assina só a própria linha e o alvo", () => {
  const subscription = idle.slice(
    idle.indexOf("Realtime segmentado"),
    idle.indexOf("A vítima vê o Pokémon"),
  );
  assert.match(subscription, /if \(!identity\?\.id \|\| !emeraldPvpActive\) return;/);
  assert.match(subscription, /filter: `user_id=eq\.\$\{me\}`/);
  assert.match(subscription, /filter: `user_id=eq\.\$\{target\}`/);
  assert.doesNotMatch(subscription, /map_id=eq/);
  assert.match(subscription, /removeChannel\(channel\)/);
});

test("broadcast global de captura só sai quando há anúncio de shiny", () => {
  const capture = idle.slice(idle.indexOf("O shiny é anunciado no chat"), idle.indexOf("playBonus();", idle.indexOf("O shiny é anunciado no chat")));
  assert.match(capture, /if \(announcement\) \{/);
  const announcementAt = capture.indexOf("if (announcement) {");
  const sendAt = capture.indexOf('type: "broadcast"');
  assert.ok(sendAt > announcementAt, "broadcast deve ficar dentro do if (announcement)");
});

test("arv_epic_plants usa filtro de mapa", () => {
  assert.match(idle, /table: "arv_epic_plants", filter: "map_id=eq\.arv"/);
});

test("presença visual usa uma RPC única a cada 15s (sem cascata)", () => {
  assert.match(idle, /rpc\("presence_sync"/);
  assert.match(idle, /p_client_build: CLIENT_BUILD/);
  assert.match(idle, /setInterval\(\(\) => void syncPresence\(\), 15_000\)/);
  assert.doesNotMatch(idle, /await gameDb\.from\("players"\)\.upsert\(\{ \.\.\.row, skin_url: payload\.skinUrl \?\? null, cosmetics \}\)/);
  assert.match(idle, /Date\.now\(\) - 30_000/);
});

test("autosave em nuvem usa debounce de 10s e heartbeat de party usa 30s", () => {
  assert.match(saveManager, /const DEBOUNCE_MS = 10_000;/);
  assert.match(saveManager, /debounce 10s/);
  assert.match(idle, /setInterval\(\(\) => \{ void heartbeat\(\); \}, 30_000\)/);
  const heartbeat = idle.slice(idle.indexOf("O refreshParty de 15s"), idle.indexOf("const partyOnlineMemberCount"));
  assert.doesNotMatch(heartbeat, /refreshParty\(\)/);
});

test("party bus antigo continua sem assinatura ativa (não gera mensagens)", () => {
  // As funções existem para compatibilidade, mas não são chamadas em idle.tsx.
  assert.match(party, /export function subscribePartyChannel/);
  assert.doesNotMatch(idle, /subscribePartyChannel\(/);
});
