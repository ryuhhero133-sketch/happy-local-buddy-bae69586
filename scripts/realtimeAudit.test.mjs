import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const idle = read("src/routes/idle.tsx");
const saveManager = read("src/lib/saveManager.ts");
const party = read("src/game/party.ts");

test("heartbeat de PvP não reinicia a cada mudança de time e usa 10s/60s", () => {
  const heartbeat = idle.slice(idle.indexOf("Presença de combate é separada"), idle.indexOf("Realtime só durante a janela de PvP"));
  assert.match(heartbeat, /const currentTeam = teamRef\.current/);
  assert.match(heartbeat, /state\.collection/);
  assert.match(heartbeat, /waitingRevive \|\| Date\.now\(\) - lastSyncAt >= 60_000/);
  assert.match(heartbeat, /\}, 10_000\);/);
  assert.match(heartbeat, /\[identity\?\.id, identity\?\.name, idle\.currentMap, emeraldPvpActive\]/);
  assert.doesNotMatch(heartbeat, /\[identity\?\.id, identity\?\.name, idle\.currentMap, team,/);
});

test("canal Realtime de pvp_presence só abre na janela de PvP", () => {
  const subscription = idle.slice(idle.indexOf("Realtime só durante a janela de PvP"), idle.indexOf("A vítima vê o Pokémon"));
  assert.match(subscription, /if \(!identity\?\.id \|\| !emeraldPvpActive\) return;/);
  assert.match(subscription, /filter: `map_id=eq\.\$\{mapId\}`/);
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

test("presença visual usa polling de 12s, janela de 30s e keepalive de 25s", () => {
  assert.match(idle, /Date\.now\(\) - 30_000/);
  assert.match(idle, /setInterval\(syncPresence, 12_000\)/);
  assert.match(idle, /lastPresenceWriteAt >= 25_000/);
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
