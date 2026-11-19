import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { makePool } from "./db.ts";
import { bootstrapFirstAdmin } from "./bootstrap-admin.ts";

const script = fileURLToPath(new URL("./bootstrap-admin.ts", import.meta.url));
test("operator CLI requires exact noninteractive consent and target before constructing a database pool", () => {
  for (const [confirm, did] of [
    ["", ""],
    ["", "did:privy:fixture"],
    ["yes", "did:privy:fixture"],
    ["grant-first-admin", ""],
  ]) {
    const result = spawnSync(
      process.execPath,
      ["--experimental-strip-types", script],
      {
        encoding: "utf8",
        timeout: 10000,
        env: {
          ...process.env,
          DATABASE_URL: "not-a-database-url",
          BOOTSTRAP_ADMIN_CONFIRM: confirm,
          BOOTSTRAP_ADMIN_DID: did,
        },
      },
    );
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.match(
      result.stderr,
      /Explicit operator confirmation and target DID are required/,
    );
    assert.doesNotMatch(
      result.stderr,
      /TypeError|Invalid URL|did:privy:fixture/,
    );
  }
  const invalid = spawnSync(
    process.execPath,
    ["--experimental-strip-types", script],
    {
      encoding: "utf8",
      timeout: 10000,
      env: {
        ...process.env,
        DATABASE_URL: "not-a-database-url",
        BOOTSTRAP_ADMIN_CONFIRM: "grant-first-admin",
        BOOTSTRAP_ADMIN_DID: "invalid",
      },
    },
  );
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /Bootstrap refused/);
  assert.doesNotMatch(invalid.stderr, /TypeError|Invalid URL/);
});

test("first administrator bootstrap uses restricted PostgreSQL, membership invariants and truthful system audit", async (t) => {
  if (!process.env.DATABASE_URL) {
    t.skip("DATABASE_URL missing");
    return;
  }
  const url = new URL(process.env.DATABASE_URL);
  assert.ok(
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname),
    "Only disposable loopback databases are permitted",
  );
  const owner = makePool();
  const inherited = (
    await owner.query<{ lc_ctype: string }>(
      "SELECT datctype AS lc_ctype FROM pg_database WHERE datname=current_database()",
    )
  ).rows[0]!.lc_ctype;
  const locale = ["C", "POSIX"].includes(inherited)
    ? process.platform === "darwin"
      ? "en_US.UTF-8"
      : "C.UTF-8"
    : inherited;
  let name = "",
    created = false,
    admin: ReturnType<typeof makePool>,
    runtime: pg.Pool;
  async function closeFixture() {
    if (!created) return;
    await runtime.end();
    await admin.end();
    await owner.query(`DROP DATABASE ${name}`);
    created = false;
  }
  t.after(async () => {
    try {
      await closeFixture();
    } finally {
      await owner.end();
    }
  });
  async function reset() {
    // Each state starts from canonical migrations; immutable history is never reset.
    await closeFixture();
    name = `bootstrap_test_${randomUUID().replaceAll("-", "")}`;
    await owner.query(
      `CREATE DATABASE ${name} TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE '${locale.replaceAll("'", "''")}'`,
    );
    created = true;
    url.pathname = `/${name}`;
    url.search = "";
    admin = makePool(url.toString());
    runtime = new pg.Pool({
      connectionString: url.toString(),
      options: "-c role=dsuc_api -c search_path=dsuc,pg_catalog,pg_temp",
      max: 10,
      connectionTimeoutMillis: 5000,
    });
    const migrated = spawnSync(
      process.env.SUPABASE_CLI_PATH ?? "supabase",
      ["db", "push", `--remote=${url.toString()}`, "--skip-vault", "--yes"],
      {
        cwd: fileURLToPath(new URL("../../../", import.meta.url)),
        stdio: ["ignore", "pipe", "pipe"],
        timeout: 90000,
        env: {
          ...process.env,
          SUPABASE_ACCESS_TOKEN: "",
          SUPABASE_DB_PASSWORD: "",
          SUPABASE_PROJECT_REF: "",
          PGSSLMODE: "disable",
        },
      },
    );
    assert.equal(
      migrated.status,
      0,
      "Canonical CLI must initialize the disposable fixture",
    );
    assert.equal(
      (await runtime.query("SELECT current_user AS role")).rows[0].role,
      "dsuc_api",
    );
  }
  async function person(
    role = "community",
    position: string | null = null,
    number: number | null = null,
    status = "active",
    department: string | null = null,
  ) {
    const id = randomUUID(),
      did = `did:privy:bootstrap-${id}`;
    await admin.query(
      "INSERT INTO users(id,privy_did,role,position,member_number,status,department) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [id, did, role, position, number, status, department],
    );
    return { id, did };
  }
  async function state(id: string) {
    return (
      await admin.query(
        "SELECT role,position,department,member_number,status,lock_reason FROM users WHERE id=$1",
        [id],
      )
    ).rows[0];
  }
  async function audit(id: string) {
    return (
      await admin.query(
        "SELECT actor_source,actor_user_id,action,table_name,record_id,before,after,created_at FROM audit_log WHERE record_id=$1 ORDER BY created_at,id",
        [id],
      )
    ).rows;
  }
  await t.test(
    "actual prior mentor/member state is audited and numbers are allocated or retained",
    async () => {
      for (const [role, number] of [
        ["mentor", null],
        ["member", 42],
      ] as const) {
        await reset();
        await person("member", null, 100);
        const target = await person(role, null, number);
        const before = await state(target.id);
        await bootstrapFirstAdmin(target.did, runtime);
        const after = await state(target.id);
        assert.equal(after.role, "member");
        assert.equal(after.position, "president");
        assert.equal(after.member_number, number ?? 101);
        const rows = await audit(target.id);
        assert.equal(rows.length, 1);
        assert.deepEqual(rows[0].before, before);
        assert.deepEqual(rows[0].after, {
          ...after,
          source: "operator_first_admin_bootstrap",
          target_user_id: target.id,
        });
        assert.equal(rows[0].actor_source, "system");
        assert.equal(rows[0].actor_user_id, null);
        assert.equal(rows[0].action, "bootstrap_first_admin");
        assert.equal(
          (
            await admin.query(
              "SELECT count(*)::int AS n FROM users WHERE member_number=$1",
              [after.member_number],
            )
          ).rows[0].n,
          1,
        );
      }
    },
  );
  await t.test(
    "any existing administrator, including locked accounts, prevents another bootstrap",
    async () => {
      for (const position of ["president", "vice_president", "corelead"])
        for (const status of ["active", "locked"]) {
          await reset();
          await person("member", position, 1, status);
          const target = await person();
          await assert.rejects(
            bootstrapFirstAdmin(target.did, runtime),
            /administrator already exists/,
          );
          assert.equal((await state(target.id)).role, "community");
          assert.equal((await audit(target.id)).length, 0);
        }
    },
  );
  await t.test(
    "missing, locked and malformed identifiers do not provision or change accounts",
    async () => {
      await reset();
      const locked = await person("mentor", null, null, "locked");
      await assert.rejects(
        bootstrapFirstAdmin(locked.did, runtime),
        /Existing active user/,
      );
      await assert.rejects(
        bootstrapFirstAdmin("did:privy:missingfixture", runtime),
        /Existing active user/,
      );
      await assert.rejects(
        bootstrapFirstAdmin("did:privy:x' OR 1=1 --", runtime),
        /Invalid account identifier/,
      );
      assert.equal((await state(locked.id)).role, "mentor");
      assert.equal(
        (await admin.query("SELECT count(*)::int AS n FROM users")).rows[0].n,
        1,
      );
      assert.equal(
        (await admin.query("SELECT count(*)::int AS n FROM audit_log")).rows[0]
          .n,
        0,
      );
    },
  );
  await t.test(
    "concurrent first grants share the API membership lock and produce one numbered administrator",
    async () => {
      await reset();
      await person("member", null, 10);
      const first = await person(),
        second = await person();
      const locker = await admin.connect();
      let outcomes: Promise<PromiseSettledResult<void>[]> | undefined;
      try {
        await locker.query("BEGIN");
        await locker.query(
          "SELECT pg_advisory_xact_lock(hashtextextended('dsuc:membership',0))",
        );
        outcomes = Promise.allSettled([
          bootstrapFirstAdmin(first.did, runtime),
          bootstrapFirstAdmin(second.did, runtime),
        ]);
        let waiting = 0;
        for (let n = 0; n < 100; n++) {
          waiting = (
            await admin.query(
              "SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname=current_database() AND wait_event='advisory'",
            )
          ).rows[0].n;
          if (waiting === 2) break;
          await new Promise((r) => setTimeout(r, 10));
        }
        assert.equal(waiting, 2);
        assert.equal(
          (
            await admin.query(
              "SELECT count(*)::int AS n FROM users WHERE position='president'",
            )
          ).rows[0].n,
          0,
        );
        await locker.query("COMMIT");
        const results = await outcomes;
        assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
        assert.match(
          String(
            (
              results.find(
                (r) => r.status === "rejected",
              ) as PromiseRejectedResult
            ).reason,
          ),
          /administrator already exists/,
        );
        const rows = (
          await admin.query(
            "SELECT id,member_number FROM users WHERE role='member' AND position='president'",
          )
        ).rows;
        assert.equal(rows.length, 1);
        assert.equal(rows[0].member_number, 11);
        assert.equal((await audit(rows[0].id)).length, 1);
      } finally {
        await locker.query("ROLLBACK");
        locker.release();
        if (outcomes) await outcomes;
      }
    },
  );
  await t.test(
    "Media lead promotion clears only the incompatible relation and audits both changes",
    async () => {
      await reset();
      await admin.query(
        "INSERT INTO departments(key,name) VALUES('Media','Media')",
      );
      const target = await person("member", "media_lead", 7, "active", "Media");
      await admin.query(
        "UPDATE departments SET lead_user_id=$1 WHERE key='Media'",
        [target.id],
      );
      const before = await state(target.id);
      await bootstrapFirstAdmin(target.did, runtime);
      assert.equal((await state(target.id)).position, "president");
      assert.equal((await state(target.id)).department, "Media");
      assert.equal((await state(target.id)).member_number, 7);
      assert.equal(
        (
          await admin.query(
            "SELECT lead_user_id FROM departments WHERE key='Media'",
          )
        ).rows[0].lead_user_id,
        null,
      );
      assert.deepEqual((await audit(target.id))[0].before, before);
      const departmentAudit = (await audit("Media"))[0];
      assert.equal(departmentAudit.actor_source, "system");
      assert.equal(departmentAudit.actor_user_id, null);
      assert.deepEqual(departmentAudit.before, { lead_user_id: target.id });
      assert.equal(departmentAudit.after.lead_user_id, null);
      assert.equal(departmentAudit.after.target_user_id, target.id);
      await reset();
      await admin.query(
        "INSERT INTO departments(key,name) VALUES('Development','Development')",
      );
      const ordinary = await person("member", null, 8, "active", "Development");
      await admin.query(
        "UPDATE departments SET lead_user_id=$1 WHERE key='Development'",
        [ordinary.id],
      );
      await bootstrapFirstAdmin(ordinary.did, runtime);
      assert.equal(
        (
          await admin.query(
            "SELECT lead_user_id FROM departments WHERE key='Development'",
          )
        ).rows[0].lead_user_id,
        ordinary.id,
      );
    },
  );
  await t.test(
    "audit insertion failure rolls membership, number and Media cleanup back together",
    async () => {
      await reset();
      await admin.query(
        "INSERT INTO departments(key,name) VALUES('Media','Media')",
      );
      const target = await person(
        "member",
        "media_lead",
        null,
        "active",
        "Media",
      );
      await admin.query(
        "UPDATE departments SET lead_user_id=$1 WHERE key='Media'",
        [target.id],
      );
      const before = await state(target.id);
      await admin.query(
        "CREATE FUNCTION dsuc.bootstrap_fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.table_name='users' AND NEW.action='bootstrap_first_admin' THEN RAISE EXCEPTION 'fixture audit failure'; END IF; RETURN NEW; END $$",
      );
      await admin.query(
        "CREATE TRIGGER bootstrap_fail_audit BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION dsuc.bootstrap_fail_audit()",
      );
      try {
        await assert.rejects(
          bootstrapFirstAdmin(target.did, runtime),
          /fixture audit failure/,
        );
        assert.deepEqual(await state(target.id), before);
        assert.equal(
          (
            await admin.query(
              "SELECT lead_user_id FROM departments WHERE key='Media'",
            )
          ).rows[0].lead_user_id,
          target.id,
        );
        assert.equal(
          (await admin.query("SELECT count(*)::int AS n FROM audit_log"))
            .rows[0].n,
          0,
        );
      } finally {
        await admin.query("DROP TRIGGER bootstrap_fail_audit ON audit_log");
        await admin.query("DROP FUNCTION dsuc.bootstrap_fail_audit()");
      }
    },
  );
  await t.test(
    "number exhaustion fails closed without changing the target",
    async () => {
      await reset();
      await person("member", null, 2147483647);
      const target = await person("mentor");
      const before = await state(target.id);
      await assert.rejects(
        bootstrapFirstAdmin(target.did, runtime),
        /No valid membership number/,
      );
      assert.deepEqual(await state(target.id), before);
      assert.equal((await audit(target.id)).length, 0);
    },
  );
  await t.test(
    "post-audit automatic reconciliation uses the bootstrap transition without a fabricated human actor",
    async () => {
      await reset();
      const target = await person(),
        badge = randomUUID();
      const baseline = (
        await admin.query("SELECT clock_timestamp()-interval '1 second' AS at")
      ).rows[0].at.toISOString();
      await admin.query(
        "INSERT INTO badges(id,name,icon,tone,mode,conditions) VALUES($1,'Bootstrap role','award','blue','auto',$2::jsonb)",
        [badge, JSON.stringify([{ type: "has_role", role: "member" }])],
      );
      await admin.query(
        "INSERT INTO audit_log(actor_source,actor_user_id,action,table_name,record_id,before,after) VALUES('system',NULL,'fixture_create','badges',$1,NULL,$2::jsonb)",
        [badge, JSON.stringify({ _auto_since: baseline })],
      );
      await bootstrapFirstAdmin(target.did, runtime);
      const earned = (
        await admin.query(
          "SELECT id FROM user_badges WHERE user_id=$1 AND badge_id=$2",
          [target.id, badge],
        )
      ).rows[0];
      assert.ok(earned);
      const grant = (await audit(earned.id))[0];
      assert.equal(grant.actor_source, "system");
      assert.equal(grant.actor_user_id, null);
      assert.equal(grant.after.source, "badge_automation");
    },
  );
});
