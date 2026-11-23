import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import type { Account } from "../../accounts.ts";
import type { RouteDatabase } from "../../routes/types.ts";
import { AcademyError, isObject, missing, publication, uuid, visibleLessons } from "../academy/model.ts";
import { userTransaction } from "../academy/store.ts";
import { bundle, digest, limits, unavailable, validateSubmission } from "./model.ts";
import { approvalFor } from "./approvals.ts";
import { configuredGrader, gradeRequest, type GradeResult, type Grader } from "./grader.ts";
import { gradedProof, pendingProof, type ProofContext } from "./proof.ts";

type Identity = Pick<Account, "id" | "role" | "status">;
type SubmissionRow = { id: string; submitted_files: unknown; result: unknown; accepted: boolean; submitted_at: Date };
async function accessible(client: PoolClient, user: Identity, id: string) {
  if (!uuid.test(id)) missing();
  const relational = (await client.query<{ lesson_id: string; course_id: string }>(
    `SELECT e.lesson_id,l.course_id
     FROM exercises e JOIN lessons l ON l.id=e.lesson_id WHERE e.id=$1`, [id])).rows[0];
  if (!relational) missing();
  const course = (await client.query<{ id: string; status: string; published: unknown }>(
    "SELECT id,status,published FROM courses WHERE id=$1 FOR SHARE", [relational.course_id])).rows[0];
  if (!course || course.status !== "published") missing();
  const p = publication(course.published);
  if (!p) unavailable();
  if (p.members_only && !["member", "mentor"].includes(user.role)) throw new AcademyError(403, "members_only", "This course is for members and mentors");
  const parsedCourse = { ...course, published: p, published_at: null, track_title: null, track_order: null };
  const item = visibleLessons(parsedCourse).find(i => i.lesson.id === relational.lesson_id && i.lesson.kind !== "test");
  if (!item) missing();
  const q = p._academy.lessons[item.lesson.id]?.questions.find(q => q.type === "code" && q.exercise_id === id);
  if (!q) missing();
  if (p.sequential && item.chapterIndex > 0) {
    const preceding = p.chapters.slice(0, item.chapterIndex).flatMap(c => c.lessons.filter(l => l.visible && l.kind === "test").map(l => l.id));
    const passed = await client.query<{ test_id: string }>(
      `SELECT DISTINCT test_id FROM test_attempts WHERE user_id=$1 AND test_id=ANY($2::uuid[])
       AND submitted_at IS NOT NULL AND result->>'passed'='true' AND policy_snapshot->>'version'='1'
       AND policy_snapshot->>'course_id'=$3 AND policy_snapshot->>'lesson_id'=test_id::text`, [user.id, preceding, course.id]);
    if (preceding.some(id => !passed.rows.some(row => row.test_id === id))) throw new AcademyError(403, "lesson_locked", "Complete the preceding chapter tests first");
  }
  const privateMeta = (course.published as Record<string, unknown>)._academy;
  if (!isObject(privateMeta) || !isObject(privateMeta.exercises)) unavailable();
  const exercise = bundle(privateMeta.exercises[id]);
  if (exercise.public_config.question_id !== q.id) unavailable();
  const approval = await approvalFor(client, exercise);
  if (!approval) unavailable();
  return { course, publication: p, item, question: q, exercise, approval };
}
function dto(row: SubmissionRow, context: ProofContext) {
  const proof = gradedProof(row, context);
  if (!proof || !(row.submitted_at instanceof Date) || !Number.isFinite(row.submitted_at.getTime())) return null;
  return { ...proof, submitted_at: row.submitted_at.toISOString(), message: null };
}
async function audit(client: PoolClient, userId: string, id: string, action: string, after: Record<string, unknown>) {
  await client.query(`INSERT INTO audit_log(actor_user_id,action,table_name,record_id,after)
    VALUES($1,$2,'exercise_submissions',$3,$4::jsonb)`, [userId, action, id, JSON.stringify(after)]);
}
async function now(client: PoolClient) { return (await client.query<{ now: Date }>("SELECT clock_timestamp() AS now")).rows[0]!.now; }
export async function getExercise(db: RouteDatabase, user: Account, id: string) {
  return userTransaction(db, user.id, async (client, actual) => {
    const a = await accessible(client, actual, id), p = a.exercise.public_config;
    const last = (await client.query<SubmissionRow>(`SELECT id,submitted_files,result,accepted,submitted_at FROM exercise_submissions
      WHERE user_id=$1 AND exercise_id=$2 AND result->>'status'='graded' AND result->>'bundle_digest'=$3
      ORDER BY submitted_at DESC,id DESC LIMIT 1`, [user.id, id, digest(a.exercise)])).rows[0];
    const submission = last ? dto(last, { exercise: a.exercise, lessonId: a.item.lesson.id, questionId: a.question.id }) : null;
    return { id, title: p.title, description: p.description, course_slug: a.publication.slug, course_title: a.publication.title,
      chapter: { number: a.item.chapterIndex + 1, title: a.item.chapter.title }, lesson: { id: a.item.lesson.id, title: a.item.lesson.title },
      question_id: a.question.id, cluster: "devnet", program: { id: a.exercise.program_id, name: p.program.name, idl: p.program.idl },
      files: p.files.map(f => ({ path: f.path, content: f.content, readonly: f.readonly, language: f.language })),
      entry: p.entry, test_files: [...p.test_files], tests: p.tests.map(t => ({ name: t.name })), hints: [...p.hints],
      submission: submission ? { passed: submission.passed, total: submission.total, submitted_at: submission.submitted_at } : null };
  });
}
export async function submitExercise(db: RouteDatabase, user: Account, id: string, input: unknown, grader: Grader = configuredGrader()) {
  const reserved = await userTransaction(db, user.id, async (client, actual) => {
    const a = await accessible(client, actual, id), files = validateSubmission(input, a.exercise), at = await now(client);
    const sourceDigest = digest(files), bundleDigest = digest(a.exercise);
    const prior = (await client.query<SubmissionRow>(`SELECT id,submitted_files,result,accepted,submitted_at FROM exercise_submissions
      WHERE user_id=$1 AND exercise_id=$2 AND result->>'bundle_digest'=$3 AND result->>'source_digest'=$4
      AND result->>'status' IN ('pending','graded') AND submitted_at > $5::timestamptz - interval '5 minutes'
      ORDER BY submitted_at DESC,id DESC LIMIT 1`, [user.id, id, bundleDigest, sourceDigest, at])).rows[0];
    if (prior) {
      const context = { exercise: a.exercise, lessonId: a.item.lesson.id, questionId: a.question.id, sourceDigest };
      const previous = dto(prior, context);
      if (previous) return { previous };
      const pending = pendingProof(prior, context);
      if (pending && at.getTime() - prior.submitted_at.getTime() < 30000) throw new AcademyError(409, "grading_in_progress", "This submission is being graded");
      await client.query("UPDATE exercise_submissions SET accepted=false,result=result || '{\"status\":\"unavailable\"}'::jsonb WHERE id=$1", [prior.id]);
      await audit(client, user.id, prior.id, "update", { status: "unavailable", reason: pending ? "stale_pending" : "invalid_proof", exercise_id: id });
    }
    const counts = (await client.query<{ minute: number; hour: number }>(`SELECT count(*) FILTER(WHERE submitted_at > $2::timestamptz - interval '1 minute')::int AS minute,
      count(*)::int AS hour FROM exercise_submissions WHERE user_id=$1 AND submitted_at > $2::timestamptz - interval '1 hour'`, [user.id, at])).rows[0]!;
    if (counts.minute >= limits.perMinute || counts.hour >= limits.perHour) throw new AcademyError(429, "submission_rate_limited", "Wait before submitting again", undefined, counts.minute >= limits.perMinute ? 60 : 3600);
    const request = gradeRequest(randomUUID(), id, user.id, files, a.exercise, a.approval);
    const metadata = { version: 1, status: "pending", nonce: request.nonce, source_digest: sourceDigest, bundle_digest: bundleDigest,
      test_digest: request.test_digest, program_id: request.program_id, genesis_hash: request.genesis_hash,
      lesson_id: a.item.lesson.id, question_id: a.question.id };
    const row = (await client.query<SubmissionRow>(`INSERT INTO exercise_submissions(id,exercise_id,user_id,submitted_files,result,submitted_at)
      VALUES($1,$2,$3,$4::jsonb,$5::jsonb,$6) RETURNING id,submitted_files,result,accepted,submitted_at`, [request.submission_id, id, user.id, JSON.stringify(files), JSON.stringify(metadata), at])).rows[0]!;
    await audit(client, user.id, row.id, "create", { status: "pending", exercise_id: id, bundle_digest: bundleDigest });
    return { row, request, metadata };
  });
  if ("previous" in reserved) return reserved.previous;
  let graded: GradeResult | null = null;
  try {
    graded = await grader(reserved.request);
    if (!Number.isInteger(graded.total) || graded.total !== reserved.request.exercise.official_tests.length || graded.total <= 0 ||
        !Number.isInteger(graded.passed) || graded.passed < 0 || graded.passed > graded.total ||
        graded.accepted !== (graded.passed === graded.total)) graded = null;
  } catch { /* Keep unavailable submissions nonaccepted and persist their bounded state. */ }
  return userTransaction(db, user.id, async (client, actual) => {
    let current: Awaited<ReturnType<typeof accessible>> | null = null;
    try { current = await accessible(client, actual, id); } catch (e) { if (!(e instanceof AcademyError)) throw e; }
    const row = (await client.query<SubmissionRow>("SELECT id,submitted_files,result,accepted,submitted_at FROM exercise_submissions WHERE id=$1 AND user_id=$2 FOR UPDATE", [reserved.row.id, user.id])).rows[0];
    if (!row || !isObject(row.result) || row.result.status !== "pending" || row.result.nonce !== reserved.request.nonce) throw new AcademyError(409, "submission_conflict", "Submission state changed");
    const changed = !current || digest(current.exercise) !== reserved.request.bundle_digest || current.question.id !== reserved.metadata.question_id || current.item.lesson.id !== reserved.metadata.lesson_id;
    if (changed || !graded) {
      const status = changed ? "publication_changed" : "unavailable";
      await client.query("UPDATE exercise_submissions SET accepted=false,result=$2::jsonb WHERE id=$1", [row.id, JSON.stringify({ ...reserved.metadata, status })]);
      await audit(client, user.id, row.id, "update", { status, exercise_id: id });
      return new AcademyError(409, changed ? "exercise_changed" : "grader_unavailable", changed ? "Exercise changed while grading" : "Trusted grading is unavailable");
    }
    if (graded.total !== reserved.request.exercise.official_tests.length || graded.total <= 0 || !Number.isInteger(graded.passed) ||
        graded.passed < 0 || graded.passed > graded.total || graded.accepted !== (graded.passed === graded.total))
      throw new AcademyError(409, "grader_unavailable", "Trusted grading is unavailable");
    const at = await now(client), result = { ...reserved.metadata, status: "graded", passed: graded.passed, total: graded.total, graded_at: at.toISOString() };
    const updated = (await client.query<SubmissionRow>("UPDATE exercise_submissions SET accepted=$2,result=$3::jsonb WHERE id=$1 RETURNING id,submitted_files,result,accepted,submitted_at", [row.id, graded.accepted, JSON.stringify(result)])).rows[0]!;
    await audit(client, user.id, row.id, "update", { status: "graded", accepted: graded.accepted, passed: graded.passed, total: graded.total, exercise_id: id, bundle_digest: reserved.request.bundle_digest });
    const response = dto(updated, { exercise: current!.exercise, lessonId: current!.item.lesson.id,
      questionId: current!.question.id, sourceDigest: reserved.request.source_digest, nonce: reserved.request.nonce });
    if (!response) throw new AcademyError(409, "submission_conflict", "Submission proof differs");
    return response;
  });
}
