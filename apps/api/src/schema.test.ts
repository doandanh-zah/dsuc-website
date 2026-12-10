import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { makePool } from "./db.ts";
import { runMigrations } from "./migrate.ts";
import type pg from "pg";

const tables = ["users", "departments", "role_requests", "projects", "featured_members", "badges", "user_badges", "badge_award_events", "tracks", "courses", "chapters", "lessons", "questions", "tests", "test_attempts", "lesson_progress", "lesson_answers", "certificates", "exercises", "exercise_submissions", "site_stats", "partners", "audit_log", "write_guards", "rate_budgets", "rate_budget_secret", "oauth_clients", "oauth_authorization_requests", "oauth_grants", "oauth_codes", "oauth_tokens", "exercise_approvals", "social_settings", "social_channels", "social_agents", "social_agent_logs", "social_plans", "social_plan_events", "social_media_assets", "social_posts", "social_post_history", "social_submissions", "social_approval_history", "video_assets", "subtitle_tracks", "subtitle_revisions", "subtitle_import_sessions", "subtitle_import_chunks", "email_broadcasts", "email_deliveries", "email_suppressions", "meet_rooms", "meet_invites", "meet_votes"];
async function rejectsSql(client: pg.PoolClient, sql: string, values: unknown[] = [], code?: string) {
  await client.query("SAVEPOINT expected_failure");
  await assert.rejects(client.query(sql, values), code ? (error: unknown) => (error as {code: string}).code === code : undefined);
  await client.query("ROLLBACK TO SAVEPOINT expected_failure");
}

test("canonical CLI history is current; all 54 tables are private and RLS protected", async t => {
  if (!process.env.DATABASE_URL) { t.skip("DATABASE_URL missing"); return; }
  const pool = makePool();
  try {
    assert.deepEqual(await runMigrations(pool), []);
    const { rows } = await pool.query<{ name: string; relrowsecurity: boolean }>(
      "SELECT c.relname AS name, c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='dsuc' AND c.relkind='r'"
    );
    assert.deepEqual(rows.map(row => row.name).sort(), [...tables].sort());
    assert.ok(rows.every(row => row.relrowsecurity));
    assert.equal((await pool.query("SELECT current_schema() AS schema")).rows[0].schema, "dsuc");
    assert.equal((await pool.query("SELECT to_regclass('public.users') AS leaked")).rows[0].leaked, null);
    assert.equal((await pool.query("SELECT to_regclass('dsuc.schema_migrations') AS duplicate")).rows[0].duplicate, null);
    const policies = (await pool.query<{tablename: string; roles: string[]}>("SELECT tablename, to_json(roles) AS roles FROM pg_policies WHERE schemaname='dsuc'")).rows;
    assert.equal(policies.length, 55);
    assert.ok(policies.every(policy => policy.roles.length === 1 && policy.roles[0] === 'dsuc_api'));
    assert.deepEqual([...new Set(policies.map(policy => policy.tablename))].sort(), [...tables].filter(name => !["rate_budgets", "rate_budget_secret"].includes(name)).sort());
  } finally { await pool.end(); }
});

test("Data API roles cannot read or mutate any application table or call internal functions", async t => {
  if (!process.env.DATABASE_URL) { t.skip("DATABASE_URL missing"); return; }
  const pool = makePool(); const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const role of ["anon", "authenticated", "service_role"]) {
      const exists = await client.query("SELECT 1 FROM pg_roles WHERE rolname=$1", [role]);
      assert.equal(exists.rowCount, 1, `Test setup must include ${role}`);
      const schema = await client.query("SELECT has_schema_privilege($1,'dsuc','USAGE') AS allowed", [role]);
      assert.equal(schema.rows[0].allowed, false);
      for (const table of tables) {
        const access = await client.query("SELECT has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AS allowed", [role, `dsuc.${table}`]);
        assert.equal(access.rows[0].allowed, false, `${role} cannot access ${table}`);
      }
      await client.query(`SET LOCAL ROLE ${role}`);
      await rejectsSql(client, "SELECT * FROM dsuc.users", [], "42501");
      await rejectsSql(client, "SELECT dsuc.max_six_visible_stats()", [], "42501");
      await client.query("RESET ROLE");
    }
    // RLS still denies rows when a future accidental grant permits object access.
    await client.query("GRANT USAGE ON SCHEMA dsuc TO authenticated");
    await client.query("GRANT SELECT, INSERT ON dsuc.users TO authenticated");
    await client.query("SET LOCAL ROLE authenticated");
    assert.equal((await client.query("SELECT * FROM dsuc.users")).rowCount, 0);
    await rejectsSql(client, "INSERT INTO dsuc.users(privy_did) VALUES ('did:privy:forged')", [], "42501");
    await client.query("RESET ROLE");
  } finally { await client.query("ROLLBACK"); client.release(); await pool.end(); }
});

test("cross-course references, unique active badges, immutable history and atomic audit hold", async t => {
  if (!process.env.DATABASE_URL) { t.skip("DATABASE_URL missing"); return; }
  const pool = makePool(); const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const user = randomUUID(), course = randomUUID(), other = randomUUID(), chapter = randomUUID(), badge = randomUUID();
    await client.query("INSERT INTO users(id,privy_did) VALUES ($1,$2)", [user, `did:privy:db-${user}`]);
    await client.query("INSERT INTO courses(id,slug) VALUES ($1,$3),($2,$4)", [course, other, `course-${course}`, `course-${other}`]);
    await client.query("INSERT INTO chapters(id,course_id,title,sort_order) VALUES ($1,$2,'Chapter',1)", [chapter, course]);
    await rejectsSql(client, "INSERT INTO lessons(id,course_id,chapter_id,title,kind,sort_order) VALUES ($1,$2,$3,'Bad','reading',1)", [randomUUID(), other, chapter], "23503");
    await rejectsSql(client, "INSERT INTO tests(course_id,chapter_id,title) VALUES ($1,$2,'Bad')", [other, chapter], "23503");
    await client.query("INSERT INTO badges(id,name) VALUES ($1,'Badge')", [badge]);
    await client.query("INSERT INTO user_badges(user_id,badge_id) VALUES ($1,$2)", [user, badge]);
    await rejectsSql(client, "INSERT INTO user_badges(user_id,badge_id) VALUES ($1,$2)", [user, badge], "23505");
    await client.query("INSERT INTO badge_award_events(event_type,badge_id,badge_snapshot,recipients_snapshot) VALUES ('auto',$1,'{}','[]')", [badge]);
    await rejectsSql(client, "DELETE FROM badge_award_events WHERE badge_id=$1", [badge]);
    await rejectsSql(client, "TRUNCATE badge_award_events");
    await client.query("INSERT INTO audit_log(actor_user_id,action,table_name,record_id) VALUES ($1,'create','badges',$2)", [user, badge]);
    await rejectsSql(client, "UPDATE audit_log SET action='erase' WHERE actor_user_id=$1", [user]);
    await rejectsSql(client, "DELETE FROM audit_log WHERE actor_user_id=$1", [user]);
    await rejectsSql(client, "TRUNCATE audit_log");
    await client.query("SAVEPOINT atomic_mutation");
    await client.query("UPDATE users SET display_name='Must roll back' WHERE id=$1", [user]);
    await rejectsSql(client, "INSERT INTO audit_log(actor_user_id,action,table_name,record_id) VALUES ($1,'update','users',$2)", [randomUUID(), user], "23503");
    await client.query("ROLLBACK TO SAVEPOINT atomic_mutation");
    assert.equal((await client.query("SELECT display_name FROM users WHERE id=$1", [user])).rows[0].display_name, null);
  } finally { await client.query("ROLLBACK"); client.release(); await pool.end(); }
});

test("concurrent stat writers cannot exceed six visible rows", async t => {
  if (!process.env.DATABASE_URL) { t.skip("DATABASE_URL missing"); return; }
  const pool = makePool();
  // Serialize this fixture with other copies of this integration test.
  const control = await pool.connect(); const prefix = `db-${randomUUID()}`;
  try {
    await control.query("SELECT pg_advisory_lock(774367125)");
    const count = (await pool.query("SELECT count(*)::int AS n FROM site_stats WHERE visible")).rows[0].n as number;
    assert.equal(count, 0, "Disposable database must start without visible content");
    const results = await Promise.allSettled(Array.from({length:12}, (_, index) => pool.query(
      "INSERT INTO site_stats(value,label_vi,visible) VALUES ($1,$2,true)", [String(index), prefix]
    )));
    assert.equal(results.filter(result => result.status === "fulfilled").length, 6);
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM site_stats WHERE visible")).rows[0].n, 6);
    for (const result of results) if (result.status === "rejected") assert.equal(result.reason.code, "23514");
  } finally {
    await pool.query("DELETE FROM site_stats WHERE label_vi=$1", [prefix]);
    await control.query("SELECT pg_advisory_unlock(774367125)"); control.release(); await pool.end();
  }
});


test("repeatable-read writers cannot bypass the six-visible-stat cap with stale snapshots", async t => {
  if (!process.env.DATABASE_URL) { t.skip("DATABASE_URL missing"); return; }
  const pool = makePool(); const first = await pool.connect(), second = await pool.connect();
  const prefix = `rr-${randomUUID()}`;
  try {
    await first.query("SELECT pg_advisory_lock(774367125)");
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM site_stats WHERE visible")).rows[0].n, 0);
    await pool.query("INSERT INTO site_stats(value,label_vi,visible) SELECT n::text,$1,true FROM generate_series(1,5) n", [prefix]);
    await first.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    await second.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    await first.query("SELECT count(*) FROM site_stats");
    await second.query("SELECT count(*) FROM site_stats");
    await first.query("INSERT INTO site_stats(value,label_vi,visible) VALUES ('6',$1,true)", [prefix]);
    const pending = second.query("INSERT INTO site_stats(value,label_vi,visible) VALUES ('7',$1,true)", [prefix]);
    // Attach the rejection handler before releasing the lock to avoid an unhandled promise.
    const rejected = assert.rejects(pending, (error: unknown) => (error as {code:string}).code === "40001");
    await first.query("COMMIT");
    await rejected;
    await second.query("ROLLBACK");
    assert.equal((await pool.query("SELECT count(*)::int AS n FROM site_stats WHERE visible")).rows[0].n, 6);
  } finally {
    await first.query("ROLLBACK"); await second.query("ROLLBACK");
    await pool.query("DELETE FROM site_stats WHERE label_vi=$1", [prefix]);
    await first.query("SELECT pg_advisory_unlock(774367125)");
    first.release(); second.release(); await pool.end();
  }
});
