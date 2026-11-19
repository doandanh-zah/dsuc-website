import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { makePool } from "./db.ts";
import { createAccountStore, isAdmin } from "./accounts.ts";
import { runMigrations } from "./migrate.ts";
import { bootstrapFirstAdmin } from "./bootstrap-admin.ts";

test("PostgreSQL upsert is concurrent-safe and retains privileges", async t => {
  if (!process.env.DATABASE_URL) { t.skip("DATABASE_URL missing"); return; }
  const db = makePool();
  try {
    await runMigrations(db);
    const accounts = createAccountStore(db);
    const did = "did:privy:ci-" + randomUUID();
    const identity = {did, email:null, embeddedSolanaAddress:null, frozen:false};
    const created = await Promise.all(Array.from({length:8},()=>accounts.upsert(identity)));
    assert.equal(new Set(created.map(u=>u.id)).size,1);
    assert.equal(created[0]?.role,"community");
    assert.equal(created[0]?.position,null);
    const id=created[0]?.id;
    await db.query("UPDATE users SET role='member',position='media_lead',status='locked' WHERE id=$1",[id]);
    const again=await accounts.upsert({...identity,embeddedSolanaAddress:"verified-embedded-wallet"});
    assert.equal(again.role,"member");
    assert.equal(again.position,"media_lead");
    assert.equal(again.status,"locked");
    assert.equal(again.solana_address,"verified-embedded-wallet");
    assert.equal(isAdmin(again),false);
    const fetched=await accounts.find(did);
    assert.equal(fetched?.id,id);
    assert.equal((await db.query("SELECT id FROM users WHERE privy_did=$1",[did])).rowCount,1);
  } finally {await db.end();}
});

test("operator-only first-admin procedure updates a verified existing account with audit", async t=>{
  if (!process.env.DATABASE_URL) { t.skip("DATABASE_URL missing"); return; }
  const db=makePool();
  try {
    await runMigrations(db);
    const accounts=createAccountStore(db);
    const did="did:privy:bootstrap-"+randomUUID();
    const original=await accounts.upsert({did,email:null,embeddedSolanaAddress:null,frozen:false});
    const [existing]=[(await db.query(
      "SELECT count(*)::int AS total FROM users WHERE role='member' AND position IN ('president','vice_president','corelead')"
    )).rows[0]];
    if (existing && Number(existing.total) > 0) {
      t.skip("Database already has an administrator; bootstrap correctly requires none");
      return;
    }
    await bootstrapFirstAdmin(did,db);
    const admin=await accounts.find(did);
    assert.equal(admin?.id,original.id);
    assert.equal(admin?.role,"member");
    assert.equal(admin?.position,"president");
    assert.equal(isAdmin(admin!),true);
    const audit=await db.query("SELECT actor_user_id FROM audit_log WHERE record_id=$1 AND actor_source='system' AND action='bootstrap_first_admin'",[original.id]);
    assert.equal(audit.rowCount,1);
    assert.equal(audit.rows[0]?.actor_user_id,null);
    await assert.rejects(()=>bootstrapFirstAdmin(did,db),/An administrator already exists/);
  } finally {await db.end();}
});
