// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { LessonQuestions } from "@/components/academy/lesson/lesson-questions";
import { TestRunner } from "@/components/academy/test/test-runner";
import { TestResultView } from "@/components/academy/test/test-result";
import { parseLessonDetail } from "@/lib/academy/lesson";
import { parseAttempt, type Attempt, type TestInfo, type TestResult } from "@/lib/academy/test";
import { apiFetch } from "@/lib/api/client";

vi.mock("@/lib/api/client", async () => ({
  ApiError: (await import("@/lib/api/errors")).ApiError,
  apiFetch: vi.fn(),
}));

const now = Date.parse("2026-11-20T08:00:00.000Z");
const saved = { saved_at: new Date(now + 800).toISOString() };
const question = {
  id: "question", type: "choice" as const, prompt: "Chọn một phương án",
  options: Array.from({ length: 7 }, (_, i) => ({ id: `option-${i + 1}`, text: `Phương án ${i + 1}` })),
};
const info: TestInfo = {
  id: "test", course_slug: "rust", course_title: "Rust", chapter: { number: 1, title: "Nền tảng" },
  title: "Bài test", description: null, question_count: 1, time_limit_minutes: 10,
  pass_percent: 80, max_attempts: 3, attempts_used: 1, cooldown_minutes: 30,
  next_attempt_at: null, passed: false, is_final: true, open_attempt_id: "attempt", last_result: null,
};
const attempt: Attempt = {
  id: "attempt", test_id: "test", attempt_number: 1, started_at: new Date(now).toISOString(),
  expires_at: new Date(now + 600_000).toISOString(), questions: [question], answers: {}, flagged: [], saved_at: null,
};
const result: TestResult = {
  attempt_id: "attempt", score: 1, total: 1, percent: 100, passed: true, pass_percent: 80,
  duration_seconds: 30, attempt_number: 1, max_attempts: 3, attempts_left: 2,
  next_attempt_at: null, submitted_at: new Date(now).toISOString(), auto_submitted: false,
  review: [], unlocked: null,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

let root: Root;
let host: HTMLDivElement;
beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value(this: HTMLDialogElement) { this.open = true; } });
  Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value(this: HTMLDialogElement) { this.open = false; } });
});
beforeEach(() => {
  vi.useFakeTimers(); vi.setSystemTime(now);
  vi.mocked(apiFetch).mockReset();
  vi.mocked(apiFetch).mockResolvedValue(saved);
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.spyOn(HTMLDialogElement.prototype, "showModal").mockImplementation(function (this: HTMLDialogElement) { this.open = true; });
  vi.spyOn(HTMLDialogElement.prototype, "close").mockImplementation(function (this: HTMLDialogElement) { this.open = false; });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount()); host.remove();
  vi.restoreAllMocks(); vi.useRealTimers();
});

async function render(node: ReactNode) { await act(async () => root.render(node)); }
async function tick(ms: number) { await act(async () => vi.advanceTimersByTimeAsync(ms)); }
async function click(element: Element | null) {
  expect(element).not.toBeNull();
  await act(async () => (element as HTMLElement).click());
}
function button(text: string, within: ParentNode = document) {
  return [...within.querySelectorAll("button")].find((b) => b.textContent?.trim() === text) ?? null;
}
function radio(text: string) {
  return [...document.querySelectorAll("[role=radio]")].find((b) => b.textContent?.includes(text)) ?? null;
}
function confirm() { return document.querySelector('dialog[aria-label="Nộp bài test?"]')!; }
async function openConfirmation() { await click(button("Nộp bài")); }
async function submitManually() { await openConfirmation(); await click(button("Nộp bài", confirm())); }
function writes() {
  return vi.mocked(apiFetch).mock.calls.filter(([, init]) => init?.method === "PATCH").map(([, init]) => JSON.parse(init!.body as string));
}
function runner(onSubmit = vi.fn().mockResolvedValue(undefined), props: Partial<Attempt> = {}) {
  return { onSubmit, node: <TestRunner info={info} attempt={{ ...attempt, ...props }} onExit={() => {}} onSubmit={onSubmit} /> };
}

describe("published question data remains reachable", () => {
  it("renders all 21 lesson questions and submits the last one", async () => {
    const questions = Array.from({ length: 21 }, (_, i) => ({ ...question, id: `question-${i + 1}` }));
    const parsed = parseLessonDetail({
      id: "lesson", course_slug: "rust", course_title: "Rust", number: "1.1", title: "Bài học", kind: "quiz",
      duration_minutes: null, chapter: { number: 1, title: "Nền tảng" }, completed: false, prev: null, next: null,
      content: { type: "quiz", intro: null }, questions, answers: [],
    })!;
    expect(parsed.questions).toHaveLength(21);
    vi.mocked(apiFetch).mockResolvedValue({ question_id: "question-21", answer: "option-7", correct: true, correct_answer: null, explanation: null });
    await render(<LessonQuestions lessonId={parsed.id} questions={parsed.questions} initialAnswers={[]} />);
    expect(host.querySelectorAll("fieldset")).toHaveLength(21);
    const last = host.querySelector('fieldset[aria-labelledby="q-question-21"]')!;
    await click(button("Phương án 7", last));
    expect(apiFetch).toHaveBeenCalledWith("/lessons/lesson/answers", { method: "POST", body: JSON.stringify({ question_id: "question-21", answer: "option-7" }) });
    expect(last.textContent).toContain("Đúng.");
  });

  it.each([7, 20])("renders and persists the last of %i test choices", async (count) => {
    const parsed = parseAttempt({ ...attempt, questions: [{ ...question, options: Array.from({ length: count }, (_, i) => ({ id: `option-${i + 1}`, text: `Phương án ${i + 1}` })) }] })!;
    expect(parsed.questions[0].type === "choice" && parsed.questions[0].options).toHaveLength(count);
    await render(runner(undefined, parsed).node);
    expect(document.querySelectorAll("[role=radio]")).toHaveLength(count);
    await click(radio(`Phương án ${count}`));
    await tick(800);
    expect(writes().at(-1).answers.question).toBe(`option-${count}`);
    expect(radio(`Phương án ${count}`)?.getAttribute("aria-checked")).toBe("true");
  });
});

describe("saving and submitting an attempt", () => {
  it("blocks manual submit on failed save, then persists and submits exactly once on retry", async () => {
    const { node, onSubmit } = runner();
    vi.mocked(apiFetch).mockRejectedValueOnce(new Error("offline"));
    await render(node); await click(radio("Phương án 7")); await submitManually();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(confirm().textContent).toContain("Bài chưa được nộp");
    await click(button("Xem lại", confirm()));
    await click(radio("Phương án 1"));
    await submitManually();
    expect(writes()).toHaveLength(2);
    expect(writes()[1].answers.question).toBe("option-1");
    expect(onSubmit.mock.calls).toEqual([["user"]]);
  });

  it("waits for an in-flight save and newer edits before manual submit without overlapping writes", async () => {
    const first = deferred<typeof saved>(), second = deferred<typeof saved>();
    vi.mocked(apiFetch).mockImplementationOnce(() => first.promise).mockImplementationOnce(() => second.promise);
    const { node, onSubmit } = runner();
    await render(node); await click(radio("Phương án 1")); await tick(800);
    await click(radio("Phương án 7")); await tick(800); await submitManually();
    expect(writes()).toHaveLength(1); expect(onSubmit).not.toHaveBeenCalled();
    await act(async () => first.resolve(saved));
    expect(writes().map((w) => w.answers.question)).toEqual(["option-1", "option-7"]);
    expect(onSubmit).not.toHaveBeenCalled();
    expect((radio("Phương án 1") as HTMLButtonElement).disabled).toBe(true);
    await act(async () => second.resolve(saved));
    expect(onSubmit.mock.calls).toEqual([["user"]]);
  });

  it("deduplicates same-tick submit clicks and locks pointer and keyboard edits while saving", async () => {
    const pending = deferred<typeof saved>(); vi.mocked(apiFetch).mockImplementation(() => pending.promise);
    const { node, onSubmit } = runner();
    await render(node); await click(radio("Phương án 7")); await openConfirmation();
    await act(async () => { button("Nộp bài", confirm())!.click(); button("Nộp bài", confirm())?.click(); });
    await click(radio("Phương án 1"));
    await act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "1" })));
    expect(writes()).toHaveLength(1);
    expect(writes()[0].answers.question).toBe("option-7");
    await act(async () => pending.resolve(saved));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("retries a rejected submission explicitly without rewriting acknowledged answers", async () => {
    const onSubmit = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
    await render(runner(onSubmit).node); await click(radio("Phương án 7")); await submitManually();
    expect(onSubmit).toHaveBeenCalledTimes(1); expect(writes()).toHaveLength(1);
    await click(radio("Phương án 1"));
    await act(async () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "1" })));
    expect(radio("Phương án 7")?.getAttribute("aria-checked")).toBe("true");
    expect((radio("Phương án 1") as HTMLButtonElement).disabled).toBe(true);
    await click(button("Nộp bài", confirm()));
    expect(onSubmit).toHaveBeenCalledTimes(2); expect(writes()).toHaveLength(1);
  });

  it("keeps newer edits dirty when an earlier autosave succeeds", async () => {
    const pending = deferred<typeof saved>(); vi.mocked(apiFetch).mockImplementationOnce(() => pending.promise);
    await render(runner().node); await click(radio("Phương án 1")); await tick(800);
    await click(radio("Phương án 7"));
    await act(async () => pending.resolve(saved));
    expect(writes().map((w) => w.answers.question)).toEqual(["option-1", "option-7"]);
  });

  it("does not continue saving or submit after unmount while a write is pending", async () => {
    const pending = deferred<typeof saved>(); vi.mocked(apiFetch).mockImplementation(() => pending.promise);
    const { node, onSubmit } = runner();
    await render(node); await click(radio("Phương án 7")); await submitManually();
    await render(null); await act(async () => pending.resolve(saved));
    expect(writes()).toHaveLength(1); expect(onSubmit).not.toHaveBeenCalled();
  });
});

describe("deadline submission uses persisted answers", () => {
  it("keeps controls enabled before the actual deadline even when the timer rounds down to zero", async () => {
    const { node, onSubmit } = runner(undefined, { expires_at: new Date(now + 1500).toISOString() });
    await render(node); await tick(1000);
    expect((radio("Phương án 7") as HTMLButtonElement).disabled).toBe(false);
    await click(radio("Phương án 7"));
    expect(radio("Phương án 7")?.getAttribute("aria-checked")).toBe("true");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("does not start a second request when the deadline arrives during submission", async () => {
    const pending = deferred<void>();
    const onSubmit = vi.fn(() => pending.promise);
    await render(runner(onSubmit, { expires_at: new Date(now + 1000).toISOString() }).node);
    await click(radio("Phương án 7")); await submitManually(); await tick(1000);
    expect(onSubmit.mock.calls).toEqual([["user"]]);
    await act(async () => pending.reject(new Error("response_lost")));
    await tick(5000);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(document.body.textContent).toContain("Chỉ đáp án đã lưu trên máy chủ được chấm");
  });

  it("stops late writes and automatic retries after timeout failure, with an explicit result retry", async () => {
    const onSubmit = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(undefined);
    vi.mocked(apiFetch).mockRejectedValue(new Error("offline"));
    await render(runner(onSubmit, { expires_at: new Date(now + 1000).toISOString() }).node);
    await click(radio("Phương án 7")); await tick(800); expect(writes()).toHaveLength(1);
    await tick(200);
    expect(onSubmit.mock.calls).toEqual([["timeout"]]);
    expect(document.body.textContent).toContain("đáp án mới chưa lưu sẽ không được tính");
    expect(document.body.textContent).not.toContain("Đáp án tự lưu · vừa xong");
    await tick(10_000); await click(radio("Phương án 1"));
    expect(writes()).toHaveLength(1); expect(onSubmit).toHaveBeenCalledTimes(1);
    await click(button("Thử lại"));
    expect(onSubmit.mock.calls).toEqual([["timeout"], ["timeout"]]);
    expect(writes()).toHaveLength(1);
  });

  it("waits for the pending write when a manual submit crosses the deadline and submits once", async () => {
    const pending = deferred<typeof saved>(); vi.mocked(apiFetch).mockImplementation(() => pending.promise);
    const onSubmit = vi.fn().mockRejectedValue(new Error("offline"));
    await render(runner(onSubmit, { expires_at: new Date(now + 1000).toISOString() }).node);
    await click(radio("Phương án 7")); await tick(800); await submitManually(); await tick(200);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Chỉ đáp án đã lưu trên máy chủ được chấm");
    await act(async () => pending.reject(new Error("attempt_closed")));
    expect(onSubmit.mock.calls).toEqual([["timeout"]]);
    expect(writes()).toHaveLength(1);
    await tick(5000); expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("never sends newer dirty edits after expiry while waiting for an older save", async () => {
    const pending = deferred<typeof saved>(); vi.mocked(apiFetch).mockImplementation(() => pending.promise);
    const onSubmit = vi.fn().mockRejectedValue(new Error("offline"));
    await render(runner(onSubmit, { expires_at: new Date(now + 1000).toISOString() }).node);
    await click(radio("Phương án 1")); await tick(800); await click(radio("Phương án 7")); await tick(200);
    await act(async () => pending.resolve(saved));
    expect(writes().map((w) => w.answers.question)).toEqual(["option-1"]);
    expect(onSubmit.mock.calls).toEqual([["timeout"]]);
    expect(document.body.textContent).toContain("đáp án mới chưa lưu sẽ không được tính");
  });
});

describe("test results do not infer certificate issuance", () => {
  it.each([true, false])("uses neutral copy after passing when is_final=%s", async (is_final) => {
    await render(<TestResultView info={{ ...info, is_final }} result={result} now={now} onRetry={() => {}} busy={false} />);
    expect(host.textContent).toContain("kiểm tra điều kiện và trạng thái chứng chỉ");
    expect(host.textContent).not.toContain("Đã đủ điều kiện");
    expect(host.textContent).not.toContain("Chứng chỉ hiện trên");
    expect(host.querySelector('a[href="/academy/rust"]')?.textContent).toContain("Về trang khoá");
    expect(apiFetch).not.toHaveBeenCalled();
  });
});
