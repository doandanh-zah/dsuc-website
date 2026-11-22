// Mock of /admin/tables/questions, /admin/tables/tests and /admin/tables/exercises over the course
// catalog (./mock-academy-store.ts), with the checks of docs/BE-ACADEMY-AUTHORING.md §4–§7. Answer keys
// live only here (the admin side); the learner mock keeps its own public questions
// (./mock-academy-content.ts) and never reads these rows.

import { POLICY_RANGES, type PolicyNumberField } from "@/lib/admin/lesson-questions";
import { ApiError } from "./errors";
import { writeAudit } from "./mock-admin";
import { readCatalog, writeCatalog, type MockCatalog, type StoredCourse } from "./mock-academy-store";
import type { Me } from "./types";

export type MockQuestionRow = {
  id: string;
  lesson_id: string;
  prompt: string;
  kind: "choice" | "text" | "code";
  options: { id: string; text: string }[] | null;
  correct_answer: string | string[] | null;
  explanation: string | null;
  sort_order: number | null;
};
export type MockTestPolicy = { time_limit_minutes: number; pass_percent: number; max_attempts: number; cooldown_minutes: number; is_final: boolean };
export type MockExerciseRow = { id: string; lesson_id: string; title: string; cluster: "devnet"; program_id: string | null; public_config: Record<string, unknown>; official_tests: unknown };

const DEFAULT_POLICY: MockTestPolicy = { time_limit_minutes: 15, pass_percent: 70, max_attempts: 3, cooldown_minutes: 30, is_final: false };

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
        program_id: null,
        public_config: { description: "Tăng counter, không vượt giới hạn.", tests: [{ name: "Tăng 1" }, { name: "Không vượt 10" }, { name: "Chỉ owner" }] },
        official_tests: [],
      },
    ],
  };
}

function questionsOf(c: StoredCourse): MockQuestionRow[] {
  return c.questions ?? seed(c.id).questions;
}
function exercisesOf(c: StoredCourse): MockExerciseRow[] {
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
export function checkQuestion(q: Pick<MockQuestionRow, "prompt" | "kind" | "options" | "correct_answer" | "explanation">): void {
  if (typeof q.prompt !== "string" || !q.prompt.trim() || q.prompt.length > 20000) throw invalid("prompt");
  if (!["choice", "text", "code"].includes(q.kind)) throw invalid("kind");
  if (q.explanation != null && (typeof q.explanation !== "string" || q.explanation.length > 20000)) throw invalid("explanation");
  const keys = q.correct_answer == null ? [] : Array.isArray(q.correct_answer) ? q.correct_answer : [q.correct_answer];
  if (q.kind === "code") {
    if (q.options != null) throw invalid("options");
    if (q.correct_answer != null) throw invalid("correct_answer");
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

const QUESTION_FIELDS = ["id", "lesson_id", "prompt", "kind", "options", "correct_answer", "explanation", "sort_order"];
const TEST_FIELDS = ["id", "time_limit_minutes", "pass_percent", "max_attempts", "cooldown_minutes", "is_final"];
const EXERCISE_FIELDS = ["id", "lesson_id", "title", "program_id", "public_config", "official_tests"];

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
  return { id: lessonId, course_id: course.id, chapter_id: ch.id, title: l.title, ...(course.tests?.[lessonId] ?? DEFAULT_POLICY) };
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
  const before = course.tests?.[rowId] ?? DEFAULT_POLICY;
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
  touch(catalog, owner.index, { tests: { ...course.tests, [rowId]: after } });
  writeAudit({ actor_user_id: me.id, action: "update", table_name: "tests", record_id: rowId, before: { ...before }, after: { ...after } });
  return testRow(catalog.courses[owner.index], rowId);
}

function exercises(method: string, rowId: string | null, params: URLSearchParams, init: RequestInit | undefined, me: Me): unknown {
  const catalog = readCatalog();
  if (!rowId && method === "GET") {
    const lesson = params.get("filter[lesson_id]");
    return page(catalog.courses.flatMap(exercisesOf).filter((x) => !lesson || x.lesson_id === lesson), params);
  }
  if (!rowId) return undefined;
  const index = catalog.courses.findIndex((c) => exercisesOf(c).some((x) => x.id === rowId));
  if (index === -1) throw new ApiError(404, "not_found", "Không tìm thấy bài Playground (mock).");
  const list = exercisesOf(catalog.courses[index]);
  const before = list.find((x) => x.id === rowId)!;
  if (method !== "PATCH") return undefined;
  const input = body(init);
  unknownFields(input, EXERCISE_FIELDS);
  if ("public_config" in input && (typeof input.public_config !== "object" || input.public_config === null || Array.isArray(input.public_config))) throw invalid("public_config");
  const after = { ...before, ...input, id: before.id } as MockExerciseRow;
  touch(catalog, index, { exercises: list.map((x) => (x.id === rowId ? after : x)) });
  writeAudit({ actor_user_id: me.id, action: "update", table_name: "exercises", record_id: rowId, before: { ...before }, after: { ...after } });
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
      for (const q of qs) {
        try {
          checkQuestion(q);
        } catch {
          throw fail("Invalid question (mock).");
        }
        if (q.kind === "code") {
          if (exs.filter((x) => x.public_config.question_id === q.id).length !== 1) throw fail("Code question needs exactly one matching exercise (mock).");
          throw fail("Exercise needs operator approval (mock).");
        }
        ids.push(q.id);
      }
    }
  }
  return ids;
}
