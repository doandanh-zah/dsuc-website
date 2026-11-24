// Questions, chapter-test policy and code-question links in Admin (docs/BE-ACADEMY-AUTHORING.md §2 steps
// 4–5, §4, §5, §7):
//
//   GET    /admin/tables/questions?filter[lesson_id]=<id>&limit=100   → { items: AdminQuestionRow[] }
//   POST   /admin/tables/questions  { lesson_id, prompt, kind, options, correct_answer, explanation, sort_order } → 201
//   PATCH  /admin/tables/questions/<id>  (merged onto the stored row; lesson_id never changes)
//   DELETE /admin/tables/questions/<id> → 204 (409 `record_in_use` while an exercise points at it or it was published)
//   GET    /admin/tables/tests?filter[id]=<testLessonId>               → the policy row of a test lesson
//   PATCH  /admin/tables/tests/<testLessonId> { time_limit_minutes, pass_percent, max_attempts, cooldown_minutes, is_final }
//   GET    /admin/tables/exercises?filter[lesson_id]=<id>              → exercises a code question can link to
//   PATCH  /admin/tables/exercises/<id> { public_config }              (public_config.question_id = the question)
//
// Product decisions: question kinds are "Một đáp án" (choice, one correct id), "Chọn nhiều đáp án"
// (multi_choice, exact set of 1+ correct ids), "Điền" (text) and "Bài code". No shared bank:
// "Sao chép câu từ bài khác" POSTs a new question with this lesson's id. Answer keys and explanations
// exist only in this admin API.
// Backend #170 & #188: `shuffle_options` on `choice` and `multi_choice` questions, `shuffle_questions`,
// `questions_per_attempt` and the read-only `attempt_count` on tests. Nothing else is sent: the tables
// reject unknown fields.

import { normalizeAnswer, type AnswerResult, type Question } from "@/lib/academy/lesson";
import type { ApiFetch } from "@/lib/api/client";
import { id, isRecord, text } from "./parse";

export const ADMIN_QUESTION_PATHS = {
  list: (lessonId: string) => `/admin/tables/questions?filter[lesson_id]=${encodeURIComponent(lessonId)}&limit=100`,
  create: "/admin/tables/questions",
  question: (questionId: string) => `/admin/tables/questions/${encodeURIComponent(questionId)}`,
  test: (lessonId: string) => `/admin/tables/tests?filter[id]=${encodeURIComponent(lessonId)}&limit=1`,
  testRow: (lessonId: string) => `/admin/tables/tests/${encodeURIComponent(lessonId)}`,
  exercises: (lessonId: string) => `/admin/tables/exercises?filter[lesson_id]=${encodeURIComponent(lessonId)}&limit=100`,
  exercise: (exerciseId: string) => `/admin/tables/exercises/${encodeURIComponent(exerciseId)}`,
} as const;

export const QUESTION_LIMITS = {
  prompt: 20000,
  explanation: 20000,
  option: 4000,
  answer: 4000,
  answers: 20,
  /** Backend allows 2–20 options; the screen (Figma 147:5414) keeps 2–6. */
  minOptions: 2,
  maxOptions: 6,
  perLesson: 200,
} as const;

export type QuestionKind = "choice" | "multi_choice" | "text" | "code";
export const QUESTION_KINDS: readonly QuestionKind[] = ["choice", "multi_choice", "text", "code"];
export const QUESTION_KIND_LABELS: Record<QuestionKind, string> = {
  choice: "Một đáp án",
  multi_choice: "Chọn nhiều đáp án",
  text: "Điền",
  code: "Bài code",
};

export type Option = { id: string; text: string };

/** A question row as the admin API returns it (answer key included). */
export type AdminQuestionRow = {
  id: string;
  lesson_id: string;
  prompt: string;
  kind: QuestionKind;
  options: Option[] | null;
  correct_answer: string | string[] | null;
  explanation: string | null;
  sort_order: number | null;
  /** choice & multi_choice only: learners get the options in random order (server side). */
  shuffle_options: boolean;
};

const str = (v: unknown) => (typeof v === "string" ? v : "");

export function parseQuestionRow(v: unknown): AdminQuestionRow | null {
  if (!isRecord(v)) return null;
  const qid = id(v.id);
  const lessonId = id(v.lesson_id);
  const kind = QUESTION_KINDS.find((k) => k === v.kind);
  if (!qid || !lessonId || !kind) return null;
  const options = Array.isArray(v.options)
    ? v.options.filter(isRecord).map((o) => ({ id: id(o.id) ?? "", text: str(o.text) })).filter((o) => o.id)
    : null;
  const ca = v.correct_answer;
  const correct = typeof ca === "string" ? ca : Array.isArray(ca) ? ca.filter((x): x is string => typeof x === "string") : null;
  return {
    id: qid,
    lesson_id: lessonId,
    prompt: str(v.prompt),
    kind,
    options,
    correct_answer: correct,
    explanation: typeof v.explanation === "string" ? v.explanation : null,
    sort_order: typeof v.sort_order === "number" && Number.isFinite(v.sort_order) ? v.sort_order : null,
    shuffle_options: v.shuffle_options === true,
  };
}

/** Rows in display order: sort_order, then the order the API sent. */
export function sortQuestions(rows: AdminQuestionRow[]): AdminQuestionRow[] {
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => (a.r.sort_order ?? Number.MAX_SAFE_INTEGER) - (b.r.sort_order ?? Number.MAX_SAFE_INTEGER) || a.i - b.i)
    .map((x) => x.r);
}

/* ---------- editor draft ---------- */

export type QuestionDraft = {
  kind: QuestionKind;
  prompt: string;
  /** choice & multi_choice: options with stable ids ("a", "b" …). */
  options: Option[];
  /** choice: id of the one correct option. */
  correct: string | null;
  /** multi_choice: ids of all correct options (1+, unique). */
  correctMany: string[];
  /** text: every accepted answer (matching trims, collapses spaces, ignores case). */
  answers: string[];
  explanation: string;
  /** choice & multi_choice: "Xáo thứ tự phương án". */
  shuffle: boolean;
};

const isOptionKind = (kind: QuestionKind) => kind === "choice" || kind === "multi_choice";

export function emptyQuestion(kind: QuestionKind = "choice"): QuestionDraft {
  return {
    kind,
    prompt: "",
    options: isOptionKind(kind) ? [{ id: "a", text: "" }, { id: "b", text: "" }] : [],
    correct: null,
    correctMany: [],
    answers: kind === "text" ? [""] : [],
    explanation: "",
    shuffle: false,
  };
}

/** A stored row as an editor draft. A choice row with several accepted ids keeps the first (one answer only). */
export function questionDraft(row: AdminQuestionRow): QuestionDraft {
  const list = Array.isArray(row.correct_answer) ? row.correct_answer : row.correct_answer ? [row.correct_answer] : [];
  const optionIds = new Set((row.options ?? []).map((o) => o.id));
  return {
    kind: row.kind,
    prompt: row.prompt,
    options: isOptionKind(row.kind) ? (row.options ?? []).map((o) => ({ ...o })) : [],
    correct: row.kind === "choice" ? (list.find((x) => optionIds.has(x)) ?? null) : null,
    correctMany: row.kind === "multi_choice" ? [...new Set(list.filter((x) => optionIds.has(x)))] : [],
    answers: row.kind === "text" ? (list.length ? [...list] : [""]) : [],
    explanation: row.explanation ?? "",
    shuffle: isOptionKind(row.kind) && row.shuffle_options,
  };
}

/**
 * Switching the kind keeps the prompt and explanation; switching between choice and multi_choice also
 * carries options and shuffle_options across so authors do not lose typed choices.
 */
export function withKind(d: QuestionDraft, kind: QuestionKind): QuestionDraft {
  if (d.kind === kind) return d;
  if (isOptionKind(d.kind) && isOptionKind(kind)) {
    const options = d.options.length ? d.options.map((o) => ({ ...o })) : [{ id: "a", text: "" }, { id: "b", text: "" }];
    return {
      ...emptyQuestion(kind),
      prompt: d.prompt,
      explanation: d.explanation,
      options,
      shuffle: d.shuffle,
      correct: kind === "choice" ? (d.correctMany[0] ?? d.correct ?? null) : null,
      correctMany: kind === "multi_choice" ? (d.correct ? [d.correct] : [...d.correctMany]) : [],
    };
  }
  return { ...emptyQuestion(kind), prompt: d.prompt, explanation: d.explanation };
}

/** Next unused option id: a, b, … z, then o27, o28 … */
export function nextOptionId(options: Option[]): string {
  const taken = new Set(options.map((o) => o.id));
  for (let i = 0; i < 26; i++) {
    const c = String.fromCharCode(97 + i);
    if (!taken.has(c)) return c;
  }
  let n = 27;
  while (taken.has(`o${n}`)) n += 1;
  return `o${n}`;
}

/**
 * The fields of a question in the wire shape of §4 (no lesson_id, no sort_order). Options and answers
 * are trimmed; empty text answers are dropped; one text answer is sent as a string, several as an array.
 */
export function questionFields(d: QuestionDraft): Record<string, unknown> {
  const base = { prompt: d.prompt.trim(), kind: d.kind, explanation: d.explanation.trim() || null };
  if (d.kind === "choice") {
    return { ...base, options: d.options.map((o) => ({ id: o.id, text: o.text.trim() })), correct_answer: d.correct, shuffle_options: d.shuffle };
  }
  if (d.kind === "multi_choice") {
    const optionIds = new Set(d.options.map((o) => o.id));
    const correct = [...new Set(d.correctMany.filter((oid) => optionIds.has(oid)))];
    return { ...base, options: d.options.map((o) => ({ id: o.id, text: o.text.trim() })), correct_answer: correct, shuffle_options: d.shuffle };
  }
  if (d.kind === "text") {
    const answers = d.answers.map((a) => a.trim()).filter(Boolean);
    return { ...base, options: null, correct_answer: answers.length === 1 ? answers[0] : answers, shuffle_options: false };
  }
  // shuffle_options is sent as false so a PATCH (merged onto the row) never keeps a stored true: 422 for non-choice.
  return { ...base, options: null, correct_answer: null, shuffle_options: false };
}

/** POST body for a new question of `lessonId`. */
export const createBody = (lessonId: string, d: QuestionDraft, sortOrder: number) => ({ lesson_id: lessonId, ...questionFields(d), sort_order: sortOrder });

/** "Sao chép câu từ bài khác": a new question for `lessonId` with the content of `row` (never shared). */
export const copyBody = (row: AdminQuestionRow, lessonId: string, sortOrder: number) => createBody(lessonId, questionDraft(row), sortOrder);

export type QuestionProblem = { field: string; message: string };

/** What the backend refuses for a question (§4), with the editor field it belongs to; empty when valid. */
export function questionProblems(d: QuestionDraft): QuestionProblem[] {
  const out: QuestionProblem[] = [];
  const add = (field: string, message: string) => out.push({ field, message });
  if (!d.prompt.trim()) add("prompt", "Nhập nội dung câu hỏi.");
  else if (d.prompt.length > QUESTION_LIMITS.prompt) add("prompt", `Tối đa ${QUESTION_LIMITS.prompt.toLocaleString("vi-VN")} ký tự.`);
  if (d.explanation.length > QUESTION_LIMITS.explanation) add("explanation", `Giải thích tối đa ${QUESTION_LIMITS.explanation.toLocaleString("vi-VN")} ký tự.`);
  if (d.kind === "choice" || d.kind === "multi_choice") {
    if (d.options.length < QUESTION_LIMITS.minOptions) add("options", `Cần ít nhất ${QUESTION_LIMITS.minOptions} phương án.`);
    if (d.options.length > QUESTION_LIMITS.maxOptions) add("options", `Tối đa ${QUESTION_LIMITS.maxOptions} phương án.`);
    d.options.forEach((o, i) => {
      if (!o.text.trim()) add(`options.${i}`, `Phương án ${String.fromCharCode(65 + i)} đang trống.`);
      else if (o.text.length > QUESTION_LIMITS.option) add(`options.${i}`, `Phương án ${String.fromCharCode(65 + i)} tối đa ${QUESTION_LIMITS.option} ký tự.`);
    });
    if (new Set(d.options.map((o) => o.id)).size !== d.options.length) add("options", "Mã phương án bị trùng.");
    if (d.kind === "choice") {
      if (!d.correct || !d.options.some((o) => o.id === d.correct)) add("correct_answer", "Đánh dấu một phương án đúng.");
    } else {
      const valid = [...new Set(d.correctMany.filter((x) => d.options.some((o) => o.id === x)))];
      if (valid.length === 0) add("correct_answer", "Đánh dấu ít nhất một phương án đúng.");
    }
  }
  if (d.kind === "text") {
    const answers = d.answers.map((a) => a.trim()).filter(Boolean);
    if (!answers.length) add("correct_answer", "Nhập ít nhất một đáp án được chấp nhận.");
    if (answers.length > QUESTION_LIMITS.answers) add("correct_answer", `Tối đa ${QUESTION_LIMITS.answers} đáp án.`);
    d.answers.forEach((a, i) => {
      if (a.length > QUESTION_LIMITS.answer) add(`answers.${i}`, `Đáp án ${i + 1} tối đa ${QUESTION_LIMITS.answer} ký tự.`);
    });
  }
  return out;
}

/** Same content as the stored row (decides "Lưu câu" and the leave-page guard). */
export const sameQuestion = (d: QuestionDraft, row: AdminQuestionRow) => JSON.stringify(questionFields(d)) === JSON.stringify(questionFields(questionDraft(row)));

/** One line for lists: kind and the prompt's first line. */
export function questionSummary(row: Pick<AdminQuestionRow, "prompt">): string {
  const first = row.prompt.trim().split("\n")[0] ?? "";
  return first.length > 140 ? `${first.slice(0, 139)}…` : first || "Câu chưa có nội dung";
}

/**
 * New `sort_order` values (1, 2, 3 …) for `ordered`; only rows whose value changes are returned,
 * so a drag sends the fewest PATCHes.
 */
export function reorderPatches(ordered: AdminQuestionRow[]): { id: string; sort_order: number }[] {
  return ordered.map((r, i) => ({ id: r.id, sort_order: i + 1 })).filter((p, i) => ordered[i].sort_order !== p.sort_order);
}

/* ---------- "Xem như học viên" ---------- */

/** Rows as the learner API would send them: no answer key, no explanation. */
export function learnerQuestions(rows: AdminQuestionRow[]): Question[] {
  return rows.map((r): Question =>
    r.kind === "choice" || r.kind === "multi_choice"
      ? { id: r.id, type: r.kind, prompt: r.prompt, options: (r.options ?? []).map((o) => ({ ...o })) }
      : r.kind === "text"
        ? { id: r.id, type: "text", prompt: r.prompt }
        : { id: r.id, type: "code", prompt: r.prompt, playground_url: null, test_count: null },
  );
}

function sameIdSet(given: unknown, expected: string[]): boolean {
  if (!Array.isArray(given) || given.length === 0 || expected.length === 0) return false;
  const givenSet = new Set(given);
  if (givenSet.size !== given.length) return false;
  const expectedSet = new Set(expected);
  if (givenSet.size !== expectedSet.size) return false;
  for (const x of expectedSet) if (!givenSet.has(x)) return false;
  return true;
}

/** Grades like the server (§4: choice by option id; multi_choice exact set match; text trimmed, spaces collapsed, case ignored). */
export function gradeLocally(rows: AdminQuestionRow[]) {
  return (questionId: string, answer: string | string[]): AnswerResult => {
    const row = rows.find((r) => r.id === questionId);
    const keys = !row?.correct_answer ? [] : Array.isArray(row.correct_answer) ? row.correct_answer : [row.correct_answer];
    const correct =
      row?.kind === "choice"
        ? typeof answer === "string" && keys.includes(answer)
        : row?.kind === "multi_choice"
          ? sameIdSet(answer, keys)
          : row?.kind === "text"
            ? typeof answer === "string" && keys.some((k) => normalizeAnswer(k) === normalizeAnswer(answer))
            : false;
    return { question_id: questionId, answer, correct, correct_answer: null, explanation: null };
  };
}

/* ---------- chapter test policy (§2 step 5) ---------- */

export type TestPolicy = {
  time_limit_minutes: number;
  pass_percent: number;
  max_attempts: number;
  cooldown_minutes: number;
  is_final: boolean;
  /** Server shuffles the question order for each new attempt. */
  shuffle_questions: boolean;
  /** Each new attempt draws N questions at random; null = all. */
  questions_per_attempt: number | null;
};

/** What the backend creates for a new test lesson. */
export const DEFAULT_TEST_POLICY: TestPolicy = {
  time_limit_minutes: 15,
  pass_percent: 70,
  max_attempts: 3,
  cooldown_minutes: 30,
  is_final: false,
  shuffle_questions: false,
  questions_per_attempt: null,
};

/** questions_per_attempt: 1–200 (backend), and no more than the questions of the test to publish. */
export const MAX_QUESTIONS_PER_ATTEMPT = 200;

export const POLICY_RANGES = {
  time_limit_minutes: [1, 1440],
  pass_percent: [0, 100],
  max_attempts: [1, 100],
  cooldown_minutes: [0, 10080],
} as const;

export type PolicyNumberField = keyof typeof POLICY_RANGES;

export function parseTestPolicy(v: unknown): TestPolicy | null {
  if (!isRecord(v)) return null;
  const num = (k: PolicyNumberField) => (typeof v[k] === "number" && Number.isInteger(v[k]) ? (v[k] as number) : DEFAULT_TEST_POLICY[k]);
  return {
    time_limit_minutes: num("time_limit_minutes"),
    pass_percent: num("pass_percent"),
    max_attempts: num("max_attempts"),
    cooldown_minutes: num("cooldown_minutes"),
    is_final: v.is_final === true,
    shuffle_questions: v.shuffle_questions === true,
    questions_per_attempt: typeof v.questions_per_attempt === "number" && Number.isInteger(v.questions_per_attempt) ? v.questions_per_attempt : null,
  };
}

/** Attempts learners already made (`attempt_count`, read-only); 0 when absent. */
export function parseAttemptCount(v: unknown): number {
  return isRecord(v) && typeof v.attempt_count === "number" && Number.isInteger(v.attempt_count) && v.attempt_count > 0 ? v.attempt_count : 0;
}

/** Text inputs of the policy form; numbers are checked against the backend ranges. */
export type PolicyForm = Record<PolicyNumberField, string> & {
  is_final: boolean;
  shuffle_questions: boolean;
  /** "" = every question. */
  questions_per_attempt: string;
};

export const policyForm = (p: TestPolicy): PolicyForm => ({
  time_limit_minutes: String(p.time_limit_minutes),
  pass_percent: String(p.pass_percent),
  max_attempts: String(p.max_attempts),
  cooldown_minutes: String(p.cooldown_minutes),
  is_final: p.is_final,
  shuffle_questions: p.shuffle_questions,
  questions_per_attempt: p.questions_per_attempt === null ? "" : String(p.questions_per_attempt),
});

const POLICY_LABELS: Record<PolicyNumberField, string> = {
  time_limit_minutes: "Thời gian",
  pass_percent: "Điểm đạt",
  max_attempts: "Số lượt tối đa",
  cooldown_minutes: "Chờ giữa lượt",
};

/** Errors by field; empty when the form can be saved. */
export function policyErrors(f: PolicyForm): Partial<Record<PolicyNumberField | "questions_per_attempt", string>> {
  const out: Partial<Record<PolicyNumberField | "questions_per_attempt", string>> = {};
  for (const k of Object.keys(POLICY_RANGES) as PolicyNumberField[]) {
    const [min, max] = POLICY_RANGES[k];
    const s = f[k].trim();
    const n = Number(s);
    if (!/^\d+$/.test(s) || n < min || n > max) out[k] = `${POLICY_LABELS[k]} từ ${min} đến ${max.toLocaleString("vi-VN")}.`;
  }
  const per = f.questions_per_attempt.trim();
  if (per && (!/^\d+$/.test(per) || Number(per) < 1 || Number(per) > MAX_QUESTIONS_PER_ATTEMPT)) {
    out.questions_per_attempt = `Số câu mỗi lượt từ 1 đến ${MAX_QUESTIONS_PER_ATTEMPT}, hoặc để trống (tất cả).`;
  }
  return out;
}

/** Publishing refuses a draw larger than the questions of the test (422 invalid_course). */
export function drawProblem(f: PolicyForm, questionCount: number): string | null {
  const per = Number(f.questions_per_attempt.trim());
  return f.questions_per_attempt.trim() && per > questionCount ? `Số câu mỗi lượt (${per}) lớn hơn số câu của bài test (${questionCount}).` : null;
}

/** PATCH body: the writable policy fields (never the read-only attempt_count). */
export function policyBody(f: PolicyForm): TestPolicy {
  return {
    time_limit_minutes: Number(f.time_limit_minutes),
    pass_percent: Number(f.pass_percent),
    max_attempts: Number(f.max_attempts),
    cooldown_minutes: Number(f.cooldown_minutes),
    is_final: f.is_final,
    shuffle_questions: f.shuffle_questions,
    questions_per_attempt: f.questions_per_attempt.trim() ? Number(f.questions_per_attempt.trim()) : null,
  };
}

/* ---------- exercises (code questions) ---------- */

export type AdminExerciseRow = {
  id: string;
  lesson_id: string;
  title: string;
  program_id: string | null;
  public_config: Record<string, unknown>;
  /** Question this exercise grades (public_config.question_id). */
  question_id: string | null;
  /** Public test count, for the picker label. */
  test_count: number;
};

export function parseExerciseRow(v: unknown): AdminExerciseRow | null {
  if (!isRecord(v)) return null;
  const eid = id(v.id);
  const lessonId = id(v.lesson_id);
  if (!eid || !lessonId) return null;
  const config = isRecord(v.public_config) ? v.public_config : {};
  return {
    id: eid,
    lesson_id: lessonId,
    title: text(v.title) ?? "Bài Playground",
    program_id: text(v.program_id),
    public_config: config,
    question_id: id(config.question_id),
    test_count: Array.isArray(config.tests) ? config.tests.length : 0,
  };
}

/**
 * public_config pointing at `questionId`; every other key is kept. Only for an exercise without a link:
 * the backend refuses to change or remove `question_id` once set (409 `id_conflict`).
 */
export function linkedConfig(config: Record<string, unknown>, questionId: string | null): Record<string, unknown> {
  const next = { ...config };
  if (questionId) next.question_id = questionId;
  else delete next.question_id;
  return next;
}

/* ---------- client ---------- */

function items(res: unknown): unknown[] {
  return isRecord(res) && Array.isArray(res.items) ? res.items : [];
}

export function adminQuestionsApi(fetcher: ApiFetch) {
  const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });
  const row = async (p: Promise<unknown>) => {
    const parsed = parseQuestionRow(await p);
    if (!parsed) throw new Error("Phản hồi từ máy chủ không hợp lệ.");
    return parsed;
  };
  return {
    list: async (lessonId: string) => sortQuestions(items(await fetcher(ADMIN_QUESTION_PATHS.list(lessonId))).map(parseQuestionRow).filter((r): r is AdminQuestionRow => r !== null)),
    create: (lessonId: string, d: QuestionDraft, sortOrder: number) => row(fetcher(ADMIN_QUESTION_PATHS.create, json("POST", createBody(lessonId, d, sortOrder)))),
    copy: (source: AdminQuestionRow, lessonId: string, sortOrder: number) => row(fetcher(ADMIN_QUESTION_PATHS.create, json("POST", copyBody(source, lessonId, sortOrder)))),
    update: (questionId: string, d: QuestionDraft) => row(fetcher(ADMIN_QUESTION_PATHS.question(questionId), json("PATCH", questionFields(d)))),
    setOrder: (questionId: string, sortOrder: number) => row(fetcher(ADMIN_QUESTION_PATHS.question(questionId), json("PATCH", { sort_order: sortOrder }))),
    remove: (questionId: string) => fetcher(ADMIN_QUESTION_PATHS.question(questionId), { method: "DELETE" }).then(() => undefined),
    /** The policy of a test lesson and how many attempts learners already made. */
    policy: async (lessonId: string) => {
      const row = items(await fetcher(ADMIN_QUESTION_PATHS.test(lessonId)))[0];
      return { policy: parseTestPolicy(row) ?? DEFAULT_TEST_POLICY, attempt_count: parseAttemptCount(row) };
    },
    savePolicy: async (lessonId: string, f: PolicyForm) => {
      const row: unknown = await fetcher(ADMIN_QUESTION_PATHS.testRow(lessonId), json("PATCH", policyBody(f)));
      return { policy: parseTestPolicy(row) ?? policyBody(f), attempt_count: parseAttemptCount(row) };
    },
    exercises: async (lessonId: string) => items(await fetcher(ADMIN_QUESTION_PATHS.exercises(lessonId))).map(parseExerciseRow).filter((r): r is AdminExerciseRow => r !== null),
    /** Deletes an exercise (the only way to free its question: the link cannot be changed). */
    removeExercise: (exerciseId: string) => fetcher(ADMIN_QUESTION_PATHS.exercise(exerciseId), { method: "DELETE" }).then(() => undefined),
    link: async (exercise: AdminExerciseRow, questionId: string | null) =>
      parseExerciseRow(await fetcher(ADMIN_QUESTION_PATHS.exercise(exercise.id), json("PATCH", { public_config: linkedConfig(exercise.public_config, questionId) }))),
  };
}
