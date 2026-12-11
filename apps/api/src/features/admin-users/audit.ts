import { AsyncLocalStorage } from "node:async_hooks";
import type { PoolClient } from "pg";
import type { Account } from "../../accounts.ts";
import { isAdmin, toMe } from "../../accounts.ts";
import type { RouteDatabase } from "../../routes/types.ts";
import { AdminInputError } from "./common.ts";

export const accountColumns = `id::text,privy_did,email,handle,display_name,avatar_url,nft_avatar_url,nft_mint,socials,solana_address,
 role,position,department,title,bio,skills,show_wallet,member_number,status,lock_reason,created_at,last_seen_at`;
export const accountSelectColumns = `${accountColumns},EXISTS(SELECT 1 FROM departments d WHERE d.lead_user_id=users.id) AS is_department_lead`;
export const toAdminUser = (account: Account, featured: boolean) => ({
  ...toMe(account),
  featured,
  last_seen_at: account.last_seen_at ? new Date(account.last_seen_at).toISOString() : null,
});
export interface AuditEvent {
  actorId: string;
  action: string;
  table: string;
  recordId: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}
/**
 * Writes performed on behalf of an agent client (remote MCP) run inside this
 * scope so every audit row they produce names the client next to the human
 * actor. Only the MCP tool dispatcher enters it; HTTP admin routes never do.
 */
export const auditVia = new AsyncLocalStorage<{ clientId: string }>();
/** Caller supplies a live transaction; never write business data outside its audit transaction. */
export async function writeAudit(
  client: PoolClient,
  event: AuditEvent,
  viaClientId?: string,
): Promise<void> {
  await client.query(
    `INSERT INTO audit_log(actor_user_id,action,table_name,record_id,before,after,created_at,via_client_id)
    VALUES($1,$2,$3,$4,$5::jsonb,$6::jsonb,clock_timestamp(),$7::uuid)`,
    [
      event.actorId,
      event.action,
      event.table,
      event.recordId,
      event.before === null ? null : JSON.stringify(event.before),
      event.after === null ? null : JSON.stringify(event.after),
      viaClientId ?? auditVia.getStore()?.clientId ?? null,
    ],
  );
}
/** Same global membership lock as Profile; recheck the actor after waiting for concurrent demotions. */
export async function withAdminTransaction<T>(
  db: RouteDatabase,
  actorId: string,
  run: (client: PoolClient, actor: Account) => Promise<T>,
): Promise<T> {
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout='5s'");
    await client.query("SET LOCAL statement_timeout='10s'");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('dsuc:membership',0))",
    );
    const actor = (
      await client.query<Account>(
        `SELECT ${accountSelectColumns} FROM users WHERE id=$1 FOR UPDATE`,
        [actorId],
      )
    ).rows[0];
    if (!actor || actor.status !== "active" || !isAdmin(actor))
      throw new AdminInputError(403, "forbidden", "Admin access required");
    const value = await run(client, actor);
    await client.query("COMMIT");
    return value;
  } catch (error) {
    await client.query("ROLLBACK");
    const e = error as { code?: string; constraint?: string };
    if (["40001", "40P01", "55P03"].includes(e.code ?? ""))
      throw new AdminInputError(
        409,
        "write_conflict",
        "Data changed concurrently",
      );
    if (e.code === "23503")
      throw new AdminInputError(409, "record_in_use", "Record is referenced");
    if (e.code === "23505")
      throw new AdminInputError(409, "record_exists", "Record already exists");
    throw error;
  } finally {
    client.release();
  }
}
