import type * as Contract from "@/lib/api/learner-types";
import { isAddress } from "@solana/kit";
import { parseIdl, type Idl } from "./idl";

// Playground API contract in contracts/openapi.yaml:
//
//   GET  /exercises/:id               → Exercise
//   POST /exercises/:id/submissions   { files: {path: content} (editable files only),
//                                       client_results: [{name, passed}] }
//                                     → SubmissionResult
//
// The browser's test results are only a hint: the server must grade by itself, either by running
// the official tests (its own copy, not the user's tests/*.ts) against the submitted client files
// on devnet, or by checking the expected state on chain. See docs/DECISIONS.md.

export const EXERCISE_PATHS = {
  exercise: (id: string) => `/exercises/${encodeURIComponent(id)}`,
  submissions: (id: string) => `/exercises/${encodeURIComponent(id)}/submissions`,
};

export type ExerciseLanguage = Contract.ExerciseFile["language"];

export type ExerciseFile = Contract.ExerciseFile;

export type ExerciseSubmission = NonNullable<Contract.Exercise["submission"]>;

export type Exercise = {
  id: string;
  title: string;
  /** Plain text; blank lines separate paragraphs. */
  description: string;
  course_slug: string | null;
  course_title: string | null;
  chapter: { number: number; title: string } | null;
  /** Lesson and question the exercise belongs to (the "bài code" at the end of a lesson). */
  lesson: { id: string; title: string } | null;
  question_id: string | null;
  cluster: "devnet";
  program: { id: string; name: string; idl: Idl };
  files: ExerciseFile[];
  /** Run by "Chạy" / npm start; its exported main() is called. */
  entry: string;
  /** Loaded by "Test" / npm test. */
  test_files: string[];
  /** Tests that must pass to submit, by exact name. */
  tests: { name: string }[];
  hints: string[];
  submission: ExerciseSubmission | null;
};

export type SubmissionResult = Contract.ExerciseSubmission;

export type ClientResult = { name: string; passed: boolean };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);

/** Relative path of plain segments: no "..", no leading slash, no backslash. */
export function safePath(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 120) return null;
  if (!/^[A-Za-z0-9_][A-Za-z0-9_.-]*(\/[A-Za-z0-9_][A-Za-z0-9_.-]*)*$/.test(v)) return null;
  return v.split("/").some((p) => p === "..") ? null : v;
}

const LANGS: ExerciseLanguage[] = ["typescript", "rust", "toml", "json", "markdown", "text"];

export function languageOf(path: string): ExerciseLanguage {
  if (/\.(ts|js)$/.test(path)) return "typescript";
  if (path.endsWith(".rs")) return "rust";
  if (path.endsWith(".toml")) return "toml";
  if (path.endsWith(".json")) return "json";
  if (path.endsWith(".md")) return "markdown";
  return "text";
}

function parseFile(v: unknown): ExerciseFile | null {
  if (!isRecord(v)) return null;
  const path = safePath(v.path);
  if (!path || typeof v.content !== "string" || v.content.length > 100_000) return null;
  const language = LANGS.includes(v.language as ExerciseLanguage) ? (v.language as ExerciseLanguage) : languageOf(path);
  return { path, content: v.content, readonly: v.readonly === true, language };
}

export function parseExercise(v: unknown): Exercise | null {
  if (!isRecord(v) || !isRecord(v.program) || v.cluster !== "devnet") return null;
  const id = text(v.id);
  const title = text(v.title);
  const programId = text(v.program.id);
  const idl = parseIdl(v.program.idl);
  if (!id || !title || !programId || !isAddress(programId) || !idl) return null;

  const files = (Array.isArray(v.files) ? v.files : []).map(parseFile).filter((f): f is ExerciseFile => f !== null);
  if (new Set(files.map((f) => f.path)).size !== files.length) return null;
  const paths = new Set(files.map((f) => f.path));
  const entry = safePath(v.entry);
  const testFiles = (Array.isArray(v.test_files) ? v.test_files : []).map(safePath).filter((p): p is string => !!p && paths.has(p));
  if (!entry || !paths.has(entry) || testFiles.length === 0) return null;

  const tests = (Array.isArray(v.tests) ? v.tests : [])
    .map((t) => (isRecord(t) ? text(t.name) : null))
    .filter((n): n is string => n !== null)
    .map((name) => ({ name }));
  if (tests.length === 0) return null;

  const chapter =
    isRecord(v.chapter) && Number.isInteger(v.chapter.number) && text(v.chapter.title)
      ? { number: v.chapter.number as number, title: text(v.chapter.title)! }
      : null;
  const lesson = isRecord(v.lesson) && text(v.lesson.id) && text(v.lesson.title) ? { id: text(v.lesson.id)!, title: text(v.lesson.title)! } : null;
  const sub = isRecord(v.submission) ? v.submission : null;

  return {
    id,
    title,
    description: typeof v.description === "string" ? v.description.trim() : "",
    course_slug: text(v.course_slug),
    course_title: text(v.course_title),
    chapter,
    lesson,
    question_id: text(v.question_id),
    cluster: "devnet",
    program: { id: programId, name: text(v.program.name) ?? "program", idl },
    files,
    entry,
    test_files: testFiles,
    tests,
    hints: (Array.isArray(v.hints) ? v.hints : []).map(text).filter((h): h is string => h !== null).slice(0, 10),
    submission:
      sub && typeof sub.passed === "number" && typeof sub.total === "number" && text(sub.submitted_at)
        ? { passed: sub.passed, total: sub.total, submitted_at: text(sub.submitted_at)! }
        : null,
  };
}

export function parseSubmissionResult(v: unknown): SubmissionResult | null {
  if (!isRecord(v) || typeof v.accepted !== "boolean") return null;
  const { passed, total } = v;
  const submittedAt = text(v.submitted_at);
  if (typeof passed !== "number" || !Number.isSafeInteger(passed) || passed < 0 ||
      typeof total !== "number" || !Number.isSafeInteger(total) || total < passed ||
      !submittedAt || !Number.isFinite(Date.parse(submittedAt))) return null;
  if (v.accepted && (total === 0 || passed !== total)) return null;
  return {
    accepted: v.accepted,
    passed,
    total,
    submitted_at: submittedAt,
    message: text(v.message),
  };
}

/** How many of the exercise's required tests passed in the latest run (matched by exact name). */
export function requiredProgress(exercise: Pick<Exercise, "tests">, results: ClientResult[]): { passed: number; total: number } {
  const byName = new Map(results.map((r) => [r.name, r.passed]));
  return { passed: exercise.tests.filter((t) => byName.get(t.name) === true).length, total: exercise.tests.length };
}

/** The editable files to submit (read-only files are never sent). */
export function submissionFiles(exercise: Pick<Exercise, "files">, files: Record<string, string>): Record<string, string> {
  return Object.fromEntries(exercise.files.filter((f) => !f.readonly).map((f) => [f.path, files[f.path] ?? f.content]));
}
