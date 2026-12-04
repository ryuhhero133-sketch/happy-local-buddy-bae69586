// Verify that applying 3.0 to an existing 2.0 property preserves it and moves
// workers outside the new rarity contract to safe rescue.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
if (!process.env.PGLITE_MODULE) throw new Error("Set PGLITE_MODULE to a temporary PGlite install.");
const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE).href);
const db = new PGlite();
const uid = "11111111-1111-4111-8111-111111111111";
try {
  await db.exec(`create schema auth;create schema private;create role anon;create role authenticated;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create table public.game_saves(user_id uuid primary key,data jsonb not null,save_version bigint not null default 1,updated_at timestamptz default now());`);
  await db.exec(readFileSync("supabase/migrations/20261204142411_land_production_centre.sql", "utf8"));
  const common = { uid: "legacy-common", species: "gengar", rarity: "rare", level: 12, xp: 4, hp: 10, maxHp: 10, fome: 42, lealdade: 77, traits: ["sabio"] };
  await db.query("insert into auth.users values($1)", [uid]);
  await db.query("insert into private.land_properties(user_id,land_id,property,level) values($1,'legacy','{\"id\":\"legacy\",\"level\":1,\"status\":\"ready\",\"plants\":[]}',1)", [uid]);
  await db.query("insert into private.land_workers(user_id,pet_uid,land_id,slot,pet,energy,activity) values($1,$2,'legacy',0,$3,55,'mining')",
    [uid, common.uid, JSON.stringify(common)]);
  await db.exec(readFileSync("supabase/migrations/20261205120000_land_system_3.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/20261205130000_land_common_price_200.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/20261205150000_land_assign_and_feed.sql", "utf8"));
  const property = (await db.query("select category,property from private.land_properties where user_id=$1", [uid])).rows[0];
  assert.equal(property.category, "superior", "legacy property defaults to superior, never repurchased");
  assert.equal(property.property.status, "ready");
  assert.equal((await db.query("select count(*)::int n from private.land_workers where user_id=$1", [uid])).rows[0].n, 0);
  const rescued = (await db.query("select r.pet,c.energy from private.land_rescue r join private.land_pet_care c on c.user_id=r.user_id and c.pet_uid=r.pet_uid where r.user_id=$1 and r.pet_uid=$2", [uid, common.uid])).rows[0];
  assert.equal(rescued.pet.xp, 4); assert.equal(rescued.pet.fome, 42); assert.equal(rescued.energy, 55);
  console.log("LAND 3.0 migration: legacy property preserved and ineligible worker rescued with XP/care intact");
} finally { await db.close(); }
