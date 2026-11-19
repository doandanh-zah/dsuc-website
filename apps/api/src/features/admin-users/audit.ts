import type { PoolClient } from "pg";
import type { Account } from "../../accounts.ts";
import { isAdmin } from "../../accounts.ts";
import type { RouteDatabase } from "../../routes/types.ts";
import { AdminInputError } from "./common.ts";

export const accountColumns = `id::text,privy_did,email,handle,display_name,avatar_url,socials,solana_address,
 role,position,department,title,bio,skills,show_wallet,member_number,status,lock_reason,created_at`;
export interface AuditEvent {
  actorId: string;
  action: string;
  table: string;
  recordId: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
}
/** Caller supplies a live transaction; never write business data outside its audit transaction. */
export async function writeAudit(
  client: PoolClient,
  event: AuditEvent,
): Promise<void> {
  await client.query(
    `INSERT INTO audit_log(actor_user_id,action,table_name,record_id,before,after,created_at)
    VALUES($1,$2,$3,$4,$5::jsonb,$6::jsonb,clock_timestamp())`,
    [
      event.actorId,
      event.action,
      event.table,
      event.recordId,
      event.before === null ? null : JSON.stringify(event.before),
      event.after === null ? null : JSON.stringify(event.after),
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
        `SELECT ${accountColumns} FROM users WHERE id=$1 FOR UPDATE`,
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
