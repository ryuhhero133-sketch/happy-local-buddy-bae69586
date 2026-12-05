// Real PostgreSQL locally; never grants rewards to real accounts.
import assert from "node:assert/strict";
import { createLandLiveTestDb } from "./landLiveDb.mjs";
const db = await createLandLiveTestDb();
const seller = "11111111-2222-4333-8444-555555555555";
const buyer = "22222222-2222-4333-8444-555555555555";
const pet = (uid, species, rarity) => ({ uid, species, rarity, level: 20, xp: 15, hp: 100, maxHp: 100, fome: 100, lealdade: 100, traits: [] });
const fixtures = [pet("rare", "pidgey", "rare"), pet("epic", "gengar", "epic"), pet("shiny", "venusaur_shiny", "epic"), pet("water", "squirtle", "epic"), pet("farmer", "venusaur", "epic")];
const save = pets => ({ idle: { currentMap: "land_revo", items: { cr_red: 20000, pokeball: 60 }, bank: { gold: 100000, crystals: 1000 }, collection: pets, buffs: {}, trainerLevel: 1, trainerXp: 20, caughtSpecies: [] }, team: [pet("leader", "pikachu", "epic")], restingBench: [pet("bench", "gengar", "epic")] });
const saved = async uid => (await db.query("select data, save_version from public.game_saves where user_id=$1", [uid])).rows[0];
const as = uid => db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid]);
async function action(uid, id, kind, payload = {}, expected, request) {
  await as(uid);
  const version = expected ?? (await saved(uid)).save_version;
  await db.exec("set role authenticated");
  try {
    return (await db.query("select public.land_production_action($1,$2,$3,$4,$5) as r",
      [id, kind, version, request ?? crypto.randomUUID(), JSON.stringify(payload)])).rows[0].r;
  } finally { await db.exec("reset role"); }
}
async function redeemRedCode(uid, code, expected) {
  await as(uid);
  const version = expected ?? (await saved(uid)).save_version;
  await db.exec("set role authenticated");
  try {
    return (await db.query("select public.redeem_red_crystal_code($1,$2) as r", [code, version])).rows[0].r;
  } finally { await db.exec("reset role"); }
}
try {
  await db.exec("update private.land_category_rules set event_chance=0;");
  for (const [uid, pets] of [[seller, fixtures], [buyer, []]]) {
    await db.query("insert into auth.users values($1)", [uid]);
    await db.query("insert into public.profiles values($1,'Local QA')", [uid]);
    await db.query("insert into public.game_saves(user_id,data) values($1,$2)", [uid, JSON.stringify(save(pets))]);
  }
  const red200Test = "CRISTAL200TESTTESTTESTTESTTEST";
  const red12kTest = "CRISTAL12KTESTTESTTESTTESTTEST";
  await db.query(`insert into private.red_crystal_reward_codes(code_hash,reward_qty) values
    (encode(sha256(convert_to($1,'UTF8')),'hex'),200),
    (encode(sha256(convert_to($2,'UTF8')),'hex'),12000)`, [red200Test, red12kTest]);
  let codeResult = await redeemRedCode(seller, red200Test);
  assert.equal(codeResult.ok, true, JSON.stringify(codeResult));
  assert.equal(codeResult.item_id, "cr_red");
  assert.equal(codeResult.item_qty, 20200);
  assert.equal(codeResult.reward_qty, 200);
  assert.equal(codeResult.uses_remaining, 0);
  assert.equal((await saved(seller)).data.idle.items.cr_red, 20200);
  assert.equal((await saved(seller)).data.idle.redeemedCodes[red200Test], true);
  assert.equal((await redeemRedCode(seller, red200Test)).reason, "invalid_or_used");
  assert.equal((await saved(seller)).data.idle.items.cr_red, 20200);
  assert.equal((await redeemRedCode(buyer, "CRISTAL200AAAAAAAAAAAAAAAAAAAA")).reason, "invalid_or_used");
  assert.equal((await redeemRedCode(buyer, red12kTest, 0)).reason, "stale");
  codeResult = await redeemRedCode(buyer, red12kTest);
  assert.equal(codeResult.ok, true, JSON.stringify(codeResult));
  assert.equal(codeResult.item_qty, 32000);
  assert.equal(codeResult.reward_qty, 12000);
  assert.equal((await saved(buyer)).data.idle.items.cr_red, 32000);
  assert.equal((await redeemRedCode(buyer, red12kTest)).reason, "invalid_or_used");
  await db.exec("set role anon");
  await assert.rejects(db.query("select public.redeem_red_crystal_code('CRISTAL200TESTTESTTESTTESTTEST',1)"), /permission denied/);
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub','',false)");
  // Synthetic inventory is created only in this disposable engine.
  await db.exec(`insert into private.land_write_permits values('${seller}',txid_current()),('${buyer}',txid_current());
    update public.game_saves set data=jsonb_set(data,'{idle,items}',data#>'{idle,items}'||'{"knowledge_fruit":10,"knowledge_fruit_superior":2}');
    delete from private.land_write_permits;`);
  let r = await action(seller, "", "buy", { category: "common", x: 500, y: 500 });
  assert.equal(r.ok, true, JSON.stringify(r));
  const id = r.state.land_id;
  await db.query("update private.land_properties set level=3,property=property||'{\"level\":3,\"status\":\"ready\"}' where user_id=$1", [seller]);
  assert.equal((await action(buyer, id, "shop", { product: "tools" })).reason, "not_owner");
  r = await action(seller, id, "assign", { slot: 0, uid: "rare", activity: "cultivation" });
  assert.equal(r.reason, "land_rare_gold_only");
  r = await action(seller, id, "assign", { slot: 0, uid: "rare", activity: "mining" });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal((await action(seller, id, "plan", { assignments: [{ uid: "rare", activity: "training" }] })).reason, "land_rare_gold_only");
  await action(seller, id, "assign", { slot: 1, uid: "epic", activity: "mining" });
  await action(seller, id, "assign", { slot: 2, uid: "shiny", activity: "cultivation" });
  await action(seller, id, "assign", { slot: 3, uid: "water", activity: "irrigation" });
  await action(seller, id, "assign", { slot: 4, uid: "farmer", activity: "cultivation" });
  const goldBefore = (await saved(seller)).data.idle.bank.gold;
  r = await action(seller, id, "start");
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.snapshot.idle.bank.gold, goldBefore, "start never debits bank silently");
  assert.ok(r.state.workers.every(w => w.work.restReason === "fuel"), "no free production without fuel");
  assert.ok(r.state.workers.every(w => w.work.requiredGold > 0), "paused workers explain required costs");
  await action(seller, id, "stop");
  // End the empty cycle without resetting daily limits/energy.
  await db.query("update private.land_properties set cycle_started_at=now()-interval '4h',cycle_ends_at=now()-interval '1 second' where land_id=$1", [id]);
  await action(seller, id, "status");
  const purchase = crypto.randomUUID();
  r = await action(seller, id, "shop", { product: "tools" }, undefined, purchase);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.snapshot.idle.bank.gold, goldBefore-2000);
  assert.equal(r.state.fuel.gold, 2000);
  assert.equal((await action(seller, id, "shop", { product: "tools" }, undefined, purchase)).reason, "already_applied");
  assert.equal((await saved(seller)).data.idle.bank.gold, goldBefore-2000);
  r = await action(seller, id, "shop", { product: "free" });
  assert.equal(r.reason, "land_invalid_request");
  await action(seller, id, "supply", { crystals: 50 });
  r = await action(seller, id, "start");
  const rare = r.state.workers.find(w => w.pet_uid === "rare");
  assert.equal(rare.work.gold, 80); // common efficiency
  assert.equal(rare.work.red, 0);
  assert.equal(rare.work.normalCrystals, 0);
  assert.equal(rare.work.rareChance ?? 0, 0);
  assert.equal(r.state.workers.find(w => w.pet_uid === "shiny").work.superiorChance, .20);
  assert.equal(r.state.workers.find(w => w.pet_uid === "farmer").work.superiorChance, 0, "only Shiny farmers create Superior fruit");
  assert.ok(r.state.workers.find(w => w.pet_uid === "epic").work.red > 0);
  assert.ok(r.state.workers.find(w => w.pet_uid === "water").work.costGold > 0);
  await action(seller, id, "stop");
  await db.query("update private.land_properties set cycle_started_at=now()-interval '4h',cycle_ends_at=now()-interval '1 second' where land_id=$1", [id]);
  r = await action(seller, id, "status");
  assert.ok(r.state.storage.gold > 0 && r.state.storage.normalCrystals > 0 && r.state.storage.crystals > 0);
  assert.ok(Object.hasOwn(r.state.storage, "knowledge_fruit_superior"));

  // Fruit can be used without a Land; no instant XP, no stacking or double-spend.
  const request = crypto.randomUUID();
  r = await action(buyer, "", "fruit", { fruit: "knowledge_fruit", target: "trainer" }, undefined, request);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.state, null);
  assert.equal(r.snapshot.idle.buffs.fruitXpMult, .20);
  assert.ok(Math.abs(r.snapshot.idle.buffs.fruitXpUntil-Date.now()-3600000) < 30000);
  assert.equal(r.snapshot.idle.trainerXp, 20);
  assert.equal(r.snapshot.idle.items.knowledge_fruit, 9);
  assert.equal((await action(buyer, "", "fruit", { target: "trainer" }, undefined, request)).reason, "already_applied");
  assert.equal((await action(buyer, "", "fruit", { target: "trainer" })).reason, "fruit_effect_active");
  r = await action(buyer, "", "fruit", { fruit: "knowledge_fruit_superior", target: "leader" });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.snapshot.team[0].fruitXpMult, .30);
  assert.equal(r.snapshot.team[0].xp, 15);
  const expiry = r.snapshot.team[0].fruitXpUntil;
  // Cross-array checkpoint: preserve buff but never permit client inflation.
  const moved = structuredClone(r.snapshot);
  moved.idle.collection.push({ ...moved.team[0], fruitXpMult: .99, fruitXpUntil: expiry+86400000 });
  moved.team = [];
  moved.idle.items.knowledge_fruit = 999;
  await db.query("update public.game_saves set data=$2 where user_id=$1", [buyer, JSON.stringify(moved)]);
  assert.equal((await saved(buyer)).data.idle.collection[0].fruitXpUntil, expiry);
  assert.equal((await saved(buyer)).data.idle.collection[0].fruitXpMult, .30);
  assert.equal((await saved(buyer)).data.idle.items.knowledge_fruit, 9);
  r = await action(buyer, "", "fuse");
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.snapshot.idle.items.knowledge_fruit, 6);
  assert.equal(r.snapshot.idle.items.knowledge_fruit_superior, 2);
  assert.equal(r.snapshot.idle.bank.gold, 95000);
  assert.equal((await action(buyer, "", "fuse", {}, 0)).reason, "stale");
  r = await action(buyer, "", "fruit", { fruit: "knowledge_fruit", target: "bench" });
  assert.equal(r.snapshot.restingBench[0].fruitXpMult, .20);
  assert.equal(r.snapshot.restingBench[0].xp, 15);
  assert.equal((await action(buyer, "", "fruit", { fruit: "knowledge_fruit", target: "missing" })).reason, "land_pokemon_unavailable");
  assert.equal((await action(buyer, "", "fruit", { fruit: "knowledge_fruit", target: "trainer", qty: 2 })).reason, "land_invalid_request");
  // Simulate the server timer expiring, not a client clock change.
  await db.exec("begin");
  await db.query("insert into private.land_write_permits values($1,txid_current())", [buyer]);
  await db.query("update public.game_saves set data=jsonb_set(data,'{idle,buffs,fruitXpUntil}','1') where user_id=$1", [buyer]);
  await db.query("delete from private.land_write_permits where user_id=$1", [buyer]);
  await db.exec("commit");
  r = await action(buyer, "", "fruit", { fruit: "knowledge_fruit_superior", target: "trainer" });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.snapshot.idle.buffs.fruitXpMult, .30);
  assert.equal(r.snapshot.idle.trainerXp, 20);
  const beforeFailure = await saved(buyer);
  await db.exec("begin");
  await db.query("update public.game_saves set data=jsonb_set(data,'{idle,bank,gold}','0') where user_id=$1", [buyer]);
  assert.equal((await action(buyer, "", "fuse")).reason, "land_fusion_gold_required");
  assert.equal((await saved(buyer)).data.idle.items.knowledge_fruit, beforeFailure.data.idle.items.knowledge_fruit);
  await db.exec("rollback");

  // Existing marketplace escrow, cancellation, purchase and payout all preserve fruit.
  await as(seller);
  await db.exec("set role authenticated");
  let listed = (await db.query("select public.market_list_item('knowledge_fruit',2,123,'gold',$1) as r", [(await saved(seller)).save_version])).rows[0].r;
  assert.equal(listed.ok, true, JSON.stringify(listed));
  assert.equal((await saved(seller)).data.idle.items.knowledge_fruit, 8);
  let cancelled = (await db.query("select public.market_cancel_listing($1,$2) as r", [listed.listing_id, (await saved(seller)).save_version])).rows[0].r;
  assert.equal(cancelled.ok, true, JSON.stringify(cancelled));
  assert.equal((await saved(seller)).data.idle.items.knowledge_fruit, 10);
  listed = (await db.query("select public.market_list_item('knowledge_fruit_superior',1,123,'gold',$1) as r", [(await saved(seller)).save_version])).rows[0].r;
  assert.equal(listed.ok, true, JSON.stringify(listed));
  await as(buyer);
  const bought = (await db.query("select public.market_buy_item($1,$2) as r", [listed.listing_id, (await saved(buyer)).save_version])).rows[0].r;
  await db.exec("reset role");
  assert.equal(bought.ok, true, JSON.stringify(bought));
  assert.equal((await saved(buyer)).data.idle.items.knowledge_fruit_superior, 2);
  assert.equal((await saved(seller)).data.idle.items.knowledge_fruit_superior, 1);
  await db.exec("set role authenticated");
  assert.equal((await db.query("select public.market_buy_item($1,$2) as r", [listed.listing_id, (await saved(buyer)).save_version])).rows[0].r.reason, "listing_unavailable");
  await db.exec("reset role");
  assert.equal((await db.query("select count(*)::int as n from private.land_write_permits")).rows[0].n, 0);
  await db.exec("set role anon");
  await assert.rejects(db.query("select public.land_production_action('','fuse',1,gen_random_uuid(),'{}')"), /permission denied/);
  await db.exec("reset role");
  console.log("PASS: rare gold-only, explicit fuel/shop, Shiny crops, 20/30% buffs, transfer guards, fusion, fruit marketplace and two single-use red crystal codes.");
} finally { await db.close(); }
