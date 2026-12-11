import type { IncomingHttpHeaders } from "node:http";
import type { Account } from "./accounts.ts";
import { isAdmin } from "./accounts.ts";

export function bearerToken(headers: IncomingHttpHeaders): string | null {
  const raw = headers.authorization;
  if (!raw || !/^Bearer [A-Za-z0-9_\-.~+/=]+$/.test(raw) || raw.length > 8192) return null;
  return raw.slice(7);
}

export function requiredAdmin(account: Account): boolean {
  return isAdmin(account);
}

/** Decode once for authorization only; handlers retain the raw path and opaque parameters. */
export function isAdminPath(path: string): boolean {
  return /^\/admin(?:\/|$)/.test(decodeURIComponent(path));
}

const publicPaths = new Set([
  "/health", "/public/stats", "/public/partners", "/departments"
]);

export function isPublicGet(path: string, method: string | undefined): boolean {
  if (method !== "GET") return false;
  if (publicPaths.has(path)) return true;
  if (/^\/certificates\/[^/]+$/.test(path)) return true;
  return /^\/meet\/rooms\/[^/]+\/calendar\.ics$/.test(path);
}

/** Ordinary answer/autosave/profile writes use the account budget, not this costly-work bucket. */
export function isExpensiveOperation(path: string, method: string | undefined): boolean {
  if (method === "POST" && (/^\/exercises\/[^/]+\/submissions$/.test(path) ||
      /^\/admin\/courses\/[^/]+\/publish$/.test(path) ||
      /^\/admin\/badges\/[^/]+\/awards$/.test(path) ||
      /^\/admin\/videos\/[^/]+\/subtitles\/[^/]+\/(?:publish|rollback)$/.test(path) ||
      /^\/admin\/videos\/[^/]+\/subtitles\/[^/]+\/imports\/[^/]+\/commit$/.test(path) ||
      path === "/social/agents/draft-caption" ||
      path === "/social/agents/suggest-schedule" ||
      path === "/social/publisher/run" ||
      path === "/admin/emails/send" ||
      path === "/admin/nft/resolve" ||
      path === "/me/nft/resolve" ||
      /^\/social\/channels\/[^/]+\/oauth\/(?:start|callback)$/.test(path))) return true;
  if (method === "PUT" && /^\/admin\/videos\/[^/]+\/subtitles\/[^/]+$/.test(path)) return true;
  return (method === "POST" && ["/admin/badges", "/admin/tables/badges"].includes(path)) ||
    (method === "PATCH" && /^\/admin\/(?:badges|tables\/badges)\/[^/]+$/.test(path));
}

export function configuredOrigins(value: string | undefined): Set<string> {
  const result = new Set<string>();
  for (const raw of (value ?? "").split(",")) {
    const origin = raw.trim();
    if (!origin) continue;
    const url = new URL(origin);
    if (!["https:", "http:"].includes(url.protocol) ||
        url.origin !== origin || url.username || url.password || origin.includes("*")) {
      throw new Error("CORS_ORIGINS requires exact HTTP(S) origins");
    }
    result.add(origin);
  }
  return result;
}
