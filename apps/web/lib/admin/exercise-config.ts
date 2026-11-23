// Playground configuration of a code question in Admin (docs/BE-ACADEMY-AUTHORING.md §4 "Câu hỏi code và
// exercise"; rules mirrored from apps/api/src/features/playground/model.ts `bundle`):
//
//   GET    /admin/tables/exercises?filter[id]=<id>         → { items: [AdminExerciseRow] }
//   POST   /admin/tables/exercises  { lesson_id, title, program_id, public_config, official_tests, solution_files } → 201
//   PATCH  /admin/tables/exercises/<id>  (merged onto the stored row)
//   DELETE /admin/tables/exercises/<id> → 204 (409 `record_in_use` once published or submitted)
//
// `public_config` reaches learners; `official_tests` (the hidden tests the grader runs on submit) and
// `program_id` stay in the admin API. Hidden tests are never written into `public_config`.
// `public_config.question_id` cannot change once set (409 `id_conflict`).
// A table write only needs a valid title, program id (or null) and JSON; the full bundle rules below are
// what publishing needs, so the screen saves drafts freely and lists what still blocks publishing.
// "Lời giải mẫu" is `solution_files` (backend #170): an admin-only `{ path: source }` map for editable files,
// same limits as a learner submission, `null` clears it. It never goes into `public_config`, the learner
// payload or the "Xem như học viên" preview, except the explicit "Chạy test với lời giải mẫu" run.

import { parseIdl } from "@/lib/playground/idl";
import type { ApiFetch } from "@/lib/api/client";
import { id, isRecord, text } from "./parse";

export const EXERCISE_PATHS_ADMIN = {
  one: (exerciseId: string) => `/admin/tables/exercises?filter[id]=${encodeURIComponent(exerciseId)}&limit=1`,
  create: "/admin/tables/exercises",
  row: (exerciseId: string) => `/admin/tables/exercises/${encodeURIComponent(exerciseId)}`,
} as const;

/** Backend limits (playground/model.ts `limits` and `bundle`). */
export const EXERCISE_LIMITS = {
  title: 120,
  description: 20000,
  programName: 100,
  files: 16,
  fileBytes: 32768,
  totalBytes: 65536,
  path: 120,
  tests: 100,
  testName: 200,
  hints: 10,
  hint: 4000,
} as const;

export const FILE_LANGUAGES = ["typescript", "rust", "toml", "json", "markdown", "text"] as const;
export type FileLanguage = (typeof FILE_LANGUAGES)[number];

/**
 * How a sample file behaves for the learner: editable (readonly false), locked (readonly), a test file
 * (readonly, listed in `test_files`, loaded by "Test"), or the brief (README, readonly markdown).
 */
export type FileRole = "editable" | "readonly" | "test" | "brief";
export const FILE_ROLE_LABELS: Record<FileRole, string> = { editable: "Sửa được", readonly: "Khoá · chỉ đọc", test: "Khoá · test", brief: "Đề bài" };

export type SampleFile = { path: string; content: string; role: FileRole; language: FileLanguage };
export type HiddenTest = { name: string; /** Extra JSON fields for the grader (an object), as typed. */ data: string };

export type ExerciseDraft = {
  title: string;
  program_id: string;
  description: string;
  program_name: string;
  /** IDL as JSON text (public_config.program.idl). */
  idl: string;
  files: SampleFile[];
  entry: string;
  tests: string[];
  hidden: HiddenTest[];
  hints: string[];
  /** Kept as stored; set once when the exercise is created for a code question. */
  question_id: string | null;
  /** "Lời giải mẫu": reference source per editable file path (admin only, `solution_files`). */
  solution: Record<string, string>;
};

export type AdminExercise = { id: string; lesson_id: string; draft: ExerciseDraft };

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** Language from the file extension (same mapping as the learner Playground). */
export function languageOfPath(path: string): FileLanguage {
  const ext = /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase();
  if (ext === "ts" || ext === "tsx" || ext === "js") return "typescript";
  if (ext === "rs") return "rust";
  if (ext === "toml") return "toml";
  if (ext === "json") return "json";
  if (ext === "md") return "markdown";
  return "text";
}

export function emptyExercise(questionId: string | null = null): ExerciseDraft {
  return {
    title: "",
    program_id: "",
    description: "",
    program_name: "",
    idl: "{\n  \"instructions\": [],\n  \"accounts\": [],\n  \"errors\": []\n}",
    files: [{ path: "client/main.ts", content: "export async function main() {\n  // Viết code ở đây\n}\n", role: "editable", language: "typescript" }],
    entry: "client/main.ts",
    tests: [],
    hidden: [],
    hints: [],
    question_id: questionId,
    solution: {},
  };
}

/** A stored row as an editor draft; missing pieces become empty values. */
export function parseExerciseDraft(row: Record<string, unknown>): ExerciseDraft {
  const pc = isRecord(row.public_config) ? row.public_config : {};
  const testFiles = Array.isArray(pc.test_files) ? pc.test_files.filter((x): x is string => typeof x === "string") : [];
  const files: SampleFile[] = (Array.isArray(pc.files) ? pc.files : []).filter(isRecord).map((f) => {
    const path = str(f.path);
    const language = FILE_LANGUAGES.find((l) => l === f.language) ?? languageOfPath(path);
    const role: FileRole = testFiles.includes(path) ? "test" : f.readonly !== true ? "editable" : language === "markdown" ? "brief" : "readonly";
    return { path, content: str(f.content), role, language };
  });
  const program = isRecord(pc.program) ? pc.program : {};
  const official = Array.isArray(row.official_tests) ? row.official_tests : [];
  return {
    title: str(row.title) || str(pc.title),
    program_id: str(row.program_id),
    description: str(pc.description),
    program_name: str(program.name),
    idl: isRecord(program.idl) ? JSON.stringify(program.idl, null, 2) : emptyExercise().idl,
    files,
    entry: str(pc.entry),
    tests: (Array.isArray(pc.tests) ? pc.tests : []).filter(isRecord).map((t) => str(t.name)),
    hidden: official.map((t) => {
      if (!isRecord(t)) return { name: "", data: JSON.stringify(t) };
      const { name, ...rest } = t;
      return { name: str(name), data: Object.keys(rest).length ? JSON.stringify(rest, null, 2) : "" };
    }),
    hints: (Array.isArray(pc.hints) ? pc.hints : []).filter((h): h is string => typeof h === "string"),
    question_id: id(pc.question_id),
    solution: parseSolution(row.solution_files),
  };
}

function parseSolution(v: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!isRecord(v)) return out;
  for (const [path, source] of Object.entries(v)) if (typeof source === "string") out[path] = source;
  return out;
}

/**
 * `solution_files` as sent: the solution of each editable file that has one (by trimmed path), or `null`
 * when there is none (clears a stored solution).
 */
export function solutionFiles(d: ExerciseDraft): Record<string, string> | null {
  const out: Record<string, string> = {};
  for (const f of d.files) {
    const p = f.path.trim();
    const source = d.solution[f.path] ?? d.solution[p];
    if (f.role === "editable" && p && source !== undefined && source.trim()) out[p] = source;
  }
  return Object.keys(out).length ? out : null;
}

/** The files a "Chạy test với lời giải mẫu" run starts from: editable files replaced by their solution. */
export function withSolution(d: ExerciseDraft): ExerciseDraft {
  const sol = solutionFiles(d) ?? {};
  return { ...d, files: d.files.map((f) => (f.role === "editable" && sol[f.path.trim()] !== undefined ? { ...f, content: sol[f.path.trim()] } : f)) };
}

function parseJsonObject(s: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(s);
    return isRecord(v) ? v : null;
  } catch {
    return null;
  }
}

/** `public_config` as learners receive it. Hidden tests and the program id are never part of it. */
export function publicConfig(d: ExerciseDraft): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (d.question_id) out.question_id = d.question_id;
  out.title = d.title.trim();
  out.description = d.description;
  out.program = { name: d.program_name.trim(), idl: parseJsonObject(d.idl) ?? {} };
  out.files = d.files.map((f) => ({ path: f.path.trim(), content: f.content, readonly: f.role !== "editable", language: f.language }));
  out.entry = d.entry;
  out.test_files = d.files.filter((f) => f.role === "test").map((f) => f.path.trim());
  out.tests = d.tests.map((name) => ({ name: name.trim() }));
  out.hints = d.hints.map((h) => h.trim()).filter(Boolean);
  return out;
}

/** `official_tests`: one object per hidden test, `{ name, ...data }`. */
export function officialTests(d: ExerciseDraft): Record<string, unknown>[] {
  return d.hidden.map((t) => ({ ...(t.data.trim() ? (parseJsonObject(t.data) ?? {}) : {}), name: t.name.trim() }));
}

/** POST/PATCH body (lesson_id only on create). */
export function exerciseBody(d: ExerciseDraft, lessonId?: string): Record<string, unknown> {
  return {
    ...(lessonId ? { lesson_id: lessonId } : {}),
    title: d.title.trim(),
    program_id: d.program_id.trim() || null,
    public_config: publicConfig(d),
    official_tests: officialTests(d),
    solution_files: solutionFiles(d),
  };
}

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

/** Base58 that decodes to exactly 32 bytes (a Solana address), like the backend `programAddress`. */
export function isProgramAddress(v: string): boolean {
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v)) return false;
  let n = 0n;
  for (const c of v) n = n * 58n + BigInt(B58.indexOf(c));
  const leading = /^1*/.exec(v)?.[0].length ?? 0;
  return leading + (n === 0n ? 0 : Math.ceil(n.toString(16).length / 2)) === 32;
}

/** Path rule of the backend (`safePath`): relative, simple segments, no dot segments. */
export function isSafePath(v: string): boolean {
  return (
    v.length <= EXERCISE_LIMITS.path &&
    /^[A-Za-z0-9_][A-Za-z0-9_.-]*(\/[A-Za-z0-9_][A-Za-z0-9_.-]*)*$/.test(v) &&
    !v.split("/").some((p) => p === "." || p === ".." || ["__proto__", "prototype", "constructor"].includes(p))
  );
}

const bytes = (s: string) => new TextEncoder().encode(s).length;

export type ExerciseProblem = { field: string; message: string; /** Blocks the table write (not only publishing). */ save?: boolean };

/**
 * What blocks saving (`save: true`) or publishing, with the field it belongs to. Publishing follows the
 * backend bundle rules; the operator approval of the program and hidden tests is checked by the server only.
 */
export function exerciseProblems(d: ExerciseDraft): ExerciseProblem[] {
  const out: ExerciseProblem[] = [];
  const add = (field: string, message: string, save = false) => out.push({ field, message, save });
  const title = d.title.trim();
  if (!title) add("title", "Nhập tên bài Playground.", true);
  else if (title.length > EXERCISE_LIMITS.title) add("title", `Tên tối đa ${EXERCISE_LIMITS.title} ký tự.`, true);
  const pid = d.program_id.trim();
  if (pid && !isProgramAddress(pid)) add("program_id", "Program Id không phải địa chỉ Solana hợp lệ.", true);
  if (!pid) add("program_id", "Nhập Program Id trên devnet.");
  if (!d.question_id) add("question_id", "Chưa gắn với câu Bài code nào.");
  if (d.description.length > EXERCISE_LIMITS.description) add("description", `Mô tả tối đa ${EXERCISE_LIMITS.description.toLocaleString("vi-VN")} ký tự.`);
  if (!d.program_name.trim()) add("program_name", "Nhập tên chương trình.");
  else if (d.program_name.length > EXERCISE_LIMITS.programName) add("program_name", `Tên chương trình tối đa ${EXERCISE_LIMITS.programName} ký tự.`);
  const idl = parseJsonObject(d.idl);
  if (!idl) add("idl", "IDL phải là một object JSON.", true);
  else if (!parseIdl(idl)) add("idl", "IDL chưa đúng dạng Playground đọc được (instructions, accounts, errors với các kiểu được hỗ trợ).");

  if (!d.files.length) add("files", "Cần ít nhất một file mẫu.");
  if (d.files.length > EXERCISE_LIMITS.files) add("files", `Tối đa ${EXERCISE_LIMITS.files} file.`);
  const seen = new Set<string>();
  let total = 0;
  d.files.forEach((f, i) => {
    const p = f.path.trim();
    if (!isSafePath(p)) add(`files.${i}.path`, `File ${i + 1}: đường dẫn không hợp lệ (chữ, số, _ . - và /, không ".." ).`);
    else if (seen.has(p)) add(`files.${i}.path`, `File ${i + 1}: trùng đường dẫn ${p}.`);
    seen.add(p);
    const size = bytes(f.content);
    total += size;
    if (size > EXERCISE_LIMITS.fileBytes) add(`files.${i}.content`, `${p || `File ${i + 1}`}: tối đa 32 KB.`);
    if ((p.endsWith(".rs") || p.endsWith(".toml")) && f.role === "editable") add(`files.${i}.role`, `${p}: file Rust/TOML phải khoá (Rust không build trên web).`);
  });
  if (total > EXERCISE_LIMITS.totalBytes) add("files", "Tổng các file tối đa 64 KB.");
  const entry = d.files.find((f) => f.path.trim() === d.entry);
  if (!entry) add("entry", "Chọn file mở đầu tiên (entry).");
  else if (entry.role !== "editable") add("entry", "File mở đầu tiên phải là file sửa được.");
  if (!d.files.some((f) => f.role === "test")) add("files", "Cần ít nhất một file test (Khoá · test).");

  if (!d.tests.length) add("tests", "Cần ít nhất một test công khai.");
  if (d.tests.length > EXERCISE_LIMITS.tests) add("tests", `Tối đa ${EXERCISE_LIMITS.tests} test.`);
  const names = new Set<string>();
  d.tests.forEach((t, i) => {
    const n = t.trim();
    if (!n) add(`tests.${i}`, `Test ${i + 1} chưa có tên.`);
    else if (n.length > EXERCISE_LIMITS.testName) add(`tests.${i}`, `Test ${i + 1}: tối đa ${EXERCISE_LIMITS.testName} ký tự.`);
    else if (names.has(n)) add(`tests.${i}`, `Test ${i + 1}: trùng tên.`);
    names.add(n);
  });

  if (!d.hidden.length) add("hidden", "Cần bộ test ẩn (máy chủ chạy khi nộp).");
  else if (d.hidden.length !== d.tests.length) add("hidden", `Số test ẩn (${d.hidden.length}) phải bằng số test công khai (${d.tests.length}).`);
  d.hidden.forEach((t, i) => {
    if (!t.name.trim()) add(`hidden.${i}`, `Test ẩn ${i + 1} chưa có tên.`);
    if (t.data.trim() && !parseJsonObject(t.data)) add(`hidden.${i}`, `Test ẩn ${i + 1}: dữ liệu phải là object JSON.`, true);
  });
  if (d.hidden.length > 200) add("hidden", "Tối đa 200 test ẩn.", true);

  if (d.hints.length > EXERCISE_LIMITS.hints) add("hints", `Tối đa ${EXERCISE_LIMITS.hints} gợi ý.`);
  d.hints.forEach((h, i) => {
    if (h.length > EXERCISE_LIMITS.hint) add(`hints.${i}`, `Gợi ý ${i + 1}: tối đa ${EXERCISE_LIMITS.hint} ký tự.`);
  });

  // solution_files: the table write itself refuses these (422 field solution_files).
  const sol = solutionFiles(d);
  if (sol) {
    let solTotal = 0;
    for (const [p, source] of Object.entries(sol)) {
      if (!isSafePath(p)) add("solution", `Lời giải ${p}: đường dẫn không hợp lệ.`, true);
      const size = bytes(source);
      solTotal += size;
      if (size > EXERCISE_LIMITS.fileBytes) add("solution", `Lời giải ${p}: tối đa 32 KB.`, true);
    }
    if (Object.keys(sol).length > EXERCISE_LIMITS.files) add("solution", `Lời giải tối đa ${EXERCISE_LIMITS.files} file.`, true);
    if (solTotal > EXERCISE_LIMITS.totalBytes) add("solution", "Tổng lời giải tối đa 64 KB.", true);
  }
  return out;
}

export const sameExercise = (a: ExerciseDraft, b: ExerciseDraft) => JSON.stringify(exerciseBody(a)) === JSON.stringify(exerciseBody(b));

/* ---------- client ---------- */

function toExercise(v: unknown): AdminExercise | null {
  if (!isRecord(v)) return null;
  const eid = id(v.id);
  const lessonId = id(v.lesson_id);
  return eid && lessonId ? { id: eid, lesson_id: lessonId, draft: parseExerciseDraft(v) } : null;
}

export function adminExercisesApi(fetcher: ApiFetch) {
  const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });
  const one = async (p: Promise<unknown>) => {
    const parsed = toExercise(await p);
    if (!parsed) throw new Error("Phản hồi từ máy chủ không hợp lệ.");
    return parsed;
  };
  return {
    async get(exerciseId: string): Promise<AdminExercise | null> {
      const res: unknown = await fetcher(EXERCISE_PATHS_ADMIN.one(exerciseId));
      const first = isRecord(res) && Array.isArray(res.items) ? res.items[0] : undefined;
      return toExercise(first);
    },
    create: (lessonId: string, d: ExerciseDraft) => one(fetcher(EXERCISE_PATHS_ADMIN.create, json("POST", exerciseBody(d, lessonId)))),
    update: (exerciseId: string, d: ExerciseDraft) => one(fetcher(EXERCISE_PATHS_ADMIN.row(exerciseId), json("PATCH", exerciseBody(d)))),
    remove: (exerciseId: string) => fetcher(EXERCISE_PATHS_ADMIN.row(exerciseId), { method: "DELETE" }).then(() => undefined),
  };
}

/** Admin path of the Playground configuration (rewrite to /admin/exercise-edit); `new` creates one. */
export const exerciseEditPath = (courseId: string, lessonId: string, exerciseId: string | "new", questionId?: string) =>
  `/admin/courses/${encodeURIComponent(courseId)}/lessons/${encodeURIComponent(lessonId)}/exercises/${encodeURIComponent(exerciseId)}${questionId ? `?question=${encodeURIComponent(questionId)}` : ""}`;

export function exerciseRouteFromPath(pathname: string): { courseId: string; lessonId: string; exerciseId: string } | null {
  const m = /^(?:\/admin)?\/courses\/([^/]+)\/lessons\/([^/]+)\/exercises\/([^/]+)\/?$/.exec(pathname);
  if (!m) return null;
  try {
    return { courseId: decodeURIComponent(m[1]), lessonId: decodeURIComponent(m[2]), exerciseId: decodeURIComponent(m[3]) };
  } catch {
    return null;
  }
}

/** Short form of a long address for labels: "Cnt9xQ…8vQa". */
export const shortAddress = (a: string) => (a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);

/** One line for the question picker and lists. */
export const exerciseLabel = (title: string | null | undefined) => text(title) ?? "Bài Playground chưa có tên";
