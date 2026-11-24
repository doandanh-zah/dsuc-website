// Mock of /admin/tables/questions, /admin/tables/tests and /admin/tables/exercises over the course
// catalog (./mock-academy-store.ts), with the checks of docs/BE-ACADEMY-AUTHORING.md §4–§7. Answer keys
// live only here (the admin side); the learner mock keeps its own public questions
// (./mock-academy-content.ts) and never reads these rows.

import { isSafePath } from "@/lib/admin/exercise-config";
import { POLICY_RANGES, type PolicyNumberField } from "@/lib/admin/lesson-questions";
import { ApiError } from "./errors";
import { writeAudit } from "./mock-admin";
import { isExerciseApproved } from "./mock-admin-exercise-approvals";
import { readCatalog, writeCatalog, type MockCatalog, type StoredCourse } from "./mock-academy-store";
import type { Me } from "./types";

export type MockQuestionRow = {
  id: string;
  lesson_id: string;
  prompt: string;
  kind: "choice" | "multi_choice" | "text" | "code";
  options: { id: string; text: string }[] | null;
  correct_answer: string | string[] | null;
  explanation: string | null;
  sort_order: number | null;
  shuffle_options?: boolean;
};
export type MockTestPolicy = {
  time_limit_minutes: number;
  pass_percent: number;
  max_attempts: number;
  cooldown_minutes: number;
  is_final: boolean;
  shuffle_questions?: boolean;
  questions_per_attempt?: number | null;
};
export type MockExerciseRow = {
  id: string;
  lesson_id: string;
  title: string;
  cluster: "devnet";
  program_id: string | null;
  public_config: Record<string, unknown>;
  official_tests: unknown;
  /** Admin-only reference solution; never copied into public_config or the learner payload. */
  solution_files?: Record<string, string> | null;
  created_by?: { id: string; display_name: string | null } | null;
  created_via_agent?: { client_id: string; client_name: string } | null;
  updated_at?: string;
};

const DEFAULT_POLICY: MockTestPolicy = { time_limit_minutes: 15, pass_percent: 70, max_attempts: 3, cooldown_minutes: 30, is_final: false, shuffle_questions: false, questions_per_attempt: null };

/** Seeded learner attempts (read-only `attempt_count`), so the editor shows its warning. */
const MOCK_ATTEMPTS: Record<string, number> = { "l-2-t": 31 };

/** Seeded admin rows for Rust & Anchor (c-1), so the screens have something to show. */
function seed(courseId: string): { questions: MockQuestionRow[]; exercises: MockExerciseRow[] } {
  if (courseId !== "c-1") return { questions: [], exercises: [] };
  const q = (id: string, lesson: string, n: number, rest: Omit<MockQuestionRow, "id" | "lesson_id" | "sort_order">): MockQuestionRow => ({ id, lesson_id: lesson, sort_order: n, ...rest });
  return {
    questions: [
      q("aq-2-2-1", "l-2-2", 1, {
        prompt: "token::mint_to cần account nào ký?",
        kind: "choice",
        options: [
          { id: "a", text: "Người nhận token" },
          { id: "b", text: "Mint authority" },
          { id: "c", text: "Token Program" },
        ],
        correct_answer: "b",
        explanation: "Chỉ mint authority được phép tạo thêm token.",
      }),
      q("aq-2-2-2", "l-2-2", 2, {
        prompt: "Những account nào cần có trong lệnh token::mint_to?",
        kind: "multi_choice",
        options: [
          { id: "a", text: "mint" },
          { id: "b", text: "to (token account nhận)" },
          { id: "c", text: "authority (mint authority)" },
          { id: "d", text: "validator" },
        ],
        correct_answer: ["a", "b", "c"],
        explanation: "token::MintTo nhận mint, to và authority.",
        shuffle_options: true,
      }),
      q("aq-3-3-1", "l-3-3", 1, {
        prompt: "PDA được suy ra từ seeds và gì?",
        kind: "choice",
        options: [
          { id: "a", text: "Program id" },
          { id: "b", text: "Ví người dùng" },
        ],
        correct_answer: "a",
        explanation: null,
      }),
      q("aq-3-3-2", "l-3-3", 2, { prompt: "Hàm tìm PDA và bump trong Anchor client tên là gì?", kind: "text", options: null, correct_answer: ["findProgramAddressSync", "findProgramAddress"], explanation: null }),
      q("aq-2-t-1", "l-2-t", 1, {
        prompt: "Account nào giữ tổng cung của token?",
        kind: "choice",
        options: [
          { id: "a", text: "Mint account" },
          { id: "b", text: "Token account" },
        ],
        correct_answer: "a",
        explanation: null,
      }),
      q("aq-2-t-2", "l-2-t", 2, { prompt: "Viết tắt của Associated Token Account?", kind: "text", options: null, correct_answer: "ATA", explanation: null }),
    ],
    exercises: [
      {
        id: "ex-counter-limit",
        lesson_id: "l-3-3",
        title: "Counter có giới hạn",
        cluster: "devnet",
        program_id: "Cnt9xQhVwuGFH4XbpTu1sSKs3ozjc6ggSuAGpkBPf8vQ",
        public_config: {
          title: "Counter có giới hạn",
          description: "Gọi increment cho tới khi counter đạt 1000; khi đầy, chương trình trả lỗi CounterFull. Bắt lỗi đó và báo \"Counter đã đầy\".",
          program: {
            name: "counter",
            idl: {
              instructions: [{ name: "increment", discriminator: [11, 18, 104, 9, 104, 174, 59, 33], accounts: [{ name: "counter", writable: true, signer: false, address: null }], args: [] }],
              accounts: [{ name: "Counter", discriminator: [255, 176, 4, 245, 188, 253, 124, 25], fields: [{ name: "count", type: "u64" }] }],
              errors: [{ code: 6000, name: "CounterFull", msg: "Counter đã đầy" }],
            },
          },
          files: [
            { path: "client/increment.ts", content: "export async function increment(program, counterPda) {\n  try {\n    const sig = await program.methods.increment()\n      .accounts({ counter: counterPda }).rpc();\n    return { ok: true, sig };\n  } catch (e) {\n    // TODO: nhận ra lỗi CounterFull\n    throw e;\n  }\n}\n", readonly: false, language: "typescript" },
            { path: "client/setup.ts", content: "export const COUNTER_SEED = \"counter\";\n", readonly: false, language: "typescript" },
            { path: "program/lib.rs", content: "// Chương trình đã deploy sẵn trên devnet.\nuse anchor_lang::prelude::*;\n", readonly: true, language: "rust" },
            { path: "tests/counter.test.ts", content: "// Test công khai chạy trên trình duyệt.\n", readonly: true, language: "typescript" },
            { path: "README.md", content: "# Counter có giới hạn\n\nĐọc lỗi Anchor trong e.error.errorCode.code.\n", readonly: true, language: "markdown" },
          ],
          entry: "client/increment.ts",
          test_files: ["tests/counter.test.ts"],
          tests: [{ name: "gọi increment khi count < 1000" }, { name: "trả về signature giao dịch" }, { name: "báo \"Counter đã đầy\" khi count = 1000" }],
          hints: ["Đọc lỗi Anchor trong e.error.errorCode.code.", "CounterFull xảy ra khi count đạt 1000."],
        },
        official_tests: [
          { name: "trạng thái on-chain: count tăng đúng 1" },
          { name: "không gửi giao dịch tới mainnet" },
          { name: "báo lỗi CounterFull đúng thông điệp" },
        ],
        created_by: { id: "u-minh", display_name: "Nguyễn Minh Anh" },
        created_via_agent: { client_id: "ag-dsuc-author", client_name: "DSUC Author Bot" },
        updated_at: "2026-11-23T08:15:00.000Z",
      },
      // Queue of "Duyệt bài code": one approved by a President (mock-exercise-approvals.ts), one incomplete.
      {
        id: "ex-mint-cpi",
        lesson_id: "l-2-2",
        title: "Mint token qua CPI",
        cluster: "devnet",
        program_id: "Mint7rWv1P5kHq3JbN8cXyZaS2dFgT4uE6oLpMnQrUvW",
        public_config: {
          title: "Mint token qua CPI",
          description: "Gọi instruction mint_tokens để mint 100 token vào token account của ví playground.",
          program: {
            name: "mint_cpi",
            idl: {
              instructions: [{ name: "mintTokens", discriminator: [59, 132, 24, 246, 122, 39, 8, 243], accounts: [{ name: "mint", writable: true, signer: false, address: null }], args: [{ name: "amount", type: "u64" }] }],
              accounts: [],
              errors: [],
            },
          },
          files: [
            { path: "client/mint.ts", content: "export async function mint(program, mint) {\n  // Gọi program.methods.mintTokens(new BN(100))\n}\n", readonly: false, language: "typescript" },
            { path: "tests/mint.test.ts", content: "// Test công khai chạy trên trình duyệt.\n", readonly: true, language: "typescript" },
          ],
          entry: "client/mint.ts",
          test_files: ["tests/mint.test.ts"],
          tests: [{ name: "mint đúng 100 token" }],
          hints: [],
        },
        official_tests: [{ name: "số dư token account tăng 100", expect: { delta: 100 } }],
        created_by: { id: "u-danh", display_name: "Đoàn Thành Danh" },
        created_via_agent: null,
        updated_at: "2026-11-22T14:20:00.000Z",
      },
      {
        id: "ex-sol-transfer",
        lesson_id: "l-2-3",
        title: "Chuyển SOL bằng client",
        cluster: "devnet",
        program_id: null,
        public_config: {
          title: "Chuyển SOL bằng client",
          description: "Chuyển 0,01 SOL devnet từ ví playground sang một địa chỉ cho trước.",
          program: { name: "system", idl: { instructions: [], accounts: [], errors: [] } },
          files: [{ path: "client/transfer.ts", content: "export async function transfer() {}\n", readonly: false, language: "typescript" }],
          entry: "client/transfer.ts",
          test_files: [],
          tests: [],
          hints: [],
        },
        official_tests: [],
        created_by: { id: "u-khoa", display_name: "Trần Minh Khoa" },
        created_via_agent: null,
        updated_at: "2026-11-21T09:30:00.000Z",
      },
    ],
  };
}

function questionsOf(c: StoredCourse): MockQuestionRow[] {
  return c.questions ?? seed(c.id).questions;
}
export function exercisesOf(c: StoredCourse): MockExerciseRow[] {
  return c.exercises ?? seed(c.id).exercises;
}

function body(init: RequestInit | undefined): Record<string, unknown> {
  try {
    const parsed: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch {
    // fall through
  }
  throw new ApiError(400, "bad_request", "Body không hợp lệ (mock).");
}

const invalid = (field: string, message = "Giá trị không hợp lệ (mock).") => new ApiError(422, "invalid_field", message, field);

function draftLessonOwner(catalog: MockCatalog, lessonId: string): { index: number; kind: string } | null {
  for (let i = 0; i < catalog.courses.length; i++) {
    for (const ch of catalog.courses[i].draft.chapters) {
      const l = ch.lessons.find((x) => x.id === lessonId);
      if (l) return { index: i, kind: l.kind };
    }
  }
  return null;
}

/** §4 checks for one question; throws 422 with the field. */
export function checkQuestion(q: Pick<MockQuestionRow, "prompt" | "kind" | "options" | "correct_answer" | "explanation" | "shuffle_options">): void {
  if (q.shuffle_options != null && typeof q.shuffle_options !== "boolean") throw invalid("shuffle_options");
  if (q.shuffle_options && q.kind !== "choice" && q.kind !== "multi_choice") throw invalid("shuffle_options");
  if (typeof q.prompt !== "string" || !q.prompt.trim() || q.prompt.length > 20000) throw invalid("prompt");
  if (!["choice", "multi_choice", "text", "code"].includes(q.kind)) throw invalid("kind");
  if (q.explanation != null && (typeof q.explanation !== "string" || q.explanation.length > 20000)) throw invalid("explanation");
  const keys = q.correct_answer == null ? [] : Array.isArray(q.correct_answer) ? q.correct_answer : [q.correct_answer];
  if (q.kind === "code") {
    if (q.options != null) throw invalid("options");
    if (q.correct_answer != null) throw invalid("correct_answer");
    return;
  }
  if (q.kind === "multi_choice") {
    const options = q.options;
    if (!Array.isArray(options) || options.length < 2 || options.length > 20) throw invalid("options");
    const ids = options.map((o) => o?.id);
    if (ids.some((x) => typeof x !== "string" || !x || x.length > 100) || new Set(ids).size !== ids.length) throw invalid("options");
    if (options.some((o) => typeof o.text !== "string" || !o.text.trim() || o.text.length > 4000)) throw invalid("options");
    if (!Array.isArray(q.correct_answer) || !keys.length || keys.length > 20) throw invalid("correct_answer");
    if (keys.some((k) => typeof k !== "string" || !k.trim() || k.length > 4000) || new Set(keys).size !== keys.length) throw invalid("correct_answer");
    if (keys.some((k) => !ids.includes(k))) throw invalid("correct_answer");
    return;
  }
  if (!keys.length || keys.length > 20 || keys.some((k) => typeof k !== "string" || !k.trim() || k.length > 4000)) throw invalid("correct_answer");
  if (q.kind === "text") {
    if (q.options != null) throw invalid("options");
    return;
  }
  const options = q.options;
  if (!Array.isArray(options) || options.length < 2 || options.length > 20) throw invalid("options");
  const ids = options.map((o) => o?.id);
  if (ids.some((x) => typeof x !== "string" || !x || x.length > 100) || new Set(ids).size !== ids.length) throw invalid("options");
  if (options.some((o) => typeof o.text !== "string" || !o.text.trim() || o.text.length > 4000)) throw invalid("options");
  if (keys.some((k) => !ids.includes(k))) throw invalid("options");
}

const QUESTION_FIELDS = ["id", "lesson_id", "prompt", "kind", "options", "correct_answer", "explanation", "sort_order", "shuffle_options"];
// attempt_count is read-only: sending it is an unknown field, like the backend.
const TEST_FIELDS = ["id", "time_limit_minutes", "pass_percent", "max_attempts", "cooldown_minutes", "is_final", "shuffle_questions", "questions_per_attempt"];
const EXERCISE_FIELDS = ["id", "lesson_id", "title", "program_id", "public_config", "official_tests", "solution_files"];

function unknownFields(input: Record<string, unknown>, allowed: string[]) {
  for (const k of Object.keys(input)) if (!allowed.includes(k)) throw new ApiError(422, "unknown_field", `Không có cột ${k}.`, k);
}

function page<T>(rows: T[], params: URLSearchParams) {
  const offset = Math.max(0, Number(params.get("cursor")) || 0);
  const limit = Math.min(100, Math.max(1, Number(params.get("limit")) || 20));
  return { items: rows.slice(offset, offset + limit), next_cursor: offset + limit < rows.length ? String(offset + limit) : null, total: rows.length };
}

function touch(catalog: MockCatalog, index: number, patch: Partial<StoredCourse>) {
  catalog.courses[index] = { ...catalog.courses[index], ...patch, content_changed: true, updated_at: new Date().toISOString() };
  writeCatalog(catalog);
}

function questions(method: string, rowId: string | null, params: URLSearchParams, init: RequestInit | undefined, me: Me): unknown {
  const catalog = readCatalog();
  if (!rowId && method === "GET") {
    const lesson = params.get("filter[lesson_id]");
    const all = catalog.courses.flatMap(questionsOf).filter((q) => !lesson || q.lesson_id === lesson);
    return page(all, params);
  }
  if (!rowId && method === "POST") {
    const input = body(init);
    unknownFields(input, QUESTION_FIELDS);
    const lessonId = typeof input.lesson_id === "string" ? input.lesson_id : "";
    const owner = draftLessonOwner(catalog, lessonId);
    if (!owner) throw invalid("lesson_id");
    const course = catalog.courses[owner.index];
    const list = questionsOf(course);
    if (list.filter((q) => q.lesson_id === lessonId).length >= 200) throw invalid("lesson_id", "Tối đa 200 câu mỗi bài.");
    const row: MockQuestionRow = {
      id: globalThis.crypto?.randomUUID?.() ?? `q-${Date.now().toString(36)}`,
      lesson_id: lessonId,
      prompt: input.prompt as string,
      kind: input.kind as MockQuestionRow["kind"],
      options: (input.options ?? null) as MockQuestionRow["options"],
      correct_answer: (input.correct_answer ?? null) as MockQuestionRow["correct_answer"],
      explanation: (input.explanation ?? null) as string | null,
      sort_order: typeof input.sort_order === "number" ? input.sort_order : null,
      shuffle_options: (input.shuffle_options ?? false) as boolean,
    };
    checkQuestion(row);
    touch(catalog, owner.index, { questions: [...list, row] });
    writeAudit({ actor_user_id: me.id, action: "create", table_name: "questions", record_id: row.id, before: null, after: { ...row } });
    return row;
  }
  if (!rowId) return undefined;
  const index = catalog.courses.findIndex((c) => questionsOf(c).some((q) => q.id === rowId));
  if (index === -1) throw new ApiError(404, "not_found", "Không tìm thấy câu hỏi (mock).");
  const course = catalog.courses[index];
  const list = questionsOf(course);
  const before = list.find((q) => q.id === rowId)!;
  if (!draftLessonOwner(catalog, before.lesson_id)) throw new ApiError(409, "content_retained", "Bài đã gỡ khỏi bản nháp (mock).");
  if (method === "PATCH") {
    const input = body(init);
    unknownFields(input, QUESTION_FIELDS);
    if ("lesson_id" in input && input.lesson_id !== before.lesson_id) throw new ApiError(409, "id_conflict", "Không đổi được bài của câu hỏi (mock).");
    const after = { ...before, ...input, id: before.id, lesson_id: before.lesson_id } as MockQuestionRow;
    checkQuestion(after);
    touch(catalog, index, { questions: list.map((q) => (q.id === rowId ? after : q)) });
    writeAudit({ actor_user_id: me.id, action: "update", table_name: "questions", record_id: rowId, before: { ...before }, after: { ...after } });
    return after;
  }
  if (method === "DELETE") {
    if (exercisesOf(course).some((x) => x.public_config.question_id === rowId) || course.published_question_ids?.includes(rowId)) {
      throw new ApiError(409, "record_in_use", "Câu hỏi đang được dùng (mock).");
    }
    touch(catalog, index, { questions: list.filter((q) => q.id !== rowId) });
    writeAudit({ actor_user_id: me.id, action: "delete", table_name: "questions", record_id: rowId, before: { ...before }, after: null });
    return null;
  }
  return undefined;
}

function testRow(course: StoredCourse, lessonId: string) {
  const ch = course.draft.chapters.find((c) => c.lessons.some((l) => l.id === lessonId))!;
  const l = ch.lessons.find((x) => x.id === lessonId)!;
  return {
    id: lessonId,
    course_id: course.id,
    chapter_id: ch.id,
    title: l.title,
    ...DEFAULT_POLICY,
    ...course.tests?.[lessonId],
    attempt_count: MOCK_ATTEMPTS[lessonId] ?? 0,
  };
}

function tests(method: string, rowId: string | null, params: URLSearchParams, init: RequestInit | undefined, me: Me): unknown {
  const catalog = readCatalog();
  if (!rowId && method === "GET") {
    const only = params.get("filter[id]");
    const rows = catalog.courses.flatMap((c) =>
      c.draft.chapters.flatMap((ch) => ch.lessons.filter((l) => l.kind === "test" && (!only || l.id === only)).map((l) => testRow(c, l.id))),
    );
    return page(rows, params);
  }
  if (!rowId) return undefined;
  const owner = draftLessonOwner(catalog, rowId);
  if (!owner || owner.kind !== "test") throw new ApiError(404, "not_found", "Không tìm thấy bài test (mock).");
  if (method === "DELETE") throw new ApiError(409, "record_in_use", "Không xoá được dòng tests; bỏ bài khỏi cấu trúc (mock).");
  if (method !== "PATCH") return undefined;
  const input = body(init);
  unknownFields(input, TEST_FIELDS);
  const course = catalog.courses[owner.index];
  const before = { ...DEFAULT_POLICY, ...course.tests?.[rowId] };
  const after = { ...before };
  for (const k of Object.keys(POLICY_RANGES) as PolicyNumberField[]) {
    if (!(k in input)) continue;
    const v = input[k];
    const [min, max] = POLICY_RANGES[k];
    if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) throw invalid(k);
    after[k] = v;
  }
  if ("is_final" in input) {
    if (typeof input.is_final !== "boolean") throw invalid("is_final");
    after.is_final = input.is_final;
  }
  if ("shuffle_questions" in input) {
    if (typeof input.shuffle_questions !== "boolean") throw invalid("shuffle_questions");
    after.shuffle_questions = input.shuffle_questions;
  }
  if ("questions_per_attempt" in input) {
    const v = input.questions_per_attempt;
    if (v !== null && (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > 200)) throw invalid("questions_per_attempt");
    after.questions_per_attempt = v;
  }
  touch(catalog, owner.index, { tests: { ...course.tests, [rowId]: after } });
  writeAudit({ actor_user_id: me.id, action: "update", table_name: "tests", record_id: rowId, before: { ...before }, after: { ...after } });
  return testRow(catalog.courses[owner.index], rowId);
}

function checkExerciseInput(input: Record<string, unknown>) {
  if ("title" in input && (typeof input.title !== "string" || !input.title.trim() || input.title.length > 120)) throw invalid("title");
  if ("program_id" in input && input.program_id !== null && (typeof input.program_id !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(input.program_id))) {
    throw invalid("program_id");
  }
  if ("public_config" in input && (typeof input.public_config !== "object" || input.public_config === null || Array.isArray(input.public_config))) throw invalid("public_config");
  if ("official_tests" in input && (!Array.isArray(input.official_tests) || input.official_tests.length > 200)) throw invalid("official_tests");
  if ("solution_files" in input) checkSolution(input.solution_files);
}

/** Like the backend: the reference solution never reaches the audit log. */
function redact(row: MockExerciseRow): Record<string, unknown> {
  const { solution_files, ...rest } = row;
  return solution_files == null ? { ...rest } : { ...rest, solution_files: "[redacted]" };
}

const utf8 = (s: string) => new TextEncoder().encode(s).length;
/** Same shape and limits as a learner submission: 1–16 files, safe paths, ≤ 32 KiB each, ≤ 64 KiB total; null clears. */
function checkSolution(v: unknown) {
  if (v === null) return;
  if (typeof v !== "object" || Array.isArray(v) || v === undefined) throw invalid("solution_files");
  const entries = Object.entries(v as Record<string, unknown>);
  if (!entries.length || entries.length > 16) throw invalid("solution_files");
  let total = 0;
  for (const [path, source] of entries) {
    if (!isSafePath(path) || typeof source !== "string" || utf8(source) > 32768) throw invalid("solution_files");
    total += utf8(source);
  }
  if (total > 65536) throw invalid("solution_files");
}

function checkQuestionLink(catalog: MockCatalog, lessonId: string, config: Record<string, unknown>) {
  if (!Object.hasOwn(config, "question_id")) return;
  const qid = config.question_id;
  const ok = typeof qid === "string" && catalog.courses.some((c) => questionsOf(c).some((q) => q.id === qid && q.lesson_id === lessonId && q.kind === "code"));
  if (!ok) throw invalid("public_config.question_id");
}

function exercises(method: string, rowId: string | null, params: URLSearchParams, init: RequestInit | undefined, me: Me): unknown {
  const catalog = readCatalog();
  if (!rowId && method === "GET") {
    const lesson = params.get("filter[lesson_id]");
    const only = params.get("filter[id]");
    return page(catalog.courses.flatMap(exercisesOf).filter((x) => (!lesson || x.lesson_id === lesson) && (!only || x.id === only)), params);
  }
  if (!rowId && method === "POST") {
    const input = body(init);
    unknownFields(input, EXERCISE_FIELDS);
    const lessonId = typeof input.lesson_id === "string" ? input.lesson_id : "";
    const owner = draftLessonOwner(catalog, lessonId);
    if (!owner) throw invalid("lesson_id");
    checkExerciseInput({ title: input.title, ...input });
    const config = (input.public_config ?? {}) as Record<string, unknown>;
    checkQuestionLink(catalog, lessonId, config);
    const row: MockExerciseRow = {
      id: globalThis.crypto?.randomUUID?.() ?? `ex-${Date.now().toString(36)}`,
      lesson_id: lessonId,
      title: (input.title as string).trim(),
      cluster: "devnet",
      program_id: (input.program_id ?? null) as string | null,
      public_config: config,
      official_tests: input.official_tests ?? [],
      solution_files: (input.solution_files ?? null) as Record<string, string> | null,
      created_by: { id: me.id, display_name: me.display_name ?? null },
      created_via_agent: null,
      updated_at: new Date().toISOString(),
    };
    const course = catalog.courses[owner.index];
    touch(catalog, owner.index, { exercises: [...exercisesOf(course), row] });
    writeAudit({ actor_user_id: me.id, action: "create", table_name: "exercises", record_id: row.id, before: null, after: redact(row) });
    return row;
  }
  if (!rowId) return undefined;
  const index = catalog.courses.findIndex((c) => exercisesOf(c).some((x) => x.id === rowId));
  if (index === -1) throw new ApiError(404, "not_found", "Không tìm thấy bài Playground (mock).");
  const course = catalog.courses[index];
  const list = exercisesOf(course);
  const before = list.find((x) => x.id === rowId)!;
  if (method === "DELETE") {
    if (course.published_exercise_ids?.includes(rowId)) throw new ApiError(409, "record_in_use", "Bài Playground đã xuất bản (mock).");
    touch(catalog, index, { exercises: list.filter((x) => x.id !== rowId) });
    writeAudit({ actor_user_id: me.id, action: "delete", table_name: "exercises", record_id: rowId, before: redact(before), after: null });
    return null;
  }
  if (method !== "PATCH") return undefined;
  const input = body(init);
  unknownFields(input, EXERCISE_FIELDS);
  if ("lesson_id" in input && input.lesson_id !== before.lesson_id) throw new ApiError(409, "id_conflict", "Không chuyển bài Playground sang bài khác (mock).");
  checkExerciseInput(input);
  const after = {
    ...before,
    ...input,
    id: before.id,
    lesson_id: before.lesson_id,
    created_by: { id: me.id, display_name: me.display_name ?? null },
    created_via_agent: null,
    updated_at: new Date().toISOString(),
  } as MockExerciseRow;
  // Like the backend: once linked, the question of an exercise never changes or goes away.
  if (before.public_config.question_id !== undefined && after.public_config.question_id !== before.public_config.question_id) {
    throw new ApiError(409, "id_conflict", "Exercise question ownership is immutable (mock).");
  }
  if (after.public_config.question_id !== before.public_config.question_id) checkQuestionLink(catalog, before.lesson_id, after.public_config);
  touch(catalog, index, { exercises: list.map((x) => (x.id === rowId ? after : x)) });
  writeAudit({ actor_user_id: me.id, action: "update", table_name: "exercises", record_id: rowId, before: redact(before), after: redact(after) });
  return after;
}

/** /admin/tables/{questions|tests|exercises}…; `undefined` for other paths. */
export function mockAdminQuestionTables(method: string, pathname: string, params: URLSearchParams, init: RequestInit | undefined, me: Me): unknown {
  const m = /^\/admin\/tables\/(questions|tests|exercises)(?:\/([^/]+))?$/.exec(pathname);
  if (!m) return undefined;
  const rowId = m[2] ? decodeURIComponent(m[2]) : null;
  if (m[1] === "questions") return questions(method, rowId, params, init, me);
  if (m[1] === "tests") return tests(method, rowId, params, init, me);
  return exercises(method, rowId, params, init, me);
}

/**
 * Publish checks on questions (§5), run by the course publish: the first visible lesson with an invalid
 * question, a code question without exactly one exercise, any code question at all (the mock never has an
 * operator approval), or a new test without questions → 422 `invalid_course` with `field = lessons.<id>`.
 */
/** Exercises linked to a visible lesson's question at publish time (kept like published questions). */
export function publishedExerciseIds(course: StoredCourse, questionIds: string[]): string[] {
  return exercisesOf(course).filter((x) => questionIds.includes(String(x.public_config.question_id))).map((x) => x.id);
}

export function checkPublishQuestions(course: StoredCourse): string[] {
  const list = questionsOf(course);
  const exs = exercisesOf(course);
  const ids: string[] = [];
  for (const ch of course.draft.chapters) {
    for (const l of ch.lessons) {
      if (!l.visible) continue;
      const qs = list.filter((q) => q.lesson_id === l.id);
      const fail = (message: string) => new ApiError(422, "invalid_course", message, `lessons.${l.id}`);
      const isNew = !course.published?.chapters.some((c) => c.lessons.some((x) => x.id === l.id));
      if (l.kind === "test" && isNew && qs.length === 0) throw fail("Test lesson needs questions (mock).");
      const per = course.tests?.[l.id]?.questions_per_attempt;
      if (l.kind === "test" && per != null && per > qs.length) throw fail("questions_per_attempt exceeds the questions of the test (mock).");
      for (const q of qs) {
        try {
          checkQuestion(q);
        } catch {
          throw fail("Invalid question (mock).");
        }
        if (q.kind === "code") {
          const linked = exs.filter((x) => x.public_config.question_id === q.id);
          if (linked.length !== 1) throw fail("Code question needs exactly one matching exercise (mock).");
          if (!isExerciseApproved(linked[0])) throw fail("A President or Vice President must approve this exact program_id and official_tests in Admin (Exercise approvals) before the course can be published (mock).");
        }
        ids.push(q.id);
      }
    }
  }
  return ids;
}
