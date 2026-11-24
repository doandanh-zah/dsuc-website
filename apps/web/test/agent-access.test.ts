import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ACADEMY_WRITE_SCOPE,
  ADMIN_WRITE_SCOPE,
  OAUTH_METADATA_PATH,
  agentConnectionsApi,
  agentConnectionsPath,
  isAdminWriteScope,
  isAlreadyRevoked,
  isConsentUnavailable,
  isEndpointMissing,
  lastUsedLabel,
  mergeAgentPage,
  oauthApi,
  oauthProblem,
  parseAgentConnectionPage,
  parseConsentRequest,
  readRequestId,
  returnOrigin,
  safeRedirect,
  scopeLabel,
} from "@/lib/admin/agent-access";
import { createApiFetch, type ApiFetch } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import { MOCK_ME_STORAGE_KEY, mockFetch } from "@/lib/api/mock";
import { MOCK_AGENT_API_KEY, MOCK_AGENT_CONNECTIONS_KEY, MOCK_REQUESTS } from "@/lib/api/mock-agent-access";
import { ADMIN_NAV, currentAdminItem } from "@/lib/admin-nav";
import { proxy } from "@/proxy";

afterEach(() => vi.unstubAllGlobals());

const ID = "a".repeat(43);

describe("consent request (#169 AgentConsentRequest)", () => {
  const raw = { client: { id: "c-1", name: " Agent soạn bài " }, redirect_origin: "https://agent.example", redirect_origin_known: false, scope: "academy:write", resource: "https://api.dsuc.website/mcp", expires_at: "2026-11-23T00:10:00Z" };

  it("parses the request", () => {
    expect(parseConsentRequest(raw)).toEqual({
      client: { id: "c-1", name: "Agent soạn bài" },
      redirect_origin: "https://agent.example",
      redirect_origin_known: false,
      scope: "academy:write",
      resource: "https://api.dsuc.website/mcp",
      expires_at: "2026-11-23T00:10:00Z",
    });
    expect(parseConsentRequest({ ...raw, redirect_origin: "http://localhost:6274" })?.redirect_origin).toBe("http://localhost:6274");
    expect(parseConsentRequest({ ...raw, scope: ADMIN_WRITE_SCOPE })?.scope).toBe("admin:write");
  });

  it("labels academy:write and admin:write scopes and detects admin:write", () => {
    expect(scopeLabel(ACADEMY_WRITE_SCOPE)).toBe("Khoá học");
    expect(scopeLabel(ADMIN_WRITE_SCOPE)).toBe("Toàn quyền Admin");
    expect(scopeLabel("custom:scope")).toBe("custom:scope");
    expect(isAdminWriteScope("admin:write")).toBe(true);
    expect(isAdminWriteScope("academy:write admin:write")).toBe(true);
    expect(isAdminWriteScope("academy:write")).toBe(false);
  });

  it.each([
    null,
    {},
    { ...raw, client: { name: "A" } },
    { ...raw, client: { id: "c", name: "" } },
    { ...raw, redirect_origin: "http://agent.example" },
    { ...raw, redirect_origin: "javascript:alert(1)" },
    { ...raw, redirect_origin_known: "true" },
    { ...raw, scope: "" },
  ])("rejects a malformed request: %j", (v) => {
    expect(parseConsentRequest(v)).toBeNull();
  });

  it("reads exactly one request id of the contract's shape (43 base64url characters)", () => {
    expect(readRequestId(new URLSearchParams(`request=${ID}`))).toBe(ID);
    expect(readRequestId(new URLSearchParams(`request=${"A-_9".repeat(10)}abc`))).toBe(`${"A-_9".repeat(10)}abc`);
    for (const q of ["", "request=", `request=${ID}&request=${ID}`, `request=${ID}a`, "request=short", `request=${"a".repeat(42)}%2F`, "request=https://evil.example"]) {
      expect(readRequestId(new URLSearchParams(q))).toBeNull();
    }
  });
});

describe("redirect_to check", () => {
  it("follows the URL exactly as returned when it is on the request's origin", () => {
    const url = "https://agent.example/cb?code=abc&state=s&iss=https%3A%2F%2Fapi.dsuc.website";
    expect(safeRedirect(url, "https://agent.example")).toBe(url);
    expect(safeRedirect("http://127.0.0.1:6274/cb?code=x", "http://127.0.0.1:6274")).toBe("http://127.0.0.1:6274/cb?code=x");
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,hi",
    "http://agent.example/cb",
    "//agent.example/cb",
    "/admin",
    "https://user:pass@agent.example/cb",
    "https://evil.example/cb",
    "https://agent.example.evil.test/cb",
    " https://agent.example/cb",
    "",
    `https://agent.example/${"x".repeat(4100)}`,
  ])("refuses %s", (url) => {
    expect(safeRedirect(url, "https://agent.example")).toBeNull();
  });

  it("refuses non-strings and an expected origin that is itself unsafe", () => {
    expect(safeRedirect(undefined, "https://agent.example")).toBeNull();
    expect(safeRedirect({ href: "https://agent.example" }, "https://agent.example")).toBeNull();
    expect(safeRedirect("http://evil.example/cb", "http://evil.example")).toBeNull();
    expect(returnOrigin("http://[::1]:8080/x")).toBe("http://[::1]:8080");
  });

  it("approve/deny POST without a body and throw instead of navigating to an unsafe target", async () => {
    const calls: [string, RequestInit | undefined][] = [];
    const ok = oauthApi((async (path: string, init?: RequestInit) => {
      calls.push([path, init]);
      return { redirect_to: "https://agent.example/cb?error=access_denied&state=s" };
    }) as ApiFetch);
    await expect(ok.decide(ID, "deny", "https://agent.example")).resolves.toBe("https://agent.example/cb?error=access_denied&state=s");
    await ok.decide(ID, "approve", "https://agent.example");
    expect(calls.map(([p, i]) => [p, i?.method, i?.body])).toEqual([
      [`/oauth/requests/${ID}/deny`, "POST", undefined],
      [`/oauth/requests/${ID}/approve`, "POST", undefined],
    ]);
    const other = oauthApi((async () => ({ redirect_to: "https://evil.example/cb?code=x" })) as ApiFetch);
    await expect(other.decide(ID, "approve", "https://agent.example")).rejects.toMatchObject({ code: "invalid_redirect" });
  });
});

describe("error states", () => {
  const err = (status: number, code: string) => new ApiError(status, code, "x");

  it.each([
    [err(404, "not_found"), "expired"],
    [err(403, "forbidden"), "not_admin"],
    [err(403, "account_locked"), "locked"],
    [err(401, "session_expired"), "signed_out"],
    [err(405, "method_not_allowed"), "unavailable"],
    [err(500, "server_error"), "error"],
    [err(0, "network_error"), "error"],
    [new Error("boom"), "error"],
  ] as const)("maps %o to %s", (e, expected) => {
    expect(oauthProblem(e)).toBe(expected);
  });

  /** A fetch answering 404 not_found for `missing` paths and 200 {} otherwise; counts calls. */
  function api404(missing: (path: string) => boolean) {
    const fetch = vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input)).pathname;
      return missing(path)
        ? new Response(JSON.stringify({ error: { code: "not_found", message: "Resource not found" } }), { status: 404, headers: { "content-type": "application/json" } })
        : new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
    });
    return { fetch, client: createApiFetch({ baseUrl: "https://api.example", getAuth: () => null, fetch, timeoutMs: 1000 }) };
  }

  it("on a 404 asks the OAuth metadata once: missing = not deployed yet", async () => {
    const { fetch, client } = api404(() => true);
    const e = await oauthApi(client).get(ID).catch((x: unknown) => x);
    expect(isConsentUnavailable(e)).toBe(true);
    expect(fetch.mock.calls.map((c) => new URL(String(c[0])).pathname)).toEqual([`/oauth/requests/${ID}`, OAUTH_METADATA_PATH]);
  });

  it("on a 404 asks the OAuth metadata once: present = request expired or decided", async () => {
    const { fetch, client } = api404((p) => p.startsWith("/oauth/requests/"));
    const e = await oauthApi(client).get(ID).catch((x: unknown) => x);
    expect(isConsentUnavailable(e)).toBe(false);
    expect(oauthProblem(e)).toBe("expired");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("does not probe on other errors", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ error: { code: "forbidden", message: "x" } }), { status: 403, headers: { "content-type": "application/json" } }));
    const client = createApiFetch({ baseUrl: "https://api.example", getAuth: () => null, fetch, timeoutMs: 1000 });
    const e = await oauthApi(client).get(ID).catch((x: unknown) => x);
    expect(oauthProblem(e)).toBe("not_admin");
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("asks the Admin list once and surfaces its 404 without retrying", async () => {
    const { fetch, client } = api404(() => true);
    const e = await agentConnectionsApi(client).list(null).catch((x: unknown) => x);
    expect(isEndpointMissing(e)).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(String(fetch.mock.calls[0][0])).toBe("https://api.example/admin/agent-connections");
  });

  it("treats 404 and 409 already_revoked on revoke as already gone", () => {
    expect(isAlreadyRevoked(err(409, "already_revoked"))).toBe(true);
    expect(isAlreadyRevoked(err(404, "not_found"))).toBe(true);
    expect(isAlreadyRevoked(err(500, "server_error"))).toBe(false);
  });
});

describe("agent connections list (#169 AgentConnectionList)", () => {
  const row = (id: string) => ({ id, client: { id: `c-${id}`, name: `Trợ lý ${id}` }, granted_by: { id: "u-1", display_name: "Lê Thu", handle: null }, scope: "academy:write", created_at: "2026-11-20T00:00:00Z", last_used_at: null });

  it("parses rows, drops malformed ones, and has no cursor by default", () => {
    const page = parseAgentConnectionPage({ items: [row("1"), { id: "bad" }, { ...row("2"), created_at: "nope" }, { ...row("3"), client: { name: "x" } }] });
    expect(page.items.map((c) => c.id)).toEqual(["1"]);
    expect(page.items[0]).toEqual({ id: "1", client: { id: "c-1", name: "Trợ lý 1" }, granted_by: { id: "u-1", display_name: "Lê Thu", handle: null }, scope: "academy:write", created_at: "2026-11-20T00:00:00Z", last_used_at: null });
    expect(page.next_cursor).toBeNull();
    expect(parseAgentConnectionPage(null)).toEqual({ items: [], next_cursor: null });
  });

  it("would append a later page without duplicates and stop on a repeated cursor", () => {
    const first = parseAgentConnectionPage({ items: [row("1"), row("2")], next_cursor: "2" });
    const merged = mergeAgentPage(first, "2", parseAgentConnectionPage({ items: [row("2"), row("3")], next_cursor: "2" }));
    expect(merged.items.map((c) => c.id)).toEqual(["1", "2", "3"]);
    expect(merged.next_cursor).toBeNull();
    expect(agentConnectionsPath(null)).toBe("/admin/agent-connections");
    expect(agentConnectionsPath("a&b")).toBe("/admin/agent-connections?cursor=a%26b");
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

  it("uses request ids of the real shape", () => {
    for (const r of Object.values(MOCK_REQUESTS)) expect(readRequestId(new URLSearchParams({ request: r }))).toBe(r);
  });

  it("serves every consent state in the contract's shape", async () => {
    storage({ [MOCK_ME_STORAGE_KEY]: admin });
    expect(parseConsentRequest(await mockFetch(`/oauth/requests/${MOCK_REQUESTS.known}`, undefined, id))).toMatchObject({ redirect_origin_known: true, scope: "academy:write" });
    expect(parseConsentRequest(await mockFetch(`/oauth/requests/${MOCK_REQUESTS.unknown}`, undefined, id))).toMatchObject({ redirect_origin_known: false, scope: "academy:write" });
    expect(parseConsentRequest(await mockFetch(`/oauth/requests/${MOCK_REQUESTS.adminKnown}`, undefined, id))).toMatchObject({ redirect_origin_known: true, scope: "admin:write" });
    expect(parseConsentRequest(await mockFetch(`/oauth/requests/${MOCK_REQUESTS.adminUnknown}`, undefined, id))).toMatchObject({ redirect_origin_known: false, scope: "admin:write" });
    await expect(mockFetch(`/oauth/requests/${MOCK_REQUESTS.expired}`, undefined, id)).rejects.toMatchObject({ status: 404, code: "not_found" });
    await expect(mockFetch(`/oauth/requests/${MOCK_REQUESTS.locked}`, undefined, id)).rejects.toMatchObject({ status: 403, code: "account_locked" });
    await expect(mockFetch(OAUTH_METADATA_PATH, undefined, null)).resolves.toMatchObject({ issuer: "https://api.dsuc.website" });
    await expect(mockFetch(`/oauth/requests/${MOCK_REQUESTS.known}`, undefined, null)).rejects.toMatchObject({ status: 401 });
    storage();
    await expect(mockFetch(`/oauth/requests/${MOCK_REQUESTS.known}`, undefined, id)).rejects.toMatchObject({ status: 403, code: "forbidden" });
    storage({ [MOCK_ME_STORAGE_KEY]: admin, [MOCK_AGENT_API_KEY]: "missing" });
    await expect(mockFetch(OAUTH_METADATA_PATH, undefined, id)).rejects.toMatchObject({ status: 404, code: "not_found" });
  });

  it("approve and deny return a redirect on the request's origin; approve records a grant and an audit row", async () => {
    const store = storage({ [MOCK_ME_STORAGE_KEY]: admin });
    const post = (decision: string, reqId: string = MOCK_REQUESTS.known) =>
      mockFetch(`/oauth/requests/${reqId}/${decision}`, { method: "POST" }, id) as Promise<{ redirect_to: string }>;
    expect(safeRedirect((await post("deny")).redirect_to, "https://agent.example")).toContain("error=access_denied");
    expect(safeRedirect((await post("approve")).redirect_to, "https://agent.example")).toContain("code=");
    expect(safeRedirect((await post("approve", MOCK_REQUESTS.adminKnown)).redirect_to, "https://agent.example")).toContain("code=");
    const saved = JSON.parse(store.get(MOCK_AGENT_CONNECTIONS_KEY) ?? "[]") as { scope: string }[];
    expect(saved).toHaveLength(6);
    expect(saved[0].scope).toBe("admin:write");
    const audit = (await mockFetch("/admin/audit-log?limit=100", undefined, id)) as { items: { action: string; table_name: string }[] };
    expect(audit.items.some((r) => r.table_name === "oauth_grants" && r.action === "create")).toBe(true);
  });

  it("lists, revokes (audited as revoke oauth_grants) and simulates a missing or failing server", async () => {
    storage({ [MOCK_ME_STORAGE_KEY]: admin });
    const page = parseAgentConnectionPage(await mockFetch("/admin/agent-connections", undefined, id));
    // Neutral sample names only (AGENTS.md bans tool names in code and docs).
    expect(page.items.map((c) => [c.client.name, c.scope])).toEqual([
      ["Agent soạn bài", "academy:write"],
      ["Agent quản trị", "admin:write"],
      ["Trợ lý A", "academy:write"],
      ["Trợ lý B", "academy:write"],
    ]);
    expect(page.next_cursor).toBeNull();
    await expect(mockFetch("/admin/agent-connections/ac-1", { method: "DELETE" }, id)).resolves.toBeUndefined();
    const again = await mockFetch("/admin/agent-connections/ac-1", { method: "DELETE" }, id).catch((e: unknown) => e);
    expect(isAlreadyRevoked(again)).toBe(true);
    const audit = (await mockFetch("/admin/audit-log?limit=100", undefined, id)) as { items: { action: string; table_name: string; via_agent: unknown }[] };
    expect(audit.items.some((r) => r.table_name === "oauth_grants" && r.action === "revoke")).toBe(true);
    expect(audit.items.filter((r) => r.via_agent !== null).length).toBeGreaterThan(0);

    storage({ [MOCK_ME_STORAGE_KEY]: admin, [MOCK_AGENT_API_KEY]: "missing" });
    expect(isEndpointMissing(await mockFetch("/admin/agent-connections", undefined, id).catch((e: unknown) => e))).toBe(true);
    storage({ [MOCK_ME_STORAGE_KEY]: admin, [MOCK_AGENT_API_KEY]: "error" });
    await expect(mockFetch("/admin/agent-connections", undefined, id)).rejects.toMatchObject({ status: 500 });
    storage();
    await expect(mockFetch("/admin/agent-connections", undefined, id)).rejects.toMatchObject({ status: 403 });
  });
});

describe("consent page routing", () => {
  const response = (url: string) => proxy(new NextRequest(url));

  it("serves /oauth/consent on the admin host as-is, uncached and unindexed", () => {
    const r = response(`https://admin.dsuc.website/oauth/consent?request=${ID}`);
    expect(r.headers.get("x-middleware-next")).toBe("1");
    expect(r.headers.get("x-middleware-rewrite")).toBeNull();
    expect(r.headers.get("cache-control")).toContain("no-store");
    expect(r.headers.get("x-robots-tag")).toContain("noindex");
  });

  it("sends the public host to the fixed admin origin, keeping only the query", () => {
    const r = response(`https://dsuc.website/oauth/consent?request=${ID}`);
    expect(r.status).toBe(308);
    expect(r.headers.get("location")).toBe(`https://admin.dsuc.website/oauth/consent?request=${ID}`);
  });

  it("does not serve other /oauth paths outside the admin app", () => {
    expect(response("https://admin.dsuc.website/oauth/authorize").headers.get("x-middleware-rewrite")).toBe("https://admin.dsuc.website/admin/oauth/authorize");
  });
});
