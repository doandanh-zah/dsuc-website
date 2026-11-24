import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { makePool } from "./db.ts";
import type pg from "pg";

async function rejects(client: pg.PoolClient, sql: string, values: unknown[], code: string) {
  await client.query("SAVEPOINT expected_failure");
  await assert.rejects(client.query(sql, values), (e: unknown) => (e as { code: string }).code === code);
  await client.query("ROLLBACK TO SAVEPOINT expected_failure");
}

test("OAuth tables are private, hash-only, and the runtime role has only the grants it needs", async (t) => {
  if (!process.env.DATABASE_URL) { t.skip("DATABASE_URL missing"); return; }
  const pool = makePool(), client = await pool.connect();
  try {
    await client.query("BEGIN");
    const tables = ["oauth_clients", "oauth_authorization_requests", "oauth_grants", "oauth_codes", "oauth_tokens"];
    for (const role of ["anon", "authenticated", "service_role"])
      for (const table of tables)
        assert.equal((await client.query("SELECT has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AS ok", [role, `dsuc.${table}`])).rows[0].ok, false);
    const user = randomUUID(), clientId = randomUUID(), grant = randomUUID();
    await client.query("INSERT INTO users(id,privy_did) VALUES($1,$2)", [user, `did:privy:oauth-${user}`]);
    await client.query("SET LOCAL ROLE dsuc_api");
    await client.query("INSERT INTO oauth_clients(id,client_name,redirect_uris) VALUES($1,'c','[\"https://a.example.com/cb\"]')", [clientId]);
    await client.query("INSERT INTO oauth_grants(id,client_id,user_id,scope) VALUES($1,$2,$3,'academy:write')", [grant, clientId, user]);
    await client.query("INSERT INTO oauth_grants(client_id,user_id,scope) VALUES($1,$2,'admin:write')", [clientId, user]);
    await rejects(client, "DELETE FROM oauth_grants WHERE id=$1", [grant], "42501");
    await rejects(client, "TRUNCATE oauth_tokens", [], "42501");
    await rejects(client, "INSERT INTO oauth_tokens(token_hash,grant_id,kind,expires_at) VALUES($1,$2,'access',now()+interval '1 hour')", [Buffer.alloc(16), grant], "23514");
    await rejects(client, "INSERT INTO oauth_grants(client_id,user_id,scope) VALUES($1,$2,'admin')", [clientId, user], "23514");
    await rejects(client, "INSERT INTO oauth_clients(client_name,redirect_uris) VALUES('x','[]')", [], "23514");
    await rejects(client, "INSERT INTO audit_log(actor_user_id,actor_source,action,table_name,record_id,via_client_id) VALUES(NULL,'system','a','b','c',$1)", [clientId], "23514");
    await client.query("INSERT INTO audit_log(actor_user_id,action,table_name,record_id,via_client_id) VALUES($1,'a','b','c',$2)", [user, clientId]);
    await rejects(client, "DELETE FROM oauth_clients WHERE id=$1", [clientId], "23503");
    await rejects(client, "UPDATE audit_log SET via_client_id=NULL", [], "42501");
    await client.query("RESET ROLE");
  } finally { await client.query("ROLLBACK"); client.release(); await pool.end(); }
});
