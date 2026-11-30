// Local PostgreSQL only. No network, production accounts, or copied player saves.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { pathToFileURL } from "node:url";

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const migration = read("supabase/migrations/20261130181244_ranked_live_account_eligibility.sql");

test("ranking eligibility uses only trusted metadata and keeps the snapshot schedule", () => {
  assert.match(migration, /raw_app_meta_data @>/);
  assert.doesNotMatch(migration, /raw_user_meta_data|cron\.schedule|create trigger|alter table public\.game_saves/i);
  assert.match(migration, /join auth\.users u on u\.id = r\.user_id/);
  assert.match(migration, /caller\.id = \(select auth\.uid\(\)\)/);
  assert.match(migration, /revoke all on table public\.ranked_snapshot from public, anon, authenticated/);
});

test("Postgres: deleted, banned and server-marked test accounts never reach the ranked RPC", {
  skip: !process.env.PGLITE_MODULE,
  timeout: 120000,
}, async t => {
  const { PGlite } = await import(pathToFileURL(process.env.PGLITE_MODULE).href);
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users (
      id uuid primary key, banned_until timestamptz, deleted_at timestamptz,
      raw_app_meta_data jsonb, raw_user_meta_data jsonb
    );
    create function auth.uid() returns uuid language sql stable as
      $$select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid$$;
    create table public.profiles(id uuid primary key, username text);
    create table public.game_saves(
      user_id uuid primary key, data jsonb, updated_at timestamptz default now()
    );
    grant usage on schema auth to authenticated;
  `);
  const baseline = read("supabase/migrations/20261126130000_ranked_snapshot_6h.sql")
    .replace("create extension if not exists pg_cron;", "")
    .split("-- Regera às")[0];
  await db.exec(baseline);
  await db.exec(migration);
  await db.exec(migration); // Reapplying must not duplicate predicates.

  const ids = Object.fromEntries(
    ["caller", "normal", "banned", "deleted", "test", "lateTest", "untrusted", "expiredBan"]
      .map(key => [key, randomUUID()]),
  );
  for (const [name, id] of Object.entries(ids)) {
    await db.query("insert into auth.users(id) values($1)", [id]);
    await db.query("insert into public.profiles values($1,$2)", [id, name]);
    await db.query("insert into public.game_saves(user_id,data) values($1,$2)", [
      id, JSON.stringify({ idle: { trainerLevel: 10, craftPoints: 1 } }),
    ]);
  }
  await db.query("update auth.users set raw_app_meta_data=$2 where id=$1", [
    ids.test, JSON.stringify({ exclude_from_ranked: true }),
  ]);
  await db.query("update auth.users set raw_user_meta_data=$2 where id=$1", [
    ids.test, JSON.stringify({ exclude_from_ranked: false }),
  ]);
  // User-controlled metadata must never grant ranked eligibility/exemption.
  await db.query("update auth.users set raw_user_meta_data=$2 where id=$1", [
    ids.untrusted, JSON.stringify({ exclude_from_ranked: true }),
  ]);
  await db.query("update auth.users set banned_until=now()-interval '1 day' where id=$1", [ids.expiredBan]);
  await db.query("select public.refresh_global_ranked_snapshot()");
  const before = (await db.query("select * from public.ranked_snapshot order by rank_position")).rows;
  assert.ok(!before.some(r => r.user_id === ids.test), "server-marked test excluded at refresh");
  assert.ok(before.some(r => r.user_id === ids.untrusted), "user metadata cannot control eligibility");

  // Change account status AFTER refresh: no wait for the next six-hour job.
  await db.query("update auth.users set banned_until=now()+interval '1 day' where id=$1", [ids.banned]);
  await db.query("update auth.users set deleted_at=now() where id=$1", [ids.deleted]);
  await db.query("delete from auth.users where id=$1", [ids.normal]);
  await db.query("update auth.users set raw_app_meta_data=$2 where id=$1", [
    ids.lateTest, JSON.stringify({ exclude_from_ranked: true }),
  ]);
  await db.exec("set role authenticated");
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [ids.caller]);
  const visible = (await db.query("select * from public.get_global_ranked(500)")).rows;
  assert.deepEqual(
    visible.map(r => r.user_id),
    before.filter(r => [ids.caller, ids.untrusted, ids.expiredBan].includes(r.user_id)).map(r => r.user_id),
    "scores/order of eligible accounts remain unchanged",
  );
  for (const row of visible) {
    const cached = before.find(r => r.user_id === row.user_id);
    assert.equal(row.score, cached.score);
    assert.equal(row.refreshed_at.getTime(), cached.refreshed_at.getTime());
  }
  assert.equal((await db.query("select * from public.get_global_ranked(1)")).rows.length, 1);
  await assert.rejects(db.query("select * from public.ranked_snapshot"), /permission denied/);
  await assert.rejects(db.query("insert into public.ranked_snapshot select * from public.ranked_snapshot"), /permission denied/);
  await assert.rejects(db.query("update public.ranked_snapshot set score=0"), /permission denied/);
  await assert.rejects(db.query("delete from public.ranked_snapshot"), /permission denied/);
  await assert.rejects(db.query("select public.refresh_global_ranked_snapshot()"), /permission denied/);
  await assert.rejects(db.query("update auth.users set raw_app_meta_data='{}'"), /permission denied/);
  for (const id of [ids.normal, ids.banned, ids.deleted, ""]) {
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
    assert.equal((await db.query("select * from public.get_global_ranked()")).rows.length, 0);
  }
  await db.exec("set role anon");
  await assert.rejects(db.query("select * from public.get_global_ranked()"), /permission denied/);
  await assert.rejects(db.query("select * from public.ranked_snapshot"), /permission denied/);
  await db.exec("reset role");
  await db.query("select public.refresh_global_ranked_snapshot()");
  const refreshed = (await db.query("select * from public.ranked_snapshot")).rows;
  assert.equal(refreshed.length, 3, "refresh removes banned, soft-deleted, hard-deleted and test accounts");
});
