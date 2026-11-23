import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  agentConnectionsApi,
  agentConnectionsPath,
  isEndpointMissing,
  lastUsedLabel,
  mergeAgentPage,
  oauthApi,
  oauthProblem,
  parseAgentConnectionPage,
  parseOAuthRequest,
  readRequestId,
  safeRedirect,
} from "@/lib/admin/agent-access";
import { createApiFetch } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import { MOCK_ME_STORAGE_KEY, mockFetch } from "@/lib/api/mock";
import { MOCK_AGENT_API_KEY, MOCK_AGENT_CONNECTIONS_KEY } from "@/lib/api/mock-agent-access";
import { ADMIN_NAV, currentAdminItem } from "@/lib/admin-nav";
import { proxy } from "@/proxy";

afterEach(() => vi.unstubAllGlobals());

describe("consent request contract (#166)", () => {
  const raw = { request_id: "req-1", client: { name: " Agent soạn bài ", uri: "https://agent.example/app", logo_url: "javascript:alert(1)" }, scopes: ["academy:write", 3, ""], expires_at: "2026-11-23T00:10:00Z" };

  it("parses the request and keeps only https links for display", () => {
    expect(parseOAuthRequest(raw)).toEqual({
      request_id: "req-1",
      client: { name: "Agent soạn bài", uri: "https://agent.example/app", logo_url: null },
      scopes: ["academy:write"],
      expires_at: "2026-11-23T00:10:00Z",
    });
    expect(parseOAuthRequest({ ...raw, client: { ...raw.client, uri: "http://agent.example" } })?.client.uri).toBeNull();
  });

  it.each([null, [], {}, { ...raw, request_id: "" }, { ...raw, client: { uri: "https://a.example" } }, { ...raw, client: null }])("rejects a malformed request: %j", (v) => {
    expect(parseOAuthRequest(v)).toBeNull();
  });

  it("reads exactly one opaque request id from the query", () => {
    expect(readRequestId(new URLSearchParams("request=req_1-a.b~c"))).toBe("req_1-a.b~c");
    for (const q of ["", "request=", "request=a&request=b", "request=a%2Fb", "request=https://evil.example", "request=a b", `request=${"x".repeat(201)}`]) {
      expect(readRequestId(new URLSearchParams(q))).toBeNull();
    }
  });
});

describe("redirect_to check", () => {
  it.each([
    "https://agent.example/cb?code=abc&state=s",
    "https://agent.example:8443/cb?error=access_denied",
  ])("follows an https redirect exactly as returned: %s", (url) => {
    expect(safeRedirect(url, false)).toBe(new URL(url).href);
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,hi",
    "http://agent.example/cb",
    "//agent.example/cb",
    "/admin",
    "https://user:pass@agent.example/cb",
    " https://agent.example/cb",
    "",
    "not a url",
    `https://a.example/${"x".repeat(4100)}`,
  ])("refuses %s", (url) => {
    expect(safeRedirect(url, false)).toBeNull();
  });

  it("refuses non-strings and allows loopback http only when asked (local MCP clients in dev)", () => {
    expect(safeRedirect(undefined, false)).toBeNull();
    expect(safeRedirect({ href: "https://a.example" }, false)).toBeNull();
    expect(safeRedirect("http://localhost:6274/cb", false)).toBeNull();
    expect(safeRedirect("http://localhost:6274/cb", true)).toBe("http://localhost:6274/cb");
    expect(safeRedirect("http://evil.example/cb", true)).toBeNull();
  });

  it("decide() throws instead of navigating when Backend returns an unsafe target", async () => {
    const api = oauthApi(async () => ({ redirect_to: "javascript:alert(1)" }) as never);
    await expect(api.decide("req-1", "allow")).rejects.toMatchObject({ code: "invalid_redirect" });
    const ok = oauthApi(async (path, init) => {
      expect(path).toBe("/oauth/requests/req%201/decision");
      expect(init?.method).toBe("POST");
      expect(JSON.parse(String(init?.body))).toEqual({ decision: "deny" });
      return { redirect_to: "https://agent.example/cb?error=access_denied" } as never;
    });
    await expect(ok.decide("req 1", "deny")).resolves.toBe("https://agent.example/cb?error=access_denied");
  });
});

describe("error states", () => {
  const err = (status: number, code: string) => new ApiError(status, code, "x");

  it("tells a missing endpoint (generic 404) apart from the contract's request_not_found", () => {
    expect(isEndpointMissing(err(404, "not_found"))).toBe(true);
    expect(isEndpointMissing(err(405, "method_not_allowed"))).toBe(true);
    expect(isEndpointMissing(err(404, "request_not_found"))).toBe(false);
    expect(isEndpointMissing(err(404, "connection_not_found"))).toBe(false);
    expect(isEndpointMissing(new Error("x"))).toBe(false);
  });

  it.each([
    [err(404, "not_found"), "unavailable"],
    [err(404, "request_not_found"), "not_found"],
    [err(410, "request_expired"), "expired"],
    [err(410, "gone"), "expired"],
    [err(403, "not_admin"), "not_admin"],
    [err(403, "forbidden"), "not_admin"],
    [err(403, "account_locked"), "locked"],
    [err(401, "session_expired"), "signed_out"],
    [err(500, "server_error"), "error"],
    [err(0, "network_error"), "error"],
    [new Error("boom"), "error"],
  ] as const)("maps %o to %s", (e, expected) => {
    expect(oauthProblem(e)).toBe(expected);
  });

  it("asks the real API once and surfaces its 404 without retrying", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ error: { code: "not_found", message: "Resource not found" } }), { status: 404, headers: { "content-type": "application/json" } }));
    const client = createApiFetch({ baseUrl: "https://api.example", getAuth: () => null, fetch, timeoutMs: 1000 });
    const err404 = await agentConnectionsApi(client).list(null).catch((e: unknown) => e);
    expect(isEndpointMissing(err404)).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(String((fetch.mock.calls[0] as unknown[])[0])).toBe("https://api.example/admin/agent-connections?limit=20");
  });
});

describe("agent connections list", () => {
  const row = (id: string) => ({ id, client: { name: `Trợ lý ${id}`, uri: "https://a.example" }, granted_by: { user_id: "u-1", display_name: "Lê Thu", handle: null }, granted_at: "2026-11-20T00:00:00Z", last_used_at: null, scopes: ["academy:write"] });

  it("drops malformed rows and reads the cursor", () => {
    const page = parseAgentConnectionPage({ items: [row("1"), { id: "bad" }, { ...row("2"), granted_at: "nope" }], next_cursor: "2" });
    expect(page.items.map((c) => c.id)).toEqual(["1"]);
    expect(page.next_cursor).toBe("2");
    expect(parseAgentConnectionPage(null)).toEqual({ items: [], next_cursor: null });
    expect(parseAgentConnectionPage({ items: [], next_cursor: "" }).next_cursor).toBeNull();
  });

  it("appends a page without duplicates and stops on a repeated cursor", () => {
    const first = parseAgentConnectionPage({ items: [row("1"), row("2")], next_cursor: "2" });
    const merged = mergeAgentPage(first, "2", parseAgentConnectionPage({ items: [row("2"), row("3")], next_cursor: "2" }));
    expect(merged.items.map((c) => c.id)).toEqual(["1", "2", "3"]);
    expect(merged.next_cursor).toBeNull();
    expect(agentConnectionsPath("a&b")).toBe("/admin/agent-connections?cursor=a%26b&limit=20");
  });

  it("labels the last use", () => {
    const now = Date.parse("2026-11-23T00:00:00Z");
    expect(lastUsedLabel(null, now)).toBe("Chưa dùng");
    expect(lastUsedLabel("2026-11-22T23:55:00Z", now)).toBe("5 phút trước");
    expect(lastUsedLabel("2026-11-21T00:00:00Z", now)).toBe("2 ngày trước");
  });

  it("adds the screen to the admin sidebar after Audit log", () => {
    expect(ADMIN_NAV.at(-1)).toMatchObject({ href: "/admin/agents", label: "Kết nối agent" });
    expect(currentAdminItem("/agents")?.href).toBe("/admin/agents");
  });
});

describe("mock (NEXT_PUBLIC_API_MOCK=1)", () => {
  function storage(entries: Record<string, string> = {}) {
    const store = new Map(Object.entries(entries));
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
    return store;
  }
  const admin = JSON.stringify({ role: "member", position: "president" });
  const id = { did: "did:privy:x" };

  it("serves every consent state", async () => {
    storage({ [MOCK_ME_STORAGE_KEY]: admin });
    await expect(mockFetch("/oauth/requests/req-demo", undefined, id)).resolves.toMatchObject({ request_id: "req-demo", scopes: ["academy:write"] });
    await expect(mockFetch("/oauth/requests/req-expired", undefined, id)).rejects.toMatchObject({ status: 410, code: "request_expired" });
    await expect(mockFetch("/oauth/requests/req-locked", undefined, id)).rejects.toMatchObject({ status: 403, code: "account_locked" });
    await expect(mockFetch("/oauth/requests/req-missing", undefined, id)).rejects.toMatchObject({ status: 404, code: "not_found" });
    await expect(mockFetch("/oauth/requests/other", undefined, id)).rejects.toMatchObject({ status: 404, code: "request_not_found" });
    await expect(mockFetch("/oauth/requests/req-demo", undefined, null)).rejects.toMatchObject({ status: 401 });
    storage();
    await expect(mockFetch("/oauth/requests/req-demo", undefined, id)).rejects.toMatchObject({ status: 403, code: "not_admin" });
  });

  it("returns a safe redirect for both decisions and records the new connection", async () => {
    const store = storage({ [MOCK_ME_STORAGE_KEY]: admin });
    const post = (decision: string) => mockFetch("/oauth/requests/req-demo/decision", { method: "POST", body: JSON.stringify({ decision }) }, id);
    const deny = (await post("deny")) as { redirect_to: string };
    expect(safeRedirect(deny.redirect_to, false)).toContain("error=access_denied");
    const allow = (await post("allow")) as { redirect_to: string };
    expect(safeRedirect(allow.redirect_to, false)).toContain("code=");
    expect(JSON.parse(store.get(MOCK_AGENT_CONNECTIONS_KEY) ?? "[]")).toHaveLength(4);
    await expect(post("maybe")).rejects.toMatchObject({ status: 422 });
  });

  it("lists, revokes (with an audit row) and simulates a missing or failing server", async () => {
    storage({ [MOCK_ME_STORAGE_KEY]: admin });
    const page = parseAgentConnectionPage(await mockFetch("/admin/agent-connections?limit=2", undefined, id));
    expect(page.items).toHaveLength(2);
    expect(page.next_cursor).toBe("2");
    // Neutral sample names only (AGENTS.md bans tool names in code and docs).
    expect(page.items.map((c) => c.client.name)).toEqual(["Agent soạn bài", "Trợ lý A"]);
    await expect(mockFetch("/admin/agent-connections/ac-1", { method: "DELETE" }, id)).resolves.toBeUndefined();
    await expect(mockFetch("/admin/agent-connections/ac-1", { method: "DELETE" }, id)).rejects.toMatchObject({ status: 404, code: "connection_not_found" });
    const audit = (await mockFetch("/admin/audit-log?limit=100", undefined, id)) as { items: { table_name: string; agent: unknown }[] };
    expect(audit.items.some((r) => r.table_name === "agent_connections")).toBe(true);
    expect(audit.items.filter((r) => r.agent !== null).length).toBeGreaterThan(0);

    storage({ [MOCK_ME_STORAGE_KEY]: admin, [MOCK_AGENT_API_KEY]: "missing" });
    const missing = await mockFetch("/admin/agent-connections", undefined, id).catch((e: unknown) => e);
    expect(isEndpointMissing(missing)).toBe(true);
    storage({ [MOCK_ME_STORAGE_KEY]: admin, [MOCK_AGENT_API_KEY]: "error" });
    await expect(mockFetch("/admin/agent-connections", undefined, id)).rejects.toMatchObject({ status: 500 });
    storage();
    await expect(mockFetch("/admin/agent-connections", undefined, id)).rejects.toMatchObject({ status: 403 });
  });
});

describe("consent page routing", () => {
  const response = (url: string) => proxy(new NextRequest(url));

  it("serves /oauth/authorize on the admin host as-is, uncached and unindexed", () => {
    const r = response("https://admin.dsuc.website/oauth/authorize?request=req-1");
    expect(r.headers.get("x-middleware-next")).toBe("1");
    expect(r.headers.get("x-middleware-rewrite")).toBeNull();
    expect(r.headers.get("cache-control")).toContain("no-store");
    expect(r.headers.get("x-robots-tag")).toContain("noindex");
  });

  it("sends the public host to the fixed admin origin, keeping only the query", () => {
    const r = response("https://dsuc.website/oauth/authorize?request=req-1");
    expect(r.status).toBe(308);
    expect(r.headers.get("location")).toBe("https://admin.dsuc.website/oauth/authorize?request=req-1");
  });

  it("does not expose other /oauth paths or rewrite them away from the admin app", () => {
    expect(response("https://admin.dsuc.website/oauth/other").headers.get("x-middleware-rewrite")).toBe("https://admin.dsuc.website/admin/oauth/other");
  });
});
