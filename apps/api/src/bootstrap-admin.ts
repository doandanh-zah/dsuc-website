import { makePool } from "./db.ts";
import { fileURLToPath } from "node:url";

/**
 * Explicit operator-only first-admin recovery. Run locally with a verified
 * existing account after that account has signed in once via Privy.
 *
 * BOOTSTRAP_ADMIN_DID=did:privy:... BOOTSTRAP_ADMIN_CONFIRM=grant-first-admin
 *   pnpm --filter api bootstrap:admin
 *
 * No HTTP endpoint or browser-provided role grants exist.
 */
export async function bootstrapFirstAdmin(did: string, db = makePool()): Promise<void> {
  if (!/^did:privy:[A-Za-z0-9_-]+$/.test(did)) throw new Error("Invalid account identifier");
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(774367125)");
    const activeAdmin = await client.query(`
      SELECT 1 FROM users
      WHERE role='member' AND position IN ('president','vice_president','corelead')
      LIMIT 1`);
    if (activeAdmin.rowCount) throw new Error("An administrator already exists");
    const changed = await client.query<{ id: string }>(
      `UPDATE users SET role='member', position='president', updated_at=now()
       WHERE privy_did=$1 AND status='active' RETURNING id::text`, [did]);
    const id = changed.rows[0]?.id;
    if (!id) throw new Error("Existing active user must sign in first");
    await client.query(
      `INSERT INTO audit_log (actor_user_id,action,table_name,record_id,before,after)
       VALUES ($1,'bootstrap_first_admin','users',$2,
         '{"role":"community","position":null}'::jsonb,
         '{"role":"member","position":"president"}'::jsonb)`, [id, id]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

if (process.argv[1] && process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.env.BOOTSTRAP_ADMIN_CONFIRM !== "grant-first-admin" ||
      !process.env.BOOTSTRAP_ADMIN_DID) {
    process.stderr.write("Explicit operator confirmation and target DID are required.\n");
    process.exitCode = 1;
  } else {
    const db = makePool();
    bootstrapFirstAdmin(process.env.BOOTSTRAP_ADMIN_DID, db)
      .then(() => { process.stdout.write("First administrator granted with audit record.\n"); })
      .catch(() => { process.stderr.write("Bootstrap refused; inspect account state through trusted operator access.\n"); process.exitCode = 1; })
      .finally(() => db.end());
  }
}
