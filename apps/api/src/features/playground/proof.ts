import { isObject, uuid } from "../academy/model.ts";
import { devnetGenesis, digest, validateSubmission, type ExerciseBundle } from "./model.ts";

export interface SubmissionProof {
  accepted: boolean;
  submitted_files: unknown;
  result: unknown;
}
export interface ProofContext {
  exercise: ExerciseBundle;
  lessonId: string;
  questionId: string;
  sourceDigest?: string;
  nonce?: string;
}
function boundResult(row: SubmissionProof, context: ProofContext): Record<string, unknown> | null {
  const r = row.result;
  if (!isObject(r) || r.version !== 1 || typeof r.nonce !== "string" || !uuid.test(r.nonce) ||
      (context.nonce !== undefined && r.nonce !== context.nonce) ||
      r.bundle_digest !== digest(context.exercise) || r.test_digest !== digest(context.exercise.official_tests) ||
      r.program_id !== context.exercise.program_id || r.genesis_hash !== devnetGenesis ||
      r.lesson_id !== context.lessonId || r.question_id !== context.questionId ||
      context.exercise.public_config.question_id !== context.questionId) return null;
  try {
    // A stored digest alone is not proof: validate and rehash the actual files.
    const files = validateSubmission({ files: row.submitted_files }, context.exercise);
    if (r.source_digest !== digest(files) || (context.sourceDigest !== undefined && r.source_digest !== context.sourceDigest)) return null;
  } catch { return null; }
  return r;
}
/** The caller first verifies access and operator approval of the current bundle. */
export function gradedProof(row: SubmissionProof, context: ProofContext) {
  const r = boundResult(row, context);
  if (!r || r.status !== "graded" || !Number.isInteger(r.passed) || !Number.isInteger(r.total) ||
      r.total !== context.exercise.official_tests.length || Number(r.total) <= 0 || Number(r.passed) < 0 ||
      Number(r.passed) > Number(r.total) || typeof row.accepted !== "boolean" || row.accepted !== (r.passed === r.total)) return null;
  return { accepted: row.accepted, passed: Number(r.passed), total: Number(r.total) };
}
export function pendingProof(row: SubmissionProof, context: ProofContext): boolean {
  return row.accepted === false && boundResult(row, context)?.status === "pending";
}
