import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { makePool } from "./db.ts";
import type pg from "pg";

async function rejectsSql(client: pg.PoolClient, sql: string, values: unknown[] = [], code = "42501") {
  await client.query("SAVEPOINT denied_runtime_action");
  await assert.rejects(client.query(sql, values), (error: unknown) => (error as {code: string}).code === code, sql);
  await client.query("ROLLBACK TO SAVEPOINT denied_runtime_action");
}

test("API privilege group has no login, ownership, privilege escalation or persistent DDL", async t => {
  if (!process.env.DATABASE_URL) { t.skip("DATABASE_URL missing"); return; }
  const pool = makePool(); const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const role = (await client.query("SELECT rolcanlogin, rolinherit, rolsuper, rolcreatedb, rolcreaterole, rolreplication, rolbypassrls FROM pg_roles WHERE rolname='dsuc_api'")).rows[0];
    assert.deepEqual(role, {rolcanlogin: false, rolinherit: false, rolsuper: false, rolcreatedb: false, rolcreaterole: false, rolreplication: false, rolbypassrls: false});
    assert.equal((await client.query("SELECT count(*)::int AS n FROM pg_auth_members WHERE member='dsuc_api'::regrole")).rows[0].n, 0);
    assert.equal((await client.query("SELECT count(*)::int AS n FROM pg_class WHERE relowner='dsuc_api'::regrole")).rows[0].n, 0);
    assert.equal((await client.query("SELECT count(*)::int AS n FROM pg_namespace WHERE nspowner='dsuc_api'::regrole")).rows[0].n, 0);
    assert.equal((await client.query("SELECT has_schema_privilege('dsuc_api','public','CREATE') AS allowed")).rows[0].allowed, false);
    assert.equal((await client.query("SELECT has_schema_privilege('dsuc_api','dsuc','CREATE') AS allowed")).rows[0].allowed, false);
    assert.equal((await client.query("SELECT has_database_privilege('dsuc_api',current_database(),'CREATE') AS allowed")).rows[0].allowed, false);
    // Model an unrelated private provider schema locally without touching a
    // hosted auth schema; the runtime receives no access to it or future tables.
    if (!(await client.query("SELECT 1 FROM pg_namespace WHERE nspname='auth'")).rowCount) {
      await client.query("CREATE SCHEMA auth");
    }
    await client.query("CREATE TABLE auth.runtime_private_probe (value text)");
    await client.query("CREATE SCHEMA runtime_private_probe");
    await client.query("CREATE TABLE runtime_private_probe.secrets (value text)");
    await client.query("CREATE TABLE dsuc.runtime_future_probe (value text)");
    await client.query("SET LOCAL SESSION AUTHORIZATION dsuc_api");
    for (const sql of [
      "CREATE TABLE dsuc.runtime_forbidden (id integer)",
      "CREATE TABLE public.runtime_forbidden (id integer)",
      "CREATE SCHEMA runtime_forbidden",
      "ALTER TABLE dsuc.users DISABLE ROW LEVEL SECURITY",
      "DROP TABLE dsuc.audit_log",
      "SELECT * FROM runtime_private_probe.secrets",
      "SELECT * FROM auth.runtime_private_probe",
      "SELECT * FROM dsuc.runtime_future_probe",
      "SET LOCAL ROLE service_role",
      "CREATE ROLE runtime_forbidden NOLOGIN"
    ]) await rejectsSql(client, sql);
    // Default PUBLIC TEMP is retained for platform compatibility. Explicitly
    // placing pg_temp last prevents this object from capturing API queries.
    await client.query("CREATE TEMP TABLE users (privy_did text)");
    await client.query("INSERT INTO pg_temp.users VALUES ('temporary-shadow-only')");
    assert.equal((await client.query("SELECT count(*)::int AS n FROM pg_temp.users")).rows[0].n, 1);
    assert.equal((await client.query("SELECT count(*)::int AS n FROM users WHERE privy_did='temporary-shadow-only'")).rows[0].n, 0);
    assert.equal((await client.query("SELECT 'users'::regclass::oid='dsuc.users'::regclass::oid AS app_relation")).rows[0].app_relation, true);
    await client.query("RESET SESSION AUTHORIZATION");
    const auth = await client.query("SELECT nspname FROM pg_namespace WHERE nspname='auth'");
    if (auth.rowCount) {
      assert.equal((await client.query("SELECT has_schema_privilege('dsuc_api','auth','USAGE') AS allowed")).rows[0].allowed, false);
    }
  } finally { await client.query("ROLLBACK"); client.release(); await pool.end(); }
});

test("runtime can perform application writes and transactional audit under role-only RLS", async t => {
  if (!process.env.DATABASE_URL) { t.skip("DATABASE_URL missing"); return; }
  const pool = makePool(); const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL ROLE dsuc_api");
    const user = randomUUID(), project = randomUUID(), stat = randomUUID(), badge = randomUUID();
    const audit = randomUUID(), event = randomUUID();
    await client.query("INSERT INTO users(id,privy_did) VALUES ($1,$2)", [user, `did:privy:runtime-${user}`]);
    await client.query("UPDATE users SET display_name='Runtime test' WHERE id=$1", [user]);
    await client.query("INSERT INTO projects(id,user_id,title) VALUES ($1,$2,'Private project')", [project, user]);
    await client.query("UPDATE projects SET title='Updated project' WHERE id=$1", [project]);
    assert.equal((await client.query("SELECT title FROM projects WHERE id=$1", [project])).rows[0].title, "Updated project");
    await client.query("CREATE TEMP TABLE write_guards (key text PRIMARY KEY, revision bigint)");
    await client.query("INSERT INTO pg_temp.write_guards VALUES ('visible_stats',-100)");
    await client.query("SET LOCAL search_path=pg_temp,dsuc,pg_catalog");
    await client.query("INSERT INTO dsuc.site_stats(id,value,label_vi,visible) VALUES ($1,'1','Runtime stat',true)", [stat]);
    assert.equal((await client.query("SELECT revision::int FROM pg_temp.write_guards WHERE key='visible_stats'")).rows[0].revision, -100);
    await client.query("SET LOCAL search_path=dsuc,pg_catalog,pg_temp");
    assert.equal((await client.query("SELECT visible FROM site_stats WHERE id=$1", [stat])).rows[0].visible, true);
    await client.query("INSERT INTO audit_log(id,actor_user_id,action,table_name,record_id) VALUES ($1,$2,'create','projects',$3)", [audit, user, project]);
    await client.query("INSERT INTO badges(id,name) VALUES ($1,'Runtime badge')", [badge]);
    await client.query("INSERT INTO badge_award_events(id,event_type,badge_id,badge_snapshot,recipients_snapshot) VALUES ($1,'auto',$2,'{}','[]')", [event, badge]);
    assert.equal((await client.query("SELECT id FROM audit_log WHERE id=$1", [audit])).rowCount, 1);
    assert.equal((await client.query("SELECT id FROM badge_award_events WHERE id=$1", [event])).rowCount, 1);
    for (const table of ["audit_log", "badge_award_events"]) {
      await rejectsSql(client, `UPDATE ${table} SET id=id`);
      await rejectsSql(client, `DELETE FROM ${table}`);
      await rejectsSql(client, `TRUNCATE ${table}`);
    }
    await rejectsSql(client, "TRUNCATE users CASCADE");
    await rejectsSql(client, "INSERT INTO write_guards(key) VALUES ('forged')");
    await rejectsSql(client, "DELETE FROM write_guards");
    await rejectsSql(client, "UPDATE write_guards SET key='forged'");
    await client.query("UPDATE write_guards SET revision=revision+1 WHERE key='visible_stats'");
    await client.query("DELETE FROM projects WHERE id=$1", [project]);
    await client.query("SAVEPOINT atomic_write");
    await client.query("UPDATE users SET title='Must roll back' WHERE id=$1", [user]);
    await rejectsSql(client, "INSERT INTO audit_log(actor_user_id,action,table_name,record_id) VALUES ($1,'update','users',$2)", [randomUUID(), user], "23503");
    await client.query("ROLLBACK TO SAVEPOINT atomic_write");
    assert.equal((await client.query("SELECT title FROM users WHERE id=$1", [user])).rows[0].title, null);
  } finally { await client.query("ROLLBACK"); client.release(); await pool.end(); }
});

test("Data API identities gain no runtime membership, policies or grants", async t => {
  if (!process.env.DATABASE_URL) { t.skip("DATABASE_URL missing"); return; }
  const pool = makePool();
  try {
    const tables = (await pool.query("SELECT c.oid, c.relname, c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='dsuc' AND c.relkind='r'")).rows;
    assert.equal(tables.length, 24);
    assert.ok(tables.every(table => table.relrowsecurity));
    for (const role of ["anon", "authenticated", "service_role"]) {
      assert.equal((await pool.query("SELECT pg_has_role($1,'dsuc_api','MEMBER') AS member", [role])).rows[0].member, false);
      assert.equal((await pool.query("SELECT has_schema_privilege($1,'dsuc','USAGE') AS allowed", [role])).rows[0].allowed, false);
      for (const table of tables) {
        assert.equal((await pool.query("SELECT has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AS allowed", [role, `dsuc.${table.relname}`])).rows[0].allowed, false, `${role}: ${table.relname}`);
      }
    }
    const policies = (await pool.query("SELECT to_json(roles) AS roles FROM pg_policies WHERE schemaname='dsuc'")).rows;
    assert.equal(policies.length, 27);
    assert.ok(policies.every(policy => policy.roles.length === 1 && policy.roles[0] === 'dsuc_api'));
  } finally { await pool.end(); }
});
