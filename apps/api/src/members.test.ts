import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.ts";
import { createAccountStore } from "./accounts.ts";
import { makePool } from "./db.ts";
import { InvalidSessionError } from "./identity.ts";
import { runMigrations } from "./migrate.ts";
import { createRouteRegistry } from "./routes/index.ts";
import { handleMembers } from "./routes/members.ts";
import type { RouteHandler } from "./routes/types.ts";

const summaryKeys = ["id", "handle", "display_name", "avatar_url", "nft_avatar_url", "nft_mint", "role", "position", "department", "member_number", "socials", "skills"].sort();
const detailKeys = [...summaryKeys, "title", "bio", "show_wallet", "solana_address", "projects", "badges"].sort();
const ignored: RouteHandler = async () => false;

test("Members HTTP uses PostgreSQL filters, opaque cursors, curated order and privacy projections", async t => {
  if (!process.env.DATABASE_URL) { t.skip("DATABASE_URL missing"); return; }
  const testUrl = new URL(process.env.DATABASE_URL);
  assert.ok(["postgres:", "postgresql:"].includes(testUrl.protocol), "Integration setup requires PostgreSQL");
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(testUrl.hostname), "Integration setup permits disposable loopback databases only");
  const administrative = makePool();
  const databaseName = `members_test_${randomUUID().replaceAll("-", "")}`;
  let created = false;
  let fixtureDatabase: ReturnType<typeof makePool> | undefined;
  t.after(async () => {
    try {
      await fixtureDatabase?.end();
      if (created) await administrative.query(`DROP DATABASE ${databaseName}`);
    } finally { await administrative.end(); }
  });
  const localeResult = await administrative.query<{ lc_ctype: string }>(
    "SELECT datctype AS lc_ctype FROM pg_database WHERE datname = current_database()"
  );
  const inheritedLocale = localeResult.rows[0]!.lc_ctype;
  // Keep Unicode case folding available even when a local cluster was initialized
  // with SQL_ASCII/C. Production and CI already use a UTF8 locale.
  const locale = ["C", "POSIX"].includes(inheritedLocale) ? process.platform === "darwin" ? "en_US.UTF-8" : "C.UTF-8" : inheritedLocale;
  const quotedLocale = "'" + locale.replaceAll("'", "''") + "'";
  await administrative.query(`CREATE DATABASE ${databaseName} TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE ${quotedLocale}`);
  created = true;
  // The child target is entirely the freshly created local database; inherited
  // connection query options must not override its host/database selection.
  testUrl.search = "";
  testUrl.pathname = `/${databaseName}`;
  const db = fixtureDatabase = makePool(testUrl.toString());
  // HTTP handlers use multiple connections, so committed fixture rows need a
  // separate database rather than a rollback transaction shared with other files.
  const migration = spawnSync(process.env.SUPABASE_CLI_PATH ?? "supabase", [
    "db", "push", `--remote=${testUrl.toString()}`, "--skip-vault", "--yes"
  ], {
    cwd: fileURLToPath(new URL("../../../", import.meta.url)), stdio: ["ignore", "pipe", "pipe"], timeout: 90000,
    env: { ...process.env, SUPABASE_ACCESS_TOKEN: "", SUPABASE_DB_PASSWORD: "", SUPABASE_PROJECT_REF: "", PGSSLMODE: "disable" }
  });
  assert.equal(migration.status, 0, "Canonical CLI migration must initialize the isolated test database");
  await runMigrations(db);
  const run = randomUUID().slice(0, 8), dept = ` Ban Đồ / ${run}?= # `, otherDept = `other-${run}`;
  const ids = Array.from({ length: 8 }, () => randomUUID());
  const [viewer, member, mentor, unnamed, locked, community, noHandle, noNumber] = ids as [string, string, string, string, string, string, string, string];
  const handles = ids.map((_, i) => `m${i}_${run}`);
  const badgeIds = Array.from({ length: 4 }, () => randomUUID());
  const projectIds = Array.from({ length: 3 }, () => randomUUID());
  const start = (await db.query<{ number: number }>("SELECT coalesce(max(member_number),0)+100 AS number FROM users")).rows[0]!.number;
  const server = createServer(createApp(db, {
    corsOrigins: new Set(),
    identity: { async verify(token) {
      if (token !== "members-test-fixture") throw new InvalidSessionError("Invalid fixture token");
      return { did: `did:privy:members-${viewer}`, email: null, embeddedSolanaAddress: null, frozen: false };
    } },
    accounts: createAccountStore(db)
  }, { database: db, routes: createRouteRegistry({
    publicContent: ignored, profile: ignored, members: handleMembers, academy: ignored,
    adminUsers: ignored, badges: ignored, adminCourses: ignored, playground: ignored
  }) }));
  async function get(path: string, token: string | null = "members-test-fixture", method = "GET") {
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const response = await fetch(`http://127.0.0.1:${address.port}` + path, {
      method, headers: token === null ? {} : { authorization: `Bearer ${token}` },
      redirect: "error", signal: AbortSignal.timeout(5000)
    });
    return { status: response.status, body: await response.json() };
  }
  const query = (values: Record<string, string>) => "/members?" + new URLSearchParams(values);
  try {
    await db.query("INSERT INTO departments(key,name) VALUES ($1,$2),($3,$4)", [dept, `Members ${run}`, otherDept, `Other ${run}`]);
    for (let i = 0; i < ids.length; i++) {
      const role = i === 0 || i === 5 ? "community" : i === 2 || i === 7 ? "mentor" : "member";
      await db.query(`INSERT INTO users(id,privy_did,email,handle,display_name,role,department,member_number,status,
        solana_address,show_wallet,skills,socials,bio,title)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13::jsonb,'Public bio','Public title')`, [
        ids[i], `did:privy:members-${ids[i]}`, `private-${ids[i]}@example.invalid`, i === 0 || i === 6 ? null : handles[i],
        i === 1 ? "Đặng Ánh M%_" : i === 2 ? "Trần Bình" : i === 3 ? null : `Profile ${i}`,
        role, i === 0 ? otherDept : dept, i === 0 || i === 7 ? null : start + i,
        i === 4 ? "locked" : "active", `private-wallet-${ids[i]}`, i === 2,
        JSON.stringify(i === 1 ? ["Rust", "Bảo mật"] : ["Product"]),
        i === 3 ? null : JSON.stringify({ x: null, github: "https://github.com/example", telegram: null, website: null, private_key: "must-not-leak" })
      ]);
    }
    for (const [index, user] of [mentor, member, locked, community, noNumber].entries()) {
      await db.query("INSERT INTO featured_members(user_id,sort_order) VALUES ($1,$2)", [user, index + 1]);
    }
    for (let i = 0; i < badgeIds.length; i++) {
      await db.query("INSERT INTO badges(id,name,public,hidden) VALUES ($1,$2,$3,$4)", [badgeIds[i], `Badge ${i}`, i !== 2, i === 1]);
      await db.query("INSERT INTO user_badges(user_id,badge_id,revoked_at) VALUES ($1,$2,$3)", [member, badgeIds[i], i === 3 ? new Date(Date.now() + 1000) : null]);
    }
    for (let i = 0; i < projectIds.length; i++) {
      await db.query("INSERT INTO projects(id,user_id,title,tags,sort_order) VALUES ($1,$2,$3,'[]',$4)", [projectIds[i], i === 2 ? mentor : member, `Project ${i}`, i === 0 ? 2 : 0]);
    }
    server.listen(0, "127.0.0.1");
    await once(server, "listening");

    await t.test("directory excludes community, locked and incomplete profiles and emits only declared fields", async () => {
      const result = await get(query({ dept, limit: "100" }));
      assert.equal(result.status, 200);
      assert.equal(result.body.total, 3);
      assert.equal(result.body.next_cursor, null);
      assert.deepEqual(result.body.items.map((item: { id: string }) => item.id), [member, mentor, unnamed]);
      for (const item of result.body.items) {
        assert.deepEqual(Object.keys(item).sort(), summaryKeys);
        if (item.socials) assert.deepEqual(Object.keys(item.socials).sort(), ["github", "telegram", "website", "x"]);
      }
      assert.equal(result.body.items[2].display_name, null);
      assert.equal(result.body.items[2].socials, null);
      const text = JSON.stringify(result.body);
      assert.doesNotMatch(text, /private-wallet|private-key|private_key|privy_did|@example/);
    });

    await t.test("cursor pages have stable order and filter-bound cursors", async () => {
      const first = await get(query({ dept, limit: "1" }));
      assert.deepEqual(first.body.items.map((item: { id: string }) => item.id), [member]);
      assert.equal(typeof first.body.next_cursor, "string");
      assert.equal(first.body.total, 3);
      const second = await get(query({ dept, limit: "1", cursor: first.body.next_cursor }));
      const third = await get(query({ dept, limit: "2", cursor: second.body.next_cursor }));
      assert.deepEqual(second.body.items.map((item: { id: string }) => item.id), [mentor]);
      assert.deepEqual(third.body.items.map((item: { id: string }) => item.id), [unnamed]);
      assert.equal(third.body.next_cursor, null);
      const wrongFilter = await get(query({ dept: otherDept, cursor: first.body.next_cursor }));
      assert.equal(wrongFilter.status, 400);
      assert.equal(wrongFilter.body.error.field, "cursor");
      const wrongRole = await get(query({ dept, role: "mentor", cursor: first.body.next_cursor }));
      assert.equal(wrongRole.status, 400);
      // The cursor does not grant access: all SQL filters still apply to a forged position.
      const cursor = JSON.parse(Buffer.from(first.body.next_cursor, "base64url").toString());
      cursor.number = 0;
      assert.equal((await get(query({ dept, cursor: Buffer.from(JSON.stringify(cursor)).toString("base64url") }))).status, 400);
      cursor.number = 2_147_483_648;
      assert.equal((await get(query({ dept, cursor: Buffer.from(JSON.stringify(cursor)).toString("base64url") }))).status, 400);
    });

    await t.test("search folds Vietnamese names/skills while percent and underscore remain literal", async () => {
      for (const q of ["dang anh", "ĐẶNG A\u0301NH", "bao mat", "Rust", "%_"]) {
        const result = await get(query({ dept, q }));
        assert.equal(result.status, 200, q);
        assert.deepEqual(result.body.items.map((item: { id: string }) => item.id), [member], q);
      }
      assert.deepEqual((await get(query({ dept, q: "%' OR true --" }))).body.items, []);
      assert.deepEqual((await get(query({ dept, role: "mentor" }))).body.items.map((item: { id: string }) => item.id), [mentor]);
      assert.deepEqual((await get(query({ dept: dept.trim() }))).body.items, []);
      assert.deepEqual((await get(query({ dept: `missing-${run}` }))).body, { items: [], next_cursor: null, total: 0 });
    });

    await t.test("invalid or duplicate query parameters return 400", async () => {
      for (const values of [{ limit: "0" }, { limit: "101" }, { limit: "1.5" }, { limit: "01" }, { role: "community" },
        { cursor: "" }, { cursor: "!!!" }, { cursor: "e30" }, { q: "x".repeat(201) }, { q: "\0" }, { dept: "\0" }]) {
        assert.equal((await get(query(values))).status, 400, JSON.stringify(values));
      }
      assert.equal((await get("/members?limit=1&limit=2")).status, 400);
      assert.equal((await get("/members?department=wrong")).status, 400);
    });

    await t.test("featured members use curated order and omit skills and private fields", async () => {
      const featured = await get("/members/featured");
      assert.equal(featured.status, 200);
      const ours = featured.body.filter((item: { id: string }) => ids.includes(item.id));
      assert.deepEqual(ours.map((item: { id: string }) => item.id), [mentor, member]);
      for (const item of ours) assert.deepEqual(Object.keys(item).sort(), summaryKeys.filter(key => key !== "skills"));
    });

    await t.test("member detail hides wallet/private badges and other members' projects", async () => {
      const result = await get(`/members/${handles[1]}`);
      assert.equal(result.status, 200);
      assert.deepEqual(Object.keys(result.body).sort(), detailKeys);
      assert.equal(result.body.solana_address, null);
      assert.equal(result.body.show_wallet, false);
      assert.deepEqual(result.body.projects.map((project: { id: string }) => project.id), [projectIds[1], projectIds[0]]);
      for (const project of result.body.projects) assert.deepEqual(Object.keys(project).sort(),
        ["id", "title", "result", "description", "image_url", "tags", "repo_url", "demo_url", "sort_order"].sort());
      assert.deepEqual(result.body.badges.map((badge: { id: string }) => badge.id).sort(), badgeIds.slice(0, 2).sort());
      for (const badge of result.body.badges) {
        assert.deepEqual(Object.keys(badge).sort(), ["id", "name", "description", "icon_url", "icon", "earned_at"].sort());
        assert.equal(new Date(badge.earned_at).toISOString(), badge.earned_at);
      }
      assert.doesNotMatch(JSON.stringify(result.body), /private-wallet|private_key|privy_did|@example/);
      const visible = await get(`/members/${handles[2]}`);
      assert.equal(visible.body.solana_address, `private-wallet-${mentor}`);
      for (const index of [4, 5, 7]) assert.equal((await get(`/members/${handles[index]}`)).status, 404);
      for (const handle of ["missing_member", "bad%2Fhandle", "a%27%20OR%20true"]) assert.equal((await get(`/members/${handle}`)).status, 404);
    });

    await t.test("shared guard denies anonymous, invalid and locked callers before member reads", async () => {
      for (const path of ["/members", "/members/featured", `/members/${handles[1]}`]) {
        assert.equal((await get(path, null)).status, 401);
        assert.equal((await get(path, "invalid")).status, 401);
      }
      await db.query("UPDATE users SET status='locked' WHERE id=$1", [viewer]);
      const lockedCaller = await get("/members");
      assert.equal(lockedCaller.status, 403);
      assert.equal(lockedCaller.body.error.code, "account_locked");
      await db.query("UPDATE users SET status='active' WHERE id=$1", [viewer]);
      assert.equal((await get("/members", "members-test-fixture", "POST")).status, 404);
    });
  } finally {
    if (server.listening) { server.closeAllConnections(); server.close(); await once(server, "close"); }
  }
});
