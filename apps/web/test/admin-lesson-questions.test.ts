import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { questionWriteError } from "@/components/admin/lessons/questions-panel";
import { adminCoursesApi, newChapter, newLesson } from "@/lib/admin/courses";
import { adminLessonsApi } from "@/lib/admin/lesson-content";
import {
  ADMIN_QUESTION_PATHS,
  DEFAULT_TEST_POLICY,
  adminQuestionsApi,
  copyBody,
  createBody,
  emptyQuestion,
  gradeLocally,
  learnerQuestions,
  linkedConfig,
  nextOptionId,
  parseExerciseRow,
  parseQuestionRow,
  parseTestPolicy,
  policyBody,
  policyErrors,
  policyForm,
  questionDraft,
  questionFields,
  questionProblems,
  reorderPatches,
  sameQuestion,
  sortQuestions,
  withKind,
  type AdminQuestionRow,
  drawProblem,
  parseAttemptCount,
} from "@/lib/admin/lesson-questions";
import type { ApiFetch } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import { MOCK_ME_STORAGE_KEY, mockFetch, type MockIdentity } from "@/lib/api/mock";
import { readMockAudit } from "@/lib/api/mock-admin";

// docs/BE-ACADEMY-AUTHORING.md §2 step 4, verbatim.
const CHOICE_BODY = {
  lesson_id: "<quiz hoặc test lessonId>",
  prompt: "Chương trình Solana được viết bằng gì?",
  kind: "choice",
  options: [
    { id: "a", text: "Python" },
    { id: "b", text: "Rust" },
  ],
  correct_answer: "b",
  explanation: "Giải thích hiển thị sau khi nộp (hiện chưa trả cho học viên).",
  sort_order: 1,
  shuffle_options: true,
};

const row = (over: Partial<AdminQuestionRow> = {}): AdminQuestionRow => ({
  id: "q1",
  lesson_id: "l1",
  prompt: "Câu?",
  kind: "choice",
  options: [
    { id: "a", text: "A" },
    { id: "b", text: "B" },
  ],
  correct_answer: "a",
  explanation: null,
  sort_order: 1,
  shuffle_options: false,
  ...over,
});

describe("question drafts and wire shape (§4)", () => {
  it("round-trips the documented choice question exactly", () => {
    const parsed = parseQuestionRow({ id: "q", ...CHOICE_BODY })!;
    expect(createBody(CHOICE_BODY.lesson_id, questionDraft(parsed), 1)).toEqual(CHOICE_BODY);
  });

  it("serializes text and code questions as the backend requires", () => {
    const text = { ...emptyQuestion("text"), prompt: " Viết tắt? ", answers: [" ATA ", "", "Associated Token Account"] };
    expect(questionFields(text)).toEqual({ prompt: "Viết tắt?", kind: "text", explanation: null, options: null, correct_answer: ["ATA", "Associated Token Account"], shuffle_options: false });
    expect(questionFields({ ...text, answers: ["ATA", " "] }).correct_answer).toBe("ATA");
    expect(questionFields({ ...emptyQuestion("code"), prompt: "Chạy test" })).toEqual({ prompt: "Chạy test", kind: "code", explanation: null, options: null, correct_answer: null, shuffle_options: false });
  });

  it("sends shuffle_options true only for a choice question", () => {
    const choice = questionDraft(row({ shuffle_options: true }));
    expect(choice.shuffle).toBe(true);
    expect(questionFields(choice).shuffle_options).toBe(true);
    // Switching kind drops it: true on text/code is a 422 from the backend.
    expect(questionFields({ ...withKind(choice, "text"), answers: ["x"] }).shuffle_options).toBe(false);
    expect(questionFields({ ...choice, kind: "code" }).shuffle_options).toBe(false);
    expect(questionDraft(row({ kind: "text", options: null, shuffle_options: true })).shuffle).toBe(false);
    expect(parseQuestionRow({ ...CHOICE_BODY, id: "q", shuffle_options: "yes" })?.shuffle_options).toBe(false);
    expect(sameQuestion({ ...choice, shuffle: false }, row({ shuffle_options: true }))).toBe(false);
  });

  it("opens rows leniently, keeping one correct option", () => {
    const d = questionDraft(row({ correct_answer: ["zz", "b", "a"] }));
    expect(d.correct).toBe("b");
    expect(questionDraft(row({ kind: "text", options: null, correct_answer: null })).answers).toEqual([""]);
    expect(parseQuestionRow({ id: "x", lesson_id: "l", kind: "multi" })).toBeNull();
    expect(sortQuestions([row({ id: "b", sort_order: 2 }), row({ id: "n", sort_order: null }), row({ id: "a", sort_order: 1 })]).map((r) => r.id)).toEqual(["a", "b", "n"]);
  });

  it("keeps the prompt and explanation when the kind changes", () => {
    const d = withKind({ ...emptyQuestion("choice"), prompt: "P", explanation: "E", correct: "a" }, "text");
    expect(d).toEqual({ ...emptyQuestion("text"), prompt: "P", explanation: "E" });
  });

  it("lists what the backend would refuse, by field", () => {
    const fields = (d: Parameters<typeof questionProblems>[0]) => questionProblems(d).map((p) => p.field);
    expect(fields(emptyQuestion("choice"))).toEqual(["prompt", "options.0", "options.1", "correct_answer"]);
    expect(fields({ ...emptyQuestion("choice"), prompt: "x", options: [{ id: "a", text: "1" }], correct: "a" })).toEqual(["options"]);
    expect(fields({ ...emptyQuestion("text"), prompt: "x", answers: [" "] })).toEqual(["correct_answer"]);
    expect(fields({ ...emptyQuestion("code"), prompt: "x" })).toEqual([]);
    expect(fields({ ...emptyQuestion("code"), prompt: "x".repeat(20001) })).toEqual(["prompt"]);
  });

  it("gives new options unused ids and copies into the target lesson", () => {
    expect(nextOptionId([{ id: "a", text: "" }, { id: "c", text: "" }])).toBe("b");
    expect(copyBody(row({ lesson_id: "other", explanation: "E" }), "mine", 4)).toMatchObject({ lesson_id: "mine", sort_order: 4, prompt: "Câu?", correct_answer: "a", explanation: "E" });
    expect(sameQuestion(questionDraft(row()), row())).toBe(true);
    expect(sameQuestion({ ...questionDraft(row()), prompt: "khác" }, row())).toBe(false);
  });

  it("sends only the sort_order values that change", () => {
    const rows = [row({ id: "c", sort_order: 3 }), row({ id: "a", sort_order: 1 }), row({ id: "b", sort_order: 2 })];
    expect(reorderPatches(rows)).toEqual([
      { id: "c", sort_order: 1 },
      { id: "a", sort_order: 2 },
      { id: "b", sort_order: 3 },
    ]);
    expect(reorderPatches([row({ id: "a", sort_order: 1 }), row({ id: "b", sort_order: 2 })])).toEqual([]);
  });

  it("builds the learner preview without answer keys and grades like the server", () => {
    const rows = [row(), row({ id: "t", kind: "text", options: null, correct_answer: ["Find Program Address"] }), row({ id: "c", kind: "code", options: null, correct_answer: null })];
    const learner = learnerQuestions(rows);
    expect(JSON.stringify(learner)).not.toMatch(/correct|explanation/);
    expect(learner.map((q) => q.type)).toEqual(["choice", "text", "code"]);
    const grade = gradeLocally(rows);
    expect(grade("q1", "a").correct).toBe(true);
    expect(grade("q1", "b").correct).toBe(false);
    expect(grade("t", "  find   program ADDRESS ").correct).toBe(true);
    expect(grade("t", "x")).toEqual({ question_id: "t", answer: "x", correct: false, correct_answer: null, explanation: null });
  });

  it("round-trips multi_choice questions, validates them, and grades exact sets", () => {
    const mcRow = row({
      id: "mc1",
      kind: "multi_choice",
      options: [
        { id: "a", text: "Ed25519" },
        { id: "b", text: "SHA-1" },
        { id: "c", text: "PDA" },
      ],
      correct_answer: ["a", "c"],
      shuffle_options: true,
    });
    const draft = questionDraft(mcRow);
    expect(draft.correctMany).toEqual(["a", "c"]);
    expect(draft.shuffle).toBe(true);
    expect(questionFields(draft)).toEqual({
      prompt: "Câu?",
      kind: "multi_choice",
      explanation: null,
      options: [
        { id: "a", text: "Ed25519" },
        { id: "b", text: "SHA-1" },
        { id: "c", text: "PDA" },
      ],
      correct_answer: ["a", "c"],
      shuffle_options: true,
    });
    expect(questionProblems({ ...draft, correctMany: [] }).map((p) => p.field)).toEqual(["correct_answer"]);
    expect(copyBody(mcRow, "mine", 5)).toMatchObject({ lesson_id: "mine", kind: "multi_choice", correct_answer: ["a", "c"], shuffle_options: true, sort_order: 5 });
    const learner = learnerQuestions([mcRow]);
    expect(learner).toEqual([{ id: "mc1", type: "multi_choice", prompt: "Câu?", options: mcRow.options }]);
    const grade = gradeLocally([mcRow]);
    expect(grade("mc1", ["a", "c"]).correct).toBe(true);
    expect(grade("mc1", ["c", "a"]).correct).toBe(true);
    expect(grade("mc1", ["a"]).correct).toBe(false);
    expect(grade("mc1", ["a", "b", "c"]).correct).toBe(false);
    expect(grade("mc1", ["a", "a"]).correct).toBe(false);
    expect(grade("mc1", []).correct).toBe(false);
    expect(grade("mc1", "a").correct).toBe(false);
  });

  it("explains failed writes", () => {
    expect(questionWriteError(new ApiError(409, "record_in_use", "x")).message).toMatch(/không xoá được/);
    expect(questionWriteError(new ApiError(422, "invalid_field", "x", "options"))).toMatchObject({ field: "options" });
    expect(questionWriteError(new ApiError(409, "content_retained", "x")).message).toMatch(/chỉ còn để đọc/);
  });
});

describe("test policy and exercises", () => {
  it("checks the backend ranges (pass 0–100, time 1–1440, attempts 1–100, cooldown 0–10080)", () => {
    const f = policyForm(DEFAULT_TEST_POLICY);
    expect(policyErrors(f)).toEqual({});
    expect(policyErrors({ ...f, pass_percent: "0", cooldown_minutes: "0" })).toEqual({});
    expect(Object.keys(policyErrors({ ...f, pass_percent: "101", time_limit_minutes: "0", max_attempts: "1.5", cooldown_minutes: "10081" }))).toEqual([
      "time_limit_minutes",
      "pass_percent",
      "max_attempts",
      "cooldown_minutes",
    ]);
    expect(policyBody({ ...f, is_final: true })).toEqual({ ...DEFAULT_TEST_POLICY, is_final: true });
    expect(Object.keys(policyBody(f))).toEqual([
      "time_limit_minutes",
      "pass_percent",
      "max_attempts",
      "cooldown_minutes",
      "is_final",
      "shuffle_questions",
      "questions_per_attempt",
    ]);
    expect(parseTestPolicy({ pass_percent: 80, title: "x" })).toEqual({ ...DEFAULT_TEST_POLICY, pass_percent: 80 });
  });

  it("handles questions per attempt (1–200 or all), shuffling and the read-only attempt count", () => {
    const f = policyForm(DEFAULT_TEST_POLICY);
    expect(f.questions_per_attempt).toBe("");
    expect(policyBody(f).questions_per_attempt).toBeNull();
    expect(policyBody({ ...f, questions_per_attempt: " 5 ", shuffle_questions: true })).toMatchObject({ questions_per_attempt: 5, shuffle_questions: true });
    for (const bad of ["0", "201", "1.5", "-1", "abc"]) expect(policyErrors({ ...f, questions_per_attempt: bad })).toHaveProperty("questions_per_attempt");
    expect(policyErrors({ ...f, questions_per_attempt: "200" })).toEqual({});
    expect(drawProblem({ ...f, questions_per_attempt: "5" }, 4)).toContain("lớn hơn");
    expect(drawProblem({ ...f, questions_per_attempt: "4" }, 4)).toBeNull();
    expect(drawProblem(f, 0)).toBeNull();
    const stored = { ...DEFAULT_TEST_POLICY, shuffle_questions: true, questions_per_attempt: 10, attempt_count: 31 };
    expect(parseTestPolicy(stored)).toEqual({ ...DEFAULT_TEST_POLICY, shuffle_questions: true, questions_per_attempt: 10 });
    expect(parseAttemptCount(stored)).toBe(31);
    expect(parseAttemptCount({})).toBe(0);
    expect(JSON.stringify(policyBody(policyForm(parseTestPolicy(stored)!)))).not.toContain("attempt_count");
  });

  it("links a free exercise through public_config.question_id, keeping the rest", () => {
    const ex = parseExerciseRow({ id: "e", lesson_id: "l", title: "T", public_config: { tests: [{ name: "a" }], question_id: "old" } })!;
    expect(ex).toMatchObject({ question_id: "old", test_count: 1 });
    expect(linkedConfig(ex.public_config, "new")).toEqual({ tests: [{ name: "a" }], question_id: "new" });
    expect(linkedConfig(ex.public_config, null)).toEqual({ tests: [{ name: "a" }] });
    expect(ADMIN_QUESTION_PATHS.test("t 1")).toBe("/admin/tables/tests?filter[id]=t%201&limit=1");
  });
});

describe("mock /admin/tables/{questions,tests,exercises}", () => {
  const admin: MockIdentity = { did: "did:privy:admin" };
  let store: Map<string, string>;
  const fetcher: ApiFetch = (path, init) => mockFetch(path, init, admin) as never;
  const api = adminQuestionsApi(fetcher);
  const courses = adminCoursesApi(fetcher);
  const raw = (path: string, method: string, body?: unknown) => fetcher(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

  beforeEach(() => {
    store = new Map([[MOCK_ME_STORAGE_KEY, JSON.stringify({ role: "member", position: "president" })]]);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("creates, edits, reorders and deletes questions, counting a pending change", async () => {
    const before = await courses.get("c-1");
    expect((await api.list("l-3-3")).map((q) => q.id)).toEqual(["aq-3-3-1", "aq-3-3-2"]);
    const created = await api.create("l-3-3", { ...emptyQuestion("choice"), prompt: "Mới?", options: [{ id: "a", text: "1" }, { id: "b", text: "2" }], correct: "b" }, 3);
    expect(created).toMatchObject({ lesson_id: "l-3-3", correct_answer: "b", sort_order: 3 });
    expect((await courses.get("c-1")).pending_changes).toBe(before.pending_changes + 1);
    const edited = await api.update(created.id, { ...questionDraft(created), prompt: "Sửa?" });
    expect(edited.prompt).toBe("Sửa?");
    await api.setOrder(created.id, 0);
    expect((await api.list("l-3-3"))[0].id).toBe(created.id);
    await api.remove(created.id);
    expect((await api.list("l-3-3")).some((q) => q.id === created.id)).toBe(false);
    expect(readMockAudit().slice(0, 4).map((a) => `${a.table_name}.${a.action}`)).toEqual(["questions.delete", "questions.update", "questions.update", "questions.create"]);
  });

  it("refuses invalid questions like the backend", async () => {
    const base = { lesson_id: "l-3-3", prompt: "x", kind: "choice", options: [{ id: "a", text: "1" }, { id: "b", text: "2" }], correct_answer: "a" };
    await expect(raw(ADMIN_QUESTION_PATHS.create, "POST", { ...base, correct_answer: "z" })).rejects.toMatchObject({ status: 422, code: "invalid_field", field: "options" });
    await expect(raw(ADMIN_QUESTION_PATHS.create, "POST", { ...base, correct_answer: " " })).rejects.toMatchObject({ field: "correct_answer" });
    await expect(raw(ADMIN_QUESTION_PATHS.create, "POST", { ...base, kind: "text" })).rejects.toMatchObject({ field: "options" });
    await expect(raw(ADMIN_QUESTION_PATHS.create, "POST", { ...base, kind: "code", options: null })).rejects.toMatchObject({ field: "correct_answer" });
    await expect(raw(ADMIN_QUESTION_PATHS.create, "POST", { ...base, shuffle_options: true })).resolves.toMatchObject({ shuffle_options: true });
    await expect(raw(ADMIN_QUESTION_PATHS.create, "POST", { ...base, kind: "text", options: null, shuffle_options: true })).rejects.toMatchObject({ status: 422, field: "shuffle_options" });
    await expect(raw(ADMIN_QUESTION_PATHS.create, "POST", { ...base, shuffle_options: "true" })).rejects.toMatchObject({ field: "shuffle_options" });
    await expect(raw(ADMIN_QUESTION_PATHS.create, "POST", { ...base, unknown: 1 })).rejects.toMatchObject({ code: "unknown_field" });
    await expect(raw(ADMIN_QUESTION_PATHS.create, "POST", { ...base, lesson_id: "nope" })).rejects.toMatchObject({ field: "lesson_id" });
    await expect(raw(ADMIN_QUESTION_PATHS.create, "POST", { ...base, kind: "multi_choice", correct_answer: ["a", "b"], shuffle_options: true })).resolves.toMatchObject({
      kind: "multi_choice",
      correct_answer: ["a", "b"],
      shuffle_options: true,
    });
    await expect(raw(ADMIN_QUESTION_PATHS.create, "POST", { ...base, kind: "multi_choice", correct_answer: "a" })).rejects.toMatchObject({ status: 422, field: "correct_answer" });
    await expect(raw(ADMIN_QUESTION_PATHS.create, "POST", { ...base, kind: "multi_choice", correct_answer: [] })).rejects.toMatchObject({ status: 422, field: "correct_answer" });
    await expect(raw(ADMIN_QUESTION_PATHS.create, "POST", { ...base, kind: "multi_choice", correct_answer: ["a", "a"] })).rejects.toMatchObject({ status: 422, field: "correct_answer" });
    await expect(raw(ADMIN_QUESTION_PATHS.create, "POST", { ...base, kind: "multi_choice", correct_answer: ["a", "z"] })).rejects.toMatchObject({ status: 422, field: "correct_answer" });
    await expect(raw(ADMIN_QUESTION_PATHS.question("aq-3-3-1"), "PATCH", { lesson_id: "l-2-2" })).rejects.toMatchObject({ status: 409, code: "id_conflict" });
  });

  it("links a code question to an exercise and refuses deleting it while linked", async () => {
    const code = await api.create("l-3-3", { ...emptyQuestion("code"), prompt: "Counter" }, 3);
    const [ex] = await api.exercises("l-3-3");
    const linked = await api.link(ex, code.id);
    expect(linked?.question_id).toBe(code.id);
    await expect(api.remove(code.id)).rejects.toMatchObject({ status: 409, code: "record_in_use" });
    // Publishing a code question always needs operator approval.
    await expect(courses.publish("c-1")).rejects.toMatchObject({ status: 422, code: "invalid_course", field: "lessons.l-3-3" });
    // The link cannot be removed or moved (backend: 409 id_conflict); the exercise has to go first.
    await expect(api.link(linked!, null)).rejects.toMatchObject({ status: 409, code: "id_conflict" });
    await api.removeExercise(ex.id);
    await api.remove(code.id);
    await expect(courses.publish("c-1")).resolves.toMatchObject({ status: "published" });
    // Published questions cannot be deleted any more.
    await expect(api.remove("aq-3-3-1")).rejects.toMatchObject({ status: 409, code: "record_in_use" });
  });

  it("reads and saves a test policy within the ranges", async () => {
    expect(await api.policy("l-2-t")).toEqual({ policy: DEFAULT_TEST_POLICY, attempt_count: 31 });
    const saved = await api.savePolicy("l-2-t", { ...policyForm(DEFAULT_TEST_POLICY), pass_percent: "80", is_final: true, shuffle_questions: true, questions_per_attempt: "2" });
    expect(saved).toEqual({ policy: { ...DEFAULT_TEST_POLICY, pass_percent: 80, is_final: true, shuffle_questions: true, questions_per_attempt: 2 }, attempt_count: 31 });
    expect((await api.policy("l-2-t")).policy).toMatchObject({ pass_percent: 80, questions_per_attempt: 2 });
    await expect(raw(ADMIN_QUESTION_PATHS.testRow("l-2-t"), "PATCH", { pass_percent: 101 })).rejects.toMatchObject({ status: 422, field: "pass_percent" });
    for (const bad of [0, 201, 1.5, "5"]) {
      await expect(raw(ADMIN_QUESTION_PATHS.testRow("l-2-t"), "PATCH", { questions_per_attempt: bad })).rejects.toMatchObject({ status: 422, field: "questions_per_attempt" });
    }
    await expect(raw(ADMIN_QUESTION_PATHS.testRow("l-2-t"), "PATCH", { shuffle_questions: 1 })).rejects.toMatchObject({ field: "shuffle_questions" });
    await expect(raw(ADMIN_QUESTION_PATHS.testRow("l-2-t"), "PATCH", { attempt_count: 0 })).rejects.toMatchObject({ code: "unknown_field" });
    await expect(raw(ADMIN_QUESTION_PATHS.testRow("l-2-t"), "PATCH", { questions_per_attempt: null })).resolves.toMatchObject({ questions_per_attempt: null });
    await expect(raw(ADMIN_QUESTION_PATHS.testRow("l-2-t"), "DELETE")).rejects.toMatchObject({ status: 409, code: "record_in_use" });
  });

  it("refuses publishing a new test lesson without questions", async () => {
    const course = await courses.get("c-7");
    const test = { ...newLesson("test", "Test cuối"), visible: true };
    const chapters = [...course.draft.chapters, { ...newChapter("Kiểm tra"), lessons: [test] }];
    await courses.save("c-7", { chapters, base_updated_at: course.updated_at });
    await adminLessonsApi(fetcher).saveContent("pt-1-1", { type: "video", video_url: "https://youtu.be/dQw4w9WgXcQ", resources: [] });
    await expect(courses.publish("c-7")).rejects.toMatchObject({ status: 422, field: `lessons.${test.id}` });
    await api.create(test.id, { ...emptyQuestion("text"), prompt: "Một câu", answers: ["x"] }, 1);
    // A draw larger than the questions saves, but publishing refuses it.
    await api.savePolicy(test.id, { ...policyForm(DEFAULT_TEST_POLICY), questions_per_attempt: "2" });
    await expect(courses.publish("c-7")).rejects.toMatchObject({ status: 422, code: "invalid_course", field: `lessons.${test.id}` });
    await api.savePolicy(test.id, { ...policyForm(DEFAULT_TEST_POLICY), questions_per_attempt: "1" });
    await expect(courses.publish("c-7")).resolves.toMatchObject({ status: "published" });
  });
});
