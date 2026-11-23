// Agent access over remote MCP: the consent page (admin host /oauth/authorize) and the Admin
// "Kết nối agent" screen. Tentative contract proposed by Frontend in issue #166 (comment
// "hợp đồng tạm"); contracts/openapi.yaml does not have these endpoints yet. Backend may rename
// or reshape them; only this file needs to follow.
//
//   GET    /oauth/requests/{id}            -> { request_id, client: { name, uri, logo_url|null }, scopes, expires_at }
//          404 request_not_found · 410 request_expired · 403 not_admin · 403 account_locked
//   POST   /oauth/requests/{id}/decision   { decision: "allow" | "deny" } -> { redirect_to }
//   GET    /admin/agent-connections?cursor=&limit= -> { items: AgentConnection[], next_cursor }
//   DELETE /admin/agent-connections/{id}   -> 204
//
// Until Backend ships them, the real API answers the new paths with its generic 404 `not_found`
// (any route it does not know). That case is "not ready yet", told apart from the contract's
// own `request_not_found`, and is never retried automatically.

import type { ApiFetch } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import { isRecord, parseList, text, timestamp } from "./parse";

/** Shown on the Admin screen; Backend may later return it from a config endpoint. */
export const MCP_SERVER_URL = "https://api.dsuc.website/mcp";
export const AGENT_PAGE_SIZE = 20;
export const ACADEMY_WRITE_SCOPE = "academy:write";

export type OAuthClient = { name: string; uri: string | null; logo_url: string | null };

export type OAuthRequest = {
  request_id: string;
  client: OAuthClient;
  scopes: string[];
  expires_at: string | null;
};

export type AgentGrantor = { user_id: string; display_name: string | null; handle: string | null };

export type AgentConnection = {
  id: string;
  client: { name: string; uri: string | null };
  granted_by: AgentGrantor;
  granted_at: string;
  last_used_at: string | null;
  scopes: string[];
};

export type AgentConnectionPage = { items: AgentConnection[]; next_cursor: string | null };

/** An https URL without credentials, else null. Used for display links, never for navigation. */
function httpsUrl(v: unknown): string | null {
  const s = text(v);
  if (!s) return null;
  try {
    const url = new URL(s);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function scopes(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((s): s is string => typeof s === "string" && s.trim() !== "").map((s) => s.trim()) : [];
}

function parseClient(v: unknown): OAuthClient | null {
  if (!isRecord(v)) return null;
  const name = text(v.name);
  if (!name) return null;
  return { name, uri: httpsUrl(v.uri), logo_url: httpsUrl(v.logo_url) };
}

export function parseOAuthRequest(v: unknown): OAuthRequest | null {
  if (!isRecord(v)) return null;
  const id = text(v.request_id);
  const client = parseClient(v.client);
  if (!id || !client) return null;
  return { request_id: id, client, scopes: scopes(v.scopes), expires_at: timestamp(v.expires_at) };
}

/** Host of a client uri ("agent.example"), for the mono line under the client name. */
export function clientHost(uri: string | null): string | null {
  if (!uri) return null;
  try {
    return new URL(uri).host;
  } catch {
    return null;
  }
}

/**
 * The only navigation target the consent page follows: `redirect_to` exactly as Backend returned
 * it, when it is an absolute https URL without embedded credentials. Nothing is read from the
 * page's own query string and nothing is assembled here, so the page cannot become an open
 * redirect. Loopback http is accepted only outside production, for local MCP clients in tests.
 */
export function safeRedirect(v: unknown, allowLoopbackHttp = process.env.NODE_ENV !== "production"): string | null {
  if (typeof v !== "string" || v.trim() !== v || v === "" || v.length > 4096) return null;
  let url: URL;
  try {
    url = new URL(v);
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  if (url.protocol === "https:") return url.href;
  const loopback = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
  return allowLoopbackHttp && url.protocol === "http:" && loopback ? url.href : null;
}

export function parseDecision(v: unknown): string | null {
  return isRecord(v) ? safeRedirect(v.redirect_to) : null;
}

function parseGrantor(v: unknown): AgentGrantor | null {
  if (!isRecord(v)) return null;
  const userId = text(v.user_id);
  if (!userId) return null;
  return { user_id: userId, display_name: text(v.display_name), handle: text(v.handle) };
}

export function parseAgentConnection(v: unknown): AgentConnection | null {
  if (!isRecord(v)) return null;
  const id = typeof v.id === "number" ? String(v.id) : text(v.id);
  const client = isRecord(v.client) ? { name: text(v.client.name), uri: httpsUrl(v.client.uri) } : null;
  const grantor = parseGrantor(v.granted_by);
  const grantedAt = timestamp(v.granted_at);
  if (!id || !client?.name || !grantor || !grantedAt) return null;
  return {
    id,
    client: { name: client.name, uri: client.uri },
    granted_by: grantor,
    granted_at: grantedAt,
    last_used_at: timestamp(v.last_used_at),
    scopes: scopes(v.scopes),
  };
}

export function parseAgentConnectionPage(v: unknown): AgentConnectionPage {
  if (!isRecord(v)) return { items: [], next_cursor: null };
  const next = typeof v.next_cursor === "string" && v.next_cursor !== "" ? v.next_cursor : null;
  return { items: parseList(v.items, parseAgentConnection), next_cursor: next };
}

/** Appends a page: rows already shown are kept once; a cursor that repeats ends the list. */
export function mergeAgentPage(current: AgentConnectionPage, cursor: string, page: AgentConnectionPage): AgentConnectionPage {
  const seen = new Set(current.items.map((c) => c.id));
  return {
    items: [...current.items, ...page.items.filter((c) => !seen.has(c.id))],
    next_cursor: page.next_cursor === cursor ? null : page.next_cursor,
  };
}

/** True when the API does not know the route at all (Backend has not shipped it yet). */
export function isEndpointMissing(e: unknown): boolean {
  if (!(e instanceof ApiError)) return false;
  if (e.status === 404) return e.code === "not_found" || e.code === "mock_not_implemented";
  return e.status === 405 || e.status === 501;
}

export type OAuthProblem = "unavailable" | "not_found" | "expired" | "not_admin" | "locked" | "signed_out" | "error";

/** Which consent-page state an API failure maps to. */
export function oauthProblem(e: unknown): OAuthProblem {
  if (isEndpointMissing(e)) return "unavailable";
  if (!(e instanceof ApiError)) return "error";
  if (e.code === "account_locked") return "locked";
  if (e.code === "not_admin" || e.status === 403) return "not_admin";
  if (e.code === "request_expired" || e.status === 410) return "expired";
  if (e.code === "request_not_found" || e.status === 404) return "not_found";
  if (e.status === 401) return "signed_out";
  return "error";
}

/** The `request` query value when it looks like an opaque id (no slashes or spaces), else null. */
export function readRequestId(params: URLSearchParams): string | null {
  const values = params.getAll("request");
  if (values.length !== 1) return null;
  const v = values[0];
  return /^[A-Za-z0-9._~-]{1,200}$/.test(v) ? v : null;
}

export function agentConnectionsPath(cursor: string | null, limit = AGENT_PAGE_SIZE): string {
  const q = new URLSearchParams();
  if (cursor) q.set("cursor", cursor);
  q.set("limit", String(limit));
  return `/admin/agent-connections?${q}`;
}

export function oauthApi(fetcher: ApiFetch) {
  return {
    get: async (id: string): Promise<OAuthRequest> => {
      const parsed = parseOAuthRequest(await fetcher<unknown>(`/oauth/requests/${encodeURIComponent(id)}`));
      if (!parsed) throw new ApiError(0, "invalid_response", "Phản hồi từ máy chủ không hợp lệ.");
      return parsed;
    },
    decide: async (id: string, decision: "allow" | "deny"): Promise<string> => {
      const body = await fetcher<unknown>(`/oauth/requests/${encodeURIComponent(id)}/decision`, {
        method: "POST",
        body: JSON.stringify({ decision }),
      });
      const target = parseDecision(body);
      if (!target) throw new ApiError(0, "invalid_redirect", "Máy chủ trả địa chỉ chuyển về không hợp lệ. Không chuyển trang.");
      return target;
    },
  };
}

export function agentConnectionsApi(fetcher: ApiFetch) {
  return {
    list: async (cursor: string | null) => parseAgentConnectionPage(await fetcher<unknown>(agentConnectionsPath(cursor))),
    revoke: (id: string) => fetcher<void>(`/admin/agent-connections/${encodeURIComponent(id)}`, { method: "DELETE" }),
  };
}

/** Name shown for whoever granted a connection. */
export function grantorName(g: AgentGrantor): string {
  return g.display_name ?? (g.handle ? `@${g.handle}` : `Người dùng ${g.user_id.length > 10 ? `${g.user_id.slice(0, 8)}…` : g.user_id}`);
}

/** Scope chips: the one scope the design has a label for, else the raw scope. */
export function scopeLabel(scope: string): string {
  return scope === ACADEMY_WRITE_SCOPE ? "Khoá học" : scope;
}

/** "5 phút trước", "2 ngày trước", "Chưa dùng". */
export function lastUsedLabel(at: string | null, now: number = Date.now()): string {
  if (!at) return "Chưa dùng";
  const diff = Math.max(0, now - Date.parse(at));
  const min = Math.floor(diff / 60_000);
  if (min < 1) return "Vừa xong";
  if (min < 60) return `${min} phút trước`;
  const hours = Math.floor(min / 60);
  if (hours < 24) return `${hours} giờ trước`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} ngày trước`;
  return formatDay(at);
}

/** dd/mm/yyyy in Vietnam time. */
export function formatDay(at: string): string {
  return new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(at));
}
