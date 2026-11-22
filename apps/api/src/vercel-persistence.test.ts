import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import { once } from "node:events";
import { makePool } from "./db.ts";
import { createAccountStore } from "./accounts.ts";
import { createApp } from "./app.ts";
import { createVercelHandler, createVercelPool } from "./vercel-handler.ts";
import { InvalidSessionError } from "./identity.ts";
import { createPostgresRateGate } from "./shared-rate-limit.ts";

test("pilot native handler persists authenticated mutations with one attached restricted database connection", async (t) => {
  if (!process.env.DATABASE_URL) {
    t.skip("DATABASE_URL missing");
    return;
  }
  const url = new URL(process.env.DATABASE_URL);
  assert.ok(
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname),
    "Disposable loopback database required",
  );
  const owner = makePool(),
    database = `vercel_test_${randomUUID().replaceAll("-", "")}`,
    login = `vercel_login_${randomUUID().replaceAll("-", "")}`,
    password = randomUUID();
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
  let created = false,
    createdLogin = false,
    admin: ReturnType<typeof makePool> | undefined,
    pool: ReturnType<typeof createVercelPool> | undefined,
    server: ReturnType<typeof createServer> | undefined;
  const tasks: Promise<void>[] = [];
  t.after(async () => {
    try {
      if (server?.listening) {
        server.closeAllConnections();
        server.close();
        await once(server, "close");
      }
      await Promise.all(tasks);
      await pool?.end();
      await admin?.end();
      if (created) await owner.query(`DROP DATABASE ${database}`);
      if (createdLogin) await owner.query(`DROP ROLE ${login}`);
    } finally {
      await owner.end();
    }
  });
  await owner.query(
    `CREATE DATABASE ${database} TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE '${locale.replaceAll("'", "''")}'`,
  );
  created = true;
  url.pathname = `/${database}`;
  url.search = "";
  admin = makePool(url.toString());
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
    "Canonical migrations must initialize isolated fixture",
  );
  // Local transient login models real server credentials inheriting dsuc_api.
  await owner.query(
    `CREATE ROLE ${login} LOGIN INHERIT PASSWORD '${password}'`,
  );
  createdLogin = true;
  await owner.query(`GRANT dsuc_api TO ${login}`);
  const runtimeUrl = new URL(url);
  runtimeUrl.username = login;
  runtimeUrl.password = password;
  pool = createVercelPool(runtimeUrl.toString());
  const context = (
    await pool.query(
      "SELECT current_user AS name,current_schema() AS schema,pg_has_role(current_user,'dsuc_api','MEMBER') AS member",
    )
  ).rows[0];
  assert.equal(context.name, login);
  assert.equal(context.schema, "dsuc");
  assert.equal(context.member, true);
  assert.equal(
    (
      await pool.query(
        "SELECT rolsuper OR rolbypassrls AS bypass FROM pg_roles WHERE rolname=current_user",
      )
    ).rows[0].bypass,
    false,
  );
  const user = randomUUID();
  await admin.query(
    "INSERT INTO users(id,privy_did,display_name) VALUES($1,$2,'Before')",
    [user, `did:privy:pilot-${user}`],
  );
  let initialized = 0;
  const handler = createVercelHandler(
    () => {
      initialized++;
      return createApp(
        pool!,
        {
          corsOrigins: new Set(["https://fe.example.invalid"]),
          accounts: createAccountStore(pool!),
          identity: {
            async verify(token) {
              if (token !== "pilot-fixture") throw new InvalidSessionError();
              return {
                did: `did:privy:pilot-${user}`,
                email: null,
                embeddedSolanaAddress: null,
                frozen: false,
              };
            },
          },
        },
        { database: pool, hardening: { sharedRateLimit: createPostgresRateGate(pool!) } },
      );
    },
    {
      DSUC_VERCEL_PILOT: "enabled",
      NODEJS_HELPERS: "0",
      DATABASE_URL: runtimeUrl.toString(),
      PRIVY_APP_ID: "fixture-app",
      PRIVY_APP_SECRET: "fixture-secret",
      CORS_ORIGINS: "https://fe.example.invalid",
    },
  );
  server = createServer((req, res) => {
    tasks.push(handler(req, res));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  async function call(path: string, method = "GET", body?: unknown) {
    const r = await fetch(base + path, {
      method,
      headers: {
        authorization: "Bearer pilot-fixture",
        origin: "https://fe.example.invalid",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
    return { status: r.status, body: await r.json() };
  }
  assert.equal((await call("/health")).status, 200);
  const changed = await call("/me?opaque=a%2Fb", "PATCH", {
    display_name: "Đã lưu 😀",
  });
  assert.equal(changed.status, 200);
  assert.equal(changed.body.display_name, "Đã lưu 😀");
  assert.equal(
    (await admin.query("SELECT display_name FROM users WHERE id=$1", [user]))
      .rows[0].display_name,
    "Đã lưu 😀",
  );
  assert.equal(
    (
      await call("/me", "PATCH", {
        display_name: "Must not persist",
        role: "member",
      })
    ).status,
    422,
  );
  assert.equal((await call("/me")).body.display_name, "Đã lưu 😀");
  assert.equal((await call("/admin/users")).status, 403);
  assert.equal((await call("/%61dmin/users")).status, 403);
  // Exercise transaction wrappers with max1, not only single-query reads.
  await admin.query(
    "UPDATE users SET role='member',position='president',member_number=1 WHERE id=$1",
    [user],
  );
  assert.equal((await call("/admin/users")).status, 200);
  assert.equal(
    (
      await call("/admin/site_stats", "POST", {
        value: "1",
        label_vi: "Một",
        label_en: "One",
        sort_order: 1,
        visible: true,
      })
    ).status,
    201,
  );
  assert.equal((await call("/courses")).status, 200);
  const invalid = await fetch(base + "/me", {
    method: "PATCH",
    headers: {
      authorization: "Bearer pilot-fixture",
      "content-type": "application/json",
    },
    body: "{broken",
    signal: AbortSignal.timeout(5000),
  });
  assert.equal(invalid.status, 400);
  assert.equal((await call("/me")).body.display_name, "Đã lưu 😀");
  await admin.query(
    "UPDATE users SET status='locked',lock_reason='Fixture' WHERE id=$1",
    [user],
  );
  assert.equal((await call("/me")).body.error.code, "account_locked");
  assert.equal(initialized, 1);
  assert.equal(pool.options.max, 1);
  await Promise.all(tasks);
  assert.equal(pool.waitingCount, 0);
  assert.ok(pool.totalCount <= 1);
});
