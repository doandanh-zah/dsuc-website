import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { LinkedAccount } from "@privy-io/node";
import { getEmail, getVerifiedProfile } from "./identity.ts";
import { createAccountStore } from "./accounts.ts";
import { makePool } from "./db.ts";
import { runMigrations } from "./migrate.ts";

const linked = (items: unknown[]) => items as LinkedAccount[];
const profile = (items: unknown[]) => getVerifiedProfile(linked(items));
const github = { type: "github_oauth", subject: "12", name: "GitHub Name", username: "Git-Hub", email: null };
const twitter = { type: "twitter_oauth", subject: "23", name: "X Name", username: "X_User", profile_picture_url: "https://pbs.twimg.com/profile_images/123/avatar.jpg" };

test("verified provider fields and email use stable independent precedence", () => {
  const google = { type: "google_oauth", subject: "34", name: "Google Name", email: "Google@example.com" };
  for (const accounts of [[twitter, github, google], [google, github, twitter], [github, twitter, google]]) {
    assert.deepEqual(profile(accounts), { displayName: "Google Name", username: "Git-Hub", avatarUrl: twitter.profile_picture_url });
    assert.equal(getEmail(linked(accounts)), "google@example.com");
  }
  assert.equal(getEmail(linked([google, { type: "email", address: "Direct@example.com" }])), "direct@example.com");
  assert.deepEqual(profile([github]), { displayName: "GitHub Name", username: "Git-Hub", avatarUrl: null });
  assert.deepEqual(profile([twitter]), { displayName: "X Name", username: "X_User", avatarUrl: twitter.profile_picture_url });
  const earlier = { ...github, subject: "01", name: "First", username: "first" };
  assert.deepEqual(profile([github, earlier]), profile([earlier, github]));
});

test("provider metadata uses existing name and image URL validation; wallets never supply a profile", () => {
  for (const avatar of ["javascript:alert(1)", "data:image/png;base64,a", "https://user:pass@example.com/a", "not a URL", "https://example.com/\u0000"]) {
    assert.equal(profile([{ ...twitter, profile_picture_url: avatar }]).avatarUrl, null);
  }
  assert.equal(profile([{ ...twitter, profile_picture_url: "http://example.com/a" }]).avatarUrl, "http://example.com/a");
  assert.equal(profile([{ ...github, profile_picture_url: "https://avatars.githubusercontent.com/u/12" }]).avatarUrl, "https://avatars.githubusercontent.com/u/12");
  assert.equal(profile([{ ...github, name: " ", username: " " }]).displayName, null);
  assert.equal(profile([{ ...github, name: "a".repeat(61) }]).displayName, null);
  assert.equal(profile([{ type: "google_oauth", subject: "1", name: " " }, github]).displayName, "GitHub Name");
  assert.deepEqual(profile([{ type: "wallet", address: "wallet_address", name: "Untrusted Wallet Label", username: "fake", profile_picture_url: "https://example.com/a" }]), { displayName: null, username: null, avatarUrl: null });
});

test("provider bootstrap fills only missing fields on new, linked and old accounts with collision safety", async t => {
  if (!process.env.DATABASE_URL) { t.skip("DATABASE_URL missing"); return; }
  const db = makePool();
  try {
    await runMigrations(db);
    const accounts = createAccountStore(db);
    const identity = (providers: unknown[], email: string | null = null) => ({
      did: `did:privy:${randomUUID()}`, email, embeddedSolanaAddress: null, frozen: false, profile: profile(providers),
    });
    for (const provider of [twitter, github]) {
      for (const email of [null, `mail_${randomUUID().slice(0, 8)}@example.com`]) {
        const incoming = identity([provider], email);
        const row = await accounts.upsert(incoming);
        assert.equal(row.display_name, provider.name);
        assert.equal(row.avatar_url, incoming.profile.avatarUrl);
        assert.match(row.handle!, /^[a-z0-9_]{3,20}$/);
        if (email) assert.equal(row.handle, email.split("@")[0]);
        const repeat = await accounts.upsert({ ...incoming, profile: profile([{ ...twitter, name: "Replacement" }]) });
        assert.equal(repeat.display_name, row.display_name);
        assert.equal(repeat.handle, row.handle);
      }
    }
    const username = `p_${randomUUID().replaceAll("-", "").slice(0, 8)}`;
    const collisions = Array.from({ length: 5 }, () => identity([{ ...github, username }]));
    const rows = await Promise.all(collisions.map(i => accounts.upsert(i)));
    assert.equal(new Set(rows.map(r => r.handle)).size, 5);
    assert.ok(rows.some(r => r.handle === username));
    const concurrent = identity([{ ...twitter, username: "featured" }]);
    const repeats = await Promise.all(Array.from({ length: 6 }, () => accounts.upsert(concurrent)));
    assert.equal(new Set(repeats.map(r => r.id)).size, 1);
    assert.equal(new Set(repeats.map(r => r.handle)).size, 1);
    assert.notEqual(repeats[0]!.handle, "featured");
    assert.match(repeats[0]!.handle!, /^[a-z0-9_]{3,20}$/);
    const reservedEmail = await accounts.upsert(identity([github], `featured@${randomUUID()}.invalid`));
    assert.notEqual(reservedEmail.handle, "featured");

    const oldIdentity = identity([]);
    const old = await accounts.upsert(oldIdentity);
    await db.query("UPDATE users SET role='member',position='media_lead',member_number=$2 WHERE id=$1", [old.id, Math.floor(Math.random()*1000000)+4000000]);
    await db.query("INSERT INTO featured_members(user_id,sort_order) VALUES($1,999)", [old.id]);
    const badge = (await db.query("INSERT INTO badges(name) VALUES('Provider preservation') RETURNING id")).rows[0].id;
    await db.query("INSERT INTO user_badges(user_id,badge_id) VALUES($1,$2)", [old.id, badge]);
    const before = (await db.query("SELECT role,position,department,member_number FROM users WHERE id=$1", [old.id])).rows[0];
    const filled = await accounts.upsert({ ...oldIdentity, profile: profile([twitter]) });
    assert.equal(filled.display_name, "X Name");
    assert.ok(filled.handle);
    assert.equal(filled.avatar_url, twitter.profile_picture_url);
    assert.deepEqual((await db.query("SELECT role,position,department,member_number FROM users WHERE id=$1", [old.id])).rows[0], before);
    assert.equal((await db.query("SELECT sort_order FROM featured_members WHERE user_id=$1", [old.id])).rows[0].sort_order, 999);
    assert.equal((await db.query("SELECT count(*)::int AS n FROM user_badges WHERE user_id=$1 AND badge_id=$2 AND revoked_at IS NULL", [old.id, badge])).rows[0].n, 1);
    await db.query("UPDATE users SET display_name='Manual',avatar_url='https://example.com/manual.jpg',handle=$2 WHERE id=$1", [old.id, `${username}_manual`]);
    const preserved = await accounts.upsert({ ...oldIdentity, profile: profile([github]) });
    assert.equal(preserved.display_name, "Manual");
    assert.equal(preserved.avatar_url, "https://example.com/manual.jpg");
    assert.equal(preserved.handle, `${username}_manual`);

    const pre = identity([twitter], `pre_${randomUUID().slice(0, 8)}@example.com`);
    const preHandle = `${username}_pre`;
    const id = randomUUID();
    await db.query("INSERT INTO users(id,email,display_name,handle) VALUES($1,$2,'Admin Name',$3)", [id, pre.email, preHandle]);
    const preLinked = await accounts.upsert(pre);
    assert.equal(preLinked.id, id);
    assert.equal(preLinked.display_name, "Admin Name");
    assert.equal(preLinked.handle, preHandle);
    assert.equal(preLinked.avatar_url, twitter.profile_picture_url);

    const wallet = await accounts.upsert(identity([]));
    assert.deepEqual([wallet.display_name, wallet.avatar_url, wallet.handle], [null, null, null]);
    await db.query("UPDATE users SET status='locked' WHERE id=$1", [wallet.id]);
    const locked = await accounts.upsert({ ...identity([twitter]), did: wallet.privy_did! });
    assert.deepEqual([locked.display_name, locked.avatar_url, locked.handle], [null, null, null]);
    await db.query("DELETE FROM featured_members WHERE user_id=$1", [old.id]);
    await db.query("DELETE FROM user_badges WHERE user_id=$1", [old.id]);
    await db.query("DELETE FROM badges WHERE id=$1", [badge]);
    await db.query("DELETE FROM users WHERE id=$1", [old.id]);
  } finally { await db.end(); }
});
