import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, request } from "node:http";
import { connect } from "node:net";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { InvalidSessionError } from "./identity.ts";
import { createApp, type AuthServices, type AppRoutingOptions } from "./app.ts";
import { makePool } from "./db.ts";
import type { Account } from "./accounts.ts";
import type { RateGroup } from "./rate-limit.ts";
import { createPostgresRateGate, type SharedRateGate } from "./shared-rate-limit.ts";
import type { RouteDatabase } from "./routes/types.ts";

const user = (id = "11111111-1111-4111-8111-111111111111") => ({
  id, privy_did: `did:privy:${id}`, role: "member", position: "president", status: "active", created_at: new Date(),
} as Account);
const origin = "https://approved.example.invalid";
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}
async function fixture(t: TestContext, gate?: SharedRateGate, options: AppRoutingOptions["hardening"] = {}) {
  const calls = { health: 0, verify: 0, accounts: 0, domain: 0 };
  const services: AuthServices = {
    corsOrigins: new Set([origin]),
    identity: { async verify(token) {
      calls.verify++;
      if (token === "invalid") throw new InvalidSessionError();
      return { did: token === "second" ? user("22222222-2222-4222-8222-222222222222").privy_did : user().privy_did,
        email: null, embeddedSolanaAddress: null, frozen: false };
    } },
    accounts: {
      async find(did) { calls.accounts++; return did === user().privy_did ? user() : user("22222222-2222-4222-8222-222222222222"); },
      async upsert() { calls.accounts++; return user(); },
    },
  };
  const tasks: Promise<void>[] = [];
  const app = createApp({ async query() { calls.health++; return []; } }, services, {
    routes: {
      async public(ctx) { calls.domain++; ctx.send(200, []); return true; },
      async authenticated(ctx) { calls.domain++; ctx.send(200, { ok: true }); return true; },
    },
    hardening: { sharedRateLimit: gate, ...options },
  });
  const server = createServer({ maxHeaderSize: 65536 }, (req, res) => { tasks.push(app(req, res)); });
  server.maxHeadersCount = 0;
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  t.after(async () => {
    server.closeAllConnections();
    if (server.listening) { server.close(); await once(server, "close"); }
    await Promise.all(tasks);
  });
  const port = (server.address() as { port: number }).port;
  async function call(path: string, method = "GET", headers: Record<string, string> = {}, body?: string) {
    return new Promise<{ status: number; body: any; headers: import("node:http").IncomingHttpHeaders }>((resolve, reject) => {
      const req = request({ host: "127.0.0.1", port, path, method, agent: false,
        headers: { authorization: "Bearer fixture", ...headers } }, res => {
        const chunks: Buffer[] = [];
        res.on("data", chunk => chunks.push(chunk));
        res.on("end", () => { try { const raw = Buffer.concat(chunks).toString(); resolve({ status: res.statusCode!, body: raw ? JSON.parse(raw) : null, headers: res.headers }); } catch (error) { reject(error); } });
      });
      req.on("error", reject); req.setTimeout(3000, () => req.destroy(new Error("Fixture request timeout"))); req.end(body);
    });
  }
  async function raw(text: string) {
    return new Promise<string>((resolve, reject) => {
      const socket = connect({ host: "127.0.0.1", port }); let response = "";
      socket.setTimeout(3000, () => socket.destroy(new Error("Fixture socket timeout")));
      socket.on("connect", () => socket.end(text)); socket.on("data", chunk => { response += chunk.toString(); });
      socket.on("end", () => resolve(response)); socket.on("error", reject);
    });
  }
  return { call, raw, calls, tasks };
}

test("Postgres gate parameterizes the fixed SQL interface and rejects malformed or failed admission", async () => {
  const seen: unknown[][] = [];
  let result: unknown = null;
  const db = { async query(sql: string, values: unknown[]) {
    assert.equal(sql, "SELECT dsuc.take_rate_budget($1::text, $2::text) AS retry_after");
    seen.push(values); return { rows: [{ retry_after: result }] };
  } } as unknown as Pick<RouteDatabase, "query">;
  const gate = createPostgresRateGate(db);
  assert.equal(await gate.take("account", user().id), null);
  result = 12; assert.equal(await gate.take("public", "ingress"), 12);
  assert.deepEqual(seen, [["account", user().id], ["public", "ingress"]]);
  for (result of [undefined, "1", 0, -1, 1.5, 61, Infinity])
    await assert.rejects(gate.take("public", "ingress"), { message: "Shared rate budget unavailable" });
  for (const rows of [[], [{ retry_after: null }, { retry_after: null }]]) {
    const broken = createPostgresRateGate({ async query() { return { rows }; } } as unknown as Pick<RouteDatabase, "query">);
    await assert.rejects(broken.take("public", "ingress"), { message: "Shared rate budget unavailable" });
  }
  const failed = createPostgresRateGate({ async query() { throw new Error("private SQL/password/identity details"); } } as unknown as Pick<RouteDatabase, "query">);
  await assert.rejects(failed.take("public", "ingress"), { message: "Shared rate budget unavailable" });
});

test("shared groups use aggregate ingress and verified accounts, never forwarded headers, body identity or token rotation", async t => {
  const takes: [RateGroup, string][] = [];
  const f = await fixture(t, { async take(group, subject) { takes.push([group, subject]); return null; } });
  assert.equal((await f.call("/public/stats", "GET", { "x-forwarded-for": "203.0.113.10" })).status, 200);
  assert.deepEqual(takes.splice(0), [["public", "ingress"]]);
  assert.equal((await f.call("/me", "OPTIONS", { origin })).status, 204);
  assert.deepEqual(takes.splice(0), [["public", "ingress"]]);
  assert.equal((await f.call("/auth/session", "POST", {}, '{"user_id":"forged"}')).status, 200);
  assert.deepEqual(takes.splice(0), [["auth", "ingress"], ["account", user().id]]);
  for (const token of ["first-token", "rotated-token"]) {
    assert.equal((await f.call("/me", "GET", { authorization: "Bearer " + token })).status, 200);
    assert.deepEqual(takes.splice(0), [["account", user().id], ["protected", "ingress"]]);
  }
  assert.equal((await f.call("/exercises/id/submissions", "POST", { authorization: "Bearer second", forwarded: "for=attacker" }, '{"user_id":"forged"}')).status, 200);
  assert.deepEqual(takes.splice(0), [["account", user("22222222-2222-4222-8222-222222222222").id], ["protected", "ingress"], ["expensive", user("22222222-2222-4222-8222-222222222222").id]]);
  assert.equal((await f.call("/lessons/id/answers", "POST")).status, 200);
  assert.deepEqual(takes.splice(0), [["account", user().id], ["protected", "ingress"]]);
});

test("unauthenticated requests never spend any shared budget", async t => {
  let takes = 0;
  const f = await fixture(t, { async take() { takes++; return null; } });
  for (const path of ["/me", "/exercises/id/submissions", "/auth/session"]) {
    const method = path === "/me" ? "GET" : "POST";
    const missing = await f.call(path, method, { authorization: "" });
    assert.equal(missing.status, 401);
    const invalid = await f.call(path, method, { authorization: "Bearer invalid" });
    assert.equal(invalid.status, 401);
  }
  assert.equal(takes, 0);
  assert.equal(f.calls.domain, 0);
  assert.equal(f.calls.accounts, 0);
});

test("per-account local denial does not spend the protected aggregate and shared protected denial precedes dispatch", async t => {
  const takes: RateGroup[] = [];
  const f = await fixture(t, { async take(group) { takes.push(group); return null; } }, { rateLimit: { limits: { account: 1 } } });
  assert.equal((await f.call("/me")).status, 200);
  assert.deepEqual(takes.splice(0), ["account", "protected"]);
  const denied = await f.call("/me");
  assert.equal(denied.status, 429);
  assert.deepEqual(takes, []);
  assert.equal(f.calls.domain, 1);

  const g = await fixture(t, { async take(group) { return group === "protected" ? 9 : null; } });
  const r = await g.call("/me");
  assert.equal(r.status, 429);
  assert.equal(r.headers["retry-after"], "9");
  assert.equal(g.calls.domain, 0);
});

test("header/path/origin/body guards and health perform no shared gate work", async t => {
  let takes = 0;
  const f = await fixture(t, { async take() { takes++; throw new Error("Budget storage down"); } }, { ingress: { bodyBytes: 32, bodyTimeoutMs: 20 } });
  assert.equal((await f.call("/health")).status, 200);
  assert.equal((await f.call("/health", "POST")).status, 405);
  assert.equal((await f.call("/me", "GET", { origin: "https://denied.example.invalid" })).status, 403);
  assert.equal((await f.call("/%GG")).status, 400);
  assert.equal((await f.call("/me", "PATCH", { "content-length": "33" }, "x".repeat(33))).status, 400);
  assert.match(await f.raw("GET /health HTTP/1.1\r\nHost: local\r\nX-Large: " + "x".repeat(24000) + "\r\n\r\n"), /^HTTP\/1.1 431/);
  assert.match(await f.raw("POST /me HTTP/1.1\r\nHost: local\r\nContent-Length: 10\r\n\r\nx"), /^HTTP\/1.1 400/);
  assert.equal(takes, 0);
  assert.deepEqual(f.calls, { health: 1, verify: 0, accounts: 0, domain: 0 });
});

test("shared denial/failure stops domain work with sanitized responses while the local fast cap remains first", async t => {
  const order = ["account", "protected", "expensive"];
  for (const blocked of ["account", "protected", "expensive"] as const) {
    for (const failure of [false, true]) {
      const takes: RateGroup[] = [];
      const f = await fixture(t, { async take(group) {
        takes.push(group);
        if (group === blocked) { if (failure) throw new Error("private storage subject/password"); return 17; }
        return null;
      } });
      const r = await f.call("/exercises/id/submissions", "POST");
      assert.equal(r.status, failure ? 500 : 429);
      assert.deepEqual(r.body, { error: failure ? { code: "service_unavailable", message: "Service unavailable" } : { code: "rate_limited", message: "Too many requests" } });
      assert.equal(r.headers["retry-after"], failure ? undefined : "17");
      assert.equal(f.calls.domain, 0);
      assert.deepEqual(takes, order.slice(0, order.indexOf(blocked) + 1));
    }
  }
  let shared = 0;
  const f = await fixture(t, { async take() { shared++; return null; } }, { rateLimit: { limits: { public: 1 } } });
  assert.equal((await f.call("/public/stats")).status, 200);
  assert.equal((await f.call("/public/stats")).status, 429);
  assert.equal(shared, 1);
});

test("late shared gates remain awaited and never dispatch work after the response deadline", async t => {
  for (const blocked of ["account", "protected", "expensive"] as const) {
    const entered = deferred(), release = deferred();
    const f = await fixture(t, { async take(group) {
      if (group === blocked) { entered.resolve(); await release.promise; }
      return null;
    } }, { ingress: { operationTimeoutMs: 20, submissionTimeoutMs: 20 } });
    const response = f.call("/exercises/id/submissions", "POST");
    await entered.promise;
    assert.equal((await response).status, 500);
    let settled = false; f.tasks[0]!.then(() => { settled = true; });
    assert.equal(settled, false);
    release.resolve(); await f.tasks[0];
    assert.equal(settled, true); assert.equal(f.calls.domain, 0);
  }
});

test("unconfigured native apps keep their existing behavior without shared DB budgets", async t => {
  const f = await fixture(t);
  assert.equal((await f.call("/health")).status, 200);
  assert.equal((await f.call("/me")).status, 200);
  assert.equal(f.calls.domain, 1);
});

test("independent apps and a warm restart share PostgreSQL transport, account and expensive budgets", async t => {
  if (!process.env.DATABASE_URL) { t.skip("DATABASE_URL missing"); return; }
  const url = new URL(process.env.DATABASE_URL);
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname), "Disposable loopback database required");
  assert.ok(!url.searchParams.has("host") && !url.searchParams.has("hostaddr"), "Host override forbidden");
  const owner = makePool(), suffix = randomUUID().replaceAll("-", "");
  const database = `shared_test_${suffix}`, login = `shared_login_${suffix}`;
  let created = false, createdLogin = false, admin: ReturnType<typeof makePool> | undefined;
  const pools: ReturnType<typeof makePool>[] = [], tasks: Promise<void>[] = [];
  t.after(async () => {
    try {
      await Promise.all(tasks);
      await Promise.all(pools.map(pool => pool.end()));
      await admin?.end();
      if (created) await owner.query(`DROP DATABASE ${database}`);
      if (createdLogin) await owner.query(`DROP ROLE ${login}`);
    } finally { await owner.end(); }
  });
  const inherited = (await owner.query("SELECT datctype FROM pg_database WHERE datname=current_database()")).rows[0].datctype;
  const locale = ["C", "POSIX"].includes(inherited) ? process.platform === "darwin" ? "en_US.UTF-8" : "C.UTF-8" : inherited;
  await owner.query(`CREATE DATABASE ${database} TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE '${locale.replaceAll("'", "''")}'`);
  created = true; url.pathname = `/${database}`; url.search = "";
  admin = makePool(url.toString());
  const migrated = spawnSync(process.env.SUPABASE_CLI_PATH ?? "supabase", ["db", "push", `--remote=${url.toString()}`, "--skip-vault", "--yes"], {
    cwd: fileURLToPath(new URL("../../../", import.meta.url)), stdio: ["ignore", "pipe", "pipe"], timeout: 90000,
    env: { ...process.env, SUPABASE_ACCESS_TOKEN: "", SUPABASE_DB_PASSWORD: "", SUPABASE_PROJECT_REF: "", PGSSLMODE: "disable" },
  });
  assert.equal(migrated.status, 0, "Canonical CLI must initialize the isolated fixture");
  const password = randomUUID();
  await owner.query(`CREATE ROLE ${login} LOGIN INHERIT PASSWORD '${password}'`); createdLogin = true;
  await owner.query(`GRANT dsuc_api TO ${login}`);
  url.username = login; url.password = password;
  function runtime() {
    const pool = makePool(url.toString(), { max: 1 }); pools.push(pool); return pool;
  }
  const firstPool = runtime(), secondPool = runtime();
  assert.equal((await firstPool.query("SELECT current_user AS name")).rows[0].name, login);
  const first = await fixture(t, createPostgresRateGate(firstPool));
  const second = await fixture(t, createPostgresRateGate(secondPool));
  tasks.push(...first.tasks, ...second.tasks);
  async function fill(group: RateGroup, subject: string, count: number) {
    const rows = (await firstPool.query("SELECT dsuc.take_rate_budget($1::text,$2::text) AS retry_after FROM generate_series(1,$3::integer)", [group, subject, count])).rows;
    assert.equal(rows.length, count); assert.ok(rows.every(row => row.retry_after === null));
  }
  await fill("public", "ingress", 599);
  const transport = await Promise.all([
    first.call("/public/stats", "GET", { "x-forwarded-for": "203.0.113.1" }),
    second.call("/public/stats", "GET", { "x-forwarded-for": "203.0.113.2" }),
  ]);
  assert.deepEqual(transport.map(r => r.status).sort(), [200, 429]);
  assert.match(transport.find(r => r.status === 429)!.headers["retry-after"]!, /^[1-9]\d?$/);
  const restarted = await fixture(t, createPostgresRateGate(runtime()));
  assert.equal((await restarted.call("/public/stats")).status, 429);
  // Only this isolated fixture's owner expires its counter, without waiting a minute.
  await admin.query("UPDATE dsuc.rate_budgets SET expires_at=clock_timestamp()-interval '1 second' WHERE group_name='public'");
  assert.equal((await restarted.call("/public/stats")).status, 200);

  await fill("account", user().id, 119);
  const account = await Promise.all([
    first.call("/me", "GET", { authorization: "Bearer first-token" }),
    second.call("/me", "GET", { authorization: "Bearer rotated-token" }),
  ]);
  assert.deepEqual(account.map(r => r.status).sort(), [200, 429]);
  assert.equal((await restarted.call("/me", "GET", { authorization: "Bearer another-token" })).status, 429);

  await fill("expensive", user("22222222-2222-4222-8222-222222222222").id, 29);
  const expensive = await Promise.all([
    first.call("/exercises/id/submissions", "POST", { authorization: "Bearer second" }, '{"user_id":"forged-a"}'),
    second.call("/exercises/id/submissions", "POST", { authorization: "Bearer second", forwarded: "for=attacker" }, '{"user_id":"forged-b"}'),
  ]);
  assert.deepEqual(expensive.map(r => r.status).sort(), [200, 429]);
  assert.equal((await restarted.call("/exercises/id/submissions", "POST", { authorization: "Bearer second" })).status, 429);
  await Promise.all([...first.tasks, ...second.tasks, ...restarted.tasks]);
  assert.equal(firstPool.waitingCount, 0); assert.equal(secondPool.waitingCount, 0);
});
