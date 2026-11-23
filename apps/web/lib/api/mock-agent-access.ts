// Mock of the agent access endpoints (tentative contract in lib/admin/agent-access.ts, issue #166).
//
// Consent page: /oauth/authorize?request=<id> with one of these ids
//   req-demo        a valid request (any other unknown id is 404 request_not_found)
//   req-expired     410 request_expired
//   req-locked      403 account_locked
//   req-missing     the API without the endpoint yet (generic 404 not_found)
// A signed-in non-admin always gets 403 not_admin.
//
// Admin · Kết nối agent: connections live in localStorage ("dsuc.mockAgentConnections").
// Pretend the server is not ready or failing, then reload:
//   localStorage.setItem("dsuc.mockAgentApi", "missing")   // every new endpoint answers 404 not_found
//   localStorage.setItem("dsuc.mockAgentApi", "error")     // 500 on the list
//   localStorage.setItem("dsuc.mockAgentConnections", "[]")   // empty list
//   localStorage.removeItem("dsuc.mockAgentApi")

import { isAdmin } from "@/lib/auth/roles";
import { ApiError } from "./errors";
import { writeAudit } from "./mock-admin";
import type { Me } from "./types";

export const MOCK_AGENT_CONNECTIONS_KEY = "dsuc.mockAgentConnections";
export const MOCK_AGENT_API_KEY = "dsuc.mockAgentApi";

/** Where the mock "client" receives the user after a decision (never opened by tests). */
const MOCK_CALLBACK = "https://agent.example/oauth/callback";

const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

function seedConnections(): unknown[] {
  return [
    { id: "ac-1", client: { name: "Agent soạn bài", uri: "https://agent.example" }, granted_by: { user_id: "u-khoa", display_name: "Trần Minh Khoa", handle: "minhkhoa" }, granted_at: ago(60 * 24), last_used_at: ago(5), scopes: ["academy:write"] },
    { id: "ac-2", client: { name: "Trợ lý A", uri: "https://tro-ly-a.example" }, granted_by: { user_id: "u-duong", display_name: "Nguyễn Ánh Dương", handle: "anhduong" }, granted_at: ago(60 * 24 * 3), last_used_at: ago(60 * 24 * 2), scopes: ["academy:write"] },
    { id: "ac-3", client: { name: "Trợ lý B", uri: "https://tro-ly-b.example" }, granted_by: { user_id: "u-thu", display_name: "Lê Thu", handle: "lethu" }, granted_at: ago(60 * 24 * 5), last_used_at: null, scopes: ["academy:write"] },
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

const missing = () => new ApiError(404, "not_found", "Resource not found");

/** GET /oauth/requests/{id} and POST /oauth/requests/{id}/decision. `undefined` = not handled. */
export function mockOAuthFetch(method: string, pathname: string, init: RequestInit | undefined, me: Me): unknown {
  const m = /^\/oauth\/requests\/([^/]+)(\/decision)?$/.exec(pathname);
  if (!m) return undefined;
  const id = decodeURIComponent(m[1]);
  if (mode() === "missing" || id === "req-missing") throw missing();
  if (id === "req-locked") throw new ApiError(403, "account_locked", "Tài khoản đã bị khoá.");
  if (!isAdmin(me)) throw new ApiError(403, "not_admin", "Chỉ admin mới cho phép agent.");
  if (id === "req-expired") throw new ApiError(410, "request_expired", "Yêu cầu đã hết hạn.");
  if (id !== "req-demo") throw new ApiError(404, "request_not_found", "Không có yêu cầu này.");

  if (!m[2] && method === "GET") {
    return {
      request_id: id,
      client: { name: "Agent soạn bài", uri: "https://agent.example", logo_url: null },
      scopes: ["academy:write"],
      expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
    };
  }
  if (m[2] && method === "POST") {
    let decision: unknown;
    try {
      decision = typeof init?.body === "string" ? (JSON.parse(init.body) as { decision?: unknown }).decision : undefined;
    } catch {
      decision = undefined;
    }
    if (decision !== "allow" && decision !== "deny") throw new ApiError(422, "validation_error", "decision phải là allow hoặc deny.");
    if (decision === "deny") return { redirect_to: `${MOCK_CALLBACK}?error=access_denied&state=mock` };
    const connection = {
      id: `ac-${Date.now().toString(36)}`,
      client: { name: "Agent soạn bài", uri: "https://agent.example" },
      granted_by: { user_id: me.id, display_name: me.display_name ?? null, handle: me.handle ?? null },
      granted_at: new Date().toISOString(),
      last_used_at: null,
      scopes: ["academy:write"],
    };
    writeConnections([connection, ...readConnections()]);
    return { redirect_to: `${MOCK_CALLBACK}?code=mock-code&state=mock` };
  }
  throw new ApiError(405, "method_not_allowed", `Mock không hỗ trợ ${method} ở đây.`);
}

/** GET /admin/agent-connections and DELETE /admin/agent-connections/{id}. Caller checked admin. */
export function mockAgentConnectionsFetch(method: string, pathname: string, params: URLSearchParams, me: Me): unknown {
  if (pathname !== "/admin/agent-connections" && !pathname.startsWith("/admin/agent-connections/")) return undefined;
  if (mode() === "missing") throw missing();
  if (pathname === "/admin/agent-connections" && method === "GET") {
    if (mode() === "error") throw new ApiError(500, "server_error", "Lỗi mock.");
    const rows = readConnections();
    const offset = Math.max(0, Number(params.get("cursor")) || 0);
    const limit = Math.min(100, Math.max(1, Number(params.get("limit")) || 20));
    return { items: rows.slice(offset, offset + limit), next_cursor: offset + limit < rows.length ? String(offset + limit) : null };
  }
  const id = decodeURIComponent(pathname.slice("/admin/agent-connections/".length));
  if (method === "DELETE" && id) {
    const rows = readConnections();
    const found = rows.find((r) => r.id === id);
    if (!found) throw new ApiError(404, "connection_not_found", "Không có kết nối này.");
    writeConnections(rows.filter((r) => r !== found));
    const client = found.client as { name?: unknown } | undefined;
    writeAudit({
      actor_user_id: me.id,
      action: "delete",
      table_name: "agent_connections",
      record_id: id,
      before: { client_name: typeof client?.name === "string" ? client.name : null, scopes: found.scopes },
      after: null,
    });
    return undefined;
  }
  throw new ApiError(405, "method_not_allowed", `Mock không hỗ trợ ${method} ở đây.`);
}
