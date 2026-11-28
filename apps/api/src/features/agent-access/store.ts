import { createHash, timingSafeEqual } from "node:crypto";
import type { PoolClient } from "pg";
import { isAdmin, type Account } from "../../accounts.ts";
import type { RouteDatabase } from "../../routes/types.ts";
import { accountSelectColumns, withAdminTransaction, writeAudit } from "../admin-users/audit.ts";
import { AdminInputError, uuidPattern } from "../admin-users/common.ts";
import { type AgentAccessConfig, type AgentScope } from "./config.ts";

export type RevokeReason = "admin" | "client" | "refresh_reuse" | "code_reuse" | "invalid_code" | "account_inactive";
export const sha256 = (value: string): Buffer => createHash("sha256").update(value, "utf8").digest();
const secretPattern = /^[A-Za-z0-9_-]{43}$/;
export const isSecretShape = (value: string) => secretPattern.test(value);
/** 32 random bytes, base64url (43 chars). Only its SHA-256 is ever stored. */
export const newSecret = (config: AgentAccessConfig): string => {
  const bytes = config.randomBytes(32);
  if (bytes.length !== 32) throw new Error("Invalid random source");
  return bytes.toString("base64url");
};

async function transaction<T>(db: RouteDatabase, run: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout='5s'");
    await client.query("SET LOCAL statement_timeout='10s'");
    const value = await run(client);
    await client.query("COMMIT");
    return value;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export interface OAuthClient { id: string; name: string; redirect_uris: string[] }

export async function registerClient(db: RouteDatabase, config: AgentAccessConfig, name: string, redirectUris: string[]) {
  return transaction(db, async (c) => {
    const now = config.now();
    // Dynamic registration is anonymous: prune abandoned clients and cap the table.
    await c.query(
      `DELETE FROM oauth_clients k WHERE k.created_at < $1::timestamptz
       AND NOT EXISTS (SELECT 1 FROM oauth_grants g WHERE g.client_id=k.id)
       AND NOT EXISTS (SELECT 1 FROM audit_log a WHERE a.via_client_id=k.id)`,
      [new Date(now.getTime() - config.unapprovedClientTtlMs)]);
    let count = (await c.query<{ n: number }>("SELECT count(*)::int AS n FROM oauth_clients")).rows[0]!.n;
    // Under registration pressure, evict the oldest never-approved clients first
    // (older than the 10-minute consent window) instead of refusing new agents.
    const pressure = Math.floor(config.maxClients * config.clientPressureRatio);
    if (count >= pressure) {
      const evicted = await c.query(
        `DELETE FROM oauth_clients WHERE id IN (
           SELECT k.id FROM oauth_clients k WHERE k.created_at < $1::timestamptz
             AND NOT EXISTS (SELECT 1 FROM oauth_grants g WHERE g.client_id=k.id)
             AND NOT EXISTS (SELECT 1 FROM audit_log a WHERE a.via_client_id=k.id)
             AND NOT EXISTS (SELECT 1 FROM oauth_authorization_requests r WHERE r.client_id=k.id AND r.expires_at > $1::timestamptz)
           ORDER BY k.created_at, k.id LIMIT $2)`,
        [new Date(now.getTime() - config.requestTtlMs), count - pressure + 1]);
      count -= evicted.rowCount ?? 0;
    }
    if (count >= config.maxClients) return null;
    const row = (await c.query<{ id: string; created_at: Date }>(
      "INSERT INTO oauth_clients(client_name,redirect_uris,created_at) VALUES($1,$2::jsonb,$3) RETURNING id::text,created_at",
      [name, JSON.stringify(redirectUris), now])).rows[0]!;
    return { id: row.id, created_at: row.created_at };
  });
}

export async function getClient(db: Pick<RouteDatabase, "query">, id: string): Promise<OAuthClient | null> {
  if (!uuidPattern.test(id)) return null;
  const row = (await db.query<{ id: string; client_name: string; redirect_uris: string[] }>(
    "SELECT id::text,client_name,redirect_uris FROM oauth_clients WHERE id=$1", [id])).rows[0];
  return row ? { id: row.id, name: row.client_name, redirect_uris: row.redirect_uris } : null;
}

export interface PendingRequest {
  client_id: string; client_name: string; redirect_uri: string; state: string;
  code_challenge: string; scope: string; resource: string; expires_at: Date;
}

export async function createRequest(db: RouteDatabase, config: AgentAccessConfig, input: Omit<PendingRequest, "client_name" | "expires_at">) {
  return transaction(db, async (c) => {
    const now = config.now();
    await c.query("DELETE FROM oauth_authorization_requests WHERE expires_at < $1::timestamptz - interval '1 hour'", [now]);
    const pending = (await c.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM oauth_authorization_requests WHERE expires_at > $1 AND decided_at IS NULL", [now])).rows[0]!.n;
    if (pending >= config.maxPendingRequests) return null;
    const id = newSecret(config);
    await c.query(
      `INSERT INTO oauth_authorization_requests(request_hash,client_id,redirect_uri,state,code_challenge,scope,resource,created_at,expires_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [sha256(id), input.client_id, input.redirect_uri, input.state, input.code_challenge, input.scope, input.resource,
        now, new Date(now.getTime() + config.requestTtlMs)]);
    return id;
  });
}

const requestSelect = `SELECT r.client_id::text,k.client_name,r.redirect_uri,r.state,r.code_challenge,r.scope,r.resource,r.expires_at,r.decided_at
  FROM oauth_authorization_requests r JOIN oauth_clients k ON k.id=r.client_id WHERE r.request_hash=$1`;

/** Undecided, unexpired request or null. `forUpdate` locks it for the decision. */
export async function findOpenRequest(db: Pick<RouteDatabase, "query">, config: AgentAccessConfig, id: string, forUpdate = false) {
  if (!isSecretShape(id)) return null;
  const row = (await db.query<PendingRequest & { decided_at: Date | null }>(
    `${requestSelect}${forUpdate ? " FOR UPDATE OF r" : ""}`, [sha256(id)])).rows[0];
  if (!row || row.decided_at || row.expires_at.getTime() <= config.now().getTime()) return null;
  return row;
}

export async function approveRequest(client: PoolClient, config: AgentAccessConfig, id: string, request: PendingRequest, userId: string) {
  const now = config.now();
  await client.query("UPDATE oauth_authorization_requests SET decided_at=$2 WHERE request_hash=$1", [sha256(id), now]);
  const grant = (await client.query<{ id: string }>(
    "INSERT INTO oauth_grants(client_id,user_id,scope,created_at) VALUES($1,$2,$3,$4) RETURNING id::text",
    [request.client_id, userId, request.scope, now])).rows[0]!;
  const code = newSecret(config);
  await client.query(
    `INSERT INTO oauth_codes(code_hash,grant_id,client_id,redirect_uri,code_challenge,created_at,expires_at)
     VALUES($1,$2,$3,$4,$5,$6,$7)`,
    [sha256(code), grant.id, request.client_id, request.redirect_uri, request.code_challenge, now,
      new Date(now.getTime() + config.codeTtlMs)]);
  return { grantId: grant.id, code };
}

export async function denyRequest(client: PoolClient, config: AgentAccessConfig, id: string) {
  await client.query("UPDATE oauth_authorization_requests SET decided_at=$2 WHERE request_hash=$1", [sha256(id), config.now()]);
}

/** Revokes the grant and deletes every credential that references it. */
export async function revokeGrant(client: PoolClient, grantId: string, reason: RevokeReason, now: Date): Promise<boolean> {
  const revoked = await client.query(
    "UPDATE oauth_grants SET revoked_at=$2,revoked_reason=$3 WHERE id=$1 AND revoked_at IS NULL", [grantId, now, reason]);
  await client.query("DELETE FROM oauth_tokens WHERE grant_id=$1", [grantId]);
  await client.query("DELETE FROM oauth_codes WHERE grant_id=$1", [grantId]);
  return (revoked.rowCount ?? 0) > 0;
}

async function issueTokens(client: PoolClient, config: AgentAccessConfig, grantId: string, scope: AgentScope): Promise<IssuedTokens> {
  const now = config.now();
  const access = newSecret(config), refresh = newSecret(config);
  await client.query(
    "INSERT INTO oauth_tokens(token_hash,grant_id,kind,created_at,expires_at) VALUES($1,$2,'access',$3,$4),($5,$2,'refresh',$3,$6)",
    [sha256(access), grantId, now, new Date(now.getTime() + config.accessTtlMs), sha256(refresh),
      new Date(now.getTime() + config.refreshTtlMs)]);
  await client.query("DELETE FROM oauth_tokens WHERE expires_at < $1::timestamptz - interval '1 day'", [now]);
  await client.query("DELETE FROM oauth_codes WHERE expires_at < $1::timestamptz - interval '1 day'", [now]);
  return {
    access_token: access, token_type: "Bearer", expires_in: Math.floor(config.accessTtlMs / 1000),
    refresh_token: refresh, scope,
  };
}

async function liveAdmin(client: Pick<PoolClient, "query">, userId: string): Promise<boolean> {
  const user = (await client.query<Account>(`SELECT ${accountSelectColumns} FROM users WHERE id=$1`, [userId])).rows[0];
  return !!user && user.status === "active" && isAdmin(user);
}

export interface IssuedTokens {
  access_token: string; token_type: "Bearer"; expires_in: number; refresh_token: string; scope: string;
}
export type TokenResult =
  | { ok: true; body: IssuedTokens }
  | { ok: false; error: "invalid_grant" };
const denied: TokenResult = { ok: false, error: "invalid_grant" };

export function pkceMatches(verifier: string, challenge: string): boolean {
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return false;
  const expected = createHash("sha256").update(verifier, "ascii").digest("base64url");
  const a = Buffer.from(expected), b = Buffer.from(challenge);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function exchangeCode(db: RouteDatabase, config: AgentAccessConfig,
  input: { code: string; clientId: string; redirectUri: string; verifier: string }): Promise<TokenResult> {
  if (!isSecretShape(input.code) || !uuidPattern.test(input.clientId)) return denied;
  return transaction(db, async (c): Promise<TokenResult> => {
    const now = config.now();
    const row = (await c.query<{
      grant_id: string; client_id: string; redirect_uri: string; code_challenge: string;
      expires_at: Date; used_at: Date | null; user_id: string; scope: AgentScope; revoked_at: Date | null;
    }>(
      `SELECT k.grant_id::text,k.client_id::text,k.redirect_uri,k.code_challenge,k.expires_at,k.used_at,g.user_id::text,g.scope,g.revoked_at
       FROM oauth_codes k JOIN oauth_grants g ON g.id=k.grant_id WHERE k.code_hash=$1 FOR UPDATE OF k`,
      [sha256(input.code)])).rows[0];
    if (!row) return denied;
    if (row.used_at) { await revokeGrant(c, row.grant_id, "code_reuse", now); return denied; }
    if (row.client_id !== input.clientId || row.redirect_uri !== input.redirectUri) return denied;
    if (row.expires_at.getTime() <= now.getTime()) return denied;
    await c.query("UPDATE oauth_codes SET used_at=$2 WHERE code_hash=$1", [sha256(input.code), now]);
    if (row.revoked_at) return denied;
    if (!pkceMatches(input.verifier, row.code_challenge)) {
      await revokeGrant(c, row.grant_id, "invalid_code", now);
      return denied;
    }
    if (!(await liveAdmin(c, row.user_id))) {
      await revokeGrant(c, row.grant_id, "account_inactive", now);
      return denied;
    }
    return { ok: true, body: await issueTokens(c, config, row.grant_id, row.scope) };
  });
}

export async function refreshTokens(db: RouteDatabase, config: AgentAccessConfig,
  input: { refreshToken: string; clientId: string }): Promise<TokenResult> {
  if (!isSecretShape(input.refreshToken) || !uuidPattern.test(input.clientId)) return denied;
  return transaction(db, async (c): Promise<TokenResult> => {
    const now = config.now();
    const row = (await c.query<{
      grant_id: string; client_id: string; user_id: string; scope: AgentScope; revoked_at: Date | null;
      expires_at: Date; used_at: Date | null;
    }>(
      `SELECT t.grant_id::text,g.client_id::text,g.user_id::text,g.scope,g.revoked_at,t.expires_at,t.used_at
       FROM oauth_tokens t JOIN oauth_grants g ON g.id=t.grant_id
       WHERE t.token_hash=$1 AND t.kind='refresh' AND g.created_at>$2 FOR UPDATE OF t`,
      [sha256(input.refreshToken), new Date(now.getTime() - config.grantMaxAgeMs)])).rows[0];
    if (!row || row.revoked_at || row.client_id !== input.clientId) return denied;
    // A rotated token presented again means it leaked: kill the whole grant.
    if (row.used_at) { await revokeGrant(c, row.grant_id, "refresh_reuse", now); return denied; }
    if (row.expires_at.getTime() <= now.getTime()) return denied;
    if (!(await liveAdmin(c, row.user_id))) {
      await revokeGrant(c, row.grant_id, "account_inactive", now);
      return denied;
    }
    await c.query("UPDATE oauth_tokens SET used_at=$2 WHERE token_hash=$1", [sha256(input.refreshToken), now]);
    return { ok: true, body: await issueTokens(c, config, row.grant_id, row.scope) };
  });
}

/** RFC 7009: revoke the whole grant behind a presented token; unknown tokens are a no-op. */
export async function revokeByToken(db: RouteDatabase, config: AgentAccessConfig, token: string, clientId: string) {
  if (!isSecretShape(token) || !uuidPattern.test(clientId)) return;
  await transaction(db, async (c) => {
    const row = (await c.query<{ grant_id: string; user_id: string; client_name: string }>(
      `SELECT t.grant_id::text,g.user_id::text,k.client_name FROM oauth_tokens t
       JOIN oauth_grants g ON g.id=t.grant_id JOIN oauth_clients k ON k.id=g.client_id
       WHERE t.token_hash=$1 AND g.client_id=$2 AND g.revoked_at IS NULL FOR UPDATE OF g`,
      [sha256(token), clientId])).rows[0];
    if (!row) return;
    if (await revokeGrant(c, row.grant_id, "client", config.now()))
      await writeAudit(c, {
        actorId: row.user_id, action: "revoke", table: "oauth_grants", recordId: row.grant_id,
        before: { client_id: clientId, client_name: row.client_name }, after: { revoked_reason: "client" },
      }, clientId);
  });
}

export interface AgentPrincipal { account: Account; grantId: string; clientId: string; clientName: string; scope: AgentScope }

/**
 * Resolves an access token to a live administrator on every MCP request: the
 * grant must be unrevoked and the user still an active admin. A grant whose
 * owner lost access is revoked on sight so a later re-promotion cannot revive it.
 */
export async function authenticateAccessToken(db: RouteDatabase, config: AgentAccessConfig, token: string): Promise<AgentPrincipal | null> {
  if (!isSecretShape(token)) return null;
  const now = config.now();
  const row = (await db.query<{ grant_id: string; client_id: string; user_id: string; client_name: string; scope: AgentScope; last_used_at: Date | null }>(
    `SELECT t.grant_id::text,g.client_id::text,g.user_id::text,k.client_name,g.scope,g.last_used_at
     FROM oauth_tokens t JOIN oauth_grants g ON g.id=t.grant_id JOIN oauth_clients k ON k.id=g.client_id
     WHERE t.token_hash=$1 AND t.kind='access' AND t.expires_at>$2 AND g.revoked_at IS NULL AND g.created_at>$3`,
    [sha256(token), now, new Date(now.getTime() - config.grantMaxAgeMs)])).rows[0];
  if (!row) return null;
  const account = (await db.query<Account>(`SELECT ${accountSelectColumns} FROM users WHERE id=$1`, [row.user_id])).rows[0];
  if (!account || account.status !== "active" || !isAdmin(account)) {
    await transaction(db, (c) => revokeGrant(c, row.grant_id, "account_inactive", now));
    return null;
  }
  if (!row.last_used_at || now.getTime() - row.last_used_at.getTime() > 60_000)
    await db.query("UPDATE oauth_grants SET last_used_at=$2 WHERE id=$1", [row.grant_id, now]);
  return { account, grantId: row.grant_id, clientId: row.client_id, clientName: row.client_name, scope: row.scope };
}

export async function revokeConnectionByAdmin(
  db: RouteDatabase,
  config: Pick<AgentAccessConfig, "now">,
  actorId: string,
  grantId: string,
): Promise<void> {
  if (!uuidPattern.test(grantId)) throw new AdminInputError(404, "not_found", "Resource not found");
  await withAdminTransaction(db, actorId, async (c) => {
    const g = (await c.query<{ client_id: string; client_name: string; user_id: string; scope: string; revoked_at: Date | null }>(
      `SELECT g.client_id::text,k.client_name,g.user_id::text,g.scope,g.revoked_at FROM oauth_grants g
       JOIN oauth_clients k ON k.id=g.client_id WHERE g.id=$1 FOR UPDATE OF g`, [grantId])).rows[0];
    if (!g) throw new AdminInputError(404, "not_found", "Resource not found");
    if (g.revoked_at) throw new AdminInputError(409, "already_revoked", "Connection already revoked");
    await revokeGrant(c, grantId, "admin", config.now());
    await writeAudit(c, {
      actorId, action: "revoke", table: "oauth_grants", recordId: grantId,
      before: { client_id: g.client_id, client_name: g.client_name, granted_by: g.user_id, scope: g.scope },
      after: { revoked_reason: "admin" },
    });
  });
}

export async function listConnections(db: Pick<RouteDatabase, "query">, config: Pick<AgentAccessConfig, "now" | "grantMaxAgeMs">) {
  const rows = (await db.query(
    `SELECT g.id::text,g.client_id::text,k.client_name,g.user_id::text,u.display_name,u.handle,g.scope,g.created_at,g.last_used_at
     FROM oauth_grants g JOIN oauth_clients k ON k.id=g.client_id JOIN users u ON u.id=g.user_id
     WHERE g.revoked_at IS NULL AND g.created_at>$1 ORDER BY g.created_at DESC,g.id DESC LIMIT 200`,
    [new Date(config.now().getTime() - config.grantMaxAgeMs)])).rows;
  return rows.map((r) => ({
    id: r.id,
    client: { id: r.client_id, name: r.client_name },
    granted_by: { id: r.user_id, display_name: r.display_name, handle: r.handle },
    scope: r.scope,
    created_at: new Date(r.created_at).toISOString(),
    last_used_at: r.last_used_at ? new Date(r.last_used_at).toISOString() : null,
  }));
}
