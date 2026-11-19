import { fileURLToPath } from "node:url";
import type { PoolClient } from "pg";
import type { Account } from "./accounts.ts";
import { makePool } from "./db.ts";
import type { RouteDatabase } from "./routes/types.ts";
import { MEDIA_KEY } from "./features/admin-users/membership.ts";
import { reconcileForUser } from "./features/admin-badges/service.ts";

type Target = Pick<
  Account,
  | "id"
  | "role"
  | "position"
  | "department"
  | "member_number"
  | "status"
  | "lock_reason"
>;
const fields =
  "id::text,role,position,department,member_number,status,lock_reason";
const procedure = "operator_first_admin_bootstrap";
const snapshot = ({ id: _id, ...state }: Target) => state;
async function systemAudit(
  client: PoolClient,
  table: "users" | "departments",
  id: string,
  before: Record<string, unknown>,
  after: Record<string, unknown>,
) {
  await client.query(
    `INSERT INTO audit_log(actor_source,actor_user_id,action,table_name,record_id,before,after,created_at)
    VALUES('system',NULL,'bootstrap_first_admin',$1,$2,$3::jsonb,$4::jsonb,clock_timestamp())`,
    [
      table,
      id,
      JSON.stringify(before),
      JSON.stringify({
        ...after,
        source: procedure,
        target_user_id: table === "users" ? id : before.lead_user_id,
      }),
    ],
  );
}
/**
 * First administrator only: the operator must verify an existing Privy account.
 * This is not account provisioning or recovery from an existing/locked admin.
 * CLI execution additionally requires BOOTSTRAP_ADMIN_CONFIRM=grant-first-admin.
 */
export async function bootstrapFirstAdmin(
  did: string,
  db?: RouteDatabase,
): Promise<void> {
  if (!/^did:privy:[A-Za-z0-9_-]+$/.test(did))
    throw new Error("Invalid account identifier");
  const owned = db ? undefined : makePool();
  let client: PoolClient | undefined;
  try {
    client = await (db ?? owned!).connect();
    await client.query("BEGIN");
    await client.query("SET LOCAL lock_timeout='5s'");
    await client.query("SET LOCAL statement_timeout='10s'");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('dsuc:membership',0))",
    );
    const existing = await client.query(`SELECT 1 FROM users WHERE role='member'
      AND position IN ('president','vice_president','corelead') LIMIT 1`);
    if (existing.rowCount) throw new Error("An administrator already exists");
    const before = (
      await client.query<Target>(
        `SELECT ${fields} FROM users WHERE privy_did=$1 FOR UPDATE`,
        [did],
      )
    ).rows[0];
    if (!before || before.status !== "active")
      throw new Error("Existing active user must sign in first");
    let number = before.member_number;
    if (number === null) {
      number = Number(
        (
          await client.query<{ number: string }>(
            "SELECT coalesce(max(member_number),0)::bigint+1 AS number FROM users",
          )
        ).rows[0]!.number,
      );
    }
    if (!Number.isInteger(number) || number < 1 || number > 2147483647)
      throw new Error("No valid membership number available");
    // Becoming a site administrator cannot retain the Media lead relationship.
    const media = (
      await client.query<{ key: string; lead_user_id: string }>(
        "SELECT key,lead_user_id FROM departments WHERE key=$1 AND lead_user_id=$2 FOR UPDATE",
        [MEDIA_KEY, before.id],
      )
    ).rows[0];
    if (media) {
      await client.query(
        "UPDATE departments SET lead_user_id=NULL,updated_at=clock_timestamp() WHERE key=$1",
        [media.key],
      );
      await systemAudit(
        client,
        "departments",
        media.key,
        { lead_user_id: media.lead_user_id },
        { lead_user_id: null },
      );
    }
    const after = (
      await client.query<Target>(
        `UPDATE users SET role='member',position='president',member_number=$2,updated_at=clock_timestamp()
      WHERE id=$1 RETURNING ${fields}`,
        [before.id, number],
      )
    ).rows[0]!;
    await systemAudit(
      client,
      "users",
      before.id,
      snapshot(before),
      snapshot(after),
    );
    // The target row is locked; this hook acquires courses, then badges in order.
    await reconcileForUser(client, before.id, new Date());
    await client.query("COMMIT");
  } catch (error) {
    if (client) await client.query("ROLLBACK");
    throw error;
  } finally {
    client?.release();
    await owned?.end();
  }
}

if (process.argv[1] && process.argv[1] === fileURLToPath(import.meta.url)) {
  if (
    process.env.BOOTSTRAP_ADMIN_CONFIRM !== "grant-first-admin" ||
    !process.env.BOOTSTRAP_ADMIN_DID
  ) {
    process.stderr.write(
      "Explicit operator confirmation and target DID are required.\n",
    );
    process.exitCode = 1;
  } else {
    bootstrapFirstAdmin(process.env.BOOTSTRAP_ADMIN_DID)
      .then(() => {
        process.stdout.write(
          "First administrator granted with audit record.\n",
        );
      })
      .catch(() => {
        process.stderr.write(
          "Bootstrap refused; inspect account state through trusted operator access.\n",
        );
        process.exitCode = 1;
      });
  }
}
