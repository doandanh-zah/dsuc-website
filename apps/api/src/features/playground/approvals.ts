import type { PoolClient } from "pg";
import type { Account } from "../../accounts.ts";
import type { RouteDatabase } from "../../routes/types.ts";
import { auditVia, withAdminTransaction, writeAudit } from "../admin-users/audit.ts";
import { AdminInputError, missing, object, uuid, uuidPattern } from "../admin-users/common.ts";
import { AcademyError } from "../academy/model.ts";
import { approvedBundle, bundle, digest, programAddress, type ExerciseBundle } from "./model.ts";

/**
 * Who approved an exact (program, official tests) pair. Operator settings stay
 * authoritative; a person (President / Vice President) can also approve one pair
 * in Admin. Agents never approve: they only author exercises.
 */
export type Approval = { source: "operator" } | { source: "admin"; id: string };
type Query = Pick<PoolClient, "query">;

export const APPROVER_POSITIONS = ["president", "vice_president"] as const;
export const approvalHint =
  "A President or Vice President must approve this exact program_id and official_tests in Admin (Exercise approvals) before the course can be published. Changing program_id or official_tests needs a new approval.";

export async function approvalFor(db: Query, exercise: Pick<ExerciseBundle, "program_id" | "official_tests">, env: NodeJS.ProcessEnv = process.env): Promise<Approval | null> {
  if (approvedBundle(exercise as ExerciseBundle, env)) return { source: "operator" };
  const row = (await db.query<{ id: string }>(
    "SELECT id::text FROM exercise_approvals WHERE program_id=$1 AND test_digest=$2 AND revoked_at IS NULL",
    [exercise.program_id, digest(exercise.official_tests)])).rows[0];
  return row ? { source: "admin", id: row.id } : null;
}

type ExerciseRow = {
  id: string; lesson_id: string; title: string; program_id: string | null;
  public_config: Record<string, unknown> | null; official_tests: unknown;
};
function candidate(e: ExerciseRow): ExerciseBundle | null {
  try {
    return bundle({ version: 1, program_id: e.program_id, public_config: { ...(e.public_config ?? {}), title: e.title }, official_tests: e.official_tests });
  } catch (error) {
    if (error instanceof AcademyError) return null;
    throw error;
  }
}

/** Approval state of one stored (draft) exercise, for Admin and MCP authoring views. */
export async function exerciseApprovalState(db: Query, e: ExerciseRow) {
  const testDigest = Array.isArray(e.official_tests) ? digest(e.official_tests) : null;
  const complete = candidate(e) !== null;
  const approval = e.program_id && programAddress(e.program_id) && testDigest
    ? await approvalFor(db, { program_id: e.program_id, official_tests: e.official_tests as unknown[] })
    : null;
  return {
    status: approval ? "approved" : complete ? "pending" : "incomplete",
    source: approval?.source ?? null,
    approval_id: approval?.source === "admin" ? approval.id : null,
    program_id: e.program_id,
    test_digest: testDigest,
  } as const;
}

const rowColumns = "a.id::text,a.program_id,a.test_digest,a.exercise_id::text,a.approved_at,a.revoked_at,a.approved_by::text,ab.display_name AS approved_by_name,a.revoked_by::text,rb.display_name AS revoked_by_name";
const rowFrom = "exercise_approvals a JOIN users ab ON ab.id=a.approved_by LEFT JOIN users rb ON rb.id=a.revoked_by";
type ApprovalRow = {
  id: string; program_id: string; test_digest: string; exercise_id: string | null; approved_at: Date; revoked_at: Date | null;
  approved_by: string; approved_by_name: string | null; revoked_by: string | null; revoked_by_name: string | null;
};
const approvalDto = (r: ApprovalRow) => ({
  id: r.id, program_id: r.program_id, test_digest: r.test_digest, exercise_id: r.exercise_id,
  approved_by: { id: r.approved_by, display_name: r.approved_by_name }, approved_at: r.approved_at.toISOString(),
  revoked_by: r.revoked_by ? { id: r.revoked_by, display_name: r.revoked_by_name } : null,
  revoked_at: r.revoked_at ? r.revoked_at.toISOString() : null,
});

/** Admin review queue: every authored exercise with its state, plus approval history. */
export async function listExerciseApprovals(db: RouteDatabase, actor: string) {
  return withAdminTransaction(db, actor, async (client, account) => {
    const exercises = (await client.query<ExerciseRow & { course_id: string; course_title: string | null; lesson_title: string | null; question_prompt: string | null }>(
      `SELECT e.id::text,e.lesson_id::text,e.title,e.program_id,e.public_config,e.official_tests,
        l.course_id::text,c.draft->>'title' AS course_title,l.title AS lesson_title,q.prompt AS question_prompt
       FROM exercises e JOIN lessons l ON l.id=e.lesson_id JOIN courses c ON c.id=l.course_id
       LEFT JOIN questions q ON q.id::text=e.public_config->>'question_id'
       ORDER BY c.draft->>'title',l.title,e.title,e.id LIMIT 500`)).rows;
    const items = [];
    for (const e of exercises) {
      const approval = await exerciseApprovalState(client, e);
      const tests = Array.isArray(e.public_config?.tests) ? e.public_config.tests : [];
      items.push({
        exercise_id: e.id, title: e.title, course_id: e.course_id, course_title: e.course_title,
        lesson_id: e.lesson_id, lesson_title: e.lesson_title,
        question_id: typeof e.public_config?.question_id === "string" ? e.public_config.question_id : null,
        question_prompt: e.question_prompt, program_id: e.program_id, test_digest: approval.test_digest,
        status: approval.status, source: approval.source, approval_id: approval.approval_id,
        // Exactly what is being approved: reviewers read the private official tests here.
        official_tests: e.official_tests, public_tests: tests,
      });
    }
    const approvals = (await client.query<ApprovalRow>(`SELECT ${rowColumns} FROM ${rowFrom} ORDER BY a.approved_at DESC,a.id LIMIT 200`)).rows.map(approvalDto);
    return { can_approve: canApprove(account), exercises: items, approvals };
  });
}

function canApprove(account: Pick<Account, "role" | "position">) {
  return account.role === "member" && (APPROVER_POSITIONS as readonly string[]).includes(account.position ?? "");
}
function approverOnly(account: Account) {
  // Only an interactive Admin session can approve; MCP tool calls run inside auditVia.
  if (auditVia.getStore()) throw new AdminInputError(403, "forbidden", "Agents cannot approve code exercises");
  if (!canApprove(account)) throw new AdminInputError(403, "forbidden", "President or Vice President required");
}

/**
 * Approve the exercise's current program and official tests. The reviewer sends
 * the test_digest they reviewed; a concurrent edit returns stale_exercise.
 */
export async function approveExercise(db: RouteDatabase, actor: string, input: unknown) {
  const v = object(input, ["exercise_id", "test_digest"], ["exercise_id", "test_digest"]);
  const exerciseId = uuid(v.exercise_id, "exercise_id").toLowerCase();
  if (typeof v.test_digest !== "string" || !/^[0-9a-f]{64}$/.test(v.test_digest))
    throw new AdminInputError(422, "invalid_field", "Invalid field", "test_digest");
  return withAdminTransaction(db, actor, async (client, account) => {
    approverOnly(account);
    const e = (await client.query<ExerciseRow>(
      "SELECT id::text,lesson_id::text,title,program_id,public_config,official_tests FROM exercises WHERE id=$1 FOR SHARE", [exerciseId])).rows[0];
    if (!e) missing();
    const b = candidate(e);
    if (!b) throw new AdminInputError(422, "invalid_exercise", "Exercise content is incomplete or invalid; it cannot be approved yet", "exercise_id");
    const testDigest = digest(b.official_tests);
    if (testDigest !== v.test_digest)
      throw new AdminInputError(409, "stale_exercise", "The exercise's official tests changed since you reviewed them; reload and review again", "test_digest");
    const existing = (await client.query<ApprovalRow>(
      `SELECT ${rowColumns} FROM ${rowFrom} WHERE a.program_id=$1 AND a.test_digest=$2 AND a.revoked_at IS NULL`, [b.program_id, testDigest])).rows[0];
    if (existing) return { created: false, approval: approvalDto(existing) };
    const id = (await client.query<{ id: string }>(
      "INSERT INTO exercise_approvals(program_id,test_digest,exercise_id,approved_by) VALUES($1,$2,$3,$4) RETURNING id::text",
      [b.program_id, testDigest, exerciseId, account.id])).rows[0]!.id;
    const row = (await client.query<ApprovalRow>(`SELECT ${rowColumns} FROM ${rowFrom} WHERE a.id=$1`, [id])).rows[0]!;
    await writeAudit(client, { actorId: account.id, action: "create", table: "exercise_approvals", recordId: id, before: null,
      after: { program_id: row.program_id, test_digest: row.test_digest, exercise_id: row.exercise_id } });
    return { created: true, approval: approvalDto(row) };
  });
}

/** Revoke an approval. Published courses that rely on it stop serving the exercise. */
export async function revokeExerciseApproval(db: RouteDatabase, actor: string, id: string) {
  if (!uuidPattern.test(id)) missing();
  const approvalId = id.toLowerCase();
  return withAdminTransaction(db, actor, async (client, account) => {
    approverOnly(account);
    const before = (await client.query<ApprovalRow>(`SELECT ${rowColumns} FROM ${rowFrom} WHERE a.id=$1 FOR UPDATE OF a`, [approvalId])).rows[0];
    if (!before) missing();
    if (before.revoked_at) throw new AdminInputError(409, "already_revoked", "Approval already revoked");
    await client.query("UPDATE exercise_approvals SET revoked_at=clock_timestamp(),revoked_by=$2 WHERE id=$1", [approvalId, account.id]);
    const after = (await client.query<ApprovalRow>(`SELECT ${rowColumns} FROM ${rowFrom} WHERE a.id=$1`, [approvalId])).rows[0]!;
    await writeAudit(client, { actorId: account.id, action: "revoke", table: "exercise_approvals", recordId: approvalId,
      before: { program_id: before.program_id, test_digest: before.test_digest, revoked_at: null },
      after: { program_id: after.program_id, test_digest: after.test_digest, revoked_at: after.revoked_at!.toISOString() } });
    return approvalDto(after);
  });
}
