import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { createApp, type AuthServices } from "./app.ts";
import { isAdmin, toMe, type Account, type AccountStore } from "./accounts.ts";
import { getEmbeddedSolanaAddress, InvalidSessionError, IdentityServiceError, type VerifiedIdentity } from "./identity.ts";
import { configuredOrigins } from "./security.ts";
import type { RouteRegistry } from "./routes/types.ts";
import type { LinkedAccount } from "@privy-io/node";

function makeAccount(did: string, role = "community", position: string | null = null): Account {
  return {
    id: randomUUID(), privy_did: did, email: null, handle: null,
    display_name: null, avatar_url: null, socials: {x:null,github:null,telegram:null,website:null},
    solana_address: null, role, position, department: null, title: null, bio: null,
    skills: [], show_wallet: false, member_number: null, created_at: new Date(),
    status: "active", lock_reason: null
  };
}
function makeServices(initial?: Account) {
  const rows = new Map<string, Account>();
  if (initial) rows.set(initial.privy_did, initial);
  const accounts: AccountStore = {
    async upsert(identity) {
      const existing = rows.get(identity.did) ?? makeAccount(identity.did);
      existing.email = identity.email;
      existing.solana_address = identity.embeddedSolanaAddress;
      rows.set(identity.did, existing);
      return existing;
    },
    async find(did) { return rows.get(did) ?? null; }
  };
  const services: AuthServices = {
    accounts,
    corsOrigins: configuredOrigins("https://dsuc.website,http://localhost:3000"),
    identity: {
      async verify(token): Promise<VerifiedIdentity> {
        if (token === "expired" || token === "invalid" || token === "wrongapp") {
          throw new InvalidSessionError("Invalid");
        }
        if (token === "down") throw new IdentityServiceError("Unavailable");
        return {
          did: "did:privy:" + token,
          email: "mail@example.invalid",
          embeddedSolanaAddress: null,
          frozen: token === "frozen"
        };
      }
    }
  };
  return { rows, services };
}
async function send(services: AuthServices, path: string, opts: {
  method?: string; bearer?: string; body?: string; origin?: string
} = {}) {
  const isolatedRoutes: RouteRegistry = { public: async () => false, authenticated: async () => false };
  const server = createServer(createApp({ query: async () => [] }, services, {routes:isolatedRoutes}));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Not listening");
  try {
    const headers: Record<string,string> = {};
    if (opts.bearer !== undefined) headers.authorization = "Bearer " + opts.bearer;
    if (opts.origin) headers.origin = opts.origin;
    if (opts.body) headers["content-type"] = "application/json";
    const response = await fetch("http://127.0.0.1:" + address.port + path, {
      method: opts.method ?? "GET", headers, body: opts.body
    });
    const json = response.status === 204 ? null : await response.json();
    return { status: response.status, json, headers: response.headers };
  } finally {
    server.close();
    await once(server, "close");
  }
}

test("POST /auth/session creates a community account and never trusts submitted privileges", async () => {
  const { rows, services } = makeServices();
  const r = await send(services, "/auth/session", {
    method: "POST", bearer: "first",
    body: JSON.stringify({ role: "member", position: "president", privy_did: "did:privy:admin", solana_address: "spoofed", isAdmin: true })
  });
  assert.equal(r.status, 200);
  assert.equal(r.json.user.privy_did, "did:privy:first");
  assert.equal(r.json.user.role, "community");
  assert.equal(r.json.user.solana_address, null);
  assert.equal(r.json.isAdmin, false);
  assert.equal(rows.size, 1);
  assert.deepEqual(Object.keys(r.json).sort(), ["isAdmin", "user"]);
  assert.equal(r.json.user.created_at.endsWith("Z"), true);
});

test("repeated bootstrap keeps server-approved role and produces matching isAdmin", async () => {
  const { rows, services } = makeServices();
  await send(services, "/auth/session", { method: "POST", bearer: "repeat" });
  const entry = rows.get("did:privy:repeat");
  if (!entry) throw new Error("Missing account");
  entry.role = "member"; entry.position = "corelead";
  const result = await send(services, "/auth/session", { method: "POST", bearer: "repeat" });
  assert.equal(result.status, 200);
  assert.equal(result.json.isAdmin, true);
  assert.equal(result.json.user.role, "member");
  assert.equal(result.json.user.position, "corelead");
  assert.equal(rows.size, 1);
});

test("401 invalid/missing tokens, 500 identity outage, 403 frozen and locked accounts", async () => {
  const { rows, services } = makeServices();
  for (const bearer of [undefined,"expired","invalid","wrongapp"]) {
    const r = await send(services, "/auth/session", { method: "POST", bearer });
    assert.equal(r.status, 401);
  }
  const unavailable = await send(services, "/auth/session", { method:"POST", bearer:"down" });
  assert.equal(unavailable.status, 500);
  const frozen = await send(services, "/auth/session", { method:"POST", bearer:"frozen" });
  assert.equal(frozen.status, 403);
  assert.equal(frozen.json.error.code, "account_locked");
  await send(services, "/auth/session", { method:"POST", bearer:"locked" });
  const account = rows.get("did:privy:locked");
  if (!account) throw new Error("Missing account");
  account.status = "locked";
  const denied = await send(services, "/auth/session", { method:"POST", bearer:"locked" });
  assert.equal(denied.status, 403);
  assert.equal(denied.json.error.code, "account_locked");
  const anyProtected = await send(services, "/me", { bearer:"locked" });
  assert.equal(anyProtected.status, 403);
  assert.equal(anyProtected.json.error.code, "account_locked");
});

test("admin guard always checks role, position, department lead, and active status", async () => {
  for (const [role, position, isDepartmentLead, status, authorized] of [
    ["member", "president", false, "active", true],
    ["member", "vice_president", false, "active", true],
    ["member", "corelead", false, "active", true],
    ["member", "media_lead", false, "active", true],
    ["member", null, true, "active", true],
    ["member", null, true, "locked", false],
    ["member", "media_lead", false, "locked", false],
    ["community", null, false, "active", false],
    ["community", null, true, "active", false],
    ["member", null, false, "active", false],
    ["mentor", "president", false, "active", false],
    ["mentor", null, true, "active", false],
    ["mentor", null, false, "active", false],
    ["mystery", "president", false, "active", false],
  ] as const) {
    const account = { ...makeAccount("did:privy:rolecheck", role, position), status, is_department_lead: isDepartmentLead };
    assert.equal(isAdmin(account), authorized);
    const { services } = makeServices(account);
    const r = await send(services, "/admin/users", { bearer: "rolecheck" });
    assert.equal(r.status, status === "locked" ? 403 : authorized ? 404 : 403, `${role} ${position} lead=${isDepartmentLead} ${status}`);
  }
});

test("protected API returns 403 before bootstrap and 404 after; public APIs never require bearer", async () => {
  const {services}=makeServices();
  const pending=await send(services,"/me",{bearer:"new"});
  assert.equal(pending.status,403);
  assert.equal(pending.json.error.code,"account_not_initialized");
  await send(services,"/auth/session",{method:"POST",bearer:"new"});
  assert.equal((await send(services,"/me",{bearer:"new"})).status,404);
  for(const path of ["/public/stats","/public/partners","/departments","/certificates/DSUC-AB-123456"]) {
    assert.equal((await send(services,path)).status,404);
  }
});

test("CORS preflight allows configured exact origins only", async () => {
  const { services }=makeServices();
  const valid=await send(services,"/auth/session",{method:"OPTIONS",origin:"https://dsuc.website"});
  assert.equal(valid.status,204);
  assert.equal(valid.headers.get("access-control-allow-origin"),"https://dsuc.website");
  assert.match(valid.headers.get("access-control-allow-methods") ?? "",/POST/);
  const bad=await send(services,"/auth/session",{method:"OPTIONS",origin:"https://attacker.invalid"});
  assert.equal(bad.status,403);
  assert.equal(bad.headers.get("access-control-allow-origin"),null);
  assert.throws(()=>configuredOrigins("https://*.dsuc.website"));
});

test("trusted embedded Solana address is not an external login wallet", () => {
  const linked = [
    {type:"wallet",chain_type:"solana",address:"external_address",wallet_client_type:"phantom",connector_type:"external"},
    {type:"wallet",chain_type:"solana",address:"embedded_wallet",wallet_client_type:"privy",connector_type:"embedded",wallet_index:0}
  ] as unknown as LinkedAccount[];
  assert.equal(getEmbeddedSolanaAddress(linked),"embedded_wallet");
  assert.equal(getEmbeddedSolanaAddress(linked.slice(0,1)),null);
});

test("database provisioning failure returns published 500 envelope, never 401 or 503", async () => {
  const {services} = makeServices();
  services.accounts.upsert = async () => {
    throw new Error("sensitive database connection failure");
  };
  const result = await send(services, "/auth/session", {method:"POST", bearer:"dboutage"});
  assert.equal(result.status, 500);
  assert.deepEqual(result.json, {
    error: {code:"service_unavailable", message:"Service unavailable"}
  });
  assert.equal(JSON.stringify(result.json).includes("sensitive"), false);
});

test("bootstrap forwards only verified provider metadata and rejects frozen identities before provisioning", async () => {
  const { services } = makeServices();
  const verified: VerifiedIdentity = {
    did: "did:privy:provider", email: null, embeddedSolanaAddress: null, frozen: false,
    profile: { displayName: "Verified Name", username: "verified_user", avatarUrl: "https://example.com/verified.jpg" },
  };
  services.identity.verify = async token => ({ ...verified, frozen: token === "frozen" });
  let called = 0;
  services.accounts.upsert = async incoming => {
    called++;
    assert.deepEqual(incoming, verified);
    return { ...makeAccount(incoming.did), display_name: incoming.profile!.displayName };
  };
  const result = await send(services, "/auth/session", {
    method: "POST", bearer: "valid",
    body: JSON.stringify({ display_name: "Spoofed", handle: "spoofed", avatar_url: "https://evil.invalid/a", profile: { displayName: "Spoofed" } }),
  });
  assert.equal(result.status, 200);
  assert.equal(result.json.user.display_name, "Verified Name");
  assert.equal((await send(services, "/auth/session", { method: "POST", bearer: "frozen" })).status, 403);
  assert.equal(called, 1);
});
