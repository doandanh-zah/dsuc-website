import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { makePool } from "./db.ts";
import { createAccountStore, isAdmin, emailHandleBase } from "./accounts.ts";
import { runMigrations } from "./migrate.ts";
import { bootstrapFirstAdmin } from "./bootstrap-admin.ts";

test("email handle normalization is canonical and bounded", () => {
  for (const [email, expected] of [
    ["abc@gmail.com", "abc"], ["Ab.C+Tag@example.com", "ab_c_tag"],
    ["a@example.com", "user_a"], ["+++@example.com", "user_mail"],
    ["abcdefghijklmnopqrstuvwxyz@example.com", "abcdefghijklmnopqrst"],
  ]) assert.equal(emailHandleBase(email!), expected);
});

test("first sign-in handles survive collisions, linking and repeated sign-in", async t => {
  if (!process.env.DATABASE_URL) { t.skip("DATABASE_URL missing"); return; }
  const db = makePool();
  try {
    await runMigrations(db);
    const accounts = createAccountStore(db);
    const base = `h_${randomUUID().replaceAll("-", "").slice(0, 10)}`;
    const identity = (i: number) => ({ did: `did:privy:${randomUUID()}`, email: `${base}@domain${i}.invalid`, embeddedSolanaAddress: null, frozen: false });
    const identities = [identity(1), identity(2), identity(3)];
    const users = await Promise.all(identities.map(i => accounts.upsert(i)));
    assert.equal(new Set(users.map(u => u.handle)).size, 3);
    assert.ok(users.some(u => u.handle === base));
    for (let i = 0; i < users.length; i++) {
      assert.match(users[i]!.handle!, /^[a-z0-9_]{3,20}$/);
      assert.equal((await accounts.upsert(identities[i]!)).handle, users[i]!.handle);
    }
    const pre = identity(4), curated = `${base}_admin`;
    await db.query("INSERT INTO users(email,handle,role,member_number) VALUES($1,$2,'member',$3)", [pre.email, curated, Math.floor(Math.random()*1000000)+2000000]);
    assert.equal((await accounts.upsert(pre)).handle, curated);
    const without = identity(5);
    await db.query("INSERT INTO users(email) VALUES($1)", [without.email]);
    assert.match((await accounts.upsert(without)).handle!, /^[a-z0-9_]{3,20}$/);
    const wallet = await accounts.upsert({ ...identity(6), email: null });
    assert.equal(wallet.handle, null);
    assert.match((await accounts.upsert({ ...identity(7), did: wallet.privy_did! })).handle!, /^[a-z0-9_]{3,20}$/);
  } finally { await db.end(); }
});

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

test("POST /auth/session upsert atomically links a pre-provisioned user by email", async t => {
  if (!process.env.DATABASE_URL) { t.skip("DATABASE_URL missing"); return; }
  const db = makePool();
  try {
    await runMigrations(db);
    const accounts = createAccountStore(db);
    const id = randomUUID();
    const email = `preprov-${id.slice(0, 8)}@dsuc.club`;
    await db.query(
      "INSERT INTO users(id,privy_did,email,display_name,role,member_number) VALUES($1,NULL,$2,'Pre-provisioned Member','member',$3)",
      [id, email, Math.floor(Math.random() * 1_000_000) + 100_000],
    );
    const did = `did:privy:linked-${id}`;
    const identity = { did, email: email.toUpperCase(), embeddedSolanaAddress: "So1anaEmbedded111", frozen: false };
    const results = await Promise.all(Array.from({ length: 6 }, () => accounts.upsert(identity)));
    assert.equal(new Set(results.map((u) => u.id)).size, 1);
    assert.equal(results[0]?.id, id);
    assert.equal(results[0]?.privy_did, did);
    assert.equal(results[0]?.email, email);
    assert.equal(results[0]?.role, "member");
    assert.equal(results[0]?.display_name, "Pre-provisioned Member");
    assert.equal(results[0]?.solana_address, "So1anaEmbedded111");
    const audits = await db.query(
      "SELECT actor_source, actor_user_id, action FROM audit_log WHERE table_name='users' AND record_id=$1 AND action='link_privy'",
      [id],
    );
    assert.equal(audits.rowCount, 1);
    assert.equal(audits.rows[0]?.actor_source, "system");
    assert.equal(audits.rows[0]?.actor_user_id, null);
  } finally { await db.end(); }
});

test("account store resolves department lead status for isAdmin", async t => {
  if (!process.env.DATABASE_URL) { t.skip("DATABASE_URL missing"); return; }
  const db = makePool();
  try {
    await runMigrations(db);
    const accounts = createAccountStore(db);
    const suffix = randomUUID().slice(0, 8);
    const did = `did:privy:deptlead-${suffix}`;
    const deptKey = `dept_${suffix}`;
    const created = await accounts.upsert({ did, email: null, embeddedSolanaAddress: null, frozen: false });
    await db.query("INSERT INTO departments(key,name) VALUES($1,$2)", [deptKey, `Dept ${suffix}`]);
    await db.query("UPDATE users SET role='member',department=$2 WHERE id=$1", [created.id, deptKey]);
    assert.equal(isAdmin((await accounts.find(did))!), false);
    await db.query("UPDATE departments SET lead_user_id=$1 WHERE key=$2", [created.id, deptKey]);
    const asLead = await accounts.find(did);
    assert.equal(asLead?.is_department_lead, true);
    assert.equal(isAdmin(asLead!), true);
    const upsertedLead = await accounts.upsert({ did, email: null, embeddedSolanaAddress: null, frozen: false });
    assert.equal(upsertedLead.is_department_lead, true);
    assert.equal(isAdmin(upsertedLead), true);
    await db.query("UPDATE departments SET lead_user_id=NULL WHERE key=$1", [deptKey]);
    assert.equal(isAdmin((await accounts.find(did))!), false);
    await db.query("UPDATE users SET department=NULL WHERE id=$1", [created.id]);
    await db.query("DELETE FROM departments WHERE key=$1", [deptKey]);
  } finally { await db.end(); }
});
