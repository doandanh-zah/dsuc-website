import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer, type RequestListener } from "node:http";
import { once } from "node:events";
import { createApp, type AuthServices, type AppRoutingOptions } from "./app.ts";
import type { Account } from "./accounts.ts";
import { InvalidSessionError } from "./identity.ts";
import { createRouteRegistry, type RouteModules } from "./routes/index.ts";
import type { RouteContext, RouteDatabase, RouteHandler } from "./routes/types.ts";

function account(role = "community", position: string | null = null): Account {
  return {
    id: "server-user", privy_did: "did:privy:verified", email: null, handle: null,
    display_name: null, avatar_url: null, socials: null, solana_address: null,
    role, position, department: null, title: null, bio: null, skills: [],
    show_wallet: false, member_number: null, status: "active", lock_reason: null,
    created_at: "2026-11-20T00:00:00Z"
  };
}
const database: RouteDatabase = {
  async query() { throw new Error("Unexpected fixture query"); },
  async connect() { throw new Error("Unexpected fixture connection"); }
};
function context(path = "/public/stats", method = "GET", user: Account | null = null): RouteContext {
  return {
    req: {} as RouteContext["req"], res: {} as RouteContext["res"],
    db: database, url: new URL(path, "http://localhost"), path, method, account: user,
    send: () => {}, fail: () => {}, empty: () => {}
  };
}
function services(user: Account | null = account()): AuthServices {
  return {
    corsOrigins: new Set(["https://staging.example.invalid"]),
    identity: { async verify(token) {
      if (token === "invalid") throw new InvalidSessionError("Invalid");
      return { did: "did:privy:verified", email: null, embeddedSolanaAddress: null, frozen: token === "frozen" };
    } },
    accounts: { async find() { return user; }, async upsert() {
      if (!user) throw new Error("Unexpected bootstrap");
      return user;
    } }
  };
}
async function request(app: RequestListener, path: string, options: {
  method?: string; bearer?: string; origin?: string;
} = {}) {
  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Server is not listening");
  try {
    const headers: Record<string, string> = {};
    if (options.bearer) headers.authorization = "Bearer " + options.bearer;
    if (options.origin) headers.origin = options.origin;
    const response = await fetch("http://127.0.0.1:" + address.port + path, {
      method: options.method ?? "GET", headers
    });
    const text = await response.text();
    return { status: response.status, headers: response.headers, text, body: text ? JSON.parse(text) : null };
  } finally {
    server.close();
    await once(server, "close");
  }
}
const unimplemented: RouteHandler = async () => false;
const unimplementedModules: RouteModules = {
  publicContent: unimplemented, profile: unimplemented, members: unimplemented,
  academy: unimplemented, adminUsers: unimplemented, badges: unimplemented,
  adminCourses: unimplemented, playground: unimplemented, social: unimplemented,
  subtitles: unimplemented, adminEmails: unimplemented, meet: unimplemented,
  meetPublic: unimplemented, agentConnections: unimplemented
};
function registry(modules: Partial<RouteModules> = {}) {
  return createRouteRegistry({ ...unimplementedModules, ...modules });
}
function app(auth = services(), modules: Partial<RouteModules> = {}, options: AppRoutingOptions = {}) {
  return createApp({ query: async () => [] }, auth, {
    database, routes: registry(modules), ...options
  });
}
const handled: RouteHandler = async (ctx) => { ctx.send(200, { handled: true }); return true; };

test("unimplemented modules return false and preserve HTTP 404 fallbacks", async () => {
  const routes = registry();
  assert.equal(await routes.public(context()), false);
  assert.equal(await routes.authenticated(context("/me", "GET", account())), false);
  assert.equal((await request(app(), "/public/stats")).status, 404);
  assert.equal((await request(app(), "/me", { bearer: "verified" })).status, 404);
});

test("registry requires a verified account and an admin role/position for direct admin dispatch", async () => {
  let called = false;
  const routes = registry({ adminUsers: async () => { called = true; return true; } });
  await assert.rejects(() => routes.authenticated(context("/me")), /Authenticated context required/);
  await assert.rejects(() => routes.authenticated(context("/admin/users", "GET", account())), /Admin context required/);
  await assert.rejects(() => routes.authenticated(context("/ad%6Din%2Fusers", "GET", account())), /Admin context required/);
  assert.equal(called, false);
});

test("public registry only invokes public modules and short-circuits once handled", async () => {
  const calls: string[] = [];
  const routes = registry({
    publicContent: async () => { calls.push("public"); return false; },
    academy: async () => { calls.push("academy"); return true; },
    profile: async () => { throw new Error("Protected module reached"); }
  });
  assert.equal(await routes.public(context("/certificates/DSUC-ST-000001")), true);
  assert.deepEqual(calls, ["public", "academy"]);
  for (const [path, method] of [
    ["/health", "GET"], ["/me", "GET"], ["/admin/users", "GET"],
    ["/public/stats", "POST"], ["/public/partners/extra", "GET"],
    ["/certificates/code/private", "GET"], ["/departments/extra", "GET"],
    ["/%70ublic/stats", "GET"], ["/public%2Fstats", "GET"]
  ]) assert.equal(await routes.public(context(path, method)), false);
  assert.deepEqual(calls, ["public", "academy"]);
  const first = registry({
    publicContent: async () => true,
    academy: async () => { throw new Error("Dispatch continued after response"); }
  });
  assert.equal(await first.public(context()), true);
});

test("authenticated registry preserves order, skips unmatched modules and stops after handling", async () => {
  const calls: string[] = [];
  const user = account();
  const routes = registry({
    profile: async (ctx) => { assert.equal(ctx.account, user); calls.push("profile"); return false; },
    members: async () => { calls.push("members"); return true; },
    academy: async () => { throw new Error("Dispatch continued after response"); }
  });
  assert.equal(await routes.authenticated(context("/members", "GET", user)), true);
  assert.deepEqual(calls, ["profile", "members"]);
});

test("only the four contracted feature GETs bypass bearer verification", async () => {
  const auth = services();
  auth.identity.verify = async () => { throw new Error("Public route attempted authentication"); };
  const publicApp = app(auth, { publicContent: handled, academy: handled });
  for (const path of ["/public/stats", "/public/partners", "/departments", "/certificates/DSUC-ST-000001"]) {
    const result = await request(publicApp, path, { bearer: "invalid" });
    assert.equal(result.status, 200, path);
    assert.deepEqual(result.body, { handled: true });
  }
  for (const path of ["/public/stats/private", "/certificates", "/certificates/code/private", "/departments/extra", "/unknown", "/%70ublic/stats", "/public%2Fstats"]) {
    assert.equal((await request(publicApp, path)).status, 401, path);
  }
  for (const method of ["POST", "PATCH", "DELETE", "PUT"]) {
    assert.equal((await request(publicApp, "/public/stats", { method })).status, 401, method);
  }
});

test("missing, invalid, frozen, uninitialized and locked identities never invoke protected handlers", async () => {
  let calls = 0;
  const profile: RouteHandler = async () => { calls++; return true; };
  const protectedApp = app(services(), { profile });
  assert.equal((await request(protectedApp, "/me")).status, 401);
  assert.equal((await request(protectedApp, "/me", { bearer: "invalid" })).status, 401);
  assert.equal((await request(protectedApp, "/me", { bearer: "frozen" })).body.error.code, "account_locked");
  assert.equal((await request(app(services(null), { profile }), "/me", { bearer: "verified" })).body.error.code, "account_not_initialized");
  const locked = { ...account(), status: "locked" };
  assert.equal((await request(app(services(locked), { profile }), "/me", { bearer: "verified" })).body.error.code, "account_locked");
  assert.equal(calls, 0);
});

test("HTTP admin guard runs before any module, including a permissive earlier module", async () => {
  for (const [role, position, isDepartmentLead, permitted] of [
    ["member", "president", false, true], ["member", "vice_president", false, true], ["member", "corelead", false, true],
    ["member", "media_lead", false, true], ["member", null, true, true],
    ["member", null, false, false],
    ["community", "president", false, false], ["mentor", "president", false, false], ["mentor", null, true, false]
  ] as const) {
    let calls = 0;
    const profile: RouteHandler = async (ctx) => { calls++; ctx.empty(204); return true; };
    for (const path of ["/admin/users", "/ad%6Din/users", "/admin%2Fusers"]) {
      const result = await request(app(services({ ...account(role, position), is_department_lead: isDepartmentLead }), { profile }), path, { bearer: "verified" });
      assert.equal(result.status, permitted ? 204 : 403, role + " " + position + " lead=" + isDepartmentLead + " " + path);
    }
    assert.equal(calls, permitted ? 3 : 0);
  }
});

test("module context carries the verified server account, query URL and typed database", async () => {
  const user = account();
  const profile: RouteHandler = async (ctx) => {
    assert.equal(ctx.account, user);
    assert.equal(ctx.db, database);
    assert.equal(ctx.path, "/me/projects");
    assert.equal(ctx.url.searchParams.get("cursor"), "opaque + dấu");
    assert.equal(ctx.method, "PATCH");
    ctx.fail(422, "invalid_title", "Invalid title", "title");
    return true;
  };
  const result = await request(app(services(user), { profile }), "/me/projects?cursor=opaque%20%2B%20d%E1%BA%A5u", { method: "PATCH", bearer: "verified" });
  assert.equal(result.status, 422);
  assert.deepEqual(result.body, { error: { code: "invalid_title", message: "Invalid title", field: "title" } });
  assert.equal(result.headers.get("cache-control"), "no-store");
  assert.equal(result.headers.get("x-content-type-options"), "nosniff");
});

test("public and protected module failures use sanitized 500 responses", async () => {
  const failure: RouteHandler = async () => { throw new Error("sensitive SQL and identity details"); };
  for (const [path, modules, bearer] of [
    ["/public/stats", { publicContent: failure }, undefined],
    ["/me", { profile: failure }, "verified"]
  ] as const) {
    const result = await request(app(services(), modules), path, { bearer });
    assert.equal(result.status, 500);
    assert.deepEqual(result.body, { error: { code: "service_unavailable", message: "Service unavailable" } });
  }
});

test("health-only database cannot silently stand in for a module query or transaction", async () => {
  for (const action of ["query", "connect"] as const) {
    const profile: RouteHandler = async (ctx) => {
      if (action === "query") await ctx.db.query("SELECT 1");
      else await ctx.db.connect();
      ctx.send(200, { shouldNotRun: true });
      return true;
    };
    const result = await request(app(services(), { profile }, { database: undefined }), "/me", { bearer: "verified" });
    assert.equal(result.status, 500);
    assert.equal(result.text.includes("configured"), false);
  }
});

test("CORS rejects unapproved origins and OPTIONS does not enter module dispatch", async () => {
  let calls = 0;
  const publicContent: RouteHandler = async () => { calls++; return false; };
  const publicApp = app(services(), { publicContent });
  const denied = await request(publicApp, "/public/stats", { origin: "https://attacker.invalid" });
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get("access-control-allow-origin"), null);
  const preflight = await request(publicApp, "/public/stats", { method: "OPTIONS", origin: "https://staging.example.invalid" });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.text, "");
  assert.equal(preflight.headers.get("access-control-allow-origin"), "https://staging.example.invalid");
  assert.equal(calls, 0);
});

test("health stays in core, malformed escapes fail before dispatch, and empty responses have no body", async () => {
  let calls = 0;
  const profile: RouteHandler = async (ctx) => {
    calls++;
    ctx.empty(204);
    ctx.send(200, { ignored: true });
    ctx.empty(204);
    return true;
  };
  const protectedApp = app(services(), { profile });
  const health = await request(protectedApp, "/health");
  assert.equal(health.status, 200);
  assert.deepEqual(health.body, { status: "ok", service: "dsuc-api" });
  assert.equal(calls, 0);
  const malformed = await request(protectedApp, "/me/projects/%ZZ", { method: "DELETE", bearer: "verified" });
  assert.equal(malformed.status, 400);
  assert.equal(malformed.body.error.code, "invalid_request");
  assert.equal(calls, 0);
  const empty = await request(protectedApp, "/me/projects/project-id", { method: "DELETE", bearer: "verified" });
  assert.equal(empty.status, 204);
  assert.equal(empty.text, "");
  assert.equal(calls, 1);
});
