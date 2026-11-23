import type { ServerResponse } from "node:http";
import { isAdmin } from "../../accounts.ts";
import type { RouteContext, RouteHandler } from "../../routes/types.ts";
import { withAdminTransaction, writeAudit } from "../admin-users/audit.ts";
import { AdminInputError, uuidPattern, validUnicode } from "../admin-users/common.ts";
import { AGENT_SCOPE, type AgentAccessConfig, isKnownRedirectOrigin } from "./config.ts";
import { BodyError, readFormBody, readJsonBody, sendJson } from "./http.ts";
import {
  approveRequest, createRequest, denyRequest, exchangeCode, findOpenRequest, getClient, listConnections,
  refreshTokens, registerClient, revokeByToken, revokeGrant,
} from "./store.ts";

const oauthError = (res: ServerResponse, status: number, error: string, description: string) =>
  sendJson(res, status, { error, error_description: description });

/** Per-route label for the conservative in-instance budgets, or null if not an OAuth public route. */
export function oauthPublicRoute(path: string, method: string): string | null {
  if (method === "GET" && path === "/.well-known/oauth-protected-resource") return "metadata";
  if (method === "GET" && path === "/.well-known/oauth-protected-resource/mcp") return "metadata";
  if (method === "GET" && path === "/.well-known/oauth-authorization-server") return "metadata";
  if (method === "POST" && path === "/oauth/register") return "register";
  if (method === "GET" && path === "/oauth/authorize") return "authorize";
  if (method === "POST" && path === "/oauth/token") return "token";
  if (method === "POST" && path === "/oauth/revoke") return "revoke";
  return null;
}
export const oauthRouteBudgets: Record<string, number> = { metadata: 120, register: 10, authorize: 30, token: 60, revoke: 30 };

/** https, or http on a loopback host (native clients), no userinfo/fragment. */
export function validRedirectUri(value: unknown): value is string {
  if (typeof value !== "string" || !value || value.length > 2000 || !validUnicode(value) || /[\u0000- \u007f\\]/.test(value)) return false;
  try {
    const url = new URL(value);
    if (url.username || url.password || url.hash || value.includes("#") || !url.hostname) return false;
    if (url.protocol === "https:") return true;
    return url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  } catch { return false; }
}

function metadata(config: AgentAccessConfig, path: string) {
  if (path === "/.well-known/oauth-authorization-server")
    return {
      issuer: config.issuer,
      authorization_endpoint: `${config.issuer}/oauth/authorize`,
      token_endpoint: `${config.issuer}/oauth/token`,
      registration_endpoint: `${config.issuer}/oauth/register`,
      revocation_endpoint: `${config.issuer}/oauth/revoke`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      revocation_endpoint_auth_methods_supported: ["none"],
      scopes_supported: [AGENT_SCOPE],
      authorization_response_iss_parameter_supported: true,
    };
  return {
    resource: config.resource,
    authorization_servers: [config.issuer],
    scopes_supported: [AGENT_SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "DSUC Academy authoring (MCP)",
  };
}

async function register(ctx: RouteContext, config: AgentAccessConfig) {
  let body: unknown;
  try { body = await readJsonBody(ctx.req, 8192); } catch {
    return oauthError(ctx.res, 400, "invalid_client_metadata", "Expected a JSON object");
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    return oauthError(ctx.res, 400, "invalid_client_metadata", "Expected a JSON object");
  const m = body as Record<string, unknown>;
  const name = typeof m.client_name === "string" ? m.client_name.trim() : "";
  if (!name || [...name].length > 100 || !validUnicode(name) || /[\u0000-\u001f\u007f]/.test(name))
    return oauthError(ctx.res, 400, "invalid_client_metadata", "client_name is required (1-100 characters, no control characters)");
  const uris = m.redirect_uris;
  if (!Array.isArray(uris) || uris.length < 1 || uris.length > 5 || !uris.every(validRedirectUri) || new Set(uris).size !== uris.length)
    return oauthError(ctx.res, 400, "invalid_redirect_uri", "redirect_uris needs 1-5 distinct https (or loopback http) URIs without fragments");
  if (m.token_endpoint_auth_method !== undefined && m.token_endpoint_auth_method !== "none")
    return oauthError(ctx.res, 400, "invalid_client_metadata", "Only public clients (token_endpoint_auth_method none) are supported");
  const subset = (value: unknown, allowed: string[]) =>
    value === undefined || (Array.isArray(value) && value.length > 0 && value.every((v) => typeof v === "string" && allowed.includes(v)));
  if (!subset(m.grant_types, ["authorization_code", "refresh_token"]) || !subset(m.response_types, ["code"]))
    return oauthError(ctx.res, 400, "invalid_client_metadata", "Unsupported grant_types or response_types");
  if (m.scope !== undefined && (typeof m.scope !== "string" || m.scope.trim() !== AGENT_SCOPE))
    return oauthError(ctx.res, 400, "invalid_client_metadata", `Only scope ${AGENT_SCOPE} is available`);
  const created = await registerClient(ctx.db, config, name, uris as string[]);
  if (!created) return oauthError(ctx.res, 503, "temporarily_unavailable", "Client registration is temporarily unavailable");
  sendJson(ctx.res, 201, {
    client_id: created.id,
    client_id_issued_at: Math.floor(created.created_at.getTime() / 1000),
    client_name: name,
    redirect_uris: uris,
    token_endpoint_auth_method: "none",
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    scope: AGENT_SCOPE,
  });
}

/** Matches the oauth_authorization_requests.state CHECK constraint. */
export const MAX_STATE_LENGTH = 4096;

async function authorize(ctx: RouteContext, config: AgentAccessConfig) {
  const q = ctx.url.searchParams;
  const one = (key: string) => (q.getAll(key).length === 1 ? q.get(key)! : null);
  // Never redirect until client and redirect_uri are proven to be a registered pair.
  const clientId = one("client_id"), redirectUri = one("redirect_uri");
  const client = clientId ? await getClient(ctx.db, clientId) : null;
  if (!client) return oauthError(ctx.res, 400, "invalid_request", "Unknown client_id");
  if (!redirectUri || !client.redirect_uris.includes(redirectUri))
    return oauthError(ctx.res, 400, "invalid_request", "redirect_uri is not registered for this client");
  const state = one("state");
  // Some MCP clients (e.g. ChatGPT connectors) send long, signed state values.
  // Oversized or invalid state is refused without redirecting, because the
  // client could not correlate a redirect that lacks its state anyway.
  if (state !== null && (state.length > MAX_STATE_LENGTH || !validUnicode(state)))
    return oauthError(ctx.res, 400, "invalid_request", `state must be valid text of at most ${MAX_STATE_LENGTH} characters`);
  const fail = (error: string, _description: string) => {
    const target = new URL(redirectUri);
    // Only the standard error code: registered URIs come from anonymous DCR, so
    // no free text (the description argument documents the cause in code only)
    // is reflected onto them.
    target.searchParams.set("error", error);
    if (state) target.searchParams.set("state", state);
    target.searchParams.set("iss", config.issuer);
    ctx.res.writeHead(302, { Location: target.toString(), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
    ctx.res.end();
  };
  for (const key of new Set(q.keys())) if (q.getAll(key).length !== 1) return fail("invalid_request", `Repeated parameter ${key}`);
  if (one("response_type") !== "code") return fail("unsupported_response_type", "response_type must be code");
  if (!state) return fail("invalid_request", "state is required");
  const challenge = one("code_challenge");
  if (!challenge || !/^[A-Za-z0-9_-]{43}$/.test(challenge) || one("code_challenge_method") !== "S256")
    return fail("invalid_request", "PKCE with code_challenge_method S256 is required");
  const scope = q.has("scope") ? one("scope") : AGENT_SCOPE;
  if (scope !== AGENT_SCOPE) return fail("invalid_scope", `Only scope ${AGENT_SCOPE} is available`);
  if (q.has("resource") && one("resource") !== config.resource) return fail("invalid_target", "resource must be the MCP endpoint");
  const id = await createRequest(ctx.db, config, {
    client_id: client.id, redirect_uri: redirectUri, state, code_challenge: challenge, scope, resource: config.resource,
  });
  if (!id) return fail("temporarily_unavailable", "Too many pending authorizations; retry shortly");
  const target = new URL(config.consentUrl);
  target.searchParams.set("request", id);
  ctx.res.writeHead(302, { Location: target.toString(), "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
  ctx.res.end();
}

async function token(ctx: RouteContext, config: AgentAccessConfig) {
  let form: Map<string, string>;
  try { form = await readFormBody(ctx.req, 8192); } catch {
    return oauthError(ctx.res, 400, "invalid_request", "Expected a form-encoded body without repeated parameters");
  }
  const clientId = form.get("client_id") ?? "";
  if (!(await getClient(ctx.db, clientId))) return oauthError(ctx.res, 400, "invalid_client", "Unknown client_id");
  if (form.has("resource") && form.get("resource") !== config.resource)
    return oauthError(ctx.res, 400, "invalid_target", "resource must be the MCP endpoint");
  const grant = form.get("grant_type");
  let result;
  if (grant === "authorization_code") {
    const code = form.get("code"), redirectUri = form.get("redirect_uri"), verifier = form.get("code_verifier");
    if (!code || !redirectUri || !verifier) return oauthError(ctx.res, 400, "invalid_request", "code, redirect_uri and code_verifier are required");
    result = await exchangeCode(ctx.db, config, { code, clientId, redirectUri, verifier });
  } else if (grant === "refresh_token") {
    const refresh = form.get("refresh_token");
    if (!refresh) return oauthError(ctx.res, 400, "invalid_request", "refresh_token is required");
    result = await refreshTokens(ctx.db, config, { refreshToken: refresh, clientId });
  } else return oauthError(ctx.res, 400, "unsupported_grant_type", "Use authorization_code or refresh_token");
  if (!result.ok) return oauthError(ctx.res, 400, "invalid_grant", "The grant is invalid, expired or revoked");
  sendJson(ctx.res, 200, result.body);
}

async function revoke(ctx: RouteContext, config: AgentAccessConfig) {
  let form: Map<string, string>;
  try { form = await readFormBody(ctx.req, 8192); } catch {
    return oauthError(ctx.res, 400, "invalid_request", "Expected a form-encoded body without repeated parameters");
  }
  const tokenValue = form.get("token"), clientId = form.get("client_id");
  if (!tokenValue || !clientId) return oauthError(ctx.res, 400, "invalid_request", "token and client_id are required");
  await revokeByToken(ctx.db, config, tokenValue, clientId);
  sendJson(ctx.res, 200, {});
}

/** Unauthenticated OAuth endpoints (metadata, registration, authorize, token, revoke). */
export async function handleOAuthPublic(ctx: RouteContext, config: AgentAccessConfig): Promise<boolean> {
  const route = oauthPublicRoute(ctx.path, ctx.method);
  if (!route) return false;
  try {
    if (route === "metadata") sendJson(ctx.res, 200, metadata(config, ctx.path));
    else if (route === "register") await register(ctx, config);
    else if (route === "authorize") await authorize(ctx, config);
    else if (route === "token") await token(ctx, config);
    else await revoke(ctx, config);
  } catch (cause) {
    if (cause instanceof BodyError) oauthError(ctx.res, 400, "invalid_request", "Invalid request body");
    else throw cause;
  }
  return true;
}

function noBody(ctx: RouteContext) {
  if (ctx.req.headers["transfer-encoding"] || Number(ctx.req.headers["content-length"] ?? 0) > 0)
    throw new AdminInputError(400, "invalid_request", "This operation does not accept a body");
}

/**
 * Privy-authenticated side of the OAuth flow: the Admin consent page hand-off
 * and the admin connection list. Registered in the authenticated route registry.
 */
export function createAgentConnectionsHandler(config: AgentAccessConfig): RouteHandler {
  return async (ctx) => {
    const consent = /^\/oauth\/requests\/([^/]+)(?:\/(approve|deny))?$/.exec(ctx.path);
    const connection = /^\/admin\/agent-connections\/([^/]+)$/.exec(ctx.path);
    const owned =
      (consent && ((!consent[2] && ctx.method === "GET") || (consent[2] && ctx.method === "POST"))) ||
      (ctx.path === "/admin/agent-connections" && ctx.method === "GET") ||
      (connection && ctx.method === "DELETE");
    if (!owned) return false;
    if (!ctx.account || ctx.account.status !== "active" || !isAdmin(ctx.account)) {
      ctx.fail(403, "forbidden", "Admin access required");
      return true;
    }
    const actor = ctx.account.id;
    try {
      if (ctx.path === "/admin/agent-connections") {
        if (ctx.url.searchParams.size) throw new AdminInputError(400, "invalid_query", "No query parameters are accepted");
        ctx.send(200, { items: await withAdminTransaction(ctx.db, actor, (c) => listConnections(c, config)) });
      } else if (connection) {
        noBody(ctx);
        const id = decodeURIComponent(connection[1]!);
        if (!uuidPattern.test(id)) throw new AdminInputError(404, "not_found", "Resource not found");
        await withAdminTransaction(ctx.db, actor, async (c) => {
          const g = (await c.query<{ client_id: string; client_name: string; user_id: string; scope: string; revoked_at: Date | null }>(
            `SELECT g.client_id::text,k.client_name,g.user_id::text,g.scope,g.revoked_at FROM oauth_grants g
             JOIN oauth_clients k ON k.id=g.client_id WHERE g.id=$1 FOR UPDATE OF g`, [id])).rows[0];
          if (!g) throw new AdminInputError(404, "not_found", "Resource not found");
          if (g.revoked_at) throw new AdminInputError(409, "already_revoked", "Connection already revoked");
          await revokeGrant(c, id, "admin", config.now());
          await writeAudit(c, {
            actorId: actor, action: "revoke", table: "oauth_grants", recordId: id,
            before: { client_id: g.client_id, client_name: g.client_name, granted_by: g.user_id, scope: g.scope },
            after: { revoked_reason: "admin" },
          });
        });
        ctx.empty(204);
      } else {
        const id = decodeURIComponent(consent![1]!);
        const action = consent![2];
        if (ctx.url.searchParams.size) throw new AdminInputError(400, "invalid_query", "No query parameters are accepted");
        if (action) noBody(ctx);
        if (!action) {
          const r = await findOpenRequest(ctx.db, config, id);
          if (!r) throw new AdminInputError(404, "not_found", "Resource not found");
          ctx.send(200, {
            client: { id: r.client_id, name: r.client_name },
            redirect_origin: new URL(r.redirect_uri).origin,
            redirect_origin_known: isKnownRedirectOrigin(config, r.redirect_uri),
            scope: r.scope,
            resource: r.resource,
            expires_at: r.expires_at.toISOString(),
          });
        } else {
          ctx.send(200, await withAdminTransaction(ctx.db, actor, async (c) => {
            const r = await findOpenRequest(c, config, id, true);
            if (!r) throw new AdminInputError(404, "not_found", "Resource not found");
            const target = new URL(r.redirect_uri);
            if (action === "approve") {
              const { grantId, code } = await approveRequest(c, config, id, r, actor);
              await writeAudit(c, {
                actorId: actor, action: "create", table: "oauth_grants", recordId: grantId, before: null,
                after: { client_id: r.client_id, client_name: r.client_name, scope: r.scope },
              });
              target.searchParams.set("code", code);
            } else {
              await denyRequest(c, config, id);
              target.searchParams.set("error", "access_denied");
              target.searchParams.set("error_description", "The administrator denied the request");
            }
            target.searchParams.set("state", r.state);
            target.searchParams.set("iss", config.issuer);
            return { redirect_to: target.toString() };
          }));
        }
      }
      return true;
    } catch (e) {
      if (e instanceof AdminInputError) { ctx.fail(e.status, e.code, e.message, e.field); return true; }
      if (e instanceof URIError) { ctx.fail(400, "invalid_request", "Invalid path encoding"); return true; }
      throw e;
    }
  };
}
