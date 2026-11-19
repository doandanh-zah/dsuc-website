import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { Agent, request as httpRequest } from "node:http";
import { connect } from "node:net";
import { setImmediate } from "node:timers/promises";
import { createApp, type AppRoutingOptions, type AuthServices, type HealthDatabase } from "./app.ts";
import { createHttpServer, type HttpServerLimits } from "./http-server.ts";
import { createRateLimiter } from "./rate-limit.ts";
import { InvalidSessionError } from "./identity.ts";
import type { Account } from "./accounts.ts";
import type { RouteRegistry } from "./routes/types.ts";
import { readProfileJson } from "./features/profile/validation.ts";
import { readAcademyJson } from "./features/academy/body.ts";
import { readAdminJson } from "./features/admin-users/common.ts";
import { drainServer, ShutdownTimeoutError } from "./shutdown.ts";

const origin = "https://staging.example.invalid";
const account = (id = "verified-user"): Account => ({
  id, privy_did: "did:privy:" + id, email: null, handle: null, display_name: null,
  avatar_url: null, socials: null, solana_address: null, role: "member", position: "president",
  department: null, title: null, bio: null, skills: [], show_wallet: false,
  member_number: null, status: "active", lock_reason: null, created_at: new Date()
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
function fixtures() {
  const user = account();
  const calls = { verify: 0, accounts: 0, business: 0 };
  const services: AuthServices = {
    corsOrigins: new Set([origin]),
    identity: { async verify(token) {
      calls.verify++;
      if (token === "invalid") throw new InvalidSessionError("private rejected token detail");
      return { did: user.privy_did, email: null, embeddedSolanaAddress: null, frozen: false };
    } },
    accounts: {
      async find() { calls.accounts++; return user; },
      async upsert() { calls.accounts++; return user; }
    }
  };
  const routes: RouteRegistry = {
    public: async ctx => { calls.business++; ctx.send(200, []); return true; },
    authenticated: async ctx => { calls.business++; ctx.send(200, { ok: true }); return true; }
  };
  return { user, calls, services, routes };
}
async function listen(t: TestContext, fixture = fixtures(), routing: AppRoutingOptions = {}, native: HttpServerLimits = {}, db: HealthDatabase = { query: async () => [] }) {
  const server = createHttpServer(createApp(db, fixture.services, { routes: fixture.routes, ...routing }), native);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  t.after(async () => {
    server.closeAllConnections();
    if (server.listening) { server.close(); await once(server, "close"); }
  });
  const send = async (path: string, options: { method?: string; token?: string | null; headers?: Record<string, string>; body?: string; agent?: Agent } = {}) => {
    const headers: Record<string, string> = { ...options.headers };
    if (options.token !== null) headers.authorization = "Bearer " + (options.token ?? "fixture");
    return new Promise<{ status: number; body: any; headers: import("node:http").IncomingHttpHeaders; text: string }>((resolve, reject) => {
      const req = httpRequest({ host: "127.0.0.1", port: address.port, path, method: options.method ?? "GET", headers, agent: options.agent ?? false }, res => {
        const chunks: Buffer[] = [];
        res.on("data", chunk => chunks.push(chunk));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          try { resolve({ status: res.statusCode!, body: text ? JSON.parse(text) : null, headers: res.headers, text }); }
          catch (cause) { reject(cause); }
        });
      });
      req.on("error", reject);
      req.setTimeout(3000, () => req.destroy(new Error("Test request timed out")));
      req.end(options.body);
    });
  };
  const raw = (request: string) => new Promise<string>((resolve, reject) => {
    const socket = connect({ host: "127.0.0.1", port: address.port });
    let text = "";
    socket.setTimeout(3000, () => socket.destroy(new Error("Test socket timed out")));
    socket.on("connect", () => socket.write(request));
    socket.on("data", chunk => { text += chunk.toString("utf8"); });
    socket.on("end", () => resolve(text));
    socket.on("error", reject);
    socket.on("close", () => resolve(text));
  });
  return { send, raw, server, fixture };
}

test("public bursts have stable Retry-After, ignore spoofed forwarding and keep health/CORS usable", async t => {
  let time = 1000;
  const { send, fixture } = await listen(t, fixtures(), { hardening: { rateLimit: { now: () => time, limits: { public: 2 } } } });
  for (const ip of ["192.0.2.1", "192.0.2.2"]) {
    assert.equal((await send("/public/stats", { token: null, headers: { origin, "x-forwarded-for": ip } })).status, 200);
  }
  const denied = await send("/public/stats", { token: null, headers: { origin, "x-forwarded-for": "192.0.2.3", forwarded: "for=192.0.2.4" } });
  assert.equal(denied.status, 429);
  assert.equal(denied.headers["retry-after"], "60");
  assert.equal(denied.headers["access-control-allow-origin"], origin);
  assert.deepEqual(denied.body, { error: { code: "rate_limited", message: "Too many requests" } });
  time += 1000;
  assert.equal((await send("/departments", { token: null })).headers["retry-after"], "59");
  assert.equal((await send("/health", { token: null })).status, 200);
  assert.equal((await send("/auth/session", { method: "OPTIONS", token: null, headers: { origin: "https://attacker.invalid" } })).status, 403);
  time += 59_000;
  const preflight = await send("/auth/session", { method: "OPTIONS", token: null, headers: { origin } });
  assert.equal(preflight.status, 204);
  assert.equal(fixture.calls.verify, 0);
});

test("invalid-token authentication bursts are bounded before expensive verification", async t => {
  const { send, fixture } = await listen(t, fixtures(), { hardening: { rateLimit: { limits: { auth: 2 } } } });
  for (let n = 0; n < 2; n++) assert.equal((await send("/auth/session", { method: "POST", token: "invalid" })).status, 401);
  const denied = await send("/auth/session", { method: "POST", token: "invalid", headers: { "x-forwarded-for": "203.0.113.99" } });
  assert.equal(denied.status, 429);
  assert.equal(fixture.calls.verify, 2);
  assert.equal(fixture.calls.accounts, 0);
});

test("verified account limits separate users behind one peer and do not trust token rotation", async t => {
  const fixture = fixtures();
  const other = account("second-user");
  fixture.services.identity.verify = async token => ({ did: token === "second" ? other.privy_did : fixture.user.privy_did, email: null, embeddedSolanaAddress: null, frozen: false });
  fixture.services.accounts.find = async did => did === other.privy_did ? other : fixture.user;
  const { send } = await listen(t, fixture, { hardening: { rateLimit: { limits: { account: 2 } } } });
  assert.equal((await send("/me")).status, 200);
  assert.equal((await send("/me")).status, 200);
  assert.equal((await send("/me", { token: "rotated-token-for-same-user" })).status, 429);
  assert.equal((await send("/me", { token: "second" })).status, 200);
  fixture.user.status = "locked";
  assert.equal((await send("/me")).body.error.code, "account_locked");
});

test("ordinary autosave/answers/profile writes do not spend the expensive-work budget", async t => {
  const { send } = await listen(t, fixtures(), { hardening: { rateLimit: { limits: { expensive: 1 } } } });
  for (const [path, method] of [["/tests/attempts/id", "PATCH"], ["/lessons/id/answers", "POST"], ["/me", "PATCH"], ["/me/projects", "POST"]]) {
    for (let n = 0; n < 3; n++) assert.equal((await send(path!, { method })).status, 200);
  }
  assert.equal((await send("/exercises/id/submissions", { method: "POST" })).status, 200);
  for (const [path, method] of [["/exercises/id/submissions", "POST"], ["/admin/courses/id/publish", "POST"],
    ["/admin/badges", "POST"], ["/admin/badges/id", "PATCH"], ["/admin/badges/id/awards", "POST"], ["/admin/tables/badges/id", "PATCH"]]) {
    assert.equal((await send(path!, { method })).status, 429);
  }
});

test("limiter storage is bounded without evicting live principals and resets after expiry", () => {
  let time = 1000;
  const limiter = createRateLimiter({ now: () => time, maxEntries: 2, limits: { public: 1 } });
  assert.equal(limiter.take("public", "first"), null);
  assert.equal(limiter.take("public", "second"), null);
  for (let n = 0; n < 1000; n++) assert.equal(limiter.take("public", "new-" + n), 60);
  assert.equal(limiter.take("public", "first"), 60);
  time += 60_000;
  assert.equal(limiter.take("public", "new"), null);
});

test("malformed targets, duplicate authorization and header overflow fail without leaking request data", async t => {
  const { raw, fixture } = await listen(t);
  for (const path of ["/%E0%A4%A", "/%00private", "http://attacker.invalid/health", "//attacker.invalid/health"]) {
    assert.match(await raw(`GET ${path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n`), /^HTTP\/1\.1 400 /);
  }
  const duplicate = await raw("GET /me HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer first-private-value\r\nAuthorization: Bearer second-private-value\r\nConnection: close\r\n\r\n");
  assert.match(duplicate, /^HTTP\/1\.1 400 /);
  assert.doesNotMatch(duplicate, /private-value/);
  assert.match(await raw("GET /health HTTP/1.1\r\nConnection: close\r\n\r\n"), /^HTTP\/1\.1 400 /);
  const manyHeaders = Array.from({ length: 65 }, (_, index) => `X-${index}: value\r\n`).join("");
  assert.match(await raw(`GET /health HTTP/1.1\r\nHost: localhost\r\n${manyHeaders}\r\n`), /^HTTP\/1\.1 400 /);
  const large = await raw(`GET /health HTTP/1.1\r\nHost: localhost\r\nSecret: private-header-${"x".repeat(17000)}\r\n\r\n`);
  assert.match(large, /^HTTP\/1\.1 431 /);
  assert.doesNotMatch(large, /private-header|stack|SELECT/);
  assert.equal(fixture.calls.verify, 0);
  assert.equal(fixture.calls.business, 0);
});

test("encoded admin paths and fresh locked/demoted actors cannot enter business handlers", async t => {
  const fixture = fixtures();
  fixture.user.role = "community"; fixture.user.position = null;
  const { send } = await listen(t, fixture);
  for (const path of ["/admin/users", "/%61dmin/users", "/admin%2Fusers"]) assert.equal((await send(path)).status, 403);
  fixture.user.role = "member"; fixture.user.position = "corelead";
  assert.equal((await send("/admin/users")).status, 200);
  fixture.user.status = "locked";
  assert.equal((await send("/admin/users")).body.error.code, "account_locked");
  fixture.user.status = "active"; fixture.user.role = "mentor";
  assert.equal((await send("/admin/users")).status, 403);
  assert.equal(fixture.calls.business, 1);
});

test("oversized declared/chunked and slow bodies fail before identity or business mutation", async t => {
  const fixture = fixtures();
  const { raw, send } = await listen(t, fixture, { hardening: { ingress: { bodyBytes: 64, bodyTimeoutMs: 50 } } });
  const declared = await raw("POST /me/projects HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer fixture\r\nContent-Length: 65\r\n\r\n");
  assert.match(declared, /^HTTP\/1\.1 400 /);
  const chunked = await raw(`POST /me/projects HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer fixture\r\nTransfer-Encoding: chunked\r\n\r\n41\r\n${"x".repeat(65)}\r\n0\r\n\r\n`);
  assert.match(chunked, /^HTTP\/1\.1 400 /);
  const slow = await raw("POST /auth/session HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer fixture\r\nContent-Length: 20\r\n\r\n{");
  assert.match(slow, /^HTTP\/1\.1 400 /);
  assert.equal((await send("/health", { token: null, headers: { "content-length": "1" }, body: "x" })).status, 400);
  assert.equal(fixture.calls.verify, 0);
  assert.equal(fixture.calls.business, 0);
});

test("buffered chunked UTF-8 replays through all existing domain JSON readers unchanged", async t => {
  const fixture = fixtures();
  const input = { note: "  Đà Nẵng 🎓  ", flags: [true, false], nested: { value: 12 } };
  fixture.routes.authenticated = async ctx => {
    const read = ctx.path === "/me" ? readProfileJson : ctx.path.startsWith("/admin/") ? readAdminJson : readAcademyJson;
    ctx.send(200, await read(ctx.req));
    return true;
  };
  const { raw } = await listen(t, fixture);
  const bytes = Buffer.from(JSON.stringify(input));
  for (const path of ["/me", "/admin/site_stats", "/lessons/example/answers"]) {
    const response = await raw(`POST ${path} HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer fixture\r\nContent-Type: application/json\r\nTransfer-Encoding: chunked\r\nConnection: close\r\n\r\n${bytes.length.toString(16)}\r\n${bytes.toString()}\r\n0\r\n\r\n`);
    assert.match(response, /^HTTP\/1\.1 200 /);
    assert.deepEqual(JSON.parse(response.split("\r\n\r\n")[1]!), input);
  }
});

test("slow/incomplete headers and idle sockets are bounded before application work", async t => {
  const { raw, fixture } = await listen(t, fixtures(), {}, { headersTimeoutMs: 50, requestTimeoutMs: 500, checkingIntervalMs: 10, idleTimeoutMs: 500 });
  assert.match(await raw("GET /health HTTP/1.1\r\nHost: localhost\r\n"), /^HTTP\/1\.1 408 /);
  const idle = await listen(t, fixtures(), {}, { idleTimeoutMs: 50 });
  assert.equal(await idle.raw(""), "");
  assert.equal(fixture.calls.verify, 0);
});

test("body replay preserves a keep-alive connection and never consumes the following request", async t => {
  const fixture = fixtures(), ports: number[] = [];
  fixture.routes.authenticated = async ctx => {
    ports.push(ctx.req.socket.remotePort!);
    ctx.send(200, await readAdminJson(ctx.req));
    return true;
  };
  const { send } = await listen(t, fixture);
  const agent = new Agent({ keepAlive: true, maxSockets: 1 });
  t.after(() => agent.destroy());
  for (const value of ["first", "second"]) {
    const response = await send("/me", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ value }), agent });
    assert.equal(response.status, 200);
    assert.deepEqual(response.body, { value });
  }
  assert.equal(new Set(ports).size, 1);
});

test("expired identity/account awaits never dispatch a late mutation or bootstrap", async t => {
  for (const phase of ["identity", "account"] as const) {
    const fixture = fixtures();
    const blocked = deferred<void>();
    if (phase === "identity") fixture.services.identity.verify = async () => {
      await blocked.promise;
      return { did: fixture.user.privy_did, email: null, embeddedSolanaAddress: null, frozen: false };
    };
    else fixture.services.accounts.find = async () => { fixture.calls.accounts++; await blocked.promise; return fixture.user; };
    const { send } = await listen(t, fixture, { hardening: { ingress: { operationTimeoutMs: 50 } } });
    const response = await send(phase === "identity" ? "/auth/session" : "/me", { method: phase === "identity" ? "POST" : "PATCH" });
    assert.equal(response.status, 500);
    assert.deepEqual(response.body, { error: { code: "service_unavailable", message: "Service unavailable" } });
    blocked.resolve();
    await setImmediate();
    assert.equal(fixture.calls.business, 0);
    assert.equal(fixture.calls.accounts, phase === "identity" ? 0 : 1);
  }
});

test("health has a bounded DB deadline and submission gets its longer operation budget", async t => {
  const db = deferred<void>();
  const { send } = await listen(t, fixtures(), { hardening: { ingress: { healthTimeoutMs: 40 } } }, {}, { query: () => db.promise });
  assert.equal((await send("/health", { token: null })).status, 503);
  db.resolve();
  const release = deferred<void>();
  const fixture = fixtures();
  fixture.routes.authenticated = async ctx => { await release.promise; ctx.send(200, { ok: true }); return true; };
  const app = await listen(t, fixture, { hardening: { ingress: { operationTimeoutMs: 60, submissionTimeoutMs: 500 } } }, { idleTimeoutMs: 20 });
  const submission = app.send("/exercises/id/submissions", { method: "POST" });
  assert.equal((await app.send("/me")).status, 500);
  release.resolve();
  assert.equal((await submission).status, 200);
});

test("in-flight admission bounds body memory independently from the health budget", async t => {
  const fixture = fixtures();
  const started = deferred<void>(), release = deferred<void>();
  fixture.services.identity.verify = async () => {
    started.resolve(); await release.promise;
    return { did: fixture.user.privy_did, email: null, embeddedSolanaAddress: null, frozen: false };
  };
  const { send } = await listen(t, fixture, { hardening: { ingress: { maxInFlight: 1 } } });
  const first = send("/me");
  await started.promise;
  assert.equal((await send("/me")).status, 429);
  assert.equal((await send("/health", { token: null })).status, 200);
  release.resolve();
  assert.equal((await first).status, 200);
  assert.equal((await send("/me")).status, 200);
});

test("unexpected SQL/identity exceptions stay sanitized after the ingress boundary", async t => {
  const fixture = fixtures();
  fixture.routes.authenticated = async () => { throw new Error("SELECT secret FROM private_table; bearer-private-value postgres://u:password@host"); };
  const { send } = await listen(t, fixture);
  const response = await send("/me");
  assert.equal(response.status, 500);
  assert.deepEqual(response.body, { error: { code: "service_unavailable", message: "Service unavailable" } });
  assert.doesNotMatch(response.text, /SELECT|password|bearer-private|private_table|stack/);
});

test("shutdown drains an active two-phase HTTP handler before ending DB admissions", async t => {
  const fixture = fixtures(), started = deferred<void>(), external = deferred<void>();
  let ended = false, queries = 0;
  const pool = {
    async end() { ended = true; },
    async query() { assert.equal(ended, false, "DB admissions must stay open until HTTP drains"); queries++; }
  };
  fixture.routes.authenticated = async ctx => {
    started.resolve(); await external.promise;
    await pool.query();
    ctx.send(200, { ok: true });
    return true;
  };
  const { server, send } = await listen(t, fixture);
  const response = send("/exercises/id/submissions", { method: "POST" });
  await started.promise;
  const shutdown = drainServer(server, pool, 500);
  assert.equal(ended, false);
  external.resolve();
  assert.equal((await response).status, 200);
  await shutdown;
  assert.equal(queries, 1);
  assert.equal(ended, true);
});

test("shutdown has one bounded deadline for hung active HTTP work", async t => {
  const fixture = fixtures(), started = deferred<void>(), blocked = deferred<void>();
  let ended = false;
  fixture.routes.authenticated = async ctx => {
    started.resolve(); await blocked.promise; ctx.send(200, {}); return true;
  };
  const { server, send } = await listen(t, fixture);
  const response = send("/me").catch(cause => cause);
  await started.promise;
  await assert.rejects(drainServer(server, { async end() { ended = true; } }, 40), ShutdownTimeoutError);
  assert.equal(ended, false);
  assert.ok(await response instanceof Error);
  blocked.resolve();
});

test("the server's default drain budget expires at 25s below the Free provider window", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let forced = false, ended = false;
  const server = {
    close() { return this; },
    closeAllConnections() { forced = true; }
  } as unknown as import("node:http").Server;
  const failure = assert.rejects(drainServer(server, { async end() { ended = true; } }), ShutdownTimeoutError);
  t.mock.timers.tick(24_999);
  assert.equal(forced, false);
  t.mock.timers.tick(1);
  await failure;
  assert.equal(forced, true);
  assert.equal(ended, false);
});

test("invalid drain configuration fails before closing HTTP or DB admissions", async () => {
  let closes = 0, ends = 0;
  const server = { close() { closes++; return this; } } as unknown as import("node:http").Server;
  for (const value of [0, -1, 1.5, NaN, Infinity]) {
    await assert.rejects(drainServer(server, { async end() { ends++; } }, value), /Invalid shutdown deadline/);
  }
  assert.equal(closes, 0);
  assert.equal(ends, 0);
});
