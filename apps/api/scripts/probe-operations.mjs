import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { createApp } from "../src/app.ts";

const operations = JSON.parse(readFileSync(0, "utf8"));
const account = {
  id: "00000000-0000-4000-8000-000000000001", privy_did: "did:privy:coverage",
  email: null, handle: null, display_name: null, avatar_url: null,
  socials: { x: null, github: null, telegram: null, website: null },
  solana_address: null, role: "member", position: "president", department: null,
  title: null, bio: null, skills: [], show_wallet: false, member_number: null,
  created_at: new Date("2026-01-01T00:00:00.000Z"), status: "active", lock_reason: null
};
const services = {
  corsOrigins: new Set(),
  identity: { async verify() {
    return { did: account.privy_did, email: null, embeddedSolanaAddress: null, frozen: false };
  } },
  accounts: { async find() { return account; }, async upsert() { return account; } }
};
const db = { async query(sql) {
  assert.equal(sql, "SELECT 1", "Business queries need reviewed domain fixtures before coverage promotion");
  return [];
} };
const server = createServer(createApp(db, services));
server.listen(0, "127.0.0.1");
await once(server, "listening");
const address = server.address();
assert.ok(address && typeof address !== "string");
const base = `http://127.0.0.1:${address.port}`;
let checks = 0;

function pathFor(op) {
  const values = {
    id: "00000000-0000-4000-8000-000000000002", table: "site_stats", key: "media",
    handle: "coverage_member", slug: "coverage-course", code: "DSUC-QA-000001"
  };
  return op.path.replace(/\{([^}]+)\}/g, (_, parameter) => {
    assert.ok(Object.hasOwn(values, parameter), "Add a fixture for new path parameter " + parameter);
    return encodeURIComponent(values[parameter]);
  });
}

async function request(op, token = true) {
  const headers = token ? { authorization: "Bearer local-coverage-fixture" } : {};
  const response = await fetch(base + pathFor(op), {
    method: op.method, headers, redirect: "error", signal: AbortSignal.timeout(3000)
  });
  const body = await response.json();
  checks++;
  return { status: response.status, body };
}

try {
  for (const op of operations) {
    const label = `${op.method} ${op.path}`;
    account.role = "member";
    account.position = "president";
    account.status = "active";
    const result = await request(op, op.access !== "public");
    if (op.implemented) {
      assert.equal(result.status, 200, label);
      if (op.id === "getHealth") {
        assert.deepEqual(result.body, { status: "ok", service: "dsuc-api" }, label);
      } else if (op.id === "upsertAuthSession") {
        assert.deepEqual(Object.keys(result.body).sort(), ["isAdmin", "user"], label);
        assert.equal(result.body.user.id, account.id, label);
        assert.equal(result.body.isAdmin, true, label);
      } else {
        assert.fail("Add a domain-specific success assertion for " + label);
      }
    } else {
      assert.equal(result.status, 404, label + ": review implementation declaration and domain fixtures");
      assert.equal(result.body.error.code, "not_found", label);
    }
    if (op.access !== "public") {
      assert.equal((await request(op, false)).status, 401, label + ": missing token");
      account.status = "locked";
      const locked = await request(op);
      assert.equal(locked.status, 403, label + ": locked account");
      assert.equal(locked.body.error.code, "account_locked", label);
      account.status = "active";
    }
    if (op.access === "admin") {
      account.role = "community";
      account.position = null;
      const denied = await request(op);
      assert.equal(denied.status, 403, label + ": nonadmin");
      assert.equal(denied.body.error.code, "forbidden", label);
    }
  }
  console.log(`Local dispatch: ${operations.length} operations, ${checks} requests passed with injected services`);
} finally {
  server.closeAllConnections();
  server.close();
  await once(server, "close");
}
