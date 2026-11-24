// Mock of the agent access endpoints (contract: Backend PR #169, see lib/admin/agent-access.ts).
//
// Consent page: /oauth/consent?request=<id>. Ids are 43 characters, like the real ones:
//   MOCK_REQUESTS.known     a client returning to an allow-listed origin
//   MOCK_REQUESTS.unknown   an unverified origin: the page must warn and ask for a confirmation
//   MOCK_REQUESTS.locked    403 account_locked
//   any other id            404 not_found (unknown, expired or already decided)
// A signed-in non-admin always gets 403 forbidden.
//
// Admin · Kết nối agent: connections live in localStorage ("dsuc.mockAgentConnections").
// Pretend the server is not deployed yet or failing, then reload:
//   localStorage.setItem("dsuc.mockAgentApi", "missing")   // every agent path, metadata included, answers 404 not_found
//   localStorage.setItem("dsuc.mockAgentApi", "error")     // 500 on the list
//   localStorage.setItem("dsuc.mockAgentConnections", "[]")   // empty list
//   localStorage.removeItem("dsuc.mockAgentApi")

import { isAdmin } from "@/lib/auth/roles";
import { ApiError } from "./errors";
import { writeAudit } from "./mock-admin";
import type { Me } from "./types";

export const MOCK_AGENT_CONNECTIONS_KEY = "dsuc.mockAgentConnections";
export const MOCK_AGENT_API_KEY = "dsuc.mockAgentApi";

const pad = (prefix: string) => prefix.padEnd(43, "0");
export const MOCK_REQUESTS = {
  known: pad("mock-request-known-"),
  unknown: pad("mock-request-unknown-"),
  adminKnown: pad("mock-request-admin-known-"),
  adminUnknown: pad("mock-request-admin-unkn-"),
  locked: pad("mock-request-locked-"),
  expired: pad("mock-request-expired-"),
} as const;

const KNOWN_ORIGIN = "https://agent.example";
const UNKNOWN_ORIGIN = "https://agent-la.example";
const CLIENT = { id: "client-1", name: "Agent soạn bài" };
const ADMIN_CLIENT = { id: "client-admin", name: "Agent quản trị" };

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

function seedConnections(): unknown[] {
  return [
    { id: "ac-1", client: { id: "client-1", name: "Agent soạn bài" }, granted_by: { id: "u-khoa", display_name: "Trần Minh Khoa", handle: "minhkhoa" }, scope: "academy:write", created_at: ago(60 * 24), last_used_at: ago(5) },
    { id: "ac-4", client: { id: "client-admin", name: "Agent quản trị" }, granted_by: { id: "u-ha", display_name: "Nguyễn Thu Hà", handle: "thuha" }, scope: "admin:write", created_at: ago(60 * 24 * 2), last_used_at: ago(45) },
    { id: "ac-2", client: { id: "client-2", name: "Trợ lý A" }, granted_by: { id: "u-duong", display_name: "Nguyễn Ánh Dương", handle: "anhduong" }, scope: "academy:write", created_at: ago(60 * 24 * 3), last_used_at: ago(60 * 24 * 2) },
    { id: "ac-3", client: { id: "client-3", name: "Trợ lý B" }, granted_by: { id: "u-thu", display_name: "Lê Thu", handle: "lethu" }, scope: "academy:write", created_at: ago(60 * 24 * 5), last_used_at: null },
  ];
}

function mode(): string | null {
  try {
    return globalThis.localStorage?.getItem(MOCK_AGENT_API_KEY) ?? null;
  } catch {
    return null;
  }
}

function readConnections(): Record<string, unknown>[] {
  let stored: string | null = null;
  try {
    stored = globalThis.localStorage?.getItem(MOCK_AGENT_CONNECTIONS_KEY) ?? null;
  } catch {
    /* Storage blocked: the seed is used. */
  }
  let rows: unknown = seedConnections();
  if (stored !== null) {
    try {
      rows = JSON.parse(stored);
    } catch {
      rows = [];
    }
  }
  if (!Array.isArray(rows)) return [];
  return rows.filter((r): r is Record<string, unknown> => typeof r === "object" && r !== null);
}

function writeConnections(rows: unknown[]): void {
  try {
    globalThis.localStorage?.setItem(MOCK_AGENT_CONNECTIONS_KEY, JSON.stringify(rows));
  } catch {
    /* Storage full or blocked: the change is lost on reload. */
  }
}

/** The router's answer for a path it does not know (the API before #169 is deployed). */
const missing = () => new ApiError(404, "not_found", "Resource not found");

/** GET /.well-known/oauth-authorization-server (public). `undefined` = not handled. */
export function mockOAuthMetadataFetch(method: string, pathname: string): unknown {
  if (pathname !== "/.well-known/oauth-authorization-server" || method !== "GET") return undefined;
  if (mode() === "missing") throw missing();
  return { issuer: "https://api.dsuc.website", authorization_endpoint: "https://api.dsuc.website/oauth/authorize", token_endpoint: "https://api.dsuc.website/oauth/token" };
}

/** GET /oauth/requests/{id}, POST …/approve, POST …/deny. `undefined` = not handled. */
export function mockOAuthFetch(method: string, pathname: string, me: Me): unknown {
  const m = /^\/oauth\/requests\/([^/]+)(?:\/(approve|deny))?$/.exec(pathname);
  if (!m) return undefined;
  if (mode() === "missing") throw missing();
  const id = decodeURIComponent(m[1]);
  if (id === MOCK_REQUESTS.locked) throw new ApiError(403, "account_locked", "Account locked");
  if (!isAdmin(me)) throw new ApiError(403, "forbidden", "Admin access required");
  const isAdminScope = id === MOCK_REQUESTS.adminKnown || id === MOCK_REQUESTS.adminUnknown;
  const isKnownOrigin = id === MOCK_REQUESTS.known || id === MOCK_REQUESTS.adminKnown;
  if (!isKnownOrigin && id !== MOCK_REQUESTS.unknown && id !== MOCK_REQUESTS.adminUnknown) throw missing();
  const origin = isKnownOrigin ? KNOWN_ORIGIN : UNKNOWN_ORIGIN;
  const client = isAdminScope ? ADMIN_CLIENT : CLIENT;
  const scope = isAdminScope ? "admin:write" : "academy:write";

  if (!m[2] && method === "GET") {
    return {
      client,
      redirect_origin: origin,
      redirect_origin_known: isKnownOrigin,
      scope,
      resource: "https://api.dsuc.website/mcp",
      expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
    };
  }
  if (m[2] && method === "POST") {
    const params = `state=mock&iss=${encodeURIComponent("https://api.dsuc.website")}`;
    if (m[2] === "deny") return { redirect_to: `${origin}/oauth/callback?error=access_denied&${params}` };
    const grantId = `ac-${Date.now().toString(36)}`;
    writeConnections([
      { id: grantId, client, granted_by: { id: me.id, display_name: me.display_name ?? null, handle: me.handle ?? null }, scope, created_at: new Date().toISOString(), last_used_at: null },
      ...readConnections(),
    ]);
    writeAudit({ actor_user_id: me.id, action: "create", table_name: "oauth_grants", record_id: grantId, before: null, after: { client_name: client.name, scope } });
    return { redirect_to: `${origin}/oauth/callback?code=mock-code&${params}` };
  }
  throw new ApiError(405, "method_not_allowed", `Mock không hỗ trợ ${method} ở đây.`);
}

/** GET /admin/agent-connections and DELETE /admin/agent-connections/{id}. Caller checked admin. */
export function mockAgentConnectionsFetch(method: string, pathname: string, me: Me): unknown {
  if (pathname !== "/admin/agent-connections" && !pathname.startsWith("/admin/agent-connections/")) return undefined;
  if (mode() === "missing") throw missing();
  if (pathname === "/admin/agent-connections" && method === "GET") {
    if (mode() === "error") throw new ApiError(500, "server_error", "Lỗi mock.");
    return { items: readConnections().slice(0, 200) };
  }
  const id = decodeURIComponent(pathname.slice("/admin/agent-connections/".length));
  if (method === "DELETE" && id) {
    const rows = readConnections();
    const found = rows.find((r) => r.id === id);
    if (!found) throw new ApiError(404, "not_found", "Resource not found");
    writeConnections(rows.filter((r) => r !== found));
    const client = found.client as { name?: unknown } | undefined;
    writeAudit({
      actor_user_id: me.id,
      action: "revoke",
      table_name: "oauth_grants",
      record_id: id,
      before: { client_name: typeof client?.name === "string" ? client.name : null, revoked: false },
      after: { revoked: true },
    });
    return undefined;
  }
  throw new ApiError(405, "method_not_allowed", `Mock không hỗ trợ ${method} ở đây.`);
}
