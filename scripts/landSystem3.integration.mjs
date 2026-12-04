// Local PostgreSQL test for Land System 3.0. No remote accounts or credentials.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
if (!process.env.PGLITE_MODULE) throw new Error("Set PGLITE_MODULE to a temporary PGlite install.");
const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE).href);
const db = new PGlite();
const uid = "11111111-1111-4111-8111-111111111111";
const uid2 = "22222222-2222-4222-8222-222222222222";

const pet = (uid, species, rarity, event, level = 20) => ({
  uid, species, rarity, event, level, xp: 0, hp: 100, maxHp: 100,
  fome: 100, lealdade: 100, traits: [],
});
const mkSave = (pets, extra = {}) => ({
  idle: {
    currentMap: "land_revo", trainerLevel: 1, trainerXp: 0,
    items: { cr_red: 100000, knowledge_fruit: 10, knowledge_fruit_superior: 10, morango: 10, limao: 10 },
    bank: { gold: 1000000, crystals: 100000 },
    buffs: {}, collection: pets, caughtSpecies: ["pinsir"], lands: [], ...extra,
  },
  team: [], restingBench: [],
});
async function action(id, kind, payload = {}, expected) {
  const row = (await db.query("select save_version from public.game_saves where user_id=$1", [uid])).rows[0];
  const result = (await db.query(
    "select public.land_production_action($1,$2,$3,gen_random_uuid(),$4) as result",
    [id, kind, expected ?? row.save_version, JSON.stringify(payload)],
  )).rows[0].result;
  return result;
}
async function setup(pets, extra) {
  await db.exec("truncate public.game_saves; truncate auth.users cascade;");
  await db.query("insert into auth.users values($1),($2)", [uid, uid2]);
  await db.query("insert into public.game_saves values($1,$2,1,now()),($3,$4,1,now())",
    [uid, JSON.stringify(mkSave(pets, extra)), uid2, JSON.stringify(mkSave([]))]);
  // Fixture fruit must use the same private permit path as the production RPC.
  await db.exec(`begin;
    insert into private.land_write_permits values('11111111-1111-4111-8111-111111111111',txid_current())
      on conflict(user_id) do update set transaction_id=excluded.transaction_id;
    update public.game_saves set data=jsonb_set(data,'{idle,items}',
      coalesce(data#>'{idle,items}','{}')||'{"knowledge_fruit":10,"knowledge_fruit_superior":10}') where user_id='11111111-1111-4111-8111-111111111111';
    delete from private.land_write_permits where user_id='11111111-1111-4111-8111-111111111111';
  commit;`);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid]);
  await db.exec("update private.land_category_rules set event_chance=0;");
}
async function buyAndLevel(category = "superior", level = 3) {
  const bought = await action("", "buy", { category, x: 500 + Math.random() * 10, y: 500 });
  assert.equal(bought.ok, true, JSON.stringify(bought));
  const id = bought.state.land_id;
  await db.query("update private.land_properties set level=$1::smallint,property=property||jsonb_build_object('level',$1::int,'status','ready','readyAt',1) where user_id=$2 and land_id=$3", [level, uid, id]);
  return id;
}
async function assign(id, pets, activity = "mining") {
  for (let i = 0; i < pets.length; i++) {
    const result = await action(id, "assign", { uid: pets[i].uid, slot: i, activity });
    assert.equal(result.ok, true, `assign ${i}: ${JSON.stringify(result)}`);
  }
}
async function fuel(id, gold = 1000000, crystals = 100000) {
  const result = await action(id, "supply", { gold, crystals });
  assert.equal(result.ok, true, JSON.stringify(result));
}
async function cycles(id, count) {
  let state;
  for (let i = 0; i < count; i++) {
    await db.query("update private.land_properties set cycle_started_at=now()-interval '4 hours',cycle_ends_at=now() where user_id=$1 and land_id=$2", [uid, id]);
    const result = await action(id, "status");
    assert.equal(result.ok, true, `cycle ${i}: ${JSON.stringify(result)}`);
    state = result.state;
  }
  return state;
}
try {
  await db.exec(`
    create schema auth; create schema private;
    create role anon; create role authenticated;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create table public.game_saves(user_id uuid primary key, data jsonb not null,
      save_version bigint not null default 1, updated_at timestamptz default now());
  `);
  for (const file of [
    "supabase/migrations/20261204142411_land_production_centre.sql",
    "supabase/migrations/20261205120000_land_system_3.sql",
    "supabase/migrations/20261205130000_land_common_price_200.sql",
    "supabase/migrations/20261205150000_land_assign_and_feed.sql",
  ]) {
    const source = readFileSync(file, "utf8");
    try { await db.exec(source); } catch (e) {
      const line = source.slice(0, Number(e.position ?? 1) - 1).split("\n").length;
      throw new Error(`${file}:${line}: ${e.message}\n${e.where ?? ""}`);
    }
  }

  // Purchase price, insufficient balance and category caps.
  await setup([]);
  let result = await action("", "buy", { category: "superior", x: 500, y: 500 });
  assert.equal(result.ok, true, "superior purchase");
  assert.equal(result.snapshot.idle.items.cr_red, 90000);
  assert.equal(result.state.category, "superior");
  let id = result.state.land_id;
  const common1 = await action("", "buy", { category: "common", x: 900, y: 500 });
  assert.equal(common1.ok, true);
  assert.equal(Number(common1.snapshot.idle.items.cr_red), 89800, "common costs 200 red crystals");
  const common2 = await action("", "buy", { category: "common", x: 1300, y: 500 });
  assert.equal(common2.ok, true);
  assert.equal(Number(common2.snapshot.idle.items.cr_red), 89600, "second common costs 200 red crystals");
  const fourth = await action("", "buy", { category: "common", x: 1700, y: 500 });
  assert.equal(fourth.reason, "land_limit");
  await setup([]);
  await db.query("update public.game_saves set data=jsonb_set(data,'{idle,items,cr_red}','2') where user_id=$1", [uid]);
  const poor = await action("", "buy", { category: "common", x: 500, y: 500 });
  assert.equal(poor.reason, "land_red_crystals_required");

  // Rarity gate.
  await setup([pet("rare", "gengar", "rare"), pet("epic", "gengar", "epic")]);
  id = await buyAndLevel("superior", 3);
  let assigned = await action(id, "assign", { uid: "rare", slot: 0, activity: "mining" });
  assert.equal(assigned.ok, false);
  assert.match(assigned.reason, /land_pokemon_tier|land_pokemon/);
  assigned = await action(id, "assign", { uid: "epic", slot: 0, activity: "mining" });
  assert.equal(assigned.ok, true);
  // A hungry Pokémon enters the Land and can be fed there.
  const hungry = { ...pet("hungry", "gengar", "epic"), fome: 0, lealdade: 0, needFeeding: true };
  await setup([hungry]);
  id = await buyAndLevel("superior", 1);
  const hungryAssign = await action(id, "assign", { uid: "hungry", slot: 0, activity: "mining" });
  assert.equal(hungryAssign.ok, true, "hungry pet can be assigned");
  assert.equal(Number(hungryAssign.state.workers[0].pet.fome), 0);
  assert.equal(hungryAssign.state.workers[0].pet.needFeeding, true);
  const fed = await action(id, "feed", { uid: "hungry", food: "morango" });
  assert.equal(fed.ok, true, JSON.stringify(fed));
  assert.equal(Number(fed.state.workers[0].pet.fome), 30, "morango feeds inside the Land");
  assert.equal(Number(fed.state.workers[0].pet.lealdade), 10, "morango restores loyalty");
  assert.equal(fed.state.workers[0].pet.needFeeding, false, "feed unlocks the worker");
  assert.equal(Number(fed.snapshot.idle.items.morango), 9, "feed consumes one morango");
  // Six Epic miners
  // : 12 red/day, no red above the cap.
  const epics = Array.from({ length: 6 }, (_, i) => pet(`epic${i}`, "gengar", "epic"));
  await setup(epics);
  id = await buyAndLevel("superior");
  await assign(id, epics);
  await fuel(id);
  await action(id, "start");
  let state = await cycles(id, 4);
  assert.equal(Number(state.storage.crystals), 12, "six epics = 12 red/day");
  // Six Mythic miners
  // : 36 red/day.
  const mythics = Array.from({ length: 6 }, (_, i) => pet(`mythic${i}`, "mew", "mythic"));
  await setup(mythics);
  id = await buyAndLevel("superior");
  await assign(id, mythics);
  await fuel(id);
  await action(id, "start");
  state = await cycles(id, 4);
  assert.equal(Number(state.storage.crystals), 36, "six mythics = 36 red/day");
  // Six Black Mitic
  // : 150 red/day. Every worker has four productive cycles.
  const blacks = Array.from({ length: 6 }, (_, i) => pet(`black${i}`, "gengar", "mythic_shiny", "black_mitic:reward_egg:gengar"));
  await setup(blacks);
  id = await buyAndLevel("superior");
  await assign(id, blacks);
  await fuel(id);
  await action(id, "start");
  state = await cycles(id, 4);
  assert.equal(Number(state.storage.crystals), 150, "six black = 150 red/day");
  assert.equal(Number(state.fuel.gold), 990400, "fuel gold consumed exactly once");
  assert.equal(Number(state.fuel.crystals), 99880, "fuel crystals consumed exactly once");
  assert.ok(state.workers.every(w => w.energy < 100), "energy is spent");
  assert.ok(state.workers.every(w => w.work.activity === "rest" && w.work.restReason === "daily_limit"), "two rest cycles begin after four productive cycles");
  const collected = await action(id, "collect");
  assert.equal(collected.ok, true, JSON.stringify(collected));
  assert.equal(Number(collected.snapshot.idle.items.cr_red), 90150, "red crystal collected once");
  assert.equal(Number(collected.snapshot.idle.bank.gold), 4800, "gold collected once");
  assert.equal(Number(collected.snapshot.idle.bank.crystals), 72, "normal crystals collected once");
  assert.equal(Number(collected.state.storage.crystals), 0, "fraction-free warehouse after exact collection");
  const secondCollect = await action(id, "collect");
  assert.equal(Number(secondCollect.snapshot.idle.items.cr_red), 90150, "double collect is harmless");
  // Six Black Mitic
  // Plus: average 157.5 red/day.
  const plus = Array.from({ length: 6 }, (_, i) => pet(`plus${i}`, "gengar", "mythic_shiny", "black_mitic_plus:fire"));
  await setup(plus);
  id = await buyAndLevel("superior");
  await assign(id, plus);
  await fuel(id);
  await action(id, "start");
  state = await cycles(id, 4);
  assert.equal(Number(state.storage.crystals), 157.5, "six black plus = 157.5 red/day");
  // Six Ancestral
  // : exactly 400 red/day and cap.
  const ancestrals = Array.from({ length: 6 }, (_, i) => pet(`anc${i}`, "mewtwo_ancestral", "mythic_shiny", "ancestral"));
  await setup(ancestrals);
  id = await buyAndLevel("superior");
  await assign(id, ancestrals);
  await fuel(id);
  await action(id, "start");
  state = await cycles(id, 4);

  assert.equal(Math.round(Number(state.storage.crystals) * 10) / 10, 400, "six ancestral = 400 red/day");
  const ancestralCollect = await action(id, "collect");
  assert.equal(Number(ancestralCollect.snapshot.idle.items.cr_red), 90400, "ancestral daily cap is collectable");
  // Common is 80%
  // and caps at 320.
  await setup(ancestrals);
  id = await buyAndLevel("common");
  await assign(id, ancestrals);
  await fuel(id);
  await action(id, "start");
  state = await cycles(id, 4);
  assert.equal(Math.round(Number(state.storage.crystals) * 10) / 10, 320, "common 80% cap");

  // No fuel
  // means no activity and no energy charge.
  await setup(epics);
  id = await buyAndLevel("superior");
  await assign(id, epics);
  await db.query("update public.game_saves set data=jsonb_set(jsonb_set(data,'{idle,bank,gold}','0'),'{idle,bank,crystals}','0') where user_id=$1", [uid]);
  await action(id, "start");
  const noFuel = (await action(id, "status")).state;
  assert.ok(noFuel.workers.every(w => w.work.activity === "rest" && w.work.restReason === "fuel"));
  assert.ok(noFuel.workers.every(w => w.energy === 100));

  // Fruit is
  // a temporary effect, not instant XP, and cannot stack.
  await setup([pet("fruit", "gengar", "epic")]);
  id = await buyAndLevel("superior");
  const firstFruit = await action(id, "fruit", { target: "trainer", fruit: "knowledge_fruit" });
  assert.equal(firstFruit.ok, true, JSON.stringify(firstFruit));
  const before = firstFruit.snapshot.idle.trainerXp;
  result = await action(id, "fruit", { target: "trainer", fruit: "knowledge_fruit_superior" });
  assert.equal(result.reason, "fruit_effect_active");
  assert.equal(firstFruit.snapshot.idle.trainerXp, before);
  assert.equal(firstFruit.snapshot.idle.buffs.fruitXpMult, 0.1);
  assert.ok(firstFruit.snapshot.idle.buffs.fruitXpUntil > Date.now());
  assert.ok(firstFruit.snapshot.idle.buffs.fruitXpUntil - Date.now() <= 3_600_000);
  // Expiry lets a new fruit apply, still without instant XP.
  await db.exec(`begin;
    insert into private.land_write_permits values('11111111-1111-4111-8111-111111111111',txid_current())
      on conflict(user_id) do update set transaction_id=excluded.transaction_id;
    update public.game_saves set data=jsonb_set(data,'{idle,buffs,fruitXpUntil}',
      to_jsonb((extract(epoch from clock_timestamp())*1000)::bigint-1000))
      where user_id='11111111-1111-4111-8111-111111111111';
    delete from private.land_write_permits where user_id='11111111-1111-4111-8111-111111111111';
  commit;`);
  const expiredFruit = await action(id, "fruit", { target: "trainer", fruit: "knowledge_fruit_superior" });
  assert.equal(expiredFruit.ok, true, JSON.stringify(expiredFruit));
  assert.equal(expiredFruit.snapshot.idle.buffs.fruitXpMult, 0.2);
  assert.equal(expiredFruit.snapshot.idle.trainerXp, before, "expired fruit never grants instant XP");
  assert.ok(expiredFruit.snapshot.idle.buffs.fruitXpUntil - Date.now() <= 3_600_000);
  // A training cycle
  // applies official pet XP and is capped by the account rule.
  const trainers = Array.from({ length: 6 }, (_, i) => pet(`train${i}`, "mew", "mythic", undefined, 10));
  await setup(trainers);
  id = await buyAndLevel("superior");
  await assign(id, trainers, "training");
  await fuel(id);
  await action(id, "start");
  state = await cycles(id, 1);
  assert.ok(Number(state.history[0].trainerLevels) > 0, "trainer Land XP is applied");
  assert.ok(Number(state.history[0].xp) > 0, "pet Land XP is applied");
  // Agricultural capacity
  // is persisted and capped per property.
  const farmers = Array.from({ length: 6 }, (_, i) =>
    pet(`farm${i}`, "venusaur_shiny", "epic"));
  await setup(farmers);
  id = await buyAndLevel("superior");
  await assign(id, farmers, "cultivation");
  await fuel(id);
  await action(id, "start");
  await db.query("update private.land_properties set agri_capacity=10 where user_id=$1 and land_id=$2", [uid, id]);
  state = await cycles(id, 4);
  const fruitTotal = Number(state.storage.knowledge_fruit ?? 0);
  assert.equal(fruitTotal, 10, "superior daily fruit cap persisted");
  assert.ok(Number(state.storage.knowledge_fruit_superior ?? 0) >= 0);
  assert.ok(state.history.some(h => Number(h.fruit) > 0), "farming report");

  await setup(farmers);
  id = await buyAndLevel("common");
  await assign(id, farmers, "cultivation");
  await fuel(id);
  await action(id, "start");
  await db.query("update private.land_properties set agri_capacity=5 where user_id=$1 and land_id=$2", [uid, id]);
  state = await cycles(id, 4);
  assert.equal(Number(state.storage.knowledge_fruit ?? 0), 5, "common daily fruit cap");
  // Training respects
  // the account-wide four-level Land cap.
  const trainers2 = Array.from({ length: 6 }, (_, i) => pet(`ancTrain${i}`, "mewtwo_ancestral", "mythic_shiny", "ancestral", 10));
  await setup(trainers2);
  id = await buyAndLevel("superior");
  await assign(id, trainers2, "training");
  await fuel(id);
  await action(id, "start");
  state = await cycles(id, 4);
  const trainerLevels = state.history.reduce((sum, h) => sum + Number(h.trainerLevels ?? 0), 0);
  assert.ok(trainerLevels >= 4, "account trainer XP cap applied");
  assert.ok(trainerLevels <= 4.0001, "account trainer XP cap not exceeded");

  // The trainer cap is account-wide across multiple properties.
  const multiA = Array.from({ length: 6 }, (_, i) => pet(`multiA${i}`, "mew", "mythic", undefined, 10));
  const multiB = Array.from({ length: 6 }, (_, i) => pet(`multiB${i}`, "mew", "mythic", undefined, 10));
  await setup([...multiA, ...multiB]);
  const buyA = await action("", "buy", { category: "superior", x: 500, y: 500 });
  const buyB = await action("", "buy", { category: "superior", x: 900, y: 500 });
  assert.equal(buyA.ok, true, JSON.stringify(buyA));
  assert.equal(buyB.ok, true, JSON.stringify(buyB));
  const landA = buyA.state.land_id, landB = buyB.state.land_id;
  for (const land of [landA, landB]) {
    await db.query("update private.land_properties set level=3,property=property||'{\"level\":3,\"status\":\"ready\",\"readyAt\":1}' where user_id=$1 and land_id=$2", [uid, land]);
  }
  await assign(landA, multiA, "training");
  await assign(landB, multiB, "training");
  await fuel(landA, 100000, 1000); await fuel(landB, 100000, 1000);
  assert.equal((await action(landA, "start")).ok, true);
  assert.equal((await action(landB, "start")).ok, true);
  const stateA = await cycles(landA, 4);
  const stateB = await cycles(landB, 4);
  const multiLevels = [...stateA.history, ...stateB.history].reduce((sum, h) => sum + Number(h.trainerLevels ?? 0), 0);
  assert.ok(multiLevels >= 4, "trainer XP from both Lands is aggregated");
  assert.ok(multiLevels <= 4.0001, "trainer XP cap is account-wide across Lands");

  // A second action with the same request must not double-apply.
  await setup(epics);
  id = await buyAndLevel("superior");
  const request = crypto.randomUUID();
  const version = (await db.query("select save_version from public.game_saves where user_id=$1", [uid])).rows[0].save_version;
  const first = (await db.query("select public.land_production_action($1,'status',$2,$3,'{}') r", [id, version, request])).rows[0].r;
  const second = (await db.query("select public.land_production_action($1,'status',$2,$3,'{}') r", [id, version, request])).rows[0].r;
  assert.equal(first.ok, true);
  assert.equal(second.reason, "already_applied");

  console.log("LAND 3.0: purchase, balance, caps, rarity, hungry assign/feed, six-class mining, synergy, Black Plus, Ancestral, common efficiency, fuel, fruit timer/expiry, multi-Land XP and idempotency passed");
} finally {
  await db.close();
}
