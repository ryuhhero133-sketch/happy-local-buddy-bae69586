// Run with PGLITE_MODULE pointing to a temporary @electric-sql/pglite install.
// No project dependency or remote player data is needed.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const modulePath = process.env.PGLITE_MODULE;
if (!modulePath) throw new Error("Set PGLITE_MODULE to @electric-sql/pglite/dist/index.js");
const { PGlite } = await import(pathToFileURL(modulePath).href);
const db = new PGlite();
const sql = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const execFile = async file => {
  const source = sql(file);
  try { return await db.exec(source); }
  catch (error) {
    const line = source.slice(0, Number(error.position ?? 1) - 1).split("\n").length;
    throw new Error(`${file}:${line}: ${error.code}: ${error.message}\n${error.where ?? ""}`);
  }
};
try {
  await db.exec(`
    create schema auth; create schema private;
    create role anon; create role authenticated; create role service_role;
    create table public.profiles(id uuid primary key,username text);
    create table public.ranked_leaderboard(id int); create table public.ranked_seasons(id int);
    create table auth.users(id uuid primary key, email text, raw_user_meta_data jsonb, raw_app_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to authenticated;
    create table public.game_saves(user_id uuid primary key references auth.users(id),
      data jsonb not null, save_version bigint not null default 1, updated_at timestamptz not null default now());
    grant select on public.game_saves to authenticated;
    alter table public.game_saves enable row level security;
    create policy owner on public.game_saves for select to authenticated using(user_id=auth.uid());
    create function private.red_crystal_cash_nonnegative_int(v jsonb, cap bigint)
      returns bigint language sql immutable as $$
        select case when jsonb_typeof(v)='number' then least(cap,greatest(0,floor((v#>>'{}')::numeric)))::bigint else 0 end
      $$;
    create function private.test_updated_at() returns trigger language plpgsql as
      $$begin new.updated_at:=now(); return new; end$$;
    create trigger test_updated_at before update on public.game_saves for each row execute function private.test_updated_at();
    create table private.reward_code_uses(user_id uuid references auth.users(id) on delete cascade,
      code text not null, uses integer not null default 0, primary key(user_id, code));
  `);
  for (const file of [
    "supabase/migrations/20261121170000_secure_marketplace_and_global_ranking.sql",
    "supabase/migrations/20261125111543_public_pokemon_marketplace.sql",
    "supabase/migrations/20261202112635_market_red_crystal_currency.sql",
    "supabase/migrations/20261129114215_offline_farm_claim_guard.sql",
    "supabase/migrations/20261129160000_offline_farm_gold.sql",
    "supabase/migrations/20261129114218_black_mitic_lab_shop.sql",
    "supabase/migrations/20261129122348_black_mitic_two_ticket_bundle.sql",
    "supabase/migrations/20261129143229_black_mitic_seven_species_catalog.sql",
    "supabase/migrations/20261129155200_black_mitic_thirty_limit.sql",
    "supabase/migrations/20261129185615_reward_code_black_mitic_4_tickets.sql",
    "supabase/migrations/20261202002449_shiny_main_quest_capture_chests.sql",
    "supabase/migrations/20261202112629_shiny_main_quest_map_seals.sql",
    "supabase/migrations/20261204142411_land_production_centre.sql",
    "supabase/migrations/20261205120000_land_system_3.sql",
    "supabase/migrations/20261205130000_land_common_price_200.sql",
    "supabase/migrations/20261205150000_land_assign_and_feed.sql",
    "supabase/migrations/20261205160000_land_common_ticket.sql",
    "supabase/migrations/20261205190000_land_live_fruits_and_supplies.sql",
    "supabase/migrations/20261205200000_land_species_identity_catalog.sql",
    "supabase/migrations/20261205210000_red_crystal_reward_codes.sql",
    "supabase/migrations/20261208120000_black_mitic_lab_price_20000.sql",
    "supabase/migrations/20261121210000_global_single_use_ancestral_and_vip_vouchers.sql",
    "supabase/migrations/20261209223727_knowledge_bundle_global_voucher.sql",
  ]) await execFile(file);
  // The reward-code RPC is additive; keep the existing SQL suites running with it.
  for (const file of ["scripts/offlineFarm.integration.sql", "scripts/blackMiticLab.integration.sql", "scripts/rewardCodeBlackMitic4.integration.sql", "scripts/shinyMainQuest.integration.sql", "scripts/knowledgeRewardVoucher.integration.sql"]) {
    const result = await execFile(file);
    console.log(file, result.flatMap((entry) => entry.rows).filter(Boolean));
  }
} finally {
  await db.close();
}
