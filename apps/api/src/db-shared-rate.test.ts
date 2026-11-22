import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { makePool } from "./db.ts";

test("shared rate budgets preserve atomic admission, bounded private storage and stale-snapshot safety", async (t) => {
  if (!process.env.DATABASE_URL) { t.skip("DATABASE_URL missing"); return; }
  const url = new URL(process.env.DATABASE_URL);
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
  assert.ok(![...url.searchParams.keys()].some(k => ["host", "hostaddr"].includes(k.toLowerCase())));
  const owner = makePool(), name = `rate_test_${randomUUID().replaceAll("-", "")}`;
  let created = false, pool: ReturnType<typeof makePool> | undefined;
  t.after(async () => {
    try { await pool?.end(); if (created) await owner.query(`DROP DATABASE ${name}`); }
    finally { await owner.end(); }
  });
  const ctype = (await owner.query("SELECT datctype FROM pg_database WHERE datname=current_database()")).rows[0].datctype as string;
  const locale = ["C", "POSIX"].includes(ctype) ? (process.platform === "darwin" ? "en_US.UTF-8" : "C.UTF-8") : ctype;
  await owner.query(`CREATE DATABASE ${name} TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE '${locale.replaceAll("'", "''")}'`);
  created = true; url.pathname = `/${name}`; url.search = "";
  const migration = spawnSync(process.env.SUPABASE_CLI_PATH ?? "supabase", ["db", "push", `--remote=${url.toString()}`, "--skip-vault", "--yes"], {
    cwd: fileURLToPath(new URL("../../../", import.meta.url)), timeout: 90000,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, SUPABASE_ACCESS_TOKEN: "", SUPABASE_DB_PASSWORD: "", SUPABASE_PROJECT_REF: "", PGSSLMODE: "disable" },
  });
  assert.equal(migration.status, 0, "Canonical CLI must initialize the owned fixture");
  pool = makePool(url.toString());
  const db = pool;
  const take = async (group: string, subject: string) => {
    const c = await db.connect();
    try {
      await c.query("BEGIN"); await c.query("SET LOCAL SESSION AUTHORIZATION dsuc_api");
      const value = (await c.query("SELECT dsuc.take_rate_budget($1,$2) AS retry", [group, subject])).rows[0].retry as number | null;
      await c.query("COMMIT"); return value;
    } catch (e) { await c.query("ROLLBACK"); throw e; }
    finally { c.release(); }
  };

  await t.test("runtime has only function execution; Data API and raw counter access stay denied", async () => {
    for (const role of ["anon", "authenticated", "service_role", "dsuc_api"]) {
      assert.equal((await db.query("SELECT has_function_privilege($1,'dsuc.take_rate_budget(text,text)','EXECUTE') AS allowed", [role])).rows[0].allowed, role === "dsuc_api");
      for (const table of ["rate_budgets", "rate_budget_secret"]) {
        assert.equal((await db.query("SELECT has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AS allowed", [role, `dsuc.${table}`])).rows[0].allowed, false);
      }
    }
    const c = await db.connect();
    try {
      await c.query("BEGIN"); await c.query("SET LOCAL SESSION AUTHORIZATION dsuc_api");
      await c.query("CREATE TEMP TABLE rate_budget_secret(singleton boolean,salt text)");
      await c.query("INSERT INTO pg_temp.rate_budget_secret VALUES(true,'shadow')");
      await c.query("SET LOCAL search_path=pg_temp,dsuc,pg_catalog");
      assert.equal((await c.query("SELECT dsuc.take_rate_budget('account','shadow-fixture') AS retry")).rows[0].retry, null);
      await c.query("SAVEPOINT expected");
      await assert.rejects(c.query("SELECT * FROM dsuc.rate_budget_secret"), (e: unknown) => (e as { code: string }).code === "42501");
      await c.query("ROLLBACK TO SAVEPOINT expected");
      await c.query("RESET SESSION AUTHORIZATION");
      await c.query("GRANT USAGE ON SCHEMA dsuc TO authenticated");
      await c.query("GRANT SELECT ON dsuc.rate_budgets,dsuc.rate_budget_secret TO authenticated");
      await c.query("SET LOCAL ROLE authenticated");
      assert.equal((await c.query("SELECT * FROM dsuc.rate_budget_secret")).rowCount, 0);
      assert.equal((await c.query("SELECT * FROM dsuc.rate_budgets")).rowCount, 0);
    } finally { await c.query("ROLLBACK"); c.release(); }
    for (const [group, subject] of [[null, "fixture"], ["account", null], ["bad", "fixture"], ["account", ""], ["account", "x".repeat(257)], ["account", "with\ncontrol"]]) {
      await assert.rejects(take(group as string, subject as string), (e: unknown) => (e as { code: string }).code === "22023");
    }
  });

  await t.test("concurrent clients and a fresh pool cannot exceed/reset one account budget", async () => {
    const subject = randomUUID();
    const results = await Promise.all(Array.from({ length: 34 }, () => take("expensive", subject)));
    assert.equal(results.filter(r => r === null).length, 30);
    assert.ok(results.filter(r => r !== null).every(r => r! >= 1 && r! <= 60));
    const fresh = makePool(url.toString()), c = await fresh.connect();
    try {
      await c.query("BEGIN"); await c.query("SET LOCAL SESSION AUTHORIZATION dsuc_api");
      assert.ok((await c.query("SELECT dsuc.take_rate_budget('expensive',$1) AS retry", [subject])).rows[0].retry >= 1);
    } finally { await c.query("ROLLBACK"); c.release(); await fresh.end(); }
    const raw = JSON.stringify((await db.query("SELECT * FROM dsuc.rate_budgets")).rows);
    assert.ok(!raw.includes(subject), "Raw subjects must not be persisted");
    await db.query("UPDATE dsuc.rate_budgets SET expires_at=clock_timestamp()-interval '1 second'");
    assert.equal(await take("expensive", subject), null);
    // Different proxy peers still use exactly one aggregate transport bucket.
    await take("protected", "proxy-a"); await take("protected", "proxy-b");
    assert.equal((await db.query("SELECT count(*)::int AS n,max(used)::int AS used FROM dsuc.rate_budgets WHERE group_name='protected'")).rows[0].n, 1);
    assert.equal((await db.query("SELECT used FROM dsuc.rate_budgets WHERE group_name='protected'")).rows[0].used, 2);
  });

  await t.test("new-key storage cap denies without allocating and reclaims expired keys", async () => {
    await db.query("DELETE FROM dsuc.rate_budgets");
    await db.query("INSERT INTO dsuc.rate_budgets SELECT sha256(convert_to(n::text,'UTF8')),'account',1,clock_timestamp()+interval '1 minute' FROM generate_series(1,10000) AS n");
    assert.equal(await take("account", randomUUID()), 60);
    assert.equal((await db.query("SELECT count(*)::int AS n FROM dsuc.rate_budgets")).rows[0].n, 10000);
    await db.query("UPDATE dsuc.rate_budgets SET expires_at=clock_timestamp()-interval '1 second'");
    assert.equal(await take("account", randomUUID()), null);
    assert.equal((await db.query("SELECT count(*)::int AS n FROM dsuc.rate_budgets")).rows[0].n, 1);
  });

  await t.test("repeatable-read snapshots cannot allocate beyond the storage cap", async () => {
    await db.query("DELETE FROM dsuc.rate_budgets");
    await db.query("INSERT INTO dsuc.rate_budgets SELECT sha256(convert_to(n::text,'UTF8')),'account',1,clock_timestamp()+interval '1 minute' FROM generate_series(1,9999) AS n");
    const first = await db.connect(), second = await db.connect();
    try {
      for (const c of [first, second]) {
        await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
        await c.query("SELECT count(*) FROM dsuc.rate_budgets");
        await c.query("SET LOCAL SESSION AUTHORIZATION dsuc_api");
      }
      assert.equal((await first.query("SELECT dsuc.take_rate_budget('account',$1) AS retry", [randomUUID()])).rows[0].retry, null);
      const denied = assert.rejects(second.query("SELECT dsuc.take_rate_budget('account',$1)", [randomUUID()]), (e: unknown) => (e as { code: string }).code === "40001");
      await first.query("COMMIT"); await denied; await second.query("ROLLBACK");
      assert.equal((await db.query("SELECT count(*)::int AS n FROM dsuc.rate_budgets")).rows[0].n, 10000);
    } finally { await first.query("ROLLBACK"); await second.query("ROLLBACK"); first.release(); second.release(); }
  });

  await t.test("capacity lock contention times out instead of admitting or waiting indefinitely", async () => {
    const blocker = await db.connect();
    try {
      await blocker.query("BEGIN"); await blocker.query("SELECT pg_advisory_xact_lock(1146312019,149)");
      await assert.rejects(take("account", randomUUID()), (e: unknown) => (e as { code: string }).code === "55P03");
    } finally { await blocker.query("ROLLBACK"); blocker.release(); }
  });
});
