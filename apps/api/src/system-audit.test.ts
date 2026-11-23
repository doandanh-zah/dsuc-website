import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { makePool } from "./db.ts";
import { listAudit } from "./features/admin-users/queries.ts";
import type { RouteDatabase } from "./routes/types.ts";

test("system audit attribution is explicit, immutable and projected without private columns", async t => {
  if (!process.env.DATABASE_URL) { t.skip("DATABASE_URL missing"); return; }
  const pool = makePool(), client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL ROLE dsuc_api");
    const user = randomUUID(), human = randomUUID(), system = randomUUID();
    await client.query("INSERT INTO users(id,privy_did) VALUES($1,$2)", [user, `did:privy:audit-${user}`]);
    await client.query("INSERT INTO audit_log(id,actor_user_id,action,table_name,record_id) VALUES($1,$2,'update','users',$3)", [human, user, user]);
    await client.query("INSERT INTO audit_log(id,actor_user_id,actor_source,action,table_name,record_id,after) VALUES($1,NULL,'system','award','user_badges',$2,'{\"source\":\"badge_automation\"}')", [system, randomUUID()]);
    const rows = (await client.query("SELECT id,actor_user_id,actor_source FROM audit_log WHERE id=ANY($1::uuid[])", [[human, system]])).rows;
    assert.deepEqual(rows.find(r => r.id === human), {id: human, actor_user_id: user, actor_source: 'user'});
    assert.deepEqual(rows.find(r => r.id === system), {id: system, actor_user_id: null, actor_source: 'system'});
    const denied = async (sql: string, values: unknown[], code: string) => {
      await client.query("SAVEPOINT rejected_audit");
      await assert.rejects(client.query(sql, values), (e: unknown) => (e as {code: string}).code === code);
      await client.query("ROLLBACK TO SAVEPOINT rejected_audit");
    };
    await denied("INSERT INTO audit_log(actor_user_id,action,table_name,record_id) VALUES(NULL,'update','users','x')", [], '23514');
    await denied("INSERT INTO audit_log(actor_user_id,actor_source,action,table_name,record_id) VALUES($1,'system','update','users','x')", [user], '23514');
    await denied("INSERT INTO audit_log(actor_user_id,actor_source,action,table_name,record_id) VALUES(NULL,'unknown','update','users','x')", [], '23514');
    await denied("UPDATE audit_log SET actor_source='system',actor_user_id=NULL WHERE id=$1", [human], '42501');
    await denied("DELETE FROM audit_log WHERE id=$1", [system], '42501');
    const db: RouteDatabase = { query: client.query.bind(client), async connect() { throw new Error('Unexpected connection'); } };
    const page = await listAudit(db, new URLSearchParams('limit=100'));
    const projected = page.items.find(r => r.id === system);
    assert.ok(projected);
    assert.equal(projected.actor_user_id, null);
    assert.equal(Object.hasOwn(projected, 'actor_source'), false);
    assert.deepEqual(Object.keys(projected).sort(), ['id','actor_user_id','action','table_name','record_id','before','after','created_at','via_agent'].sort());
    assert.equal(projected.via_agent, null);
  } finally { await client.query("ROLLBACK"); client.release(); await pool.end(); }
});
