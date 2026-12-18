// Presentation contract only. Production, RNG, locks and rewards live in SQL.
export const LAND_ACTIVITIES = ["mining", "training", "cultivation", "irrigation", "defense", "rest"] as const;
export type LandActivity = typeof LAND_ACTIVITIES[number];
export const LAND_ACTIVITY_NAMES: Record<LandActivity, string> = {
  mining: "Mineração de recursos", training: "Treinamento e XP",
  cultivation: "Fruta do Conhecimento", irrigation: "Irrigação e suporte", defense: "Proteção da propriedade", rest: "Descanso",
};
export type LandPet = {
  uid: string; species: string; level: number; rarity: string; xp?: number;
  capturedAt?: number; event?: string; traits?: unknown[];
  fome?: number; lealdade?: number; needFeeding?: boolean;
  fruitXpMult?: number; fruitXpUntil?: number;
};
export type LandWorker = {
  pet_uid: string; slot: number; pet: LandPet; energy: number;
  activity: LandActivity; next_activity: LandActivity | null; injured: boolean;
  pet_class?: string; pet_elements?: string[]; pet_shiny?: boolean;
  work: { activity?: LandActivity; efficiency?: number; red?: number; gold?: number; normalCrystals?: number;
    crystals?: number; knowledge_fruit?: number; xp?: number; points?: number; superiorChance?: number;
    trainingLevels?: number; costGold?: number; costCrystals?: number; requiredGold?: number; requiredCrystals?: number;
    energyBefore?: number; restReason?: string };
};
export type LandVisitor = {
  species: string; level: number; rarity: string; at: string;
  outcome: "visited" | "captured" | "escaped" | "no_balls" | "rescue_full";
  ball: string | null; chance: number;
};
export type LandReport = {
  cycle: number; endedAt: string; crystals: number; fruit: number; xp: number;
  gold?: number; normalCrystals?: number; normalFruit?: number; superiorFruit?: number;
  visitors: LandVisitor[]; events: { kind: string; text: string }[];
  integrity: number; defended: boolean; storageFull: boolean;
};
export type LandRules = {
  level: number; slots: number; capacity: number; mining: number; training: number; fruit: number;
  cycle_seconds: number; energy_cost: number; rest_gain: number; ball_capacity: number;
  rescue_capacity: number; allowed_balls: string[]; knowledge_pet_xp: number; knowledge_trainer_xp: number;
  attractiveness: number; category?: "common" | "superior"; efficiency?: number; fruit_cap?: number; mining_cap?: number;
  cost_reduction?: number; fuel_gold_cap?: number; fuel_crystal_cap?: number;
};
export type LandCaptureConfig = { enabled: boolean; minRarity: string; targets: string[]; priority: string[] };
export type LandProductionState = {
  land_id: string; level: number; enabled: boolean; biome: string; property: { id: string; status: string; [key: string]: unknown };
  cycle_started_at: string | null; cycle_ends_at: string | null; last_processed_at: string;
  cycle_number: number; storage: Record<string, number>; ball_stock: Record<string, number>;
  fuel?: { gold?: number; crystals?: number };
  capture_config: LandCaptureConfig; integrity: number; rules: LandRules;
  workers: LandWorker[]; history: LandReport[]; rescue: LandPet[];
  team_plan: { slot: number; pet_uid: string | null; pet: LandPet | null; activity: LandActivity }[];
  server_now: string; has_more: boolean; has_secondary?: boolean;
  visitors: { species: string; rarity: string; level: number; weight: number; min_land: number }[];
};
export type LandAction = "status" | "create" | "buy_ticket" | "ticket" | "assign" | "release" | "plan" | "start" | "stop" |
  "capture" | "deposit" | "withdraw_balls" | "collect" | "fruit" | "fuse" | "shop" | "supply" | "evolve" | "plant" | "harvest_start" | "harvest" | "plan_team" | "cancel_team" | "feed";
type Snapshot = {
  idle: { items: Record<string, number>; bank: { crystals: number; [key: string]: unknown };
    lands?: unknown[]; collection?: LandPet[]; trainerLevel?: number; trainerXp?: number;
    buffs?: Record<string, unknown>; savedAt?: number; [key: string]: unknown };
  team?: LandPet[]; restingBench?: LandPet[]; savedAt?: number;
};
export type LandReceipt = {
  ok: boolean; reason?: string; server_version: number; saved_at: number;
  snapshot: Snapshot; state: LandProductionState | null;
};
export type LandProductionResult = LandReceipt & { state: LandProductionState };
export function validLandReceipt(value: unknown): value is LandReceipt {
  const r = value as LandReceipt;
  return !!r && r.ok === true && Number.isSafeInteger(r.server_version) && Number.isFinite(r.saved_at)
    && !!r.snapshot?.idle?.items && Array.isArray(r.snapshot?.idle?.lands);
}
export function validLandResult(value: unknown): value is LandProductionResult {
  const r = value as LandProductionResult;
  return validLandReceipt(r)
    && typeof r.state?.land_id === "string" && Number.isFinite(Date.parse(r.state.server_now))
    && Array.isArray(r.state.workers) && r.state.workers.length <= 6
    && Array.isArray(r.state.history) && Array.isArray(r.state.team_plan) && !!r.state.rules;
}
export function cycleProgress(state: Pick<LandProductionState, "cycle_started_at" | "cycle_ends_at">, now: number) {
  const start = Date.parse(state.cycle_started_at ?? "");
  const end = Date.parse(state.cycle_ends_at ?? "");
  return Number.isFinite(start) && end > start ? Math.max(0, Math.min(1, (now - start) / (end - start))) : 0;
}
/** A Land receipt is issued only after the server commits. On reload it
 * outranks device clocks, so a stale offline tab cannot replay old inventory. */
export function serverLandFenceWins(localFence: unknown, serverFence: unknown) {
  return typeof serverFence === "string" && serverFence.length > 0 && localFence !== serverFence;
}
export function cycleClock(milliseconds: number) {
  const s = Math.max(0, Math.ceil(milliseconds / 1000));
  return `${String(Math.floor(s / 3600)).padStart(2, "0")}h ${String(Math.floor(s / 60) % 60).padStart(2, "0")}min ${String(s % 60).padStart(2, "0")}s`;
}
export function landWorkerCondition(worker: LandWorker, running: boolean) {
  if (worker.injured) return "Ferido · descanso no próximo ciclo";
  if (!running) return "Aguardando próximo ciclo";
  if (worker.work.restReason === "storage") return "Descansando · aguardando espaço";
  if (worker.work.restReason === "fuel") return "Sem suprimentos · abasteça a Land";
  if (worker.work.restReason === "daily_limit") return "Descanso obrigatório · limite diário";
  if (worker.work.restReason === "yield_cap") return "Descansando · teto de produção atingido";
  if (worker.work.restReason === "xp_cap") return "Descansando · teto de XP atingido";
  if (worker.work.restReason === "ineligible") return "Descansando · trabalhador inelegível";
  if (worker.work.activity === "rest") return worker.energy < 20 ? "Cansado · descansando" : "Descansando";
  return { training: "Treinando", defense: "Protegendo", mining: "Minerando", cultivation: "Cultivando", irrigation: "Irrigando", rest: "Descansando" }[worker.work.activity ?? worker.activity];
}
export function landPetClass(pet: LandPet): string | null {
  const event = String(pet.event ?? "");
  if (event === "ancestral") return "ancestral";
  if (/black_mitic_plus|:plus|governante|brilhant/.test(event)) return "black_plus";
  if (/black_mitic/.test(event)) return "black";
  if (["mythic", "mythic_shiny"].includes(pet.rarity)) return "mythic";
  return ["rare", "epic"].includes(pet.rarity) ? pet.rarity : null;
}
export const landAllowedActivities = (pet: LandPet): readonly LandActivity[] =>
  landPetClass(pet) === "rare" ? LAND_ACTIVITIES.filter(a => a === "mining" || a === "rest") : LAND_ACTIVITIES;
export const landSpeciesName = (species: string) => species.replaceAll("_", " ").replace(/\b\w/g, c => c.toUpperCase());
export const LAND_RARITY_NAMES: Record<string, string> = {
  common: "Comum", uncommon: "Incomum", rare: "Raro", epic: "Épico", legendary: "Lendário", mythic: "Mítico", mythic_shiny: "Mítico shiny",
};
const trainerTotal = (level = 1, xp = 0) => 150 * (level - 1) + 40 * level * (level - 1) + xp;
function mergePets(current: LandPet[] = [], checkpoint: LandPet[] = [], server: LandPet[] = []) {
  const before = new Map(checkpoint.map(p => [p.uid, p]));
  const after = new Map(server.map(p => [p.uid, p]));
  const result = current.filter(p => !before.has(p.uid) || after.has(p.uid));
  for (const p of server) {
    const prior = before.get(p.uid);
    if (JSON.stringify(p) === JSON.stringify(prior)) continue;
    const withoutFruit = (value: LandPet | undefined) => {
      if (!value) return null;
      const { fruitXpMult: _mult, fruitXpUntil: _until, ...other } = value;
      return other;
    };
    // Buff-only changes are applied by UID across all current locations below.
    // Never resurrect a Pokémon in its old array after a concurrent team swap.
    if (prior && JSON.stringify(withoutFruit(prior)) === JSON.stringify(withoutFruit(p))) continue;
    const index = result.findIndex(e => e.uid === p.uid);
    if (index < 0) result.push(p);
    else result[index] = p;
  }
  return result;
}
/** Merge the acknowledged server delta, not a whole stale snapshot over combat. */
export function patchLandSnapshot<T>(currentValue: T, checkpointValue: unknown, response: LandReceipt): T {
  if (!validLandReceipt(response)) throw new Error("invalid_land_confirmation");
  const cur = currentValue as Snapshot, base = checkpointValue as Snapshot, srv = response.snapshot;
  if (!cur?.idle || !base?.idle) throw new Error("invalid_land_snapshot");
  const items = { ...(cur.idle.items ?? {}) };
  const baseItems = base.idle.items ?? {}, serverItems = srv.idle.items ?? {};
  for (const id of new Set([...Object.keys(baseItems), ...Object.keys(serverItems)])) {
    const delta = (serverItems[id] ?? 0) - (baseItems[id] ?? 0);
    if (delta) items[id] = Math.max(0, Math.min(999999, (items[id] ?? 0) + delta));
  }
  let trainerLevel = srv.idle.trainerLevel ?? 1, trainerXp = srv.idle.trainerXp ?? 0;
  // Preserve XP earned by unrelated battles while the request was in flight,
  // and never let a lower/stale Land snapshot roll back trainer progress.
  const baseTotal = trainerTotal(base.idle.trainerLevel, base.idle.trainerXp);
  const curTotal = trainerTotal(cur.idle.trainerLevel, cur.idle.trainerXp);
  const serverTotal = trainerTotal(srv.idle.trainerLevel, srv.idle.trainerXp);
  const targetTotal = Math.max(curTotal, serverTotal + Math.max(0, curTotal - baseTotal));
  trainerXp += targetTotal - serverTotal;
  while (trainerLevel < 1_000_000 && trainerXp >= 150 + trainerLevel * 80) { trainerXp -= 150 + trainerLevel * 80; trainerLevel++; }
  const baseCrystals = Number(base.idle.bank?.crystals ?? 0);
  const currentCrystals = Number(cur.idle.bank?.crystals ?? 0);
  const serverCrystals = Number(srv.idle.bank?.crystals ?? 0);
  const crystals = Math.max(0, Math.min(1_000_000, currentCrystals + serverCrystals - baseCrystals));
  const gold = Math.max(0, Math.min(50_000_000, Number(cur.idle.bank?.gold ?? 0)
    + Number(srv.idle.bank?.gold ?? 0) - Number(base.idle.bank?.gold ?? 0)));
  const localCaught = Array.isArray(cur.idle.caughtSpecies) ? cur.idle.caughtSpecies as string[] : [];
  const serverCaught = Array.isArray(srv.idle.caughtSpecies) ? srv.idle.caughtSpecies as string[] : [];
  const buffs: Record<string, unknown> = { ...(cur.idle.buffs ?? {}) };
  for (const key of ["fruitXpMult", "fruitXpUntil"]) {
    if (JSON.stringify(srv.idle.buffs?.[key]) !== JSON.stringify(base.idle.buffs?.[key])) {
      if (srv.idle.buffs?.[key] === undefined) delete buffs[key];
      else buffs[key] = srv.idle.buffs[key];
    }
  }
  const allPets = (snapshot: Snapshot) => [...(snapshot.team ?? []), ...(snapshot.restingBench ?? []), ...(snapshot.idle.collection ?? [])];
  const priorPets = new Map(allPets(base).map(pet => [pet.uid, pet]));
  const officialPets = new Map(allPets(srv).map(pet => [pet.uid, pet]));
  const reservedPets = new Set([...priorPets.keys()].filter(uid => !officialPets.has(uid)));
  const fruitChanges = new Map(allPets(srv).filter(pet => {
    const prior = priorPets.get(pet.uid);
    return !!prior && (prior.fruitXpMult !== pet.fruitXpMult || prior.fruitXpUntil !== pet.fruitXpUntil);
  }).map(pet => [pet.uid, pet]));
  const applyFruit = (pets: LandPet[]) => pets.filter(pet => !reservedPets.has(pet.uid)).map(pet => {
    const official = fruitChanges.get(pet.uid);
    return official ? { ...pet, fruitXpMult: official.fruitXpMult, fruitXpUntil: official.fruitXpUntil } : pet;
  });
  return {
    ...cur, savedAt: Math.max(cur.savedAt ?? 0, response.saved_at),
    team: applyFruit(mergePets(cur.team, base.team, srv.team)),
    restingBench: applyFruit(mergePets(cur.restingBench, base.restingBench, srv.restingBench)),
    idle: { ...cur.idle, items, bank: { ...cur.idle.bank, crystals, gold }, lands: srv.idle.lands, buffs,
      collection: applyFruit(mergePets(cur.idle.collection, base.idle.collection, srv.idle.collection)),
      landCheckpoint: srv.idle.landCheckpoint,
      caughtSpecies: [...new Set([...localCaught, ...serverCaught])],
      trainerLevel, trainerXp, savedAt: Math.max(cur.idle.savedAt ?? 0, response.saved_at) },
  } as T;
}
export const LAND_ERRORS: Record<string, string> = {
  stale: "O save mudou em outro dispositivo. Recarregue antes de continuar.",
  save_conflict: "Há um save mais recente. Recarregue para sincronizar com segurança.",
  save_failed: "Não foi possível salvar o progresso antes da ação. Se houver conflito de save, recarregue para sincronizar.",
  already_applied: "Esta ação já foi confirmada. Reabra a Land para atualizar.",
  confirmation_unknown: "A conexão caiu durante a confirmação. Recarregue para consultar o resultado oficial.",
  land_team_locked: "O ciclo atual está em andamento. Desative a repetição e aguarde o fim para trocar Pokémon.",
  land_collection_full: "Coleção cheia. Libere espaço; o Pokémon está protegido na Land.",
  land_pokemon_unavailable: "Este Pokémon não está disponível na Coleção.",
  land_pokemon_in_team: "Envie o Pokémon para a Coleção antes de designá-lo.",
  land_pokemon_needs_care: "Recupere e alimente este Pokémon antes de designá-lo. Os cuidados ficam pausados enquanto ele trabalha na Land.",
  land_station_locked: "A Estação de Captura é liberada no nível 2.",
  land_insufficient_balls: "Não há Pokébolas suficientes para esta transferência.",
  land_ball_capacity: "O estoque de Pokébolas da Land está cheio.",
  land_ball_not_allowed: "Esta Pokébola ainda não está autorizada nesta Land.",
  land_invalid_capture: "Configuração de captura inválida. Revise raridade, espécies e prioridade.",
  land_invalid_plan: "Plano de equipe inválido. Recarregue a Land e tente novamente.",
  land_invalid_activity: "Atividade inválida para este ciclo.",
  land_invalid_plant: "Este espaço de plantio não está livre ou o tipo de planta é inválido.",
  land_harvest_in_progress: "A coleta de 2 segundos ainda não terminou. Aguarde a confirmação.",
  land_pokemon_resting: "Este Pokémon está em descanso e não pode ser designado agora.",
  land_limit: "Limite de 6 propriedades atingido.",
  invalid_ticket: "Ticket de Land inválido ou já utilizado.",
  invalid_position: "Posição inválida, muito próxima de outra Land ou fora da área permitida.",
  land_unknown_action: "Ação não reconhecida. Recarregue a Land.",
  land_storage_reservation_mismatch: "Não foi possível reservar espaço no armazém com segurança. Nenhum recurso foi alterado.",
  land_inventory_full: "A Mochila está no limite para este item.",
  land_materials_required: "Faltam materiais na Mochila para evoluir. Recursos do cofre local não são debitados pelo servidor.",
  land_pinsir_required: "Capture um Pinsir para liberar a evolução.",
  land_bugs_required: "Complete os requisitos de espécies de Pokémon inseto.",
  land_pokemon_tier: "A Land aceita Raros (só ouro), Épicos, Míticos, Black Míticos e Ancestrais.",
  land_rare_gold_only: "Pokémon Raro só pode minerar ouro ou descansar. Use Épico ou superior nas outras atividades.",
  fruit_effect_active: "Esse alvo já tem buff de fruta. Aguarde terminar: não acumula nem renova antes da hora.",
  land_fusion_gold_required: "A fusão requer 3 frutas comuns e 5.000 de ouro.",
  land_red_crystals_required: "Cristais Vermelhos insuficientes para comprar o ticket.",
  land_ticket_required: "Você precisa de um ticket desta categoria para posicionar a Land.",
  land_map_required: "Vá até a Land Revo para adquirir uma propriedade.",
  land_fuel_capacity: "O estoque de abastecimento da Land está cheio.",
  land_insufficient_fuel_resources: "Ouro ou Cristal normal insuficiente para abastecer a Land.",
  land_insufficient_food: "Você não tem Morango ou Limão na Mochila para alimentar este Pokémon.",
  land_invalid_request: "Pedido inválido para a Land.",
  land_insufficient_fruit: "Você não tem essa quantidade de Frutas do Conhecimento.",
  land_fruit_not_ready: "Esta plantação ainda não está pronta.",
  land_not_ready: "Aguarde a construção e designe ao menos um Pokémon.",
  land_plan_occupied: "Este espaço já está programado e bloqueado até o fim do ciclo. Escolha outro espaço livre.",
  land_plan_missing: "Esta troca já foi aplicada ou cancelada. Sincronize a Land.",
  reconcile_required: "Há ciclos antigos pendentes. Use Sincronizar ciclos antes de alterar a equipe.",
  certificate_required: "É necessário estar na Land Revo e ter um Certificado na Mochila.",
  backend_missing: "O servidor de produção ainda não foi disponibilizado. Nenhum recurso foi alterado.",
  not_owner: "Esta propriedade não pertence à sua conta.",
};
