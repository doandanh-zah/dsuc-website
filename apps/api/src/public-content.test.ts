import { before, after, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import { once } from "node:events";
import pg, { type PoolClient } from "pg";
import { createApp, type AuthServices } from "./app.ts";
import { makePool } from "./db.ts";
import { createRouteRegistry } from "./routes/index.ts";
import { handlePublicContent } from "./routes/public-content.ts";
import type { RouteContext, RouteDatabase, RouteHandler } from "./routes/types.ts";

let administrative: ReturnType<typeof makePool> | undefined;
let fixturePool: pg.Pool | undefined;
let databaseName: string | undefined;
let created = false;
before(async () => {
  if (!process.env.DATABASE_URL) return;
  const target = new URL(process.env.DATABASE_URL);
  assert.ok(["postgres:", "postgresql:"].includes(target.protocol), "Public fixture setup requires PostgreSQL");
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(target.hostname), "Public fixture setup permits disposable loopback databases only");
  administrative = makePool();
  databaseName = `public_test_${randomUUID().replaceAll("-", "")}`;
  const locale = (await administrative.query<{lc_ctype: string}>("SELECT datctype AS lc_ctype FROM pg_database WHERE datname=current_database()")).rows[0]!.lc_ctype;
  const utf8Locale = ["C", "POSIX"].includes(locale) ? process.platform === "darwin" ? "en_US.UTF-8" : "C.UTF-8" : locale;
  const quotedLocale = "'" + utf8Locale.replaceAll("'", "''") + "'";
  await administrative.query(`CREATE DATABASE ${databaseName} TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE ${quotedLocale}`);
  created = true;
  // Concurrent schema tests commit stat rows in the parent database. Give this
  // file its own database as well as rollback transactions within each case.
  target.search = "";
  target.pathname = `/${databaseName}`;
  const migration = spawnSync(process.env.SUPABASE_CLI_PATH ?? "supabase", [
    "db", "push", `--remote=${target.toString()}`, "--skip-vault", "--yes"
  ], {
    cwd: fileURLToPath(new URL("../../../", import.meta.url)), stdio: ["ignore", "pipe", "pipe"], timeout: 90000,
    env: { ...process.env, SUPABASE_ACCESS_TOKEN: "", SUPABASE_DB_PASSWORD: "", SUPABASE_PROJECT_REF: "", PGSSLMODE: "disable" }
  });
  assert.equal(migration.status, 0, "Canonical CLI migration must initialize the isolated public database");
  fixturePool = new pg.Pool({
    connectionString: target.toString(), options: "-c role=dsuc_api -c search_path=dsuc,pg_catalog,pg_temp",
    max: 10, connectionTimeoutMillis: 5000
  });
  const actual = (await fixturePool.query("SELECT current_user AS role,current_database() AS database")).rows[0];
  assert.equal(actual.role, "dsuc_api");
  assert.equal(actual.database, databaseName);
});
after(async () => {
  try {
    await fixturePool?.end();
    if (created) await administrative!.query(`DROP DATABASE ${databaseName}`);
  } finally { await administrative?.end(); }
});

const paths = ["/public/stats", "/public/partners", "/departments"];
const ignore: RouteHandler = async () => false;
function registry() {
  return createRouteRegistry({
    publicContent: handlePublicContent,
    profile: ignore, members: ignore, academy: ignore, adminUsers: ignore,
    badges: ignore, adminCourses: ignore, playground: ignore
  });
}
async function withDatabase(t: TestContext, run: (client: PoolClient) => Promise<void>) {
  if (!process.env.DATABASE_URL) { t.skip("DATABASE_URL missing"); return; }
  assert.ok(fixturePool, "Isolated public fixture database must be initialized");
  const client = await fixturePool.connect();
  try {
    await client.query("BEGIN");
    // Cases share only this file's isolated database and roll their fixtures back.
    await run(client);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
}
async function withHttp(client: PoolClient, run: (base: string) => Promise<void>) {
  const database: RouteDatabase = {
    query: (sql, values) => client.query(sql, values),
    async connect() { throw new Error("Public reads must not acquire another client"); }
  };
  const services: AuthServices = {
    corsOrigins: new Set(["https://staging.example.invalid"]),
    identity: { async verify() { throw new Error("Public read called identity service"); } },
    accounts: {
      async find() { throw new Error("Public read called account store"); },
      async upsert() { throw new Error("Public read called account store"); }
    }
  };
  const server = createServer(createApp(database, services, { database, routes: registry() }));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  try { await run(`http://127.0.0.1:${address.port}`); }
  finally { server.closeAllConnections(); server.close(); await once(server, "close"); }
}
async function read(base: string, path: string, authorization?: string) {
  const response = await fetch(base + path, {
    headers: authorization ? { Authorization: authorization } : {},
    redirect: "error", signal: AbortSignal.timeout(3000)
  });
  assert.equal(response.status, 200, path);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.match(response.headers.get("content-type") ?? "", /application\/json/);
  return response.json();
}

test("public module matches only its three exact GET paths", async () => {
  const context = {
    method: "GET", path: "/public/stats/extra",
    db: { async query() { throw new Error("Unmatched route queried the database"); } },
    send() { throw new Error("Unmatched route wrote a response"); }
  } as unknown as RouteContext;
  for (const path of ["/public/stats/extra", "/public/partners/extra", "/departments/extra", "/me", "/admin/site_stats"]) {
    assert.equal(await handlePublicContent({ ...context, path }), false);
  }
  for (const path of paths) {
    for (const method of ["POST", "PUT", "PATCH", "DELETE", "HEAD"]) {
      assert.equal(await handlePublicContent({ ...context, path, method }), false);
    }
  }
});

test("public PostgreSQL endpoints return empty arrays without authentication and reject mutation dispatch", async t => {
  await withDatabase(t, async client => {
    await withHttp(client, async base => {
      for (const path of paths) {
        assert.deepEqual(await read(base, path), []);
        assert.deepEqual(await read(base, path, "Bearer invalid-local-fixture"), []);
        const mutation = await fetch(base + path, { method: "POST" });
        assert.equal(mutation.status, 401);
      }
    });
  });
});

test("public statistics exclude hidden rows, keep stable order and contain at most six records", async t => {
  await withDatabase(t, async client => {
    const ids = Array.from({ length: 7 }, () => randomUUID()).sort();
    for (let index = 0; index < 6; index++) {
      await client.query(
        "INSERT INTO site_stats(id,value,label_vi,label_en,sort_order,visible) VALUES ($1,$2,'Nhãn','Label',$3,true)",
        [ids[index], String(index), index < 2 ? 2 : 1]
      );
    }
    await client.query(
      "INSERT INTO site_stats(id,value,label_vi,sort_order,visible) VALUES ($1,'hidden','Ẩn',1,false)", [ids[6]]
    );
    await client.query("SAVEPOINT cap_check");
    await assert.rejects(
      client.query("INSERT INTO site_stats(value,label_vi,visible) VALUES ('seventh','Không được hiện',true)"),
      (error: unknown) => (error as { code: string }).code === "23514"
    );
    await client.query("ROLLBACK TO SAVEPOINT cap_check");
    await withHttp(client, async base => {
      const body = await read(base, "/public/stats?visible=false&limit=100&order=desc");
      assert.equal(body.length, 6);
      assert.deepEqual(body.map((row: { id: string }) => row.id), [...ids.slice(2, 6), ...ids.slice(0, 2)]);
      assert.ok(body.every((row: { visible: boolean }) => row.visible === true));
      assert.deepEqual(Object.keys(body[0]).sort(), ["id", "label_en", "label_vi", "sort_order", "value", "visible"]);
    });
  });
});

test("public partners filter hidden and unsafe operator data with deterministic ordering", async t => {
  await withDatabase(t, async client => {
    const ids = Array.from({ length: 3 }, () => randomUUID()).sort();
    for (const [index, id] of ids.entries()) {
      await client.query(
        "INSERT INTO partners(id,name,logo_url,url,sort_order,visible) VALUES ($1,$2,'https://assets.example.org/logo.png','https://example.org',$3,true)",
        [id, `Partner ${index}`, index === 2 ? 1 : 2]
      );
    }
    const invalid = [
      ["Hidden", "https://example.org/logo.png", "https://example.org", false],
      ["Encoded SVG", "https://example.org/logo%2Esvg?x=1", "https://example.org", true],
      ["Credential URL", "https://user:password@example.org/logo.png", "https://example.org", true],
      ["SVG destination", "https://example.org/logo.png", "https://example.org/file.SVG#x", true],
      ["Contract SVG suffix", "https://example.org/logo.png?download=file.svg", "https://example.org", true],
      ["Invalid host", "https://", "https://example.org", true],
      ["", "https://example.org/logo.png", "https://example.org", true]
    ];
    for (const [name, logo, url, visible] of invalid) {
      await client.query("INSERT INTO partners(name,logo_url,url,sort_order,visible) VALUES ($1,$2,$3,1,$4)", [name, logo, url, visible]);
    }
    await withHttp(client, async base => {
      const body = await read(base, "/public/partners?visible=false&sort_order=desc");
      assert.deepEqual(body.map((row: { id: string }) => row.id), [ids[2], ids[0], ids[1]]);
      assert.deepEqual(Object.keys(body[0]).sort(), ["id", "logo_url", "name", "sort_order", "url", "visible"]);
    });
  });
});

test("public departments preserve opaque keys and redact contacts while counting active approved users", async t => {
  await withDatabase(t, async client => {
    const key = `  Ban Truyền thông / ?&% ${randomUUID()}  `;
    const empty = `empty-${randomUUID()}`;
    await client.query("INSERT INTO departments(key,name,sort_order) VALUES ($1,'Truyền thông',1),($2,'Empty',2)", [key, empty]);
    const lead = randomUUID();
    for (const [role, status, id] of [
      ["member", "active", lead], ["mentor", "active", randomUUID()],
      ["community", "active", randomUUID()], ["member", "locked", randomUUID()]
    ]) {
      await client.query(
        "INSERT INTO users(id,privy_did,email,department,role,status,display_name,handle,avatar_url,solana_address) VALUES ($1,$2,$3,$4,$5,$6,'Tên trưởng ban',$7,'https://example.org/avatar.png','private-wallet')",
        [id, `did:privy:public-${id}`, `${id}@private.invalid`, key, role, status, `h_${id?.replaceAll("-", "").slice(0, 12)}`]
      );
    }
    await client.query("UPDATE departments SET lead_user_id=$1 WHERE key=$2", [lead, key]);
    await withHttp(client, async base => {
      const body = await read(base, "/departments");
      assert.equal(body.length, 2);
      assert.equal(body[0].key, key);
      assert.equal(body[0].member_count, 2);
      assert.equal(body[0].lead_user_id, lead);
      assert.equal(body[0].lead.id, lead);
      assert.equal(body[0].lead.email, null);
      assert.deepEqual(Object.keys(body[0]).sort(), ["key", "lead", "lead_user_id", "member_count", "name"]);
      assert.deepEqual(Object.keys(body[0].lead).sort(), ["avatar_url", "display_name", "email", "handle", "id"]);
      assert.equal(JSON.stringify(body).includes("private.invalid"), false);
      assert.equal(JSON.stringify(body).includes("did:privy:"), false);
      assert.equal(JSON.stringify(body).includes("private-wallet"), false);
      assert.deepEqual(body[1], { key: empty, name: "Empty", lead_user_id: null, lead: null, member_count: 0 });
    });
    await client.query("UPDATE users SET status='locked' WHERE id=$1", [lead]);
    await withHttp(client, async base => {
      const [department] = await read(base, "/departments");
      assert.equal(department.lead, null);
      assert.equal(department.lead_user_id, null);
      assert.equal(department.member_count, 1);
    });
    await client.query("UPDATE users SET status='active',department=$2 WHERE id=$1", [lead, empty]);
    await withHttp(client, async base => {
      const [department] = await read(base, "/departments");
      assert.equal(department.lead, null);
      assert.equal(department.lead_user_id, null);
    });
    await client.query("UPDATE users SET department=$2,role='mentor' WHERE id=$1", [lead, key]);
    await withHttp(client, async base => {
      const [department] = await read(base, "/departments");
      assert.equal(department.lead, null);
      assert.equal(department.lead_user_id, null);
      assert.equal(department.member_count, 2);
    });
  });
});

test("public database failures keep the shared sanitized error envelope", async () => {
  const database: RouteDatabase = {
    async query() { throw new Error("private SQL connection credentials"); },
    async connect() { throw new Error("Unexpected connection"); }
  };
  const server = createServer(createApp(database, undefined, { database, routes: registry() }));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  try {
    for (const path of paths) {
      const response = await fetch(`http://127.0.0.1:${address.port}${path}`);
      assert.equal(response.status, 500);
      assert.deepEqual(await response.json(), { error: { code: "service_unavailable", message: "Service unavailable" } });
    }
  } finally { server.closeAllConnections(); server.close(); await once(server, "close"); }
});
