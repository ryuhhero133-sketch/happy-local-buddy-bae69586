import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const migration = read("supabase/migrations/20261129160000_offline_farm_gold.sql");
const idle = read("src/routes/idle.tsx");
const lab = read("src/components/ProfessorLabPanel.tsx");
const report = read("src/components/OfflineFarmReport.tsx");
const helper = read("src/game/offlineFarm.ts");

test("RPC do Farm Offline exige VIP GOLD, limita 4h e usa updated_at como âncora", () => {
  assert.match(migration, /claim_offline_farm/);
  assert.match(migration, /v_gold_mult < 0\.4/);
  assert.match(migration, /least\(240, v_elapsed_minutes,/);
  assert.match(migration, /greatest\(v_updated_ms, v_active_at\)/);
  assert.match(migration, /'vip_required'/);
  assert.match(migration, /'too_soon'/);
  assert.match(migration, /least\(15, greatest\(0/);
  assert.match(migration, /least\(80, greatest\(0/);
  assert.match(migration, /least\(400, greatest\(0/);
  assert.match(migration, /least\(120, greatest\(0/);
  assert.match(migration, /grant execute on function public\.claim_offline_farm\(\) to authenticated/);
});

test("coleta precede autosave e não existe mais catch-up local de 8h", () => {
  const claim = idle.indexOf('rpc("claim_offline_farm")');
  const hydrate = idle.indexOf("await fetchCloudSave(uid)", claim);
  assert.ok(claim > 0 && hydrate > claim);
  assert.doesNotMatch(idle, /OFFLINE_CAP_MS/);
  assert.match(migration, /'already_claimed'/);
  assert.match(migration, /v_gold_until <= v_anchor/);
  assert.match(helper, /killsPerMin: 0/);
});

test("cliente ativa/desativa no perfil e cobra o relatório ao entrar", () => {
  assert.match(idle, /toggleOfflineFarm/);
  assert.match(idle, /rpc\("claim_offline_farm"\)/);
  assert.match(idle, /before-offline-farm/);
  assert.match(idle, /offlineFarm=\{idle\.offlineFarm\}/);
  assert.match(idle, /onToggleOfflineFarm=/);
  assert.match(idle, /<OfflineFarmReport/);
  assert.match(lab, /FARM OFFLINE/);
  assert.match(lab, /ATIVAR FARM OFFLINE/);
  assert.match(lab, /DESATIVAR FARM OFFLINE/);
  assert.match(lab, /VIP GOLD/);
});

test("relatório mostra ouro, XP do treinador, XP do Pokémon e itens", () => {
  assert.match(report, /OURO COLETADO/);
  assert.match(report, /XP DO TREINADOR/);
  assert.match(report, /XP DO POKÉMON/);
  assert.match(report, /ITENS RECOLHIDOS/);
  assert.match(report, /report\.trainerXp/);
  assert.match(report, /report\.petXp/);
});

test("ritmo do farm é medido no abate e mantém o heartbeat", () => {
  assert.match(idle, /offlineFarmSampleRef\.current\.kills \+= 1/);
  assert.match(idle, /offlineFarmSampleRef\.current\.gold \+= gold/);
  assert.match(idle, /offlineFarmSampleRef\.current\.petXp \+= xp/);
  assert.match(idle, /activeAt: now/);
  assert.match(helper, /OFFLINE_FARM_MAX_MINUTES = 240/);
  assert.doesNotMatch(migration, /5 \* 60 \* 1000/);
});
