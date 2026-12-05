import { readFileSync } from "node:fs";
import { createLandTestDb } from "./landProduction.integration.mjs";
// Disposable local database shared by integration tests and the UI preview.
export async function createLandLiveTestDb() {
  const db = await createLandTestDb(true);
  await db.exec(`create role service_role; create table public.profiles(id uuid primary key,username text);
    create table public.ranked_leaderboard(id int); create table public.ranked_seasons(id int);`);
  for (const file of [
    "20261121170000_secure_marketplace_and_global_ranking.sql",
    "20261125111543_public_pokemon_marketplace.sql",
    "20261202112635_market_red_crystal_currency.sql",
    "20261205160000_land_common_ticket.sql",
    "20261205190000_land_live_fruits_and_supplies.sql",
    "20261205200000_land_species_identity_catalog.sql",
    "20261205210000_red_crystal_reward_codes.sql",
  ]) {
    try { await db.exec(readFileSync(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8")); }
    catch (e) { await db.close(); throw new Error(`${file}: ${e.message}\n${e.where ?? ""}`); }
  }
  return db;
}
