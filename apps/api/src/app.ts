import type { IncomingMessage, RequestListener, ServerResponse } from "node:http";
import { isAdmin, toMe, type AccountStore } from "./accounts.ts";
import { IdentityServiceError, InvalidSessionError, type IdentityVerifier } from "./identity.ts";
import { bearerToken, isPublicGet } from "./security.ts";
import { handlePublicRoute, handleAuthenticatedRoute } from "./routes/index.ts";
import type { RouteContext } from "./routes/types.ts";

export interface HealthDatabase { query(sql: string): Promise<unknown> }
export interface AuthServices {
  identity: IdentityVerifier;
  accounts: AccountStore;
  corsOrigins: ReadonlySet<string>;
}

function json(res: ServerResponse, status: number, value: unknown) {
  if (res.destroyed || res.writableEnded) return;
  const bytes = Buffer.from(JSON.stringify(value));
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": String(bytes.length),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  res.end(bytes);
}
function error(res: ServerResponse, status: number, code: string, message: string) {
  json(res, status, { error: { code, message } });
}
function sendNoContent(res: ServerResponse, status: number) {
  res.writeHead(status, {
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  res.end();
}

function authorizeOrigin(req: IncomingMessage, res: ServerResponse, services: AuthServices | undefined) {
  const origin = req.headers.origin;
  if (!origin) return true;
  res.setHeader("Vary", "Origin");
  if (!services?.corsOrigins.has(origin)) {
    error(res, 403, "origin_not_allowed", "Origin not allowed");
    return false;
  }
  res.setHeader("Access-Control-Allow-Origin", origin);
  return true;
}

/** B2 installs one default-deny authentication boundary for future B3–B6 handlers. */
export function createApp(db: HealthDatabase, services?: AuthServices): RequestListener {
  return (req, res) => {
    let url: URL;
    let path: string;
    try {
      url = new URL(req.url ?? "/", "http://localhost");
      path = url.pathname;
    } catch {
      error(res, 400, "invalid_request", "Invalid request");
      return;
    }
    if (!authorizeOrigin(req, res, services)) return;

    if (req.method === "OPTIONS") {
      if (!req.headers.origin || !services?.corsOrigins.has(req.headers.origin)) {
        error(res, 403, "origin_not_allowed", "Origin not allowed");
        return;
      }
      res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, DELETE, OPTIONS");
      res.setHeader("Access-Control-Max-Age", "600");
      sendNoContent(res, 204);
      return;
    }

    if (path === "/health") {
      if (req.method !== "GET") {
        res.setHeader("Allow", "GET");
        error(res, 405, "method_not_allowed", "Method not allowed");
        return;
      }
      void db.query("SELECT 1").then(() => {
        json(res, 200, { status: "ok", service: "dsuc-api" });
      }).catch(() => {
        error(res, 503, "service_unavailable", "Service unavailable");
      });
      return;
    }

    // The router owns response serialization; modules cannot change auth policy.
    const routeContext: RouteContext = {
      req, res, db, url, path, method: req.method ?? "GET", account: null,
      send: (status, body) => json(res, status, body),
      fail: (status, code, message, field) => {
        json(res, status, { error: { code, message, ...(field ? { field } : {}) } });
      },
      empty: (status) => sendNoContent(res, status)
    };
    if (isPublicGet(path, req.method)) {
      void handlePublicRoute(routeContext)
        .then((handled) => {
          if (!handled) error(res, 404, "not_found", "Resource not found");
        })
        .catch(() => error(res, 500, "service_unavailable", "Service unavailable"));
      return;
    }

    if (!services) {
      error(res, 503, "service_unavailable", "Service unavailable");
      return;
    }

    const token = bearerToken(req.headers);
    if (!token) {
      error(res, 401, "unauthorized", "Authentication required");
      return;
    }

    if (path === "/auth/session" && req.method === "POST") {
      // Authentication is based solely on the signed bearer, not JSON body.
      if (Number(req.headers["content-length"] ?? 0) > 16384) {
        error(res, 400, "invalid_request", "Invalid request");
        return;
      }
      req.resume();
    }

    void (async () => {
      const identity = await services.identity.verify(token);
      if (identity.frozen) {
        error(res, 403, "account_locked", "Account locked");
        return;
      }
      const bootstrap = path === "/auth/session" && req.method === "POST";
      const account = bootstrap ?
        await services.accounts.upsert(identity) :
        await services.accounts.find(identity.did);
      if (!account) {
        error(res, 403, "account_not_initialized", "Account initialization required");
        return;
      }
      if (account.status === "locked") {
        error(res, 403, "account_locked", "Account locked");
        return;
      }
      if (bootstrap) {
        json(res, 200, { user: toMe(account), isAdmin: isAdmin(account) });
        return;
      }
      if (path.startsWith("/admin/") && !isAdmin(account)) {
        error(res, 403, "forbidden", "Admin access required");
        return;
      }
      const handled = await handleAuthenticatedRoute({ ...routeContext, account });
      if (!handled) error(res, 404, "not_found", "Resource not found");
    })().catch((cause: unknown) => {
      if (cause instanceof InvalidSessionError) {
        error(res, 401, "unauthorized", "Authentication required");
      } else if (cause instanceof IdentityServiceError) {
        error(res, 500, "identity_unavailable", "Authentication service unavailable");
      } else {
        // A failed protected request is 500 under the published API contract.
        // Keep 503 exclusively for readiness failure in GET /health.
        // Never return database errors, tokens, PII or stack traces.
        error(res, 500, "service_unavailable", "Service unavailable");
      }
    });
  };
}
