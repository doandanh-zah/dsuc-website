import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { isAdmin, toMe, type AccountStore } from "./accounts.ts";
import { IdentityServiceError, InvalidSessionError, type IdentityVerifier } from "./identity.ts";
import { bearerToken, isAdminPath, isExpensiveOperation, isPublicGet } from "./security.ts";
import { routeRegistry } from "./routes/index.ts";
import type { RouteContext, RouteDatabase, RouteRegistry } from "./routes/types.ts";
import { boundedRequest, HeaderBytesExceededError, ingressLimits, InvalidIngressError, operationDeadline, requestUrl, type IngressOptions } from "./ingress.ts";
import { createRateLimiter, type RateGroup, type RateLimitOptions } from "./rate-limit.ts";
import type { SharedRateGate } from "./shared-rate-limit.ts";
import { defaultAgentAccess, oauthRouteBudgets, type AgentAccess } from "./features/agent-access/index.ts";
import { oauthPublicRoute } from "./features/agent-access/oauth.ts";
import { runScheduledSocialPublish } from "./features/social/publisher.ts";
import { runMeetTick } from "./features/meet/service.ts";
import { handleResendWebhookEvent, runEmailOutboxTick } from "./features/admin-emails/service.ts";
import { emailConfig, verifyResendWebhookSignature } from "./features/admin-emails/resend.ts";

export interface HealthDatabase { query(sql: string): Promise<unknown> }
export interface AuthServices {
  identity: IdentityVerifier;
  accounts: AccountStore;
  corsOrigins: ReadonlySet<string>;
}

export interface AppRoutingOptions {
  database?: RouteDatabase;
  routes?: RouteRegistry;
  /** OAuth server and remote MCP endpoint; defaults to the environment-configured instance. */
  agents?: AgentAccess;
  hardening?: { ingress?: IngressOptions; rateLimit?: RateLimitOptions; sharedRateLimit?: SharedRateGate };
}
/** Native servers may ignore the return value; function entries must await it. */
export type AwaitableRequestListener = (req: IncomingMessage, res: ServerResponse) => Promise<void>;

const unavailableDatabase: RouteDatabase = {
  async query() { throw new Error("Module database is not configured"); },
  async connect() { throw new Error("Module database is not configured"); }
};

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
  if (res.destroyed || res.writableEnded) return;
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
    res.setHeader("Connection", "close");
    error(res, 403, "origin_not_allowed", "Origin not allowed");
    return false;
  }
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Expose-Headers", "ETag");
  return true;
}

/** B2 installs one default-deny authentication boundary for future B3–B6 handlers. */
export function createApp(db: HealthDatabase, services?: AuthServices, routing: AppRoutingOptions = {}): AwaitableRequestListener {
  const routes = routing.routes ?? routeRegistry;
  const limits = ingressLimits(routing.hardening?.ingress);
  const limiter = createRateLimiter(routing.hardening?.rateLimit);
  const agentAccess = () => routing.agents ?? defaultAgentAccess();
  // Conservative per-route budgets for the anonymous OAuth endpoints (socket peer only).
  const oauthLimiters = new Map(Object.entries(oauthRouteBudgets).map(([route, max]) =>
    [route, createRateLimiter({ ...routing.hardening?.rateLimit, limits: { auth: max } })] as const));
  let inFlight = 0, healthInFlight = 0;
  return async (incoming, res) => {
    let url: URL;
    let path: string;
    let adminPath: boolean;
    try {
      url = requestUrl(incoming);
      path = url.pathname;
      // Reject malformed escapes and classify encoded admin roots before dispatch.
      adminPath = isAdminPath(path);
    } catch (cause) {
      res.setHeader("Connection", "close");
      error(res, cause instanceof HeaderBytesExceededError ? 431 : 400, "invalid_request", "Invalid request");
      return;
    }
    if (!authorizeOrigin(incoming, res, services)) return;
    if (path === "/health" && (Number(incoming.headers["content-length"] ?? 0) > 0 || incoming.headers["transfer-encoding"] !== undefined)) {
      res.setHeader("Connection", "close");
      error(res, 400, "invalid_request", "Invalid request");
      return;
    }
    const health = path === "/health";
    if (health ? healthInFlight >= limits.maxHealthInFlight : inFlight >= limits.maxInFlight) {
      res.setHeader("Connection", "close");
      res.setHeader("Retry-After", "1");
      error(res, health ? 503 : 429, health ? "service_unavailable" : "rate_limited", health ? "Service unavailable" : "Too many requests");
      return;
    }
    if (health) healthInFlight++; else inFlight++;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      if (health) healthInFlight--; else inFlight--;
    };
    res.once("finish", release); res.once("close", release);
    const active = operationDeadline(res, path, limits, () => {
      if (res.headersSent) { res.destroy(); return; }
      res.setHeader("Connection", "close");
      error(res, path === "/health" ? 503 : 500, "service_unavailable", "Service unavailable");
    });
    const limited = (group: RateGroup, subject: string) => {
      const retry = limiter.take(group, subject);
      if (retry === null) return false;
      res.setHeader("Retry-After", String(retry));
      res.setHeader("Connection", "close");
      error(res, 429, "rate_limited", "Too many requests");
      return true;
    };
    const sharedLimited = async (group: RateGroup, subject: string) => {
      if (!active()) return true;
      const gate = routing.hardening?.sharedRateLimit;
      if (!gate) return false;
      const retry = await gate.take(group, subject);
      if (!active()) return true;
      if (retry === null) return false;
      if (!Number.isSafeInteger(retry) || retry < 1 || retry > 60) throw new Error("Invalid shared rate budget result");
      res.setHeader("Retry-After", String(retry));
      res.setHeader("Connection", "close");
      error(res, 429, "rate_limited", "Too many requests");
      return true;
    };
    // Deliberately ignore Forwarded/XFF/CF headers. This is a coarse socket-peer
    // budget shared behind proxy/NAT; verified account limits below are separate.
    const publicRequest = isPublicGet(path, incoming.method);
    const bootstrap = path === "/auth/session" && incoming.method === "POST";
    const oauthRoute = oauthPublicRoute(path, incoming.method ?? "GET");
    const transportGroup = incoming.method === "OPTIONS" || publicRequest || oauthRoute ? "public" : bootstrap ? "auth" : "protected";
    const peer = incoming.socket.remoteAddress ?? "unknown";
    if (path !== "/health" && limited(transportGroup, peer)) return;
    if (oauthRoute) {
      const retry = oauthLimiters.get(oauthRoute)!.take("auth", peer);
      if (retry !== null) {
        res.setHeader("Retry-After", String(retry));
        res.setHeader("Connection", "close");
        error(res, 429, "rate_limited", "Too many requests");
        return;
      }
    }

    return (async () => {
      const subtitlePut = incoming.method === "PUT" && /^\/admin\/videos\/[^/]+\/subtitles\/[^/]+$/.test(path);
      const req = await boundedRequest(incoming, {
        ...limits,
        bodyBytes: bootstrap
          ? Math.min(16384, limits.bodyBytes)
          : subtitlePut
            ? Math.max(2 * 1024 * 1024, limits.bodyBytes)
            : limits.bodyBytes
      });
      if (!active()) return;
      // Header/path/origin and bounded body guards precede shared DB writes.
      // Readiness never spends a shared rate budget, even when its DB is down.
      // Only public traffic spends its fleet aggregate before identity exists;
      // auth/protected aggregates are spent after authentication below, so
      // unauthenticated clients cannot exhaust them.
      if (transportGroup === "public" && path !== "/health" && await sharedLimited("public", "ingress")) return;
      // Ingress is complete. The explicit operation deadline now owns this
      // response; a generic 10s idle timer must not cut off the 17s grader.
      // Native keep-alive handling reinstates its shorter idle timeout later.
      incoming.socket.setTimeout?.(0);
      if (req.method === "OPTIONS") {
        if (!req.headers.origin || !services?.corsOrigins.has(req.headers.origin)) {
          error(res, 403, "origin_not_allowed", "Origin not allowed");
          return;
        }
        res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type, If-None-Match");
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
        try {
          await db.query("SELECT 1");
          if (active()) json(res, 200, { status: "ok", service: "dsuc-api" });
        } catch { if (active()) error(res, 503, "service_unavailable", "Service unavailable"); }
        return;
      }

      const routeContext: RouteContext = {
        req, res, url, path, method: req.method ?? "GET", account: null,
        db: routing.database ?? unavailableDatabase,
        send: (status, body) => json(res, status, body),
        fail: (status, code, message, field) => {
          json(res, status, { error: { code, message, ...(field !== undefined ? { field } : {}) } });
        },
        empty: (status) => sendNoContent(res, status)
      };
      if (oauthRoute) {
        if (!(await agentAccess().handlePublic(routeContext)) && active()) error(res, 404, "not_found", "Resource not found");
        return;
      }
      if (path === "/mcp") {
        const agents = agentAccess();
        const challenge = (invalid: boolean) => res.setHeader("WWW-Authenticate", agents.challenge(invalid));
        const bearer = bearerToken(req.headers);
        if (!bearer) { challenge(false); error(res, 401, "unauthorized", "Authentication required"); return; }
        const principal = await agents.authenticate(routeContext, bearer);
        if (!active()) return;
        if (!principal) { challenge(true); error(res, 401, "invalid_token", "Invalid or expired access token"); return; }
        // The granting admin's own budgets apply to everything an agent does.
        const id = principal.account.id;
        if (limited("account", id) || await sharedLimited("account", id) || await sharedLimited("protected", "ingress")) return;
        await agents.handleMcp({ ...routeContext, account: principal.account }, principal, {
          spendExpensive: async () => limited("expensive", id) || await sharedLimited("expensive", id),
        });
        return;
      }
      if (path === "/internal/social/publish") {
        if (req.method !== "POST") {
          res.setHeader("Allow", "POST");
          error(res, 405, "method_not_allowed", "Method not allowed");
          return;
        }
        const expected = (process.env.SOCIAL_CRON_SECRET || process.env.CRON_SECRET || "").trim();
        const provided = bearerToken(req.headers);
        const expectedBuf = Buffer.from(expected, "utf8");
        const providedBuf = provided ? Buffer.from(provided, "utf8") : Buffer.alloc(0);
        if (!expected || providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
          error(res, 401, "unauthorized", "Invalid or missing cron secret");
          return;
        }
        try {
          const report = await runScheduledSocialPublish(routeContext.db, {
            actor: null,
            forceOutsideWindow: false,
          });
          if (active()) json(res, 200, report);
        } catch {
          if (active()) error(res, 500, "service_unavailable", "Service unavailable");
        }
        return;
      }
      if (path === "/internal/meet/tick") {
        if (req.method !== "POST") {
          res.setHeader("Allow", "POST");
          error(res, 405, "method_not_allowed", "Method not allowed");
          return;
        }
        const expected = (process.env.MEET_CRON_SECRET || process.env.CRON_SECRET || "").trim();
        const provided = bearerToken(req.headers);
        const expectedBuf = Buffer.from(expected, "utf8");
        const providedBuf = provided ? Buffer.from(provided, "utf8") : Buffer.alloc(0);
        if (!expected || providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
          error(res, 401, "unauthorized", "Invalid or missing cron secret");
          return;
        }
        try {
          const report = await runMeetTick(routeContext.db);
          if (active()) json(res, 200, report);
        } catch {
          if (active()) error(res, 500, "service_unavailable", "Service unavailable");
        }
        return;
      }
      if (path === "/internal/email/tick") {
        if (req.method !== "POST") {
          res.setHeader("Allow", "POST");
          error(res, 405, "method_not_allowed", "Method not allowed");
          return;
        }
        const expected = (process.env.EMAIL_CRON_SECRET || process.env.CRON_SECRET || "").trim();
        const provided = bearerToken(req.headers);
        const expectedBuf = Buffer.from(expected, "utf8");
        const providedBuf = provided ? Buffer.from(provided, "utf8") : Buffer.alloc(0);
        if (!expected || providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
          error(res, 401, "unauthorized", "Invalid or missing cron secret");
          return;
        }
        try {
          const report = await runEmailOutboxTick(routeContext.db);
          if (active()) json(res, 200, report);
        } catch {
          if (active()) error(res, 500, "service_unavailable", "Service unavailable");
        }
        return;
      }
      if (path === "/webhooks/resend") {
        if (req.method !== "POST") {
          res.setHeader("Allow", "POST");
          error(res, 405, "method_not_allowed", "Method not allowed");
          return;
        }
        const cfg = emailConfig();
        if (!cfg.webhookConfigured) {
          error(res, 503, "webhook_not_configured", "Resend webhook secret is not configured");
          return;
        }
        const chunks: Buffer[] = [];
        for await (const chunk of routeContext.req) {
          chunks.push(typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk);
        }
        const rawBody = Buffer.concat(chunks).toString("utf8");
        if (!verifyResendWebhookSignature(rawBody, req.headers, cfg.webhookSecret)) {
          error(res, 401, "invalid_signature", "Invalid Resend webhook signature");
          return;
        }
        let payload: unknown;
        try {
          payload = JSON.parse(rawBody);
        } catch {
          error(res, 400, "invalid_json", "Invalid JSON payload");
          return;
        }
        try {
          const result = await handleResendWebhookEvent(routeContext.db, payload);
          if (active()) json(res, 200, result);
        } catch {
          if (active()) error(res, 500, "service_unavailable", "Service unavailable");
        }
        return;
      }

      if (publicRequest) {
        try {
          const handled = await routes.public(routeContext);
          if (active() && !handled) error(res, 404, "not_found", "Resource not found");
        } catch { if (active()) error(res, 500, "service_unavailable", "Service unavailable"); }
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

      const identity = await services.identity.verify(token);
      if (!active()) return;
      if (identity.frozen) {
        error(res, 403, "account_locked", "Account locked");
        return;
      }
      if (bootstrap && await sharedLimited("auth", "ingress")) return;
      const account = bootstrap ?
        await services.accounts.upsert(identity) :
        await services.accounts.find(identity.did);
      if (!active()) return;
      if (!account) {
        error(res, 403, "account_not_initialized", "Account initialization required");
        return;
      }
      if (account.status === "locked") {
        error(res, 403, "account_locked", "Account locked");
        return;
      }
      if (limited("account", account.id)) return;
      if (await sharedLimited("account", account.id)) return;
      if (bootstrap) {
        json(res, 200, { user: toMe(account), isAdmin: isAdmin(account) });
        return;
      }
      if (services.accounts.touchLastSeen) {
        const lastSeenMs = account.last_seen_at ? new Date(account.last_seen_at).getTime() : NaN;
        if (!Number.isFinite(lastSeenMs) || Date.now() - lastSeenMs >= 5 * 60 * 1000) {
          await services.accounts.touchLastSeen(account.id).catch(() => undefined);
          if (!active()) return;
        }
      }
      if (adminPath && !isAdmin(account)) {
        error(res, 403, "forbidden", "Admin access required");
        return;
      }
      if (await sharedLimited("protected", "ingress")) return;
      if (isExpensiveOperation(path, req.method) &&
          (limited("expensive", account.id) || await sharedLimited("expensive", account.id))) return;
      if (!active()) return;
      const handled = await routes.authenticated({ ...routeContext, account });
      if (active() && !handled) error(res, 404, "not_found", "Resource not found");
    })().catch((cause: unknown) => {
      if (!active()) return;
      if (cause instanceof InvalidIngressError) {
        res.setHeader("Connection", "close");
        error(res, 400, "invalid_request", "Invalid request");
      } else if (cause instanceof InvalidSessionError) {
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
