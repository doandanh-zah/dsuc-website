import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import { once } from "node:events";
import pg from "pg";
import { createApp } from "./app.ts";
import { createAccountStore } from "./accounts.ts";
import { makePool } from "./db.ts";
import { InvalidSessionError } from "./identity.ts";
import { createRouteRegistry } from "./routes/index.ts";
import { agentAccessConfig } from "./features/agent-access/config.ts";
import { createAgentAccess } from "./features/agent-access/index.ts";
import { academyTools, tools } from "./features/agent-access/tools.ts";
import { setResendSender, type ResendEmailMessage } from "./features/admin-emails/resend.ts";
import type { SharedRateGate } from "./shared-rate-limit.ts";

const ADMIN_ORIGIN = "https://admin.dsuc.website";
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";
const challengeOf = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

test("remote MCP agent access: OAuth 2.1 flow, live admin checks, Academy tools, audit labelling and limits", async (t) => {
  if (!process.env.DATABASE_URL) { t.skip("DATABASE_URL missing"); return; }
  const url = new URL(process.env.DATABASE_URL);
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname), "Only disposable loopback databases are allowed");
  const administrative = makePool(), name = `mcp_test_${randomUUID().replaceAll("-", "")}`;
  const inherited = (await administrative.query<{ lc_ctype: string }>("SELECT datctype AS lc_ctype FROM pg_database WHERE datname=current_database()")).rows[0]!.lc_ctype;
  const locale = ["C", "POSIX"].includes(inherited) ? (process.platform === "darwin" ? "en_US.UTF-8" : "C.UTF-8") : inherited;
  await administrative.query(`CREATE DATABASE ${name} TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE '${locale.replaceAll("'", "''")}'`);
  url.pathname = `/${name}`; url.search = "";
  const admin = makePool(url.toString());
  const runtime = new pg.Pool({ connectionString: url.toString(), options: "-c role=dsuc_api -c search_path=dsuc,pg_catalog,pg_temp", max: 10, connectionTimeoutMillis: 5000 });
  let server: ReturnType<typeof createServer> | undefined;
  t.after(async () => {
    try {
      if (server?.listening) { server.closeAllConnections(); server.close(); await once(server, "close"); }
      await runtime.end(); await admin.end(); await administrative.query(`DROP DATABASE ${name}`);
    } finally { await administrative.end(); }
  });
  const migrate = spawnSync(process.env.SUPABASE_CLI_PATH ?? "supabase", ["db", "push", `--remote=${url.toString()}`, "--skip-vault", "--yes"], {
    cwd: fileURLToPath(new URL("../../../", import.meta.url)), stdio: ["ignore", "pipe", "pipe"], timeout: 90000,
    env: { ...process.env, SUPABASE_ACCESS_TOKEN: "", SUPABASE_DB_PASSWORD: "", SUPABASE_PROJECT_REF: "", PGSSLMODE: "disable" },
  });
  assert.equal(migrate.status, 0, "Canonical CLI must initialize isolated fixture database");

  const users = { admin: randomUUID(), second: randomUUID(), member: randomUUID(), community: randomUUID(), locked: randomUUID(), corelead: randomUUID() };
  for (const [id, role, position] of [
    [users.admin, "member", "president"], [users.second, "member", "vice_president"],
    [users.member, "member", null], [users.community, "community", null], [users.locked, "member", "corelead"], [users.corelead, "member", "corelead"],
  ])
    await admin.query("INSERT INTO users(id,privy_did,display_name,handle,role,position) VALUES($1,$2,'MCP fixture',$3,$4,$5)",
      [id, `did:privy:mcp-${id}`, `u_${String(id).slice(0, 8)}`, role, position]);
  const trackKey = `track-${randomUUID()}`;
  await admin.query("INSERT INTO tracks(key,title,sort_order) VALUES($1,'Solana',1)", [trackKey]);

  let nowMs = Date.parse("2026-11-22T12:00:00.000Z");
  const config = agentAccessConfig({}, { now: () => new Date(nowMs) });
  const agents = createAgentAccess(config);
  const gateCalls: Array<[string, string]> = [];
  const gate: SharedRateGate = { async take(group, subject) { gateCalls.push([group, subject]); return null; } };
  server = createServer(createApp(runtime, {
    corsOrigins: new Set([ADMIN_ORIGIN]),
    accounts: createAccountStore(runtime),
    identity: {
      async verify(token) {
        if (!Object.values(users).includes(token)) throw new InvalidSessionError("Unknown fixture");
        return { did: `did:privy:mcp-${token}`, email: null, embeddedSolanaAddress: null, frozen: false };
      },
    },
  }, {
    database: runtime, agents, routes: createRouteRegistry({ agentConnections: agents.connections }),
    hardening: { sharedRateLimit: gate, rateLimit: { now: () => nowMs } },
  }));
  server.listen(0, "127.0.0.1"); await once(server, "listening");
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

  const http = async (path: string, init: RequestInit = {}) => {
    const r = await fetch(base + path, { redirect: "manual", ...init });
    const text = await r.text();
    let body: Json = null; try { body = text ? JSON.parse(text) : null; } catch { body = text; }
    return { status: r.status, body, headers: r.headers };
  };
  const privy = (token: string, path: string, method = "GET", body?: unknown) =>
    http(path, { method, headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const form = (path: string, params: Record<string, string>) =>
    http(path, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(params).toString() });
  const rpc = (token: string | null, method: string, params?: unknown, extra: Record<string, string> = {}) =>
    http("/mcp", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, ...(params === undefined ? {} : { params }) }) });
  const call = async (token: string, tool: string, args: unknown) => {
    const r = await rpc(token, "tools/call", { name: tool, arguments: args });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    const result = r.body.result;
    assert.ok(result, JSON.stringify(r.body));
    return { isError: result.isError === true, data: JSON.parse(result.content[0].text) as Json };
  };

  const register = async (clientName = "Claude", redirectUris: string[] = [REDIRECT]) => {
    const r = await http("/oauth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client_name: clientName, redirect_uris: redirectUris, token_endpoint_auth_method: "none" }) });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body.client_id as string;
  };
  const authorize = async (clientId: string, verifier: string, overrides: Record<string, string> = {}) => {
    const q = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: REDIRECT, code_challenge: challengeOf(verifier), code_challenge_method: "S256", state: "st-1", scope: "academy:write", resource: config.resource, ...overrides });
    for (const [k, v] of [...q]) if (v === "") q.delete(k);
    return http(`/oauth/authorize?${q}`);
  };
  /** register-less flow: authorize → admin approves → returns the redirect_to query. */
  const consent = async (clientId: string, verifier: string, approver = users.admin, scope = "academy:write") => {
    const a = await authorize(clientId, verifier, { scope });
    assert.equal(a.status, 302);
    const location = new URL(a.headers.get("location")!);
    assert.equal(location.origin + location.pathname, `${ADMIN_ORIGIN}/oauth/consent`);
    const request = location.searchParams.get("request")!;
    const approved = await privy(approver, `/oauth/requests/${request}/approve`, "POST");
    return { request, approved };
  };
  const connect = async (clientId: string, approver = users.admin, scope = "academy:write") => {
    const verifier = randomBytes(32).toString("base64url");
    const { approved } = await consent(clientId, verifier, approver, scope);
    assert.equal(approved.status, 200, JSON.stringify(approved.body));
    const redirect = new URL(approved.body.redirect_to);
    assert.equal(redirect.searchParams.get("state"), "st-1");
    assert.equal(redirect.searchParams.get("iss"), config.issuer);
    const code = redirect.searchParams.get("code")!;
    const tokens = await form("/oauth/token", { grant_type: "authorization_code", code, redirect_uri: REDIRECT, client_id: clientId, code_verifier: verifier });
    return { verifier, code, tokens };
  };
  const grantRow = async (accessToken: string) =>
    (await admin.query("SELECT g.* FROM oauth_grants g JOIN oauth_tokens t ON t.grant_id=g.id WHERE t.token_hash=sha256(convert_to($1,'UTF8'))", [accessToken])).rows[0];

  await t.test("discovery metadata uses configured base URLs", async () => {
    const pr = await http("/.well-known/oauth-protected-resource");
    assert.equal(pr.status, 200);
    assert.deepEqual(pr.body.authorization_servers, ["https://api.dsuc.website"]);
    assert.equal(pr.body.resource, "https://api.dsuc.website/mcp");
    assert.equal((await http("/.well-known/oauth-protected-resource/mcp")).body.resource, "https://api.dsuc.website/mcp");
    const as = (await http("/.well-known/oauth-authorization-server")).body;
    assert.equal(as.issuer, "https://api.dsuc.website");
    assert.equal(as.token_endpoint, "https://api.dsuc.website/oauth/token");
    assert.deepEqual(as.code_challenge_methods_supported, ["S256"]);
    assert.deepEqual(as.token_endpoint_auth_methods_supported, ["none"]);
    assert.equal(agentAccessConfig({ API_PUBLIC_URL: "http://localhost:4000", ADMIN_APP_URL: "http://localhost:3001" }).resource, "http://localhost:4000/mcp");
    assert.throws(() => agentAccessConfig({ API_PUBLIC_URL: "http://api.example.com" }));
  });

  let clientId = "";
  await t.test("dynamic client registration is public-client only with bounded metadata", async () => {
    const bad = async (body: unknown, error: string) => {
      const r = await http("/oauth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      assert.equal(r.status, 400, JSON.stringify(body)); assert.equal(r.body.error, error);
    };
    await bad({ redirect_uris: [REDIRECT] }, "invalid_client_metadata");
    await bad({ client_name: "x".repeat(101), redirect_uris: [REDIRECT] }, "invalid_client_metadata");
    await bad({ client_name: "x", redirect_uris: ["http://evil.example.com/cb"] }, "invalid_redirect_uri");
    await bad({ client_name: "x", redirect_uris: ["https://a.example.com/cb#frag"] }, "invalid_redirect_uri");
    await bad({ client_name: "x", redirect_uris: Array.from({ length: 6 }, (_, i) => `https://a.example.com/${i}`) }, "invalid_redirect_uri");
    await bad({ client_name: "x", redirect_uris: [REDIRECT], token_endpoint_auth_method: "client_secret_basic" }, "invalid_client_metadata");
    const local = await http("/oauth/register", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ client_name: "Local tool", redirect_uris: ["http://127.0.0.1:33418/callback"] }) });
    assert.equal(local.status, 201);
    clientId = await register("Claude");
  });

  await t.test("authorize validates the client first and redirects only to registered URIs", async () => {
    const v = randomBytes(32).toString("base64url");
    const unknown = await authorize(randomUUID(), v);
    assert.equal(unknown.status, 400); assert.equal(unknown.headers.get("location"), null);
    const wrong = await authorize(clientId, v, { redirect_uri: "https://evil.example.com/cb" });
    assert.equal(wrong.status, 400); assert.equal(wrong.headers.get("location"), null); assert.equal(wrong.body.error, "invalid_request");
    const errorOf = async (overrides: Record<string, string>) => {
      const r = await authorize(clientId, v, overrides);
      assert.equal(r.status, 302);
      const loc = new URL(r.headers.get("location")!);
      assert.equal(loc.origin + loc.pathname, REDIRECT);
      assert.equal(loc.searchParams.get("error_description"), null, "no free text is reflected onto registered URIs");
      return loc.searchParams;
    };
    assert.equal((await errorOf({ code_challenge: "" })).get("error"), "invalid_request");
    assert.equal((await errorOf({ code_challenge_method: "plain" })).get("error"), "invalid_request");
    assert.equal((await errorOf({ state: "" })).get("error"), "invalid_request");
    assert.equal((await errorOf({ scope: "academy:write admin" })).get("error"), "invalid_scope");
    assert.equal((await errorOf({ resource: "https://evil.example.com/mcp" })).get("error"), "invalid_target");
    assert.equal((await errorOf({ response_type: "token" })).get("error"), "unsupported_response_type");
    assert.equal((await errorOf({ state: "keep-me", scope: "nope" })).get("state"), "keep-me");
    // Long client state (ChatGPT connectors send > 512 characters) is accepted and always echoed (#176).
    const longState = (n: number) => "s".repeat(n - 8) + randomBytes(6).toString("base64url");
    const echoed = longState(1200);
    assert.equal((await errorOf({ state: echoed, scope: "nope" })).get("state"), echoed);
    for (const n of [513, 1200, 4096]) {
      const st = longState(n);
      const r = await authorize(clientId, v, { state: st });
      assert.equal(r.status, 302, `state of ${n} characters`);
      const loc = new URL(r.headers.get("location")!);
      assert.equal(loc.origin + loc.pathname, `${ADMIN_ORIGIN}/oauth/consent`);
      // Deny (no grant side effects) still proves the stored long state round-trips.
      const decided = await privy(users.admin, `/oauth/requests/${loc.searchParams.get("request")}/deny`, "POST");
      assert.equal(decided.status, 200, JSON.stringify(decided.body));
      assert.equal(new URL(decided.body.redirect_to).searchParams.get("state"), st);
    }
    const tooLong = await authorize(clientId, v, { state: longState(4097) });
    assert.equal(tooLong.status, 400); assert.equal(tooLong.headers.get("location"), null);
    assert.equal(tooLong.body.error, "invalid_request");
    // scope may be omitted; resource may be omitted
    assert.equal((await authorize(clientId, v, { scope: "", resource: "" })).status, 302);
    const stored = (await admin.query("SELECT request_hash FROM oauth_authorization_requests")).rows;
    assert.ok(stored.every((r) => Buffer.isBuffer(r.request_hash) && r.request_hash.length === 32));
  });

  await t.test("only an admin can read or decide a consent request; approval returns code+state; deny returns access_denied", async () => {
    const v = randomBytes(32).toString("base64url");
    const a = await authorize(clientId, v);
    const request = new URL(a.headers.get("location")!).searchParams.get("request")!;
    assert.equal((await http(`/oauth/requests/${request}`)).status, 401);
    for (const token of [users.member, users.community]) {
      assert.equal((await privy(token, `/oauth/requests/${request}`)).status, 403);
      const r = await privy(token, `/oauth/requests/${request}/approve`, "POST");
      assert.equal(r.status, 403); assert.equal(r.body.error.code, "forbidden");
    }
    assert.equal((await admin.query("SELECT count(*)::int AS n FROM oauth_grants")).rows[0].n, 0);
    const info = await privy(users.admin, `/oauth/requests/${request}`);
    assert.equal(info.status, 200);
    assert.deepEqual(info.body.client, { id: clientId, name: "Claude" });
    assert.equal(info.body.scope, "academy:write"); assert.equal(info.body.redirect_origin, "https://claude.ai");
    assert.equal(info.body.redirect_origin_known, true);
    // A look-alike client registered by anyone is flagged for the consent page.
    const phish = await register("Claude", ["https://claude.ai.evil.example.com/cb"]);
    const pa = await authorize(phish, v, { redirect_uri: "https://claude.ai.evil.example.com/cb" });
    const pr = new URL(pa.headers.get("location")!).searchParams.get("request")!;
    const pinfo = await privy(users.admin, `/oauth/requests/${pr}`);
    assert.equal(pinfo.body.redirect_origin, "https://claude.ai.evil.example.com");
    assert.equal(pinfo.body.redirect_origin_known, false);
    const loop = await register("Local", ["http://127.0.0.1:33418/callback"]);
    const la = await authorize(loop, v, { redirect_uri: "http://127.0.0.1:33418/callback" });
    const lr = new URL(la.headers.get("location")!).searchParams.get("request")!;
    assert.equal((await privy(users.admin, `/oauth/requests/${lr}`)).body.redirect_origin_known, true, "loopback returns to the admin's own machine");
    assert.equal((await privy(users.admin, `/oauth/requests/${"A".repeat(43)}`)).status, 404);
    const denied = await privy(users.admin, `/oauth/requests/${request}/deny`, "POST");
    assert.equal(denied.status, 200);
    const target = new URL(denied.body.redirect_to);
    assert.equal(target.searchParams.get("error"), "access_denied"); assert.equal(target.searchParams.get("state"), "st-1");
    assert.equal((await privy(users.admin, `/oauth/requests/${request}/approve`, "POST")).status, 404, "decided requests are closed");
    // expired requests are closed too
    const a2 = await authorize(clientId, v);
    const r2 = new URL(a2.headers.get("location")!).searchParams.get("request")!;
    nowMs += config.requestTtlMs + 1000;
    assert.equal((await privy(users.admin, `/oauth/requests/${r2}/approve`, "POST")).status, 404);
  });

  await t.test("token endpoint: PKCE, redirect binding, single-use and expiring codes", async () => {
    // wrong verifier burns the code and revokes the grant
    const v1 = randomBytes(32).toString("base64url");
    const { approved } = await consent(clientId, v1);
    const code = new URL(approved.body.redirect_to).searchParams.get("code")!;
    const exchange = (params: Record<string, string>) => form("/oauth/token", { grant_type: "authorization_code", client_id: clientId, redirect_uri: REDIRECT, ...params });
    const wrongRedirect = await exchange({ code, code_verifier: v1, redirect_uri: "https://claude.ai/other" });
    assert.equal(wrongRedirect.status, 400); assert.equal(wrongRedirect.body.error, "invalid_grant");
    const badPkce = await exchange({ code, code_verifier: randomBytes(32).toString("base64url") });
    assert.equal(badPkce.status, 400); assert.equal(badPkce.body.error, "invalid_grant");
    assert.equal((await exchange({ code, code_verifier: v1 })).status, 400, "burned code stays unusable even with the right verifier");
    assert.equal((await admin.query("SELECT revoked_reason FROM oauth_grants ORDER BY created_at DESC LIMIT 1")).rows[0].revoked_reason, "invalid_code");
    // unknown client / grant type / missing fields
    assert.equal((await form("/oauth/token", { grant_type: "authorization_code", client_id: randomUUID() })).body.error, "invalid_client");
    assert.equal((await exchange({ grant_type: "password" })).body.error, "unsupported_grant_type");
    assert.equal((await exchange({ code })).body.error, "invalid_request");
    // success, then reuse of the code revokes the grant and its tokens
    const ok = await connect(clientId);
    assert.equal(ok.tokens.status, 200);
    assert.equal(ok.tokens.body.token_type, "Bearer"); assert.equal(ok.tokens.body.expires_in, 3600); assert.equal(ok.tokens.body.scope, "academy:write");
    assert.ok(Buffer.from(ok.tokens.body.access_token, "base64url").length >= 32);
    assert.equal((await rpc(ok.tokens.body.access_token, "tools/list")).status, 200);
    const reuse = await exchange({ code: ok.code, code_verifier: ok.verifier });
    assert.equal(reuse.status, 400); assert.equal(reuse.body.error, "invalid_grant");
    assert.equal((await rpc(ok.tokens.body.access_token, "tools/list")).status, 401, "code reuse revokes the grant");
    assert.equal((await rpc(ok.tokens.body.access_token, "tools/list")).headers.get("www-authenticate")?.includes("invalid_token"), true);
    // expired code
    const v3 = randomBytes(32).toString("base64url");
    const c3 = new URL((await consent(clientId, v3)).approved.body.redirect_to).searchParams.get("code")!;
    nowMs += config.codeTtlMs + 1000;
    assert.equal((await exchange({ code: c3, code_verifier: v3 })).body.error, "invalid_grant");
    // only hashes are stored
    const stored = (await admin.query("SELECT code_hash FROM oauth_codes UNION ALL SELECT token_hash FROM oauth_tokens")).rows;
    assert.ok(stored.every((r) => Buffer.isBuffer(r.code_hash) && r.code_hash.length === 32));
    assert.equal(JSON.stringify((await admin.query("SELECT * FROM oauth_tokens")).rows).includes(ok.tokens.body.access_token), false);
  });

  await t.test("MCP endpoint authentication, origin checks and transport", async () => {
    const challenge = `Bearer resource_metadata="https://api.dsuc.website/.well-known/oauth-protected-resource"`;
    const none = await rpc(null, "tools/list");
    assert.equal(none.status, 401); assert.equal(none.headers.get("www-authenticate"), challenge);
    const bad = await rpc(randomBytes(32).toString("base64url"), "tools/list");
    assert.equal(bad.status, 401); assert.ok(bad.headers.get("www-authenticate")!.includes(`resource_metadata="https://api.dsuc.website/.well-known/oauth-protected-resource"`));
    const { tokens } = await connect(clientId);
    const token = tokens.body.access_token as string;
    assert.equal((await rpc(token, "tools/list", undefined, { Origin: "https://evil.example.com" })).status, 403);
    assert.equal((await rpc(token, "tools/list", undefined, { Origin: ADMIN_ORIGIN })).status, 200);
    const init = await rpc(token, "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
    assert.equal(init.status, 200); assert.equal(init.body.result.serverInfo.name, "dsuc-admin");
    assert.equal(init.headers.get("mcp-session-id"), null, "stateless: no session");
    const get = await http("/mcp", { headers: { Authorization: `Bearer ${token}` } });
    assert.equal(get.status, 405); assert.equal(get.headers.get("allow"), "POST");
    const list = await rpc(token, "tools/list");
    const names = list.body.result.tools.map((x: { name: string }) => x.name).sort();
    assert.deepEqual(names, ["abort_subtitle_import", "append_subtitle_import_chunk", "commit_subtitle_import", "create_course", "create_exercise", "create_question", "create_track", "delete_exercise", "delete_question", "delete_subtitle_track", "get_course", "get_exercise", "get_lesson", "get_subtitle_revision", "get_subtitle_track", "get_test", "get_video", "list_courses", "list_questions", "list_subtitle_revisions", "list_tracks", "list_videos", "patch_subtitle_cues", "publish_course", "publish_subtitle_track", "rollback_subtitle_track", "set_lesson_content", "set_test_policy", "start_subtitle_import", "unpublish_course", "update_course", "update_exercise", "update_question", "update_track", "upsert_video", "validate_course", "validate_lesson", "validate_subtitle_track"]);
    for (const tool of list.body.result.tools) {
      assert.equal(tool.inputSchema.type, "object"); assert.ok(tool.description.length > 20); assert.ok(Array.isArray(tool.inputSchema.required));
    }
    assert.ok(!names.some((n: string) => /user|role|badge|department|member/.test(n)), "academy:write scope never exposes non-Academy tools");
    assert.equal(academyTools.length, names.length);
    const destructive = list.body.result.tools.filter((x: { annotations?: { destructiveHint?: boolean } }) => x.annotations?.destructiveHint).map((x: { name: string }) => x.name).sort();
    assert.deepEqual(destructive, ["delete_exercise", "delete_question", "delete_subtitle_track", "publish_course", "publish_subtitle_track", "rollback_subtitle_track", "unpublish_course", "update_course"]);
    const deniedByScope = await call(token, "list_users", {});
    assert.equal(deniedByScope.isError, true); assert.equal(deniedByScope.data.error.code, "insufficient_scope");
    assert.equal((await rpc(token, "tools/call", { name: "no_such_tool", arguments: {} })).body.error.code, -32602);
    const batch = await http("/mcp", { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: `Bearer ${token}` }, body: "[]" });
    assert.equal(batch.status, 400);
  });

  await t.test("Academy tools: full authoring flow, validation mapping, dry-run and audit labelling", async () => {
    gateCalls.length = 0;
    const { tokens } = await connect(clientId);
    const token = tokens.body.access_token as string;
    const tracks = await call(token, "list_tracks", {});
    assert.ok(tracks.data.some((x: { key: string }) => x.key === trackKey));
    // tracks: an agent can create the track a new course needs, then fix its text
    const track = await call(token, "create_track", { title: "Solana 101" });
    assert.equal(track.isError, false, JSON.stringify(track.data));
    assert.equal(track.data.title, "Solana 101"); assert.equal(track.data.description, null); assert.match(track.data.key, /^[0-9a-f-]{36}$/);
    assert.equal((await call(token, "create_track", { title: "" })).data.error.code, "invalid_field");
    assert.equal((await call(token, "create_track", { title: "x".repeat(121) })).data.error.code, "invalid_field");
    assert.equal((await call(token, "create_track", { title: "x", sort_order: 1 })).data.error.field, "sort_order");
    const renamed = await call(token, "update_track", { track_key: track.data.key, description: "Nhập môn Solana" });
    assert.equal(renamed.isError, false, JSON.stringify(renamed.data));
    assert.deepEqual([renamed.data.title, renamed.data.description], ["Solana 101", "Nhập môn Solana"]);
    assert.equal((await call(token, "update_track", { track_key: "nope", title: "y" })).data.error.code, "not_found");
    assert.ok((await call(token, "list_tracks", {})).data.some((x: { key: string }) => x.key === track.data.key));
    const inNewTrack = await call(token, "create_course", { title: "Solana 101", slug: `solana-101-${randomUUID().slice(0, 8)}`, track_key: track.data.key });
    assert.equal(inNewTrack.isError, false, JSON.stringify(inNewTrack.data));
    const trackAudit = (await admin.query("SELECT action,via_client_id::text FROM audit_log WHERE table_name='tracks' AND record_id=$1 ORDER BY created_at", [track.data.key])).rows;
    assert.deepEqual(trackAudit.map((r) => [r.action, r.via_client_id]), [["create", clientId], ["update", clientId]]);
    const created = await call(token, "create_course", { title: "Solana từ con số 0", slug: `solana-${randomUUID().slice(0, 8)}`, track_key: trackKey });
    assert.equal(created.isError, false); const courseId = created.data.id as string;
    assert.equal((await call(token, "create_course", { title: "x", slug: "Bad Slug", track_key: trackKey })).data.error.code, "invalid_field");
    assert.equal((await call(token, "create_course", { title: "x", slug: created.data.draft.slug, track_key: trackKey })).data.error.code, "slug_taken");
    const ids = { c1: randomUUID(), c2: randomUUID(), video: randomUUID(), reading: randomUUID(), slide: randomUUID(), quiz: randomUUID(), test: randomUUID() };
    const lesson = (id: string, title: string, kind: string) => ({ id, title, kind, visible: true, duration_minutes: 5, question_count: null });
    const structure = [
      { id: ids.c1, title: "Nhập môn", lessons: [lesson(ids.video, "Video", "video"), lesson(ids.reading, "Bài đọc", "reading"), lesson(ids.slide, "Slide", "slide"), lesson(ids.quiz, "Quiz", "quiz")] },
      { id: ids.c2, title: "Kiểm tra", lessons: [lesson(ids.test, "Bài kiểm tra cuối", "test")] },
    ];
    const stale = await call(token, "update_course", { course_id: courseId, base_updated_at: "2020-01-01T00:00:00.000Z", chapters: structure });
    assert.equal(stale.isError, true); assert.equal(stale.data.error.code, "stale_draft");
    assert.equal((await call(token, "update_course", { course_id: courseId, base_updated_at: created.data.updated_at, cover_url: "http://cdn.example.com/c.png" })).data.error.code, "invalid_field");
    assert.equal((await call(token, "update_course", { course_id: courseId, base_updated_at: created.data.updated_at, nope: 1 })).data.error.field, "nope");
    const updated = await call(token, "update_course", { course_id: courseId, base_updated_at: created.data.updated_at, chapters: structure, cover_url: "https://cdn.example.com/c.png" });
    assert.equal(updated.isError, false, JSON.stringify(updated.data));
    assert.equal(updated.data.draft.chapters.length, 2);

    // content: https only, schema anyOf enforcement, normalization, and per-kind happy paths
    const noHttp = await call(token, "set_lesson_content", { lesson_id: ids.video, content: { type: "video", video_url: "http://cdn.example.com/a.mp4", resources: [] } });
    assert.equal(noHttp.data.error.code, "invalid_field");
    const badShape = await call(token, "set_lesson_content", { lesson_id: ids.reading, content: { type: "reading", markdown: "# Thiếu files" } });
    assert.equal(badShape.isError, true);
    assert.equal(badShape.data.error.code, "invalid_field");
    const badRange = await call(token, "set_lesson_content", { lesson_id: ids.video, content: { type: "video", video_url: "https://cdn.example.com/i.mp4", start_seconds: 30, end_seconds: 10, resources: [] } });
    assert.equal(badRange.isError, true);
    assert.equal(badRange.data.error.code, "invalid_field");
    const badVideoAsset = await call(token, "set_lesson_content", { lesson_id: ids.video, content: { type: "video", video_url: "https://cdn.example.com/i.mp4", video_asset_id: randomUUID(), resources: [] } });
    assert.equal(badVideoAsset.isError, true);
    assert.equal(badVideoAsset.data.error.code, "invalid_field");

    const contents: Record<string, unknown> = {
      video: { type: "video", video_url: "https://cdn.example.com/i.mp4", poster_url: "https://cdn.example.com/i.jpg", resources: [] },
      reading: { type: "reading", markdown: "# Xin chào", files: [{ name: "main.ts", code: "console.log(1);" }] },
      slide: { type: "slide", pages: [{ image_url: "https://cdn.example.com/s1.png" }] },
      quiz: { type: "quiz", intro: "Ôn tập" },
    };
    for (const kind of Object.keys(contents)) {
      const r = await call(token, "set_lesson_content", { lesson_id: (ids as Record<string, string>)[kind], content: contents[kind] });
      assert.equal(r.isError, false, JSON.stringify(r.data));
      assert.ok(r.data.lesson_content, "set_lesson_content exposes non-colliding lesson_content");
    }
    const lessonRead = await call(token, "get_lesson", { lesson_id: ids.reading });
    assert.deepEqual(lessonRead.data.content, {
      type: "reading",
      markdown: "# Xin chào",
      files: [{ name: "main.ts", path: null, language: "text", code: "console.log(1);", highlight: [] }],
    });
    assert.deepEqual(lessonRead.data.lesson_content, lessonRead.data.content);
    const slideRead = await call(token, "get_lesson", { lesson_id: ids.slide });
    assert.deepEqual(slideRead.data.content, {
      type: "slide",
      pages: [{ image_url: "https://cdn.example.com/s1.png", alt: "" }],
    });
    const lessonValid = await call(token, "validate_lesson", { lesson_id: ids.reading });
    assert.equal(lessonValid.isError, false, JSON.stringify(lessonValid.data));
    assert.equal(lessonValid.data.valid, true);
    assert.equal((await call(token, "get_lesson", { lesson_id: randomUUID() })).data.error.code, "not_found");
    assert.equal((await call(token, "get_lesson", { lesson_id: "nope" })).data.error.code, "invalid_field");

    // questions and test policy
    const q1 = await call(token, "create_question", { lesson_id: ids.quiz, prompt: "Solana viết bằng gì?", kind: "choice", options: [{ id: "a", text: "Python" }, { id: "b", text: "Rust" }], correct_answer: "b", explanation: "Rust" });
    assert.equal(q1.isError, false, JSON.stringify(q1.data));
    const badQ = await call(token, "create_question", { lesson_id: ids.quiz, prompt: "x", kind: "choice", options: [{ id: "a", text: "A" }, { id: "b", text: "B" }], correct_answer: "zzz" });
    assert.equal(badQ.data.error.code, "invalid_field"); assert.equal(badQ.data.error.field, "options");
    const q2 = await call(token, "create_question", { lesson_id: ids.test, prompt: "2+2?", kind: "text", correct_answer: ["4", "four"] });
    assert.equal(q2.isError, false, JSON.stringify(q2.data));
    const upd = await call(token, "update_question", { question_id: q1.data.id, prompt: "Chương trình Solana viết bằng gì?" });
    assert.equal(upd.data.prompt, "Chương trình Solana viết bằng gì?");
    assert.equal((await call(token, "list_questions", { lesson_id: ids.quiz })).data.length, 1);
    assert.equal((await call(token, "update_question", { question_id: users.admin, prompt: "x" })).data.error.code, "not_found", "ids of other tables are unreachable");
    const policy = await call(token, "set_test_policy", { test_id: ids.test, time_limit_minutes: 20, pass_percent: 70, max_attempts: 2, cooldown_minutes: 0, is_final: true });
    assert.equal(policy.isError, false, JSON.stringify(policy.data)); assert.equal(policy.data.is_final, true);
    assert.equal((await call(token, "set_test_policy", { test_id: ids.test, pass_percent: 101 })).data.error.field, "pass_percent");
    const testRead = await call(token, "get_test", { test_id: ids.test });
    assert.equal(testRead.data.pass_percent, 70); assert.equal(testRead.data.questions.length, 1);
    assert.equal(Object.hasOwn(testRead.data, "questions_snapshot"), false);
    const doomed = await call(token, "create_question", { lesson_id: ids.quiz, prompt: "Bỏ?", kind: "text", correct_answer: "x" });
    assert.deepEqual((await call(token, "delete_question", { question_id: doomed.data.id })).data, { deleted: true });

    // get_course reflects pending changes; validate_course is a pure dry run
    const before = await call(token, "get_course", { course_id: courseId });
    assert.equal(before.data.status, "draft"); assert.ok(before.data.pending_changes > 0); assert.equal(before.data.published, null);
    const auditBefore = (await admin.query("SELECT count(*)::int AS n FROM audit_log WHERE record_id=$1", [courseId])).rows[0].n;
    const valid = await call(token, "validate_course", { course_id: courseId });
    assert.deepEqual(valid.data, { valid: true }); assert.equal(valid.isError, false);
    const row = (await admin.query("SELECT status,published,updated_at FROM courses WHERE id=$1", [courseId])).rows[0];
    assert.equal(row.status, "draft"); assert.equal(row.published, null);
    assert.equal(row.updated_at.toISOString(), before.data.updated_at, "dry run leaves the draft untouched");
    assert.equal((await admin.query("SELECT count(*)::int AS n FROM audit_log WHERE record_id=$1", [courseId])).rows[0].n, auditBefore, "dry run writes no audit row");

    // an invalid course reports the same invalid_course message/field and never publishes
    const bad = await call(token, "create_course", { title: "Hỏng", slug: `bad-${randomUUID().slice(0, 8)}`, track_key: trackKey });
    const emptyLesson = randomUUID();
    const badUpdate = await call(token, "update_course", { course_id: bad.data.id, base_updated_at: bad.data.updated_at, certificate: false, chapters: [{ id: randomUUID(), title: "C", lessons: [lesson(emptyLesson, "Chưa có nội dung", "reading")] }] });
    assert.equal(badUpdate.isError, false, JSON.stringify(badUpdate.data));
    const invalid = await call(token, "validate_course", { course_id: bad.data.id });
    assert.equal(invalid.isError, false); assert.equal(invalid.data.valid, false);
    assert.equal(invalid.data.error.code, "invalid_course"); assert.equal(invalid.data.error.field, `lessons.${emptyLesson}`);
    const refused = await call(token, "publish_course", { course_id: bad.data.id });
    assert.equal(refused.isError, true); assert.equal(refused.data.error.code, "invalid_course"); assert.equal(refused.data.error.field, `lessons.${emptyLesson}`);
    assert.equal((await admin.query("SELECT status FROM courses WHERE id=$1", [bad.data.id])).rows[0].status, "draft");

    // academy:write scope cannot trigger bulk email via publish_course.notify_learners=true
    const deniedNotify = await call(token, "publish_course", { course_id: courseId, notify_learners: true });
    assert.equal(deniedNotify.isError, true);
    assert.equal(deniedNotify.data.error.code, "insufficient_scope");

    // publish, learner-visible state, unpublish
    gateCalls.length = 0;
    const published = await call(token, "publish_course", { course_id: courseId });
    assert.equal(published.isError, false, JSON.stringify(published.data));
    assert.equal(published.data.status, "published"); assert.equal(published.data.pending_changes, 0);
    assert.ok(gateCalls.some(([g, s]) => g === "expensive" && s === users.admin), "publish spends the granting admin's expensive budget");
    assert.ok(gateCalls.some(([g, s]) => g === "account" && s === users.admin), "MCP uses the granting admin's account budget");
    assert.ok(gateCalls.some(([g]) => g === "protected"));
    const hidden = await call(token, "unpublish_course", { course_id: courseId });
    assert.equal(hidden.data.status, "hidden");
    assert.equal((await call(token, "unpublish_course", { course_id: bad.data.id })).data.error.code, "not_published");
    assert.equal((await call(token, "list_courses", { track_key: trackKey })).data.length >= 2, true);
    assert.equal((await call(token, "get_course", { course_id: courseId, extra: 1 })).data.error.field, "extra");

    // audit: actor = granting admin, labelled with the client; HTTP admin writes are not labelled
    const labelled = (await admin.query("SELECT actor_user_id::text,action,table_name,via_client_id::text FROM audit_log WHERE via_client_id IS NOT NULL")).rows;
    assert.ok(labelled.length >= 10);
    assert.ok(labelled.every((r) => r.actor_user_id === users.admin && r.via_client_id === clientId));
    for (const action of ["create", "update", "publish", "unpublish", "delete"]) assert.ok(labelled.some((r) => r.action === action), action);
    const http1 = await privy(users.admin, "/admin/tracks", "POST", { title: "Human track", description: "d" });
    assert.equal(http1.status, 201);
    assert.equal((await admin.query("SELECT via_client_id FROM audit_log WHERE record_id=$1", [http1.body.key])).rows[0].via_client_id, null);
    const log = await privy(users.admin, "/admin/audit-log?limit=100");
    assert.equal(log.status, 200);
    const agentRow = log.body.items.find((i: Json) => i.via_agent);
    assert.deepEqual(agentRow.via_agent, { client_id: clientId, client_name: "Claude" });
    assert.equal(agentRow.actor_user_id, users.admin);
    assert.ok(log.body.items.some((i: Json) => i.via_agent === null));
    // generic tool failures never leak internals
    const body = JSON.stringify(await rpc(token, "tools/call", { name: "get_course", arguments: { course_id: randomUUID() } }));
    assert.equal(/stack|select |pg_|syntax/i.test(body), false);
  });

  await t.test("code exercises: agents author them, only a President/VP approves the exact program + tests in Admin", async () => {
    const saved = [process.env.DSUC_PLAYGROUND_PROGRAM_ALLOWLIST, process.env.DSUC_PLAYGROUND_TEST_DIGEST_ALLOWLIST];
    delete process.env.DSUC_PLAYGROUND_PROGRAM_ALLOWLIST; delete process.env.DSUC_PLAYGROUND_TEST_DIGEST_ALLOWLIST;
    try {
      const { tokens } = await connect(clientId);
      const token = tokens.body.access_token as string;
      const course = await call(token, "create_course", { title: "Solana 101", slug: `solana-101-code-${randomUUID().slice(0, 8)}`, track_key: trackKey });
      const chapterId = randomUUID(), quizId = randomUUID();
      const saved1 = await call(token, "update_course", { course_id: course.data.id, base_updated_at: course.data.updated_at, certificate: false,
        chapters: [{ id: chapterId, title: "Thực hành", lessons: [{ id: quizId, title: "Counter", kind: "quiz", visible: true, duration_minutes: 10, question_count: null }] }] });
      assert.equal(saved1.isError, false, JSON.stringify(saved1.data));
      assert.equal((await call(token, "set_lesson_content", { lesson_id: quizId, content: { type: "quiz", intro: "Gọi chương trình counter" } })).isError, false);
      const question = await call(token, "create_question", { lesson_id: quizId, prompt: "Tăng counter lên 1", kind: "code", options: null, correct_answer: null });
      assert.equal(question.isError, false, JSON.stringify(question.data));
      const config = {
        description: "Gọi instruction increment.",
        program: { name: "counter", idl: { instructions: [] } },
        files: [
          { path: "client.ts", content: "export async function run() {}", readonly: false, language: "typescript" },
          { path: "tests/counter.test.ts", content: "// visible test", readonly: true, language: "typescript" },
        ],
        entry: "client.ts", test_files: ["tests/counter.test.ts"], tests: [{ name: "increments" }], hints: ["Dùng program.methods.increment()"],
      };
      const args = { question_id: question.data.id, title: "Counter increment", program_id: "11111111111111111111111111111111", public_config: config, official_tests: [{ name: "increments", expect: "PRIVATE" }] };
      assert.equal((await call(token, "create_exercise", { ...args, question_id: randomUUID() })).data.error.code, "invalid_field");
      assert.equal((await call(token, "create_exercise", { ...args, public_config: { ...config, files: "x" } })).data.error.field, "public_config.files");
      const exercise = await call(token, "create_exercise", args);
      assert.equal(exercise.isError, false, JSON.stringify(exercise.data));
      const ex = exercise.data;
      assert.equal(ex.public_config.question_id, question.data.id);
      assert.equal(ex.approval.status, "pending"); assert.equal(ex.approval.source, null);
      assert.match(ex.approval.test_digest, /^[0-9a-f]{64}$/); assert.match(ex.approval.next_step, /President or Vice President/);
      assert.deepEqual((await call(token, "get_exercise", { question_id: question.data.id })).data.id, ex.id);
      assert.equal((await call(token, "get_exercise", {})).data.error.code, "invalid_field");
      const blocked = await call(token, "validate_course", { course_id: course.data.id });
      assert.equal(blocked.data.valid, false); assert.equal(blocked.data.error.field, `lessons.${quizId}`);
      assert.match(blocked.data.error.message, /President\/Vice President/);

      // Academy-only grants cannot approve exercises (requires admin:write + President/VP).
      assert.ok(!academyTools.some((x) => /approv/.test(x.name)));
      const deniedApprove = await call(token, "approve_exercise", { exercise_id: ex.id, test_digest: ex.approval.test_digest });
      assert.equal(deniedApprove.isError, true); assert.equal(deniedApprove.data.error.code, "insufficient_scope");

      // Review queue is visible to every admin; only President/VP may approve.
      const queue = await privy(users.corelead, "/admin/exercise-approvals");
      assert.equal(queue.status, 200, JSON.stringify(queue.body)); assert.equal(queue.body.can_approve, false);
      const item = queue.body.exercises.find((x: Json) => x.exercise_id === ex.id);
      assert.deepEqual([item.status, item.test_digest, item.official_tests[0].expect, item.question_id], ["pending", ex.approval.test_digest, "PRIVATE", question.data.id]);
      assert.deepEqual(item.created_by, { id: users.admin, display_name: "MCP fixture" });
      assert.equal(item.created_via_agent?.client_id, clientId);
      assert.ok(typeof item.created_via_agent?.client_name === "string" && item.created_via_agent.client_name.length > 0);
      assert.ok(!Number.isNaN(Date.parse(item.updated_at)), "updated_at is ISO 8601");
      assert.equal(item.description, config.description);
      assert.deepEqual(item.files, config.files);
      assert.equal(Object.hasOwn(item, "solution_files"), false);
      assert.equal((await privy(users.member, "/admin/exercise-approvals")).status, 403);
      assert.equal((await privy(users.corelead, "/admin/exercise-approvals", "POST", { exercise_id: ex.id, test_digest: ex.approval.test_digest })).body.error.code, "forbidden");
      const stale = await privy(users.admin, "/admin/exercise-approvals", "POST", { exercise_id: ex.id, test_digest: "0".repeat(64) });
      assert.deepEqual([stale.status, stale.body.error.code], [409, "stale_exercise"]);
      assert.equal((await privy(users.admin, "/admin/exercise-approvals", "POST", { exercise_id: ex.id })).status, 422);
      const approved = await privy(users.admin, "/admin/exercise-approvals", "POST", { exercise_id: ex.id, test_digest: ex.approval.test_digest });
      assert.equal(approved.status, 201, JSON.stringify(approved.body));
      assert.deepEqual([approved.body.program_id, approved.body.test_digest, approved.body.exercise_id, approved.body.approved_by.id], [args.program_id, ex.approval.test_digest, ex.id, users.admin]);
      assert.equal((await privy(users.second, "/admin/exercise-approvals", "POST", { exercise_id: ex.id, test_digest: ex.approval.test_digest })).status, 200, "idempotent");
      const audit = (await admin.query("SELECT actor_user_id::text,action,via_client_id FROM audit_log WHERE table_name='exercise_approvals' AND record_id=$1", [approved.body.id])).rows;
      assert.deepEqual(audit, [{ actor_user_id: users.admin, action: "create", via_client_id: null }]);

      const now = await call(token, "get_exercise", { exercise_id: ex.id });
      assert.deepEqual([now.data.approval.status, now.data.approval.source, now.data.approval.approval_id], ["approved", "admin", approved.body.id]);
      const ok = await call(token, "validate_course", { course_id: course.data.id });
      assert.equal(ok.data.valid, true, JSON.stringify(ok.data));
      const published = await call(token, "publish_course", { course_id: course.data.id });
      assert.equal(published.isError, false, JSON.stringify(published.data));

      // Learners get the admin-approved published exercise without private tests.
      const learner = await privy(users.member, `/exercises/${ex.id}`);
      assert.equal(learner.status, 200, JSON.stringify(learner.body));
      assert.equal(JSON.stringify(learner.body).includes("PRIVATE"), false);

      // Editing the official tests needs a fresh approval.
      const edited = await call(token, "update_exercise", { exercise_id: ex.id, official_tests: [{ name: "increments", expect: "CHANGED" }] });
      assert.equal(edited.isError, false, JSON.stringify(edited.data));
      assert.equal(edited.data.approval.status, "pending"); assert.notEqual(edited.data.approval.test_digest, ex.approval.test_digest);
      assert.equal(edited.data.public_config.question_id, question.data.id);
      const kept = await call(token, "update_exercise", { exercise_id: ex.id, public_config: { ...config, hints: [] } });
      assert.equal(kept.data.public_config.question_id, question.data.id, "question ownership survives a public_config replace");
      assert.equal((await call(token, "validate_course", { course_id: course.data.id })).data.valid, false);

      // Human admin update clears created_via_agent, updates created_by/updated_at, and never leaks solution_files.
      const humanPatch = await privy(users.second, `/admin/tables/exercises/${ex.id}`, "PATCH", {
        solution_files: { "client.ts": "// SECRET_SOLUTION_CODE" },
      });
      assert.equal(humanPatch.status, 200, JSON.stringify(humanPatch.body));
      const queueAfterHuman = await privy(users.admin, "/admin/exercise-approvals");
      assert.equal(queueAfterHuman.status, 200);
      const humanItem = queueAfterHuman.body.exercises.find((x: Json) => x.exercise_id === ex.id);
      assert.deepEqual(humanItem.created_by, { id: users.second, display_name: "MCP fixture" });
      assert.equal(humanItem.created_via_agent, null);
      assert.ok(Date.parse(humanItem.updated_at) >= Date.parse(item.updated_at));
      assert.equal(JSON.stringify(humanItem).includes("SECRET_SOLUTION_CODE"), false);
      assert.equal(Object.hasOwn(humanItem, "solution_files"), false);

      // Unaudited legacy row falls back cleanly to null actor/agent, created_at, null description and empty files.
      const legacyId = randomUUID();
      await admin.query("INSERT INTO exercises(id,lesson_id,title,public_config,official_tests) VALUES($1,$2,'Legacy ex','{}'::jsonb,'[]'::jsonb)", [legacyId, quizId]);
      const legacyRow = (await admin.query("SELECT created_at FROM exercises WHERE id=$1", [legacyId])).rows[0];
      const legacyQueue = await privy(users.admin, "/admin/exercise-approvals");
      const legacyItem = legacyQueue.body.exercises.find((x: Json) => x.exercise_id === legacyId);
      assert.deepEqual([legacyItem.created_by, legacyItem.created_via_agent, legacyItem.description, legacyItem.files], [null, null, null, []]);
      assert.equal(legacyItem.updated_at, legacyRow.created_at.toISOString());

      // Revocation: President/VP only, once; the published exercise stops being served.
      assert.equal((await privy(users.corelead, `/admin/exercise-approvals/${approved.body.id}`, "DELETE")).status, 403);
      const revoked = await privy(users.second, `/admin/exercise-approvals/${approved.body.id}`, "DELETE");
      assert.equal(revoked.status, 200, JSON.stringify(revoked.body)); assert.equal(revoked.body.revoked_by.id, users.second);
      assert.equal((await privy(users.second, `/admin/exercise-approvals/${approved.body.id}`, "DELETE")).body.error.code, "already_revoked");
      assert.equal((await privy(users.second, "/admin/exercise-approvals/not-a-uuid", "DELETE")).status, 404);
      assert.equal((await privy(users.member, `/exercises/${ex.id}`)).body.error.code, "exercise_unavailable");
      const history = (await privy(users.admin, "/admin/exercise-approvals")).body.approvals.find((x: Json) => x.id === approved.body.id);
      assert.ok(history.revoked_at);

      assert.equal((await call(token, "delete_exercise", { exercise_id: ex.id })).data.error.code, "record_in_use");
    } finally {
      if (saved[0] === undefined) delete process.env.DSUC_PLAYGROUND_PROGRAM_ALLOWLIST; else process.env.DSUC_PLAYGROUND_PROGRAM_ALLOWLIST = saved[0];
      if (saved[1] === undefined) delete process.env.DSUC_PLAYGROUND_TEST_DIGEST_ALLOWLIST; else process.env.DSUC_PLAYGROUND_TEST_DIGEST_ALLOWLIST = saved[1];
    }
  });

  await t.test("refresh tokens rotate; reuse of a rotated token revokes the grant", async () => {
    const { tokens } = await connect(clientId);
    const refresh = (token: string, id = clientId) => form("/oauth/token", { grant_type: "refresh_token", refresh_token: token, client_id: id });
    const second = await refresh(tokens.body.refresh_token);
    assert.equal(second.status, 200); assert.notEqual(second.body.refresh_token, tokens.body.refresh_token);
    assert.equal((await rpc(second.body.access_token, "tools/list")).status, 200);
    const other = await register("Other");
    assert.equal((await refresh(second.body.refresh_token, other)).body.error, "invalid_grant", "refresh token is bound to its client");
    const reused = await refresh(tokens.body.refresh_token);
    assert.equal(reused.status, 400); assert.equal(reused.body.error, "invalid_grant");
    assert.equal((await rpc(second.body.access_token, "tools/list")).status, 401, "reuse detection kills every token of the grant");
    assert.equal((await refresh(second.body.refresh_token)).status, 400);
    assert.equal((await grantRow(second.body.access_token)), undefined);
    assert.equal((await admin.query("SELECT revoked_reason FROM oauth_grants WHERE client_id=$1", [clientId])).rows.some((r) => r.revoked_reason === "refresh_reuse"), true);
    // access tokens and refresh tokens expire
    const fresh = await connect(clientId);
    nowMs += config.accessTtlMs + 1000;
    assert.equal((await rpc(fresh.tokens.body.access_token, "tools/list")).status, 401);
    assert.equal((await refresh(fresh.tokens.body.refresh_token)).status, 200, "refresh outlives the access token");
    const stale = await connect(clientId);
    nowMs += config.refreshTtlMs + 1000;
    assert.equal((await refresh(stale.tokens.body.refresh_token)).status, 400);
  });

  await t.test("a grant has an absolute lifetime that refresh rotation cannot extend", async () => {
    const start = nowMs;
    const { tokens } = await connect(clientId);
    let refreshToken = tokens.body.refresh_token as string;
    const refresh = () => form("/oauth/token", { grant_type: "refresh_token", refresh_token: refreshToken, client_id: clientId });
    for (let i = 0; i < 3; i++) {
      nowMs += 29 * 24 * 60 * 60_000;
      const r = await refresh(); assert.equal(r.status, 200, JSON.stringify(r.body)); refreshToken = r.body.refresh_token;
    }
    // Just inside the limit an access token still works...
    nowMs = start + config.grantMaxAgeMs - 10 * 60_000;
    const last = await refresh(); assert.equal(last.status, 200); refreshToken = last.body.refresh_token;
    assert.equal((await rpc(last.body.access_token, "tools/list")).status, 200);
    // ...and once the grant is older than the limit, both the unexpired access token and refresh fail.
    nowMs = start + config.grantMaxAgeMs + 60_000;
    assert.equal((await rpc(last.body.access_token, "tools/list")).status, 401);
    assert.equal((await refresh()).body.error, "invalid_grant");
  });

  await t.test("never-approved dynamic clients are pruned after the unapproved TTL", async () => {
    const abandoned = await register("Abandoned", ["https://abandoned.example.com/cb"]);
    nowMs += 60 * 60_000;
    await register("Still cached", ["https://cached.example.com/cb"]);
    assert.equal((await admin.query("SELECT count(*)::int AS n FROM oauth_clients WHERE id=$1", [abandoned])).rows[0].n, 1, "a cached client_id keeps working for a while");
    nowMs += config.unapprovedClientTtlMs + 60_000;
    await register("Trigger prune", ["https://later.example.com/cb"]);
    assert.equal((await admin.query("SELECT count(*)::int AS n FROM oauth_clients WHERE id=$1", [abandoned])).rows[0].n, 0);
    assert.equal((await admin.query("SELECT count(*)::int AS n FROM oauth_clients WHERE id=$1", [clientId])).rows[0].n, 1, "approved clients are kept");
  });

  await t.test("RFC 7009 revocation by the client kills the grant and is audited", async () => {
    const { tokens } = await connect(clientId);
    assert.equal((await form("/oauth/revoke", { token: randomBytes(32).toString("base64url"), client_id: clientId })).status, 200);
    assert.equal((await rpc(tokens.body.access_token, "tools/list")).status, 200, "unknown tokens revoke nothing");
    assert.equal((await form("/oauth/revoke", { token: tokens.body.refresh_token, client_id: randomUUID() })).status, 200);
    assert.equal((await rpc(tokens.body.access_token, "tools/list")).status, 200, "another client cannot revoke it");
    assert.equal((await form("/oauth/revoke", { token: tokens.body.refresh_token, client_id: clientId })).status, 200);
    assert.equal((await rpc(tokens.body.access_token, "tools/list")).status, 401);
    assert.equal((await form("/oauth/token", { grant_type: "refresh_token", refresh_token: tokens.body.refresh_token, client_id: clientId })).status, 400);
    const row = (await admin.query("SELECT actor_user_id::text,via_client_id::text FROM audit_log WHERE action='revoke' AND table_name='oauth_grants' ORDER BY created_at DESC LIMIT 1")).rows[0];
    assert.deepEqual(row, { actor_user_id: users.admin, via_client_id: clientId });
  });

  await t.test("admins list and revoke agent connections; the action is audited", async () => {
    const { tokens } = await connect(clientId, users.second);
    const token = tokens.body.access_token as string;
    for (const who of [users.member, users.community]) assert.equal((await privy(who, "/admin/agent-connections")).status, 403);
    assert.equal((await http("/admin/agent-connections")).status, 401);
    const list = await privy(users.admin, "/admin/agent-connections");
    assert.equal(list.status, 200);
    const mine = list.body.items.find((i: Json) => i.granted_by.id === users.second);
    assert.equal(mine.client.name, "Claude"); assert.equal(mine.scope, "academy:write"); assert.ok(mine.created_at);
    assert.equal((await rpc(token, "tools/list")).status, 200);
    assert.ok((await privy(users.admin, "/admin/agent-connections")).body.items.find((i: Json) => i.id === mine.id).last_used_at, "last use is tracked");
    assert.equal((await privy(users.member, `/admin/agent-connections/${mine.id}`, "DELETE")).status, 403);
    assert.equal((await privy(users.admin, `/admin/agent-connections/${mine.id}`, "DELETE")).status, 204);
    assert.equal((await rpc(token, "tools/list")).status, 401);
    assert.equal((await privy(users.admin, `/admin/agent-connections/${mine.id}`, "DELETE")).status, 409);
    assert.equal((await privy(users.admin, `/admin/agent-connections/${randomUUID()}`, "DELETE")).status, 404);
    assert.equal((await privy(users.admin, "/admin/agent-connections")).body.items.some((i: Json) => i.id === mine.id), false);
    const audit = (await admin.query("SELECT actor_user_id::text,via_client_id FROM audit_log WHERE action='revoke' AND record_id=$1", [mine.id])).rows;
    assert.deepEqual(audit, [{ actor_user_id: users.admin, via_client_id: null }]);
  });

  await t.test("a demoted or locked administrator's token stops working immediately and stays dead", async () => {
    const demoted = await connect(clientId, users.second);
    assert.equal((await rpc(demoted.tokens.body.access_token, "tools/list")).status, 200);
    await admin.query("UPDATE users SET position=NULL WHERE id=$1", [users.second]);
    assert.equal((await rpc(demoted.tokens.body.access_token, "tools/list")).status, 401);
    assert.equal((await form("/oauth/token", { grant_type: "refresh_token", refresh_token: demoted.tokens.body.refresh_token, client_id: clientId })).status, 400);
    await admin.query("UPDATE users SET position='vice_president' WHERE id=$1", [users.second]);
    assert.equal((await rpc(demoted.tokens.body.access_token, "tools/list")).status, 401, "re-promotion does not revive a revoked grant");
    const locked = await connect(clientId, users.locked);
    await admin.query("UPDATE users SET status='locked',lock_reason='test' WHERE id=$1", [users.locked]);
    assert.equal((await rpc(locked.tokens.body.access_token, "tools/list")).status, 401);
    // a demoted admin cannot approve either
    const v = randomBytes(32).toString("base64url");
    const a = await authorize(clientId, v);
    await admin.query("UPDATE users SET position=NULL WHERE id=$1", [users.second]);
    const request = new URL(a.headers.get("location")!).searchParams.get("request")!;
    assert.equal((await privy(users.second, `/oauth/requests/${request}/approve`, "POST")).status, 403);
  });

  await t.test("admin:write scope exposes all 80 Admin tools across users, departments, roles, badges, content, subtitles, CRUD, approvals, audit and connections", async () => {
    const pr = await http("/.well-known/oauth-protected-resource");
    assert.deepEqual(pr.body.scopes_supported, ["academy:write", "admin:write"]);
    // Combined scope string from MCP clients joining scopes_supported canonicalizes to admin:write.
    const { tokens } = await connect(clientId, users.admin, "academy:write admin:write");
    assert.equal(tokens.status, 200, JSON.stringify(tokens.body));
    assert.equal(tokens.body.scope, "admin:write");
    const refreshed = await form("/oauth/token", { grant_type: "refresh_token", refresh_token: tokens.body.refresh_token, client_id: clientId });
    assert.equal(refreshed.status, 200);
    assert.equal(refreshed.body.scope, "admin:write");
    const token = refreshed.body.access_token as string;

    const list = await rpc(token, "tools/list");
    assert.equal(list.status, 200);
    assert.equal(list.body.result.tools.length, tools.length);
    assert.equal(tools.length, 89);

    // 1. Departments
    const dept = await call(token, "create_department", { name: "Builder" });
    assert.equal(dept.isError, false, JSON.stringify(dept.data));
    assert.ok((await call(token, "list_departments", {})).data.some((d: Json) => d.key === dept.data.key));

    // 2. Pre-provision user by email, update, lock/unlock, and verify audit via_agent
    const createdUser = await call(token, "create_user", {
      email: "AgentMember@dsuc.club",
      display_name: "Agent Member",
      handle: "agent_member_1",
      role: "member",
      department: dept.data.key,
      note: "Created by MCP admin",
    });
    assert.equal(createdUser.isError, false, JSON.stringify(createdUser.data));
    assert.equal(createdUser.data.privy_did, null);
    assert.equal(createdUser.data.email, "agentmember@dsuc.club");
    assert.equal(createdUser.data.department, dept.data.key);
    assert.ok((await call(token, "list_users", { q: "agentmember" })).data.items.some((u: Json) => u.id === createdUser.data.id));
    assert.equal((await call(token, "update_user", { user_id: createdUser.data.id, featured: true })).data.featured, true);
    const renamed = await call(token, "update_user", { user_id: createdUser.data.id, handle: "agent_member_edit" });
    assert.equal(renamed.isError, false, JSON.stringify(renamed.data));
    assert.equal(renamed.data.handle, "agent_member_edit");
    assert.equal(renamed.data.featured, true);
    assert.equal((await call(token, "update_user", { user_id: createdUser.data.id, featured: false })).data.featured, false);

    const setLeadRes = await call(token, "update_department", { department_key: dept.data.key, lead_user_id: createdUser.data.id });
    assert.equal(setLeadRes.isError, false, JSON.stringify(setLeadRes.data));
    assert.equal(setLeadRes.data.lead_user_id, createdUser.data.id);

    const locked = await call(token, "lock_user", { user_id: createdUser.data.id, reason: "MCP moderation test" });
    assert.equal(locked.isError, false, JSON.stringify(locked.data));
    assert.equal(locked.data.status, "locked");
    const unlocked = await call(token, "unlock_user", { user_id: createdUser.data.id, note: "Cleared" });
    assert.equal(unlocked.isError, false, JSON.stringify(unlocked.data));
    assert.equal(unlocked.data.status, "active");

    // 3. Role request approval via MCP
    const reqId = randomUUID();
    await admin.query("INSERT INTO role_requests(id,user_id,from_role,requested_role,status) VALUES($1,$2,'community','mentor','pending')", [reqId, users.community]);
    const reqs = await call(token, "list_role_requests", { status: "pending" });
    assert.ok(reqs.data.items.some((r: Json) => r.id === reqId));
    const approvedReq = await call(token, "approve_role_request", { request_id: reqId, role: "mentor", note: "Approved via MCP" });
    assert.equal(approvedReq.isError, false, JSON.stringify(approvedReq.data));
    assert.equal(approvedReq.data.status, "approved");

    // 4. Badges: create, get, update, award, holders, history, revoke
    const badge = await call(token, "create_badge", { name: "MCP Builder", icon: "code", tone: "gold", mode: "manual" });
    assert.equal(badge.isError, false, JSON.stringify(badge.data));
    assert.equal((await call(token, "get_badge", { badge_id: badge.data.id })).data.name, "MCP Builder");
    const awarded = await call(token, "award_badge", { badge_id: badge.data.id, user_ids: [createdUser.data.id], note: "Great work" });
    assert.equal(awarded.isError, false, JSON.stringify(awarded.data));
    assert.deepEqual(awarded.data.awarded, [createdUser.data.id]);
    const badgeHolders = await call(token, "list_badge_holders", { badge_id: badge.data.id });
    assert.equal(badgeHolders.data.items.length, 1);
    const awardId = badgeHolders.data.items[0].award_id as string;
    const revokedAward = await call(token, "revoke_badge_award", { award_id: awardId, reason: "Test revoke" });
    assert.equal(revokedAward.isError, false, JSON.stringify(revokedAward.data));
    assert.ok((await call(token, "list_badge_awards", { badge_id: badge.data.id })).data.items.length >= 2);
    assert.equal((await call(token, "delete_badge", { badge_id: badge.data.id })).data.error.code, "badge_has_holders");

    // 5. Landing content: site_stats & partners
    const stat = await call(token, "create_site_stat", { value: "200+", label_vi: "Thành viên", label_en: "Members", sort_order: 1, visible: true });
    assert.equal(stat.isError, false, JSON.stringify(stat.data));
    assert.equal((await call(token, "update_site_stat", { stat_id: stat.data.id, value: "250+" })).data.value, "250+");
    assert.equal((await call(token, "delete_site_stat", { stat_id: stat.data.id })).data.deleted, true);

    const partner = await call(token, "create_partner", { name: "Solana", logo_url: "https://example.com/logo.png", url: "https://solana.com", sort_order: 1, visible: true });
    assert.equal(partner.isError, false, JSON.stringify(partner.data));
    assert.equal((await call(token, "delete_partner", { partner_id: partner.data.id })).data.deleted, true);

    // 6. Admin CRUD tables & Audit log
    const schema = await call(token, "get_admin_schema", {});
    assert.ok(schema.data.tables.some((tb: Json) => tb.name === "badges"));
    const crudRec = await call(token, "create_table_record", { table: "site_stats", data: { value: "99", label_vi: "Dự án", label_en: "Projects", sort_order: 2, visible: false } });
    assert.equal(crudRec.isError, false, JSON.stringify(crudRec.data));
    assert.equal((await call(token, "list_table_records", { table: "site_stats", q: "Dự án" })).data.items.length, 1);
    assert.equal((await call(token, "delete_table_record", { table: "site_stats", id: crudRec.data.id })).data.deleted, true);

    const auditLog = await call(token, "list_audit_log", { limit: 10 });
    assert.ok(auditLog.data.items.some((e: Json) => e.via_agent?.client_id === clientId));

    // 7. Academy admin: approve_exercise (President/VP allowed, Corelead 403), revoke_exercise_approval, delete_track/delete_course
    const coreleadAdminGrant = await connect(clientId, users.corelead, "admin:write");
    const coreleadToken = coreleadAdminGrant.tokens.body.access_token as string;
    const queue = await call(token, "list_exercise_approvals", {});
    assert.equal(queue.isError, false, JSON.stringify(queue.data));
    assert.equal(queue.data.can_approve, true);
    const pendingEx = queue.data.exercises.find((e: Json) => e.status === "pending");
    assert.ok(pendingEx, "expected a pending exercise from earlier authoring test");
    const coreleadApprove = await call(coreleadToken, "approve_exercise", { exercise_id: pendingEx.exercise_id, test_digest: pendingEx.test_digest });
    assert.equal(coreleadApprove.isError, true);
    assert.equal(coreleadApprove.data.error.code, "forbidden");
    const presApprove = await call(token, "approve_exercise", { exercise_id: pendingEx.exercise_id, test_digest: pendingEx.test_digest });
    assert.equal(presApprove.isError, false, JSON.stringify(presApprove.data));
    assert.equal(presApprove.data.approval.approved_by.id, users.admin);
    const revokedApproval = await call(token, "revoke_exercise_approval", { approval_id: presApprove.data.approval.id });
    assert.equal(revokedApproval.isError, false, JSON.stringify(revokedApproval.data));
    assert.ok(revokedApproval.data.revoked_at);

    // 8. Agent connections: list & revoke another grant via MCP
    const conns = await call(token, "list_agent_connections", {});
    assert.equal(conns.isError, false, JSON.stringify(conns.data));
    const coreleadConn = conns.data.items.find((c: Json) => c.granted_by.id === users.corelead);
    assert.ok(coreleadConn);
    const revokedConn = await call(token, "revoke_agent_connection", { connection_id: coreleadConn.id });
    assert.equal(revokedConn.isError, false, JSON.stringify(revokedConn.data));
    assert.equal((await rpc(coreleadToken, "tools/list")).status, 401, "revoked grant dies immediately");

    // 9. Resend email broadcasts via MCP (admin:write allowed, academy:write denied, audited with via_agent)
    const academyOnly = await connect(clientId, users.admin, "academy:write");
    const deniedEmail = await call(academyOnly.tokens.body.access_token as string, "send_email_broadcast", {
      subject: "Denied",
      body_markdown: "Should fail scope",
      audience: "all",
    });
    assert.equal(deniedEmail.isError, true);
    assert.equal(deniedEmail.data.error.code, "insufficient_scope");

    const prevKey = process.env.RESEND_API_KEY;
    const prevFrom = process.env.RESEND_FROM_EMAIL;
    const sentBatches: ResendEmailMessage[][] = [];
    try {
      await admin.query("UPDATE users SET email='pres@dsuc.website' WHERE id=$1", [users.admin]);
      process.env.RESEND_API_KEY = "re_mcp_test_key";
      process.env.RESEND_FROM_EMAIL = "DSUC <noreply@dsuc.website>";
      setResendSender(async (messages) => {
        sentBatches.push(messages);
        return { sent: messages.length, failed: 0 };
      });

      const health = await call(token, "email_health_check", {});
      assert.equal(health.isError, false, JSON.stringify(health.data));
      assert.equal(health.data.configured, true);

      const preview = await call(token, "preview_email_audience", { audience: "department", department_key: dept.data.key });
      assert.equal(preview.isError, false, JSON.stringify(preview.data));
      assert.equal(preview.data.recipient_count, 1);
      assert.equal(preview.data.configured, true);
      assert.ok(typeof preview.data.audience_digest === "string" && preview.data.audience_digest.length >= 16);

      const rendered = await call(token, "render_email_preview", {
        subject: "Preview",
        body_markdown: "Hello **DSUC**",
      });
      assert.equal(rendered.isError, false);
      assert.ok(rendered.data.html.includes("DUT Superteam University Club"));

      const unconfirmed = await call(token, "send_email_broadcast", {
        subject: "Missing Confirm",
        body_markdown: "Should require confirm=true",
        audience: "department",
        department_key: dept.data.key,
      });
      assert.equal(unconfirmed.isError, true);
      assert.equal(unconfirmed.data.error.code, "confirmation_required");

      const testMail = await call(token, "send_email_broadcast", {
        subject: "MCP Test Notice",
        body_markdown: "Hello **DSUC** from MCP",
        audience: "all",
        test_only: true,
      });
      assert.equal(testMail.isError, false, JSON.stringify(testMail.data));
      assert.equal(testMail.data.test_only, true);
      assert.equal(testMail.data.sent_to, "pres@dsuc.website");
      assert.equal(sentBatches.length, 1);
      assert.equal(sentBatches[0]![0]!.subject, "[TEST] MCP Test Notice");

      sentBatches.length = 0;
      const realMail = await call(token, "send_email_broadcast", {
        subject: "MCP Broadcast",
        body_markdown: "Update for Builder dept",
        cta_label: "Open DSUC",
        cta_url: "https://dsuc.website",
        audience: "department",
        department_key: dept.data.key,
        confirm: true,
        expected_audience_digest: preview.data.audience_digest,
        idempotency_key: "mcp-broadcast-idem-1",
      });
      assert.equal(realMail.isError, false, JSON.stringify(realMail.data));
      assert.equal(realMail.data.test_only, false);
      assert.equal(realMail.data.broadcast.status, "sent");
      assert.equal(realMail.data.broadcast.recipient_count, 1);
      assert.equal(sentBatches[0]!.length, 1);
      assert.deepEqual(sentBatches[0]![0]!.to, ["agentmember@dsuc.club"]);

      // Replaying same idempotency_key returns existing broadcast without resending
      const replayed = await call(token, "send_email_broadcast", {
        subject: "MCP Broadcast",
        body_markdown: "Update for Builder dept",
        cta_label: "Open DSUC",
        cta_url: "https://dsuc.website",
        audience: "department",
        department_key: dept.data.key,
        confirm: true,
        idempotency_key: "mcp-broadcast-idem-1",
      });
      assert.equal(replayed.isError, false);
      assert.equal(replayed.data.deduplicated, true);
      assert.equal(replayed.data.broadcast.id, realMail.data.broadcast.id);
      assert.equal(sentBatches.length, 1);

      const bcastDetail = await call(token, "get_email_broadcast", { broadcast_id: realMail.data.broadcast.id });
      assert.equal(bcastDetail.isError, false);
      assert.equal(bcastDetail.data.deliveries.accepted, 1);

      const history = await call(token, "list_email_broadcasts", { limit: 10 });
      assert.equal(history.isError, false, JSON.stringify(history.data));
      assert.equal(history.data.configured, true);
      assert.ok(history.data.items.some((b: Json) => b.id === realMail.data.broadcast.id));

      const emailAudit = await call(token, "list_audit_log", { table_name: "email_broadcasts", limit: 5 });
      assert.ok(emailAudit.data.items.some((e: Json) => e.record_id === realMail.data.broadcast.id && e.via_agent?.client_id === clientId));
    } finally {
      setResendSender(null);
      if (prevKey === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = prevKey;
      if (prevFrom === undefined) delete process.env.RESEND_FROM_EMAIL;
      else process.env.RESEND_FROM_EMAIL = prevFrom;
    }

    // Cleanup department (clear user department first, then delete)
    assert.equal((await call(token, "update_user", { user_id: createdUser.data.id, department: null })).isError, false);
    assert.equal((await call(token, "delete_department", { department_key: dept.data.key })).data.deleted, true);
  });

  await t.test("anonymous OAuth endpoints have conservative per-route budgets keyed by socket peer", async () => {
    nowMs += 120_000;
    const attempt = () => http("/oauth/register", { method: "POST", headers: { "Content-Type": "application/json", "X-Forwarded-For": `203.0.113.${Math.floor(Math.random() * 200)}` }, body: "{}" });
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++) statuses.push((await attempt()).status);
    assert.equal(statuses.filter((s) => s === 400).length, 10);
    assert.equal(statuses.filter((s) => s === 429).length, 2, "forwarded headers are never trusted");
  });
});
