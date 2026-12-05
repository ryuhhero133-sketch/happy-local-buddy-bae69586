// Local QA only. Calls the real migration in an in-memory PostgreSQL engine.
// No Supabase credentials, production accounts or fabricated reward handlers.
import { createServer } from "node:http";
import { createLandLiveTestDb } from "./landLiveDb.mjs";
const db = await createLandLiveTestDb();
const uid = "11111111-2222-4333-8444-555555555555";
await db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid]);
await db.query("insert into auth.users values($1)", [uid]);
const pets = [
  { species: "gengar", rarity: "mythic_shiny", event: "black_mitic:reward_egg:gengar" },
  { species: "gengar", rarity: "mythic_shiny", event: "black_mitic_plus:fire" },
  { species: "onix", rarity: "rare" },
  { species: "feraligatr", rarity: "epic" },
  { species: "mewtwo_ancestral", rarity: "mythic_shiny", event: "ancestral" },
  { species: "venusaur_shiny", rarity: "epic" },
].map((entry, i) => ({
  ...entry, uid: `preview-${i}`, level: 20, xp: 0, capturedAt: Date.now(), traits: [], fome: 100, lealdade: 100,
}));
await db.query("insert into public.game_saves values($1,$2,1,now())", [uid, JSON.stringify({
  idle: { currentMap: "land_revo", items: { cr_red: 20000, pokeball: 60, greatball: 25, ultraball: 10 },
    bank: { crystals: 100000, gold: 1000000 }, collection: pets, buffs: {}, trainerLevel: 1, trainerXp: 0,
    caughtSpecies: ["pinsir", "caterpie", "metapod", "butterfree", "weedle", "kakuna"] },
  team: [], restingBench: [],
})]);
async function action(id, kind, payload = {}, expectedVersion) {
  const row = (await db.query("select save_version from public.game_saves where user_id=$1", [uid])).rows[0];
  await db.exec("set role authenticated");
  try {
    return (await db.query("select public.land_production_action($1,$2,$3,gen_random_uuid(),$4) as result",
      [id, kind, expectedVersion ?? row.save_version, JSON.stringify(payload)])).rows[0].result;
  } finally { await db.exec("reset role"); }
}
let result = await action("", "buy", { category: "superior", x: 500, y: 500 });
const id = result.state.land_id;
await db.query("update private.land_properties set level=3,property=property||'{\"level\":3,\"status\":\"ready\",\"readyAt\":1}' where user_id=$1", [uid]);
for (const [slot, activity] of ["mining", "mining", "mining", "irrigation", "training", "cultivation"].entries()) {
  await action(id, "assign", { uid: pets[slot].uid, slot, activity });
}
await action(id, "supply", { gold: 100000, crystals: 1000 });
await db.exec(`begin;
  insert into private.land_write_permits values('${uid}',txid_current());
  update public.game_saves set data=jsonb_set(data,'{idle,items}',data#>'{idle,items}'||'{"knowledge_fruit":8,"knowledge_fruit_superior":2}') where user_id='${uid}';
  delete from private.land_write_permits where user_id='${uid}';
commit;`);
await action(id, "deposit", { ball: "pokeball", qty: 30 });
await action(id, "capture", { enabled: true, minRarity: "common", targets: [], priority: ["pokeball"] });
await action(id, "start");
await db.query("update private.land_properties set cycle_started_at=now()-interval '10 hours',cycle_ends_at=now()-interval '6 hours' where user_id=$1", [uid]);
await action(id, "status");
await db.query("update private.land_properties set cycle_started_at=now()-interval '3 hours',cycle_ends_at=now()+interval '1 hour' where user_id=$1", [uid]);
let queue = Promise.resolve();
const server = createServer((req, res) => {
  if (!req.url.startsWith("/__land-test")) { res.writeHead(404); res.end(); return; }
  if (req.method === "GET") {
    queue = queue.then(async () => {
      const snapshot = (await db.query("select data,save_version from public.game_saves where user_id=$1", [uid])).rows[0];
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ landId: id, snapshot: snapshot.data, serverVersion: snapshot.save_version }));
    }).catch(e => { res.writeHead(500); res.end(JSON.stringify({ error: e.message })); });
    return;
  }
  let body = "";
  req.on("data", chunk => { body += chunk; if (body.length > 15000) req.destroy(); });
  req.on("end", () => {
    queue = queue.then(async () => {
      try {
        const input = JSON.parse(body);
        const result = await action(id, input.action, input.payload, input.expectedVersion);
        res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(result));
      } catch (e) { res.writeHead(400, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error: e.message })); }
    });
  });
});
server.listen(5177, "127.0.0.1", () => console.log("Local PostgreSQL Land QA: http://127.0.0.1:5177/__land-test"));
