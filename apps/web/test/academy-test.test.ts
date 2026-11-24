vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/mock-grading", async () => {
  const { gradeMockRequests } = await import("@/lib/mock-server/grade");
  return { requestMockGrades: async (requests: Parameters<typeof gradeMockRequests>[0]) => gradeMockRequests(requests) };
});
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  attemptSummary,
  formatClock,
  lessonsToReview,
  parseAttempt,
  parseTestInfo,
  parseTestResult,
  startState,
  type TestQuestion,
} from "@/lib/academy/test";
import { mockFetch } from "@/lib/api/mock";
import { MOCK_ACADEMY_STORAGE_KEY } from "@/lib/api/mock-academy";

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const me = { did: "did:privy:test" };
const json = (method: string, body?: unknown): RequestInit => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });

describe("test helpers", () => {
  it("formats the countdown", () => {
    expect(formatClock(1104)).toBe("18:24");
    expect(formatClock(3725)).toBe("1:02:05");
    expect(formatClock(-4)).toBe("00:00");
  });

  it("summarises unanswered and flagged questions by number", () => {
    const qs: TestQuestion[] = [1, 2, 3].map((n) => ({ id: `q${n}`, type: "text", prompt: "?" }));
    expect(attemptSummary(qs, { q1: "a", q2: "  " }, ["q3"])).toEqual({ answered: 1, unanswered: [2, 3], flagged: [3] });
  });

  it("orders lessons to review by wrong answers", () => {
    const l = (id: string, number: string) => ({ id, number, title: id });
    const rows = lessonsToReview([
      { question_id: "1", number: 1, prompt: "a", correct: false, your_answer: null, correct_answer: null, explanation: null, lesson: l("x", "2.2") },
      { question_id: "2", number: 2, prompt: "b", correct: false, your_answer: null, correct_answer: null, explanation: null, lesson: l("y", "2.1") },
      { question_id: "3", number: 3, prompt: "c", correct: false, your_answer: null, correct_answer: null, explanation: null, lesson: l("y", "2.1") },
      { question_id: "4", number: 4, prompt: "d", correct: true, your_answer: null, correct_answer: null, explanation: null, lesson: l("z", "2.3") },
    ]);
    expect(rows.map((r) => [r.lesson.id, r.wrong, r.total])).toEqual([
      ["y", 2, 2],
      ["x", 1, 1],
    ]);
  });

  it("decides whether an attempt can start", () => {
    const base = { open_attempt_id: null, attempts_used: 1, max_attempts: 3, next_attempt_at: null };
    const now = Date.parse("2026-11-17T10:00:00Z");
    expect(startState(base, now).kind).toBe("ready");
    expect(startState({ ...base, open_attempt_id: "a" }, now).kind).toBe("resume");
    expect(startState({ ...base, attempts_used: 3 }, now).kind).toBe("exhausted");
    expect(startState({ ...base, next_attempt_at: "2026-11-17T10:30:00Z" }, now).kind).toBe("cooldown");
    expect(startState({ ...base, next_attempt_at: "2026-11-17T09:30:00Z" }, now).kind).toBe("ready");
  });

  it("drops answers to unknown questions and malformed rows", () => {
    const a = parseAttempt({
      id: "a1",
      test_id: "t",
      expires_at: "2026-11-17T10:15:00Z",
      questions: [
        { id: "q1", type: "choice", prompt: "?", options: [{ id: "a", text: "x" }, { id: "b", text: "y" }] },
        { id: "q2", type: "code", prompt: "?" },
      ],
      answers: { q1: "a", q9: "b" },
      flagged: ["q1", "q9"],
    });
    expect(a?.questions.map((q) => q.id)).toEqual(["q1"]);
    expect(a?.answers).toEqual({ q1: "a" });
    expect(a?.flagged).toEqual(["q1"]);
    expect(parseTestResult({ attempt_id: "a", total: 0 })).toBeNull();
    expect(parseTestInfo({ id: "t", course_slug: "c", title: "T", question_count: 0 })).toBeNull();
  });
});

describe("test mock", () => {
  it("never sends correct answers before submit, grades after, and unlocks the next chapter", async () => {
    vi.stubGlobal("localStorage", memoryStorage());
    const info = parseTestInfo(await mockFetch("/tests/l-2-t", undefined, me));
    expect(info).toMatchObject({ question_count: 8, pass_percent: 70, max_attempts: 3, attempts_used: 0, is_final: false });

    const raw = await mockFetch("/tests/l-2-t/attempts", json("POST"), me);
    expect(JSON.stringify(raw)).not.toMatch(/"answer"|explanation/);
    const attempt = parseAttempt(raw)!;
    expect(attempt.questions).toHaveLength(8);

    // Starting again resumes the same attempt.
    expect(parseAttempt(await mockFetch("/tests/l-2-t/attempts", json("POST"), me))?.id).toBe(attempt.id);

    // Clearing a multi_choice selection to [] is allowed during an attempt; bad values are rejected.
    await expect(mockFetch(`/tests/attempts/${attempt.id}`, json("PATCH", { answers: { t8: "a" } }), me)).rejects.toMatchObject({ status: 422 });
    await expect(mockFetch(`/tests/attempts/${attempt.id}`, json("PATCH", { answers: { t8: ["a", "a"] } }), me)).rejects.toMatchObject({ status: 422 });
    await mockFetch(`/tests/attempts/${attempt.id}`, json("PATCH", { answers: { t8: [] } }), me);

    const right = { t1: "b", t2: "a", t3: "  MINT_TO ", t4: "b", t5: "b", t6: "ata", t7: "a", t8: ["b", "a"] };
    await mockFetch(`/tests/attempts/${attempt.id}`, json("PATCH", { answers: right, flagged: ["t2"] }), me);
    const resumed = parseAttempt(await mockFetch(`/tests/attempts/${attempt.id}`, undefined, me));
    expect(resumed?.answers.t3).toBe("  MINT_TO ");
    expect(resumed?.answers.t8).toEqual(["b", "a"]);
    expect(resumed?.flagged).toEqual(["t2"]);

    const result = parseTestResult(await mockFetch(`/tests/attempts/${attempt.id}/submit`, json("POST"), me));
    expect(result).toMatchObject({ score: 8, total: 8, percent: 100, passed: true, attempts_left: 2 });
    expect(result?.review.find((r) => r.question_id === "t8")).toMatchObject({
      correct: true,
      your_answer: ["solana airdrop 1", "spl-token create-token"],
      correct_answer: null,
    });
    expect(result?.unlocked).toMatchObject({ chapter_number: 3, title: "PDA và CPI" });

    await expect(mockFetch(`/tests/attempts/${attempt.id}`, json("PATCH", { answers: {} }), me)).rejects.toMatchObject({ status: 409 });
    const course = (await mockFetch("/courses/rust-anchor-co-ban", undefined, me)) as { chapters: { status: string }[] };
    expect(course.chapters[2].status).not.toBe("locked");
  });

  it("applies the cooldown after a failed attempt and the attempt limit", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-17T10:00:00Z"));
    vi.stubGlobal("localStorage", memoryStorage());
    const fail = async () => {
      const a = parseAttempt(await mockFetch("/tests/l-2-t/attempts", json("POST"), me))!;
      return parseTestResult(await mockFetch(`/tests/attempts/${a.id}/submit`, json("POST"), me))!;
    };
    const first = await fail();
    expect(first).toMatchObject({ passed: false, score: 0, attempts_left: 2 });
    expect(first.review[0]).toMatchObject({ correct: false, your_answer: null, correct_answer: null });
    await expect(mockFetch("/tests/l-2-t/attempts", json("POST"), me)).rejects.toMatchObject({ status: 429, code: "cooldown" });

    vi.setSystemTime(new Date("2026-11-17T10:31:00Z"));
    await fail();
    vi.setSystemTime(new Date("2026-11-17T11:02:00Z"));
    expect((await fail()).attempts_left).toBe(0);
    vi.setSystemTime(new Date("2026-11-17T12:00:00Z"));
    await expect(mockFetch("/tests/l-2-t/attempts", json("POST"), me)).rejects.toMatchObject({ status: 409, code: "no_attempts_left" });
    expect(parseTestInfo(await mockFetch("/tests/l-2-t", undefined, me))?.attempts_used).toBe(3);
  });

  it("submits an expired attempt with what was saved", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-17T10:00:00Z"));
    vi.stubGlobal("localStorage", memoryStorage());
    const a = parseAttempt(await mockFetch("/tests/l-2-t/attempts", json("POST"), me))!;
    await mockFetch(`/tests/attempts/${a.id}`, json("PATCH", { answers: { t1: "b" } }), me);
    vi.setSystemTime(new Date("2026-11-17T10:20:00Z"));
    const info = parseTestInfo(await mockFetch("/tests/l-2-t", undefined, me));
    expect(info?.open_attempt_id).toBeNull();
    expect(info?.last_result).toMatchObject({ score: 1, auto_submitted: true });
    const state = JSON.parse(globalThis.localStorage.getItem(MOCK_ACADEMY_STORAGE_KEY) ?? "{}");
    expect(state.tests["l-2-t"]).toHaveLength(1);
  });

  it("refuses the test of a locked chapter", async () => {
    vi.stubGlobal("localStorage", memoryStorage());
    await expect(mockFetch("/tests/l-3-t", undefined, me)).rejects.toMatchObject({ status: 403 });
  });
});
