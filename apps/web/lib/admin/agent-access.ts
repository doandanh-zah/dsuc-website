// Agent access over remote MCP: the consent page (admin host /oauth/consent) and the Admin
// "Kết nối agent" screen. Contract: Backend PR #169 (`contracts/openapi.yaml`, tag Agents;
// docs/BE-MCP-AGENTS.md), issue #166.
//
//   GET    /oauth/requests/{id}          -> AgentConsentRequest
//          { client: { id, name }, redirect_origin, redirect_origin_known, scope, resource, expires_at }
//          403 forbidden (not an admin) · 403 account_locked · 404 not_found (unknown, expired or decided)
//   POST   /oauth/requests/{id}/approve  -> { redirect_to }   (no body)
//   POST   /oauth/requests/{id}/deny     -> { redirect_to }   (no body)
//   GET    /admin/agent-connections      -> { items: AgentConnection[] }   (up to 200, newest first)
//   DELETE /admin/agent-connections/{id} -> 204 · 404 · 409 already_revoked
//
// Until #169 is deployed the real API answers these paths with its generic 404 `not_found`. The
// consent page cannot tell that from "request expired" (same status and code), so on a 404 it asks
// the public OAuth metadata once: present = expired request, missing = "Chưa sẵn sàng". Nothing is
// retried automatically.

import type { ApiFetch } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import { isRecord, parseList, text, timestamp } from "./parse";

/** Shown on the Admin screen (Backend: API_PUBLIC_URL + /mcp). */
export const MCP_SERVER_URL = "https://api.dsuc.website/mcp";
export const ACADEMY_WRITE_SCOPE = "academy:write";
export const ADMIN_WRITE_SCOPE = "admin:write";
/** Public OAuth metadata: exists only once the MCP server is deployed. */
export const OAUTH_METADATA_PATH = "/.well-known/oauth-authorization-server";

export function scopeTokens(scope: string): string[] {
  return scope.split(/\s+/).filter(Boolean);
}

export function isAdminWriteScope(scope: string): boolean {
  return scopeTokens(scope).includes(ADMIN_WRITE_SCOPE);
}

export type ConsentRequest = {
  client: { id: string; name: string };
  /** Where the browser returns after a decision: the only trustworthy part of the request. */
  redirect_origin: string;
  /** True only for loopback callbacks or origins on the server allow-list. */
  redirect_origin_known: boolean;
  scope: string;
  resource: string | null;
  expires_at: string | null;
};

export type AgentGrantor = { id: string; display_name: string | null; handle: string | null };

export type AgentConnection = {
  id: string;
  client: { id: string; name: string };
  granted_by: AgentGrantor;
  scope: string;
  created_at: string;
  last_used_at: string | null;
};

export type AgentConnectionPage = { items: AgentConnection[]; next_cursor: string | null };

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** An origin the browser may be sent back to: https, or http to a loopback host (local MCP clients). */
export function returnOrigin(v: unknown): string | null {
  const s = text(v);
  if (!s) return null;
  try {
    const url = new URL(s);
    if (url.username || url.password) return null;
    if (url.protocol === "https:" || (url.protocol === "http:" && LOOPBACK.has(url.hostname))) return url.origin;
    return null;
  } catch {
    return null;
  }
}

export function parseConsentRequest(v: unknown): ConsentRequest | null {
  if (!isRecord(v) || !isRecord(v.client)) return null;
  const clientId = text(v.client.id);
  const name = text(v.client.name);
  const origin = returnOrigin(v.redirect_origin);
  const scope = text(v.scope);
  if (!clientId || !name || !origin || !scope || typeof v.redirect_origin_known !== "boolean") return null;
  return {
    client: { id: clientId, name },
    redirect_origin: origin,
    redirect_origin_known: v.redirect_origin_known,
    scope,
    resource: text(v.resource),
    expires_at: timestamp(v.expires_at),
  };
}

/** "agent.example" / "localhost:6274" for display. */
export function originHost(origin: string): string {
  try {
    return new URL(origin).host;
  } catch {
    return origin;
  }
}

/**
 * The only navigation target the consent page follows: `redirect_to` exactly as Backend returned
 * it, when it is an absolute URL on the same origin the request named (`redirect_origin`) and that
 * origin is https or loopback http. Nothing is read from the page's query string and nothing is
 * assembled here, so the page cannot become an open redirect.
 */
export function safeRedirect(v: unknown, expectedOrigin: string): string | null {
  if (typeof v !== "string" || v.trim() !== v || v === "" || v.length > 4096) return null;
  let url: URL;
  try {
    url = new URL(v);
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  const origin = returnOrigin(url.href);
  return origin !== null && origin === returnOrigin(expectedOrigin) ? url.href : null;
}

function parseGrantor(v: unknown): AgentGrantor | null {
  if (!isRecord(v)) return null;
  const id = text(v.id);
  return id ? { id, display_name: text(v.display_name), handle: text(v.handle) } : null;
}

export function parseAgentConnection(v: unknown): AgentConnection | null {
  if (!isRecord(v) || !isRecord(v.client)) return null;
  const id = typeof v.id === "number" ? String(v.id) : text(v.id);
  const clientId = text(v.client.id);
  const name = text(v.client.name);
  const grantor = parseGrantor(v.granted_by);
  const createdAt = timestamp(v.created_at);
  if (!id || !clientId || !name || !grantor || !createdAt) return null;
  return {
    id,
    client: { id: clientId, name },
    granted_by: grantor,
    scope: text(v.scope) ?? ACADEMY_WRITE_SCOPE,
    created_at: createdAt,
    last_used_at: timestamp(v.last_used_at),
  };
}

/** The list has no cursor today (up to 200 rows); one is read if Backend adds it later. */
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

/** True when the API does not know the route (the Admin list never 404s once deployed). */
export function isEndpointMissing(e: unknown): boolean {
  if (!(e instanceof ApiError)) return false;
  if (e.status === 404) return e.code === "not_found" || e.code === "mock_not_implemented";
  return e.status === 405 || e.status === 501;
}

export type OAuthProblem = "unavailable" | "expired" | "not_admin" | "locked" | "signed_out" | "error";

/** Which consent-page state an API failure maps to. A 404 here means the request is closed. */
export function oauthProblem(e: unknown): OAuthProblem {
  if (!(e instanceof ApiError)) return "error";
  if (e.code === "account_locked") return "locked";
  if (e.status === 403) return "not_admin";
  if (e.status === 404 || e.status === 410) return "expired";
  if (e.status === 405 || e.status === 501) return "unavailable";
  if (e.status === 401) return "signed_out";
  return "error";
}

/** The `request` query value when it has the contract's shape (43 base64url characters), else null. */
export function readRequestId(params: URLSearchParams): string | null {
  const values = params.getAll("request");
  return values.length === 1 && /^[A-Za-z0-9_-]{43}$/.test(values[0]) ? values[0] : null;
}

export function agentConnectionsPath(cursor: string | null): string {
  return cursor ? `/admin/agent-connections?${new URLSearchParams({ cursor })}` : "/admin/agent-connections";
}

export function oauthApi(fetcher: ApiFetch) {
  const path = (id: string) => `/oauth/requests/${encodeURIComponent(id)}`;
  return {
    get: async (id: string): Promise<ConsentRequest> => {
      let raw: unknown;
      try {
        raw = await fetcher<unknown>(path(id));
      } catch (e) {
        // 404 is both "request closed" and "route not deployed yet": the metadata tells them apart.
        if (e instanceof ApiError && e.status === 404) {
          // Only a 404/405 on the metadata means "not deployed"; any other answer means it is.
          const missing = await fetcher<unknown>(OAUTH_METADATA_PATH).then(() => false, (m: unknown) => m instanceof ApiError && (m.status === 404 || m.status === 405));
          throw missing ? new ApiError(404, "endpoint_missing", e.message) : e;
        }
        throw e;
      }
      const parsed = parseConsentRequest(raw);
      if (!parsed) throw new ApiError(0, "invalid_response", "Phản hồi từ máy chủ không hợp lệ.");
      return parsed;
    },
    decide: async (id: string, decision: "approve" | "deny", expectedOrigin: string): Promise<string> => {
      const body = await fetcher<unknown>(`${path(id)}/${decision}`, { method: "POST" });
      const target = isRecord(body) ? safeRedirect(body.redirect_to, expectedOrigin) : null;
      if (!target) throw new ApiError(0, "invalid_redirect", "Máy chủ trả địa chỉ chuyển về không hợp lệ. Không chuyển trang.");
      return target;
    },
  };
}

/** `oauthApi().get` rejection for an API that does not have the consent endpoints yet. */
export function isConsentUnavailable(e: unknown): boolean {
  return e instanceof ApiError && (e.code === "endpoint_missing" || e.code === "mock_not_implemented");
}

export function agentConnectionsApi(fetcher: ApiFetch) {
  return {
    list: async (cursor: string | null) => parseAgentConnectionPage(await fetcher<unknown>(agentConnectionsPath(cursor))),
    revoke: (id: string) => fetcher<void>(`/admin/agent-connections/${encodeURIComponent(id)}`, { method: "DELETE" }),
  };
}

/** A revoke that failed only because the connection is already gone (404 / 409 already_revoked). */
export function isAlreadyRevoked(e: unknown): boolean {
  return e instanceof ApiError && (e.status === 404 || e.status === 409);
}

/** Name shown for whoever granted a connection. */
export function grantorName(g: AgentGrantor): string {
  return g.display_name ?? (g.handle ? `@${g.handle}` : `Người dùng ${g.id.length > 10 ? `${g.id.slice(0, 8)}…` : g.id}`);
}

/** Scope chip label for known MCP scopes, falling back to the raw scope. */
export function scopeLabel(scope: string): string {
  if (scope === ACADEMY_WRITE_SCOPE) return "Khoá học";
  if (scope === ADMIN_WRITE_SCOPE) return "Toàn quyền Admin";
  return scope;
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
