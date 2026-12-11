import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import { once } from "node:events";
import pg from "pg";
import { makePool } from "./db.ts";
import { createApp } from "./app.ts";
import { createAccountStore } from "./accounts.ts";
import { InvalidSessionError } from "./identity.ts";
import { createRouteRegistry } from "./routes/index.ts";
import { isExpensiveOperation } from "./security.ts";
import { adminTools } from "./features/agent-access/admin-tools.ts";
import {
  assertSafePublicHttpsUrl,
  deriveMetaplexMetadataPda,
  extractSolanaMint,
  normalizeMetadataUri,
  setNftFetch,
  validateAvatarImageUrl,
} from "./features/admin-users/nft.ts";

const SAMPLE_MINT = "So11111111111111111111111111111111111111112";
const MAD_LAD_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

function encodeMetaplexMetadata(name: string, symbol: string, uri: string): string {
  const header = Buffer.alloc(65);
  header[0] = 4; // MetadataV1 key
  const strBuf = (s: string) => {
    const b = Buffer.from(s, "utf8");
    const len = Buffer.alloc(4);
    len.writeUInt32LE(b.length, 0);
    return Buffer.concat([len, b]);
  };
  return Buffer.concat([header, strBuf(name), strBuf(symbol), strBuf(uri)]).toString("base64");
}

test("NFT helpers parse mint/URLs, derive PDA, normalize URIs, and enforce SSRF/image safety", async () => {
  assert.equal(extractSolanaMint(SAMPLE_MINT), SAMPLE_MINT);
  assert.equal(extractSolanaMint(`https://solscan.io/token/${SAMPLE_MINT}`), SAMPLE_MINT);
  assert.equal(extractSolanaMint(`https://www.tensor.trade/item/${SAMPLE_MINT}`), SAMPLE_MINT);
  assert.equal(extractSolanaMint(`https://magiceden.io/item-details/${SAMPLE_MINT}?cluster=mainnet`), SAMPLE_MINT);
  assert.equal(extractSolanaMint(`https://explorer.solana.com/address/${SAMPLE_MINT}`), SAMPLE_MINT);
  assert.throws(() => extractSolanaMint("not-a-mint"), (e: { code?: string }) => e.code === "invalid_nft_input");
  assert.throws(() => extractSolanaMint("https://example.com/token/abc"), (e: { code?: string }) => e.code === "invalid_nft_input");

  const pda = deriveMetaplexMetadataPda(MAD_LAD_MINT);
  assert.ok(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(pda));
  assert.equal(deriveMetaplexMetadataPda(MAD_LAD_MINT), pda);

  assert.equal(normalizeMetadataUri("ipfs://QmHash123/meta.json"), "https://ipfs.io/ipfs/QmHash123/meta.json");
  assert.equal(normalizeMetadataUri("ipfs://ipfs/QmHash123"), "https://ipfs.io/ipfs/QmHash123");
  assert.equal(normalizeMetadataUri("ar://TxId999"), "https://arweave.net/TxId999");

  assert.equal(validateAvatarImageUrl("https://cdn.dsuc.website/a.png", "avatar_url"), "https://cdn.dsuc.website/a.png");
  assert.equal(validateAvatarImageUrl(null, "avatar_url"), null);
  for (const bad of [
    "http://cdn.dsuc.website/a.png",
    "https://cdn.dsuc.website/a.svg",
    "javascript:alert(1)",
    "data:image/png;base64,AA==",
    "blob:https://dsuc.website/1",
    "https://user:pass@cdn.dsuc.website/a.png",
  ]) {
    assert.throws(() => validateAvatarImageUrl(bad, "avatar_url"), (e: { code?: string }) => e.code === "invalid_field", bad);
  }

  for (const blocked of [
    "https://127.0.0.1/meta.json",
    "https://169.254.169.254/latest/meta-data",
    "https://10.0.0.5/meta.json",
    "https://localhost/meta.json",
    "http://arweave.net/abc",
  ]) {
    await assert.rejects(assertSafePublicHttpsUrl(blocked, true), (e: { code?: string }) => e.code === "nft_metadata_unavailable", blocked);
  }
});

test("Admin avatar editing, NFT resolver, and member/me projections work end-to-end on PG17", async (t) => {
  if (!process.env.DATABASE_URL) {
    t.skip("DATABASE_URL missing");
    return;
  }
  const url = new URL(process.env.DATABASE_URL);
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname), "Only loopback DB permitted");

  const administrative = makePool();
  const dbName = `nft_avatar_${randomUUID().replaceAll("-", "")}`;
  const inheritedLocale = (
    await administrative.query<{ lc_ctype: string }>(
      "SELECT datctype AS lc_ctype FROM pg_database WHERE datname=current_database()",
    )
  ).rows[0]!.lc_ctype;
  const locale = ["C", "POSIX"].includes(inheritedLocale)
    ? process.platform === "darwin"
      ? "en_US.UTF-8"
      : "C.UTF-8"
    : inheritedLocale;
  await administrative.query(
    `CREATE DATABASE ${dbName} TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE '${locale.replaceAll("'", "''")}'`,
  );
  url.pathname = `/${dbName}`;
  const db = makePool(url.toString());
  const runtime = new pg.Pool({
    connectionString: url.toString(),
    options: "-c role=dsuc_api -c search_path=dsuc,pg_catalog,pg_temp",
    max: 10,
    connectionTimeoutMillis: 5000,
  });

  t.after(async () => {
    setNftFetch(null);
    try {
      await runtime.end();
      await db.end();
      await administrative.query(`DROP DATABASE ${dbName}`);
    } finally {
      await administrative.end();
    }
  });

  const migration = spawnSync(
    process.env.SUPABASE_CLI_PATH ?? "supabase",
    ["db", "push", `--remote=${url.toString()}`, "--skip-vault", "--yes"],
    {
      cwd: fileURLToPath(new URL("../../../", import.meta.url)),
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 90000,
      env: {
        ...process.env,
        SUPABASE_ACCESS_TOKEN: "",
        SUPABASE_DB_PASSWORD: "",
        SUPABASE_PROJECT_REF: "",
        PGSSLMODE: "disable",
      },
    },
  );
  assert.equal(migration.status, 0, migration.stderr.toString());

  const adminId = randomUUID();
  const memberId = randomUUID();
  await db.query(
    `INSERT INTO users(id, privy_did, email, handle, display_name, role, position, member_number, status)
     VALUES
       ($1, $2, 'pres@dsuc.website', 'pres_nft', 'President', 'member', 'president', 1, 'active'),
       ($3, $4, 'mem@dsuc.website', 'member_nft', 'Member One', 'member', NULL, 2, 'active')`,
    [adminId, `did:privy:${adminId}`, memberId, `did:privy:${memberId}`],
  );
  await db.query("INSERT INTO featured_members(user_id, sort_order) VALUES ($1, 1)", [memberId]);

  const app = createApp(
    runtime,
    {
      corsOrigins: new Set(["https://admin.dsuc.website"]),
      accounts: createAccountStore(runtime),
      identity: {
        async verify(token) {
          if (token === `tok-${adminId}`) {
            return { did: `did:privy:${adminId}`, email: "pres@dsuc.website", embeddedSolanaAddress: null, frozen: false };
          }
          if (token === `tok-${memberId}`) {
            return { did: `did:privy:${memberId}`, email: "mem@dsuc.website", embeddedSolanaAddress: null, frozen: false };
          }
          throw new InvalidSessionError("Bad token");
        },
      },
    },
    { database: runtime, routes: createRouteRegistry() },
  );

  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    server.closeAllConnections();
    server.close();
    await once(server, "close");
  });
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  const base = `http://127.0.0.1:${addr.port}`;

  const req = async (actorId: string, method: string, path: string, body?: unknown) => {
    const headers: Record<string, string> = { authorization: `Bearer tok-${actorId}` };
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await fetch(`${base}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  };

  // 1. Admin PATCH /admin/users/{id} updates avatar_url, nft_avatar_url, nft_mint + writes audit_log
  const patched = await req(adminId, "PATCH", `/admin/users/${memberId}`, {
    avatar_url: "https://cdn.dsuc.website/member.png",
    nft_avatar_url: "https://arweave.net/nft-image-123",
    nft_mint: MAD_LAD_MINT,
  });
  assert.equal(patched.status, 200, JSON.stringify(patched.body));
  assert.equal(patched.body.avatar_url, "https://cdn.dsuc.website/member.png");
  assert.equal(patched.body.nft_avatar_url, "https://arweave.net/nft-image-123");
  assert.equal(patched.body.nft_mint, MAD_LAD_MINT);

  const auditRow = (
    await db.query<{ before: Record<string, unknown>; after: Record<string, unknown> }>(
      "SELECT before, after FROM audit_log WHERE table_name='users' AND record_id=$1 ORDER BY created_at DESC LIMIT 1",
      [memberId],
    )
  ).rows[0]!;
  assert.equal(auditRow.before.nft_avatar_url, null);
  assert.equal(auditRow.after.nft_avatar_url, "https://arweave.net/nft-image-123");
  assert.equal(auditRow.after.nft_mint, MAD_LAD_MINT);

  // 2. Projections: Me, AdminUser, Member, FeaturedMember, MemberDetail all expose nft_avatar_url & nft_mint
  const me = await req(memberId, "GET", "/me");
  assert.equal(me.status, 200);
  assert.equal(me.body.nft_avatar_url, "https://arweave.net/nft-image-123");
  assert.equal(me.body.nft_mint, MAD_LAD_MINT);

  const members = await req(memberId, "GET", "/members");
  assert.equal(members.status, 200);
  const memSummary = members.body.items.find((m: { handle: string }) => m.handle === "member_nft");
  assert.equal(memSummary.nft_avatar_url, "https://arweave.net/nft-image-123");
  assert.equal(memSummary.nft_mint, MAD_LAD_MINT);

  const featured = await req(memberId, "GET", "/members/featured");
  assert.equal(featured.status, 200);
  assert.equal(featured.body[0].nft_avatar_url, "https://arweave.net/nft-image-123");

  const detail = await req(memberId, "GET", "/members/member_nft");
  assert.equal(detail.status, 200);
  assert.equal(detail.body.nft_avatar_url, "https://arweave.net/nft-image-123");
  assert.equal(detail.body.nft_mint, MAD_LAD_MINT);

  // 3. Clearing nft_avatar_url = null without nft_mint automatically clears nft_mint = null
  const cleared = await req(adminId, "PATCH", `/admin/users/${memberId}`, { nft_avatar_url: null });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.body.nft_avatar_url, null);
  assert.equal(cleared.body.nft_mint, null);
  assert.equal(cleared.body.avatar_url, "https://cdn.dsuc.website/member.png");

  // 4. Rejects SVG and invalid mint on PATCH /admin/users/{id}
  assert.equal((await req(adminId, "PATCH", `/admin/users/${memberId}`, { avatar_url: "https://cdn.dsuc.website/x.svg" })).status, 422);
  assert.equal((await req(adminId, "PATCH", `/admin/users/${memberId}`, { nft_mint: "bad-mint" })).status, 422);

  // 5. POST /admin/nft/resolve — non-admin 403, DAS path, Metaplex PDA fallback, 404 & 502 errors
  assert.equal((await req(memberId, "POST", "/admin/nft/resolve", { input: MAD_LAD_MINT })).status, 403);
  assert.equal((await req(adminId, "POST", "/admin/nft/resolve", { input: "invalid!" })).body.error.code, "invalid_nft_input");

  // 5a. DAS getAsset happy path
  setNftFetch((async (_url, init) => {
    const rpc = JSON.parse(String(init?.body ?? "{}"));
    if (rpc.method === "getAsset") {
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          result: {
            content: {
              metadata: { name: "Mad Lads #420" },
              links: { image: "ipfs://QmMadLad420/image.png" },
            },
            grouping: [{ group_key: "collection", collection_metadata: { name: "Mad Lads" } }],
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch);

  const dasRes = await req(adminId, "POST", "/admin/nft/resolve", {
    input: `https://www.tensor.trade/item/${MAD_LAD_MINT}`,
  });
  assert.equal(dasRes.status, 200, JSON.stringify(dasRes.body));
  assert.deepEqual(dasRes.body, {
    mint: MAD_LAD_MINT,
    name: "Mad Lads #420",
    image_url: "https://ipfs.io/ipfs/QmMadLad420/image.png",
    collection: "Mad Lads",
  });

  // 5b. Metaplex Token Metadata PDA fallback + ar:// JSON URI
  setNftFetch((async (url, init) => {
    if (init?.method === "POST") {
      const rpc = JSON.parse(String(init.body ?? "{}"));
      if (rpc.method === "getAsset") {
        return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: -32601, message: "Method not found" } }), { status: 200 });
      }
      if (rpc.method === "getAccountInfo") {
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            result: {
              value: {
                data: [encodeMetaplexMetadata("DSUC Genesis #1", "DSUC", "ar://MetaJsonTx1"), "base64"],
              },
            },
          }),
          { status: 200 },
        );
      }
    }
    if (String(url) === "https://arweave.net/MetaJsonTx1") {
      return new Response(
        JSON.stringify({
          name: "DSUC Genesis #1",
          image: "ar://ImgTx999",
          collection: { name: "DSUC Genesis" },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch);

  const pdaRes = await req(adminId, "POST", "/admin/nft/resolve", {
    input: `https://solscan.io/token/${MAD_LAD_MINT}`,
  });
  assert.equal(pdaRes.status, 200, JSON.stringify(pdaRes.body));
  assert.deepEqual(pdaRes.body, {
    mint: MAD_LAD_MINT,
    name: "DSUC Genesis #1",
    image_url: "https://arweave.net/ImgTx999",
    collection: "DSUC Genesis",
  });

  // 5c. Missing PDA returns 404 nft_not_found
  setNftFetch((async (_url, init) => {
    const rpc = JSON.parse(String(init?.body ?? "{}"));
    if (rpc.method === "getAsset") {
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: -32601 } }), { status: 200 });
    }
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { value: null } }), { status: 200 });
  }) as typeof fetch);

  const notFound = await req(adminId, "POST", "/admin/nft/resolve", { input: MAD_LAD_MINT });
  assert.equal(notFound.status, 404);
  assert.equal(notFound.body.error.code, "nft_not_found");

  // 6. Self-service PATCH /me NFT avatar + POST /me/nft/resolve (Issue #275) + MCP resolve_nft
  assert.equal(isExpensiveOperation("/me/nft/resolve", "POST"), true);
  assert.equal(isExpensiveOperation("/admin/nft/resolve", "POST"), true);

  const meSet = await req(memberId, "PATCH", "/me", {
    nft_avatar_url: "https://arweave.net/self-nft-42",
    nft_mint: MAD_LAD_MINT,
  });
  assert.equal(meSet.status, 200, JSON.stringify(meSet.body));
  assert.equal(meSet.body.nft_avatar_url, "https://arweave.net/self-nft-42");
  assert.equal(meSet.body.nft_mint, MAD_LAD_MINT);

  assert.equal((await req(memberId, "PATCH", "/me", { nft_avatar_url: "https://cdn.dsuc.website/x.svg" })).status, 422);
  assert.equal((await req(memberId, "PATCH", "/me", { nft_avatar_url: "http://cdn.dsuc.website/x.png" })).status, 422);
  assert.equal((await req(memberId, "PATCH", "/me", { nft_mint: "bad-mint" })).status, 422);

  // Clearing nft_avatar_url without nft_mint automatically clears nft_mint
  const meClear = await req(memberId, "PATCH", "/me", { nft_avatar_url: null });
  assert.equal(meClear.status, 200, JSON.stringify(meClear.body));
  assert.equal(meClear.body.nft_avatar_url, null);
  assert.equal(meClear.body.nft_mint, null);

  // Unauthenticated POST /me/nft/resolve returns 401
  const anonResolve = await fetch(`${base}/me/nft/resolve`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ input: MAD_LAD_MINT }),
  });
  assert.equal(anonResolve.status, 401);

  // Active non-admin member can resolve via POST /me/nft/resolve
  setNftFetch((async (_url, init) => {
    const rpc = JSON.parse(String(init?.body ?? "{}"));
    if (rpc.method === "getAsset") {
      return new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          result: {
            content: {
              metadata: { name: "Self NFT #7" },
              links: { image: "ipfs://QmSelfNft7/avatar.png" },
            },
            grouping: [{ group_key: "collection", collection_metadata: { name: "DSUC Self" } }],
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch);

  const meResolve = await req(memberId, "POST", "/me/nft/resolve", {
    input: `https://magiceden.io/item-details/${MAD_LAD_MINT}`,
  });
  assert.equal(meResolve.status, 200, JSON.stringify(meResolve.body));
  assert.deepEqual(meResolve.body, {
    mint: MAD_LAD_MINT,
    name: "Self NFT #7",
    image_url: "https://ipfs.io/ipfs/QmSelfNft7/avatar.png",
    collection: "DSUC Self",
  });

  // Invalid input on POST /me/nft/resolve returns 422 invalid_nft_input
  const meBadResolve = await req(memberId, "POST", "/me/nft/resolve", { input: "not-a-mint!" });
  assert.equal(meBadResolve.status, 422);
  assert.equal(meBadResolve.body.error.code, "invalid_nft_input");

  // MCP resolve_nft tool invokes resolveSolanaNft cleanly
  const resolveTool = adminTools.find((tool) => tool.name === "resolve_nft");
  assert.ok(resolveTool, "resolve_nft MCP tool should be registered");
  assert.equal(resolveTool.readOnly, true);
  const mcpResult = await resolveTool.run({} as never, { input: MAD_LAD_MINT });
  assert.deepEqual(mcpResult, {
    mint: MAD_LAD_MINT,
    name: "Self NFT #7",
    image_url: "https://ipfs.io/ipfs/QmSelfNft7/avatar.png",
    collection: "DSUC Self",
  });

  // Locked user is blocked from POST /me/nft/resolve with 403 account_locked
  await admin.query("UPDATE dsuc.users SET status='locked', lock_reason='test' WHERE id=$1", [memberId]);
  const lockedResolve = await req(memberId, "POST", "/me/nft/resolve", { input: MAD_LAD_MINT });
  assert.equal(lockedResolve.status, 403);
  assert.equal(lockedResolve.body.error.code, "account_locked");
});
