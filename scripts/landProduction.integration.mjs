// Entirely local PostgreSQL engine; no production data or credentials.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
if (!process.env.PGLITE_MODULE) throw new Error("Set PGLITE_MODULE to a temporary PGlite install.");
const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE).href);
const read = name => readFileSync(new URL(`../${name}`, import.meta.url), "utf8");
export async function createLandTestDb(includeV3 = false) {
  const db = new PGlite();
  await db.exec(`
    create schema auth; create schema private;
    create role anon; create role authenticated;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    create table public.game_saves(user_id uuid primary key references auth.users(id),
      data jsonb not null, save_version bigint not null default 1, updated_at timestamptz default now());
    alter table public.game_saves enable row level security;
    grant select on public.game_saves to authenticated;
    create policy owner on public.game_saves for select to authenticated using (user_id=(select auth.uid()));
  `);
  // Actual deployed caps trigger, not a permissive approximation.
  const caps = read("supabase/migrations/20260923120000_revo_secure_checkpoints.sql");
  const capsStart = caps.indexOf("create or replace function public.enforce_game_save_caps()");
  const capsEnd = caps.indexOf("for each row execute function public.enforce_game_save_caps();", capsStart)
    + "for each row execute function public.enforce_game_save_caps();".length;
  if (capsStart < 0 || capsEnd <= capsStart) throw new Error("Caps migration not found");
  await db.exec(caps.slice(capsStart, capsEnd));
  await db.exec(read("supabase/migrations/20261204142411_land_production_centre.sql"));
  if (includeV3) {
    await db.exec(read("supabase/migrations/20261205120000_land_system_3.sql"));
    await db.exec(read("supabase/migrations/20261205130000_land_common_price_200.sql"));
    await db.exec(read("supabase/migrations/20261205150000_land_assign_and_feed.sql"));
  }
  return db;
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
 const db = await createLandTestDb();
 try {
  for (const file of [
    "scripts/landProduction.integration.sql",
    "scripts/landProductionSafety.integration.sql",
  ]) {
    const source = read(file);
    try {
      const results = await db.exec(source);
      console.log(file, results.flatMap(result => result.rows ?? []));
    } catch (e) {
      const line = source.slice(0, Number(e.position ?? 1) - 1).split("\n").length;
      throw new Error(`${file}:${line}: ${e.message}\n${e.where ?? ""}`);
    }
  }
 } finally { await db.close(); }
}
