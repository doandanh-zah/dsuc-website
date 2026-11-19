import { fileURLToPath } from "node:url";
import { makePool } from "../../db.ts";
import type { RouteDatabase } from "../../routes/types.ts";
import { AcademyError, safeText, uuid } from "./model.ts";

/** Trusted operator command only. No HTTP route invokes this function. */
export async function revokeCertificate(
  db: RouteDatabase,
  input: {
    confirmation?: string;
    actorUserId: string;
    code: string;
    reason: string;
  },
) {
  if (input.confirmation !== "operator-approved")
    throw new AcademyError(
      403,
      "operator_confirmation_required",
      "Explicit operator confirmation required",
    );
  if (
    !uuid.test(input.actorUserId) ||
    !/^DSUC-[A-Z0-9]{2}-[A-Z0-9]{6}$/.test(input.code) ||
    !safeText(input.reason, 300) ||
    !input.reason.trim()
  )
    throw new AcademyError(
      422,
      "invalid_revoke_request",
      "Invalid revocation request",
    );
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended('dsuc:membership',0))",
    );
    const actor = (
      await client.query<{
        role: string;
        position: string | null;
        status: string;
      }>("SELECT role,position,status FROM users WHERE id=$1 FOR UPDATE", [
        input.actorUserId,
      ])
    ).rows[0];
    if (
      !actor ||
      actor.status !== "active" ||
      actor.role !== "member" ||
      !["president", "vice_president", "corelead"].includes(
        actor.position ?? "",
      )
    )
      throw new AcademyError(403, "forbidden", "Active administrator required");
    const certificate = (
      await client.query<{ id: string; revoked_at: Date | null }>(
        "SELECT id,revoked_at FROM certificates WHERE id=$1 FOR UPDATE",
        [input.code],
      )
    ).rows[0];
    if (!certificate)
      throw new AcademyError(404, "not_found", "Certificate not found");
    if (certificate.revoked_at)
      throw new AcademyError(
        409,
        "already_revoked",
        "Certificate already revoked",
      );
    const at = (
      await client.query<{ now: Date }>("SELECT clock_timestamp() AS now")
    ).rows[0]!.now;
    await client.query("UPDATE certificates SET revoked_at=$2 WHERE id=$1", [
      input.code,
      at,
    ]);
    await client.query(
      `INSERT INTO audit_log(actor_user_id,action,table_name,record_id,before,after)
      VALUES($1,'revoke','certificates',$2,$3::jsonb,$4::jsonb)`,
      [
        input.actorUserId,
        input.code,
        JSON.stringify({ id: input.code, status: "valid", revoked_at: null }),
        JSON.stringify({
          id: input.code,
          status: "revoked",
          revoked_at: at.toISOString(),
          reason: input.reason.trim(),
        }),
      ],
    );
    await client.query("COMMIT");
    return { id: input.code, status: "revoked", revoked_at: at.toISOString() };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const values = {
    confirmation: process.env.DSUC_CERTIFICATE_REVOKE_CONFIRM,
    actorUserId: process.env.DSUC_OPERATOR_USER_ID ?? "",
    code: process.env.DSUC_CERTIFICATE_CODE ?? "",
    reason: process.env.DSUC_CERTIFICATE_REASON ?? "",
  };
  if (
    values.confirmation !== "operator-approved" ||
    !values.actorUserId ||
    !values.code ||
    !values.reason
  ) {
    process.stderr.write(
      "Configure DSUC_CERTIFICATE_REVOKE_CONFIRM=operator-approved, DSUC_OPERATOR_USER_ID, DSUC_CERTIFICATE_CODE and DSUC_CERTIFICATE_REASON before running. No database action attempted.\n",
    );
    process.exitCode = 1;
  } else {
    const db = makePool();
    revokeCertificate(db, values)
      .then(() => {
        process.stdout.write(
          "Certificate revoked with an atomic audit record.\n",
        );
      })
      .catch((error) => {
        process.stderr.write(
          error instanceof AcademyError
            ? `Revocation rejected: ${error.code}.\n`
            : "Certificate revocation failed; no credential or database detail is printed.\n",
        );
        process.exitCode = 1;
      })
      .finally(() => db.end());
  }
}
