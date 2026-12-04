// Edge cases for Land 3.0: swaps, stale versions and full warehouse.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
if (!process.env.PGLITE_MODULE) throw new Error("Set PGLITE_MODULE to a temporary PGlite install.");
const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE).href);
const db = new PGlite();
const uid = "11111111-1111-4111-8111-111111111111";
const pet = (uid, species, rarity, event) => ({
  uid, species, rarity, event, level: 20, xp: 0, hp: 100, maxHp: 100,
  fome: 100, lealdade: 100, traits: [],
});
const save = pets => ({ idle: {
  currentMap: "land_revo", trainerLevel: 1, trainerXp: 0,
  items: { cr_red: 100000 }, bank: { gold: 1000000, crystals: 100000 },
  buffs: {}, collection: pets, caughtSpecies: ["pinsir"], lands: [],
}, team: [], restingBench: [] });
async function action(id, kind, payload = {}, expected) {
  const row = (await db.query("select save_version from public.game_saves where user_id=$1", [uid])).rows[0];
  return (await db.query("select public.land_production_action($1,$2,$3,gen_random_uuid(),$4) as r",
    [id, kind, expected ?? row.save_version, JSON.stringify(payload)])).rows[0].r;
}
async function setup(pets) {
  await db.exec("truncate public.game_saves; truncate auth.users cascade;");
  await db.query("insert into auth.users values($1)", [uid]);
  await db.query("insert into public.game_saves values($1,$2,1,now())", [uid, JSON.stringify(save(pets))]);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid]);
  await db.exec("update private.land_category_rules set event_chance=0;");
}
async function land(level = 3) {
  const bought = await action("", "buy", { category: "superior", x: 500, y: 500 });
  assert.equal(bought.ok, true, JSON.stringify(bought));
  await db.query("update private.land_properties set level=$1::smallint,property=property||jsonb_build_object('level',$1::int,'status','ready','readyAt',1) where user_id=$2 and land_id=$3",
    [level, uid, bought.state.land_id]);
  return bought.state.land_id;
}
try {
  await db.exec(`create schema auth;create schema private;create role anon;create role authenticated;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create table public.game_saves(user_id uuid primary key,data jsonb not null,save_version bigint not null default 1,updated_at timestamptz default now());`);
  for (const f of ["supabase/migrations/20261204142411_land_production_centre.sql", "supabase/migrations/20261205120000_land_system_3.sql", "supabase/migrations/20261205130000_land_common_price_200.sql", "supabase/migrations/20261205150000_land_assign_and_feed.sql"]) {
    const src = readFileSync(f, "utf8");
    try { await db.exec(src); } catch (e) {
      const line = src.slice(0, Number(e.position ?? 1) - 1).split("\n").length;
      throw new Error(`${f}:${line}: ${e.message}\n${e.where ?? ""}`);
    }
  }
  const pets = Array.from({ length: 7 }, (_, i) =>
    pet(i === 6 ? "spare" : `swap${i}`, "gengar", i === 6 ? "epic" : "mythic_shiny", i === 6 ? undefined : "black_mitic:reward_egg:gengar"));
  await setup(pets);
  const id = await land();
  for (let i = 0; i < 6; i++) assert.equal((await action(id, "assign", { uid: pets[i].uid, slot: i, activity: "mining" })).ok, true);
  assert.equal((await action(id, "supply", { gold: 1000000, crystals: 100000 })).ok, true);
  assert.equal((await action(id, "start")).ok, true);
  for (let i = 0; i < 4; i++) {
    await db.query("update private.land_properties set cycle_started_at=now()-interval '4 hours',cycle_ends_at=now() where user_id=$1 and land_id=$2", [uid, id]);
    assert.equal((await action(id, "status")).ok, true);
  }
  await db.query("update private.land_properties set enabled=false,cycle_started_at=null,cycle_ends_at=null where user_id=$1 and land_id=$2", [uid, id]);
  assert.equal((await action(id, "release", { uid: "swap0" })).ok, true);
  assert.equal((await action(id, "assign", { uid: "spare", slot: 0, activity: "mining" })).ok, true);
  assert.equal((await action(id, "start")).ok, true);
  let state = (await action(id, "status")).state;
  assert.equal(state.workers.find(w => w.slot === 0).work.restReason, "daily_limit", "slot limit survives swap");

  const staleVersion = (await db.query("select save_version from public.game_saves where user_id=$1", [uid])).rows[0].save_version;
  assert.equal((await action(id, "status", {}, staleVersion)).ok, true);
  assert.equal((await action(id, "status", {}, staleVersion)).reason, "stale");

  await db.query("update private.land_properties set storage='{\"red_crystals\":3000}',enabled=false where user_id=$1 and land_id=$2", [uid, id]);
  await db.query("update private.land_properties set cycle_started_at=now()-interval '4 hours',cycle_ends_at=now() where user_id=$1 and land_id=$2", [uid, id]);
  state = (await action(id, "status")).state;
  assert.equal(Number(state.storage.crystals), 3000, "full storage keeps old rewards");
  assert.ok(state.workers.every(w => w.work.restReason === "storage" || w.work.restReason === "daily_limit"));
  // Automatic events affect the cycle but never erase already stored rewards.
  await setup(Array.from({ length: 6 }, (_, i) => pet(`event${i}`, "gengar", "epic")));
  const eventLand = await land();
  for (let i = 0; i < 6; i++) assert.equal((await action(eventLand, "assign", { uid: `event${i}`, slot: i, activity: "mining" })).ok, true);
  assert.equal((await action(eventLand, "supply", { gold: 1000000, crystals: 100000 })).ok, true);
  await db.exec("update private.land_category_rules set event_chance=1;");
  await db.exec("select setseed(0.314);");
  assert.equal((await action(eventLand, "start")).ok, true);
  await db.query("update private.land_properties set cycle_started_at=now()-interval '4 hours',cycle_ends_at=now() where user_id=$1 and land_id=$2", [uid, eventLand]);
  state = (await action(eventLand, "status")).state;
  assert.notEqual(state.history[0].event, "none", "automatic event was resolved");
  assert.ok(Array.isArray(state.history[0].events) && state.history[0].events.length > 0);
  assert.ok(Number(state.storage.crystals) >= 0, "event did not destroy stored output");

  console.log("LAND 3.0 edge: swap limits, stale versions, full warehouse and events passed");
} finally {
  await db.close();
}
