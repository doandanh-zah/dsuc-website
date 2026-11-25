vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/mock-grading", async () => {
  const { gradeMockRequests } = await import("@/lib/mock-server/grade");
  return { requestMockGrades: async (requests: Parameters<typeof gradeMockRequests>[0]) => gradeMockRequests(requests) };
});
import { execFileSync } from "node:child_process";
import Ajv from "ajv";
import { afterEach, describe, expect, it, vi } from "vitest";
import contract from "@/lib/api/learner-contract.json";
import { checkLearnerResponse, matchesLearnerSchema } from "@/lib/api/learner-contract";
import { mockFetch, mockMe } from "@/lib/api/mock";
import type { CourseDetail, CourseSummary, MembersPage, Attempt, LessonDetail, TestInfo, TestResult, Exercise } from "@/lib/api/learner-types";

afterEach(() => vi.unstubAllGlobals());
const identity = { did: "did:privy:test" };
const validator = new Ajv({ allErrors: true });
validator.addSchema({ $id: "contract", components: contract.components });
function assertSchema(name: keyof typeof contract.components.schemas, value: unknown) {
  const check = validator.compile({ $ref: `contract#/components/schemas/${name}` });
  expect(check(value), `${name}: ${JSON.stringify(check.errors)}`).toBe(true);
}

describe("learner API contract", () => {
  it("keeps the types and runtime snapshot in sync with the source contract", () => {
    execFileSync(process.execPath, ["scripts/sync-learner-contract.mjs", "--check"]);
    execFileSync(process.execPath, ["scripts/sync-public-lessons.mjs", "--check"]);
  });

  it("rejects missing required fields, extra properties, fractional counts and unsafe shapes", () => {
    const me = mockMe(identity);
    expect(matchesLearnerSchema("Me", me)).toBe(true);
    expect(matchesLearnerSchema("Me", { ...me, skills: null })).toBe(false);
    expect(matchesLearnerSchema("Me", { ...me, show_wallet: null })).toBe(false);
    expect(matchesLearnerSchema("Me", { ...me, member_number: 1.5 })).toBe(false);
    expect(matchesLearnerSchema("Me", { ...me, extra: true })).toBe(false);
    const missing: Partial<typeof me> = { ...me };
    delete missing.title;
    expect(matchesLearnerSchema("Me", missing)).toBe(false);
    expect(() => checkLearnerResponse("/me", "GET", 200, missing)).toThrow(/hợp đồng/);
  });

  it("validates shared error envelopes including optional nullable field", () => {
    for (const field of [undefined, null, "handle"]) {
      checkLearnerResponse("/auth/session", "POST", 403, { error: { code: "account_locked", message: "Locked", field } });
    }
    expect(() => checkLearnerResponse("/me", "PATCH", 422, { error: { code: "invalid", message: "Invalid", field: 42 } })).toThrow(/hợp đồng/);
  });

  it("rejects learner answer keys and explanations even after grading", async () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => store.set(key, value) });
    const lesson = await mockFetch("/lessons/l-2-2", undefined, identity) as LessonDetail;
    const answer = { question_id: "q1", answer: "submitted", correct: false, correct_answer: null, explanation: null };
    const result = await mockFetch("/tests/l-2-t", undefined, identity) as TestInfo;
    const attempt = await mockFetch("/tests/l-2-t/attempts", { method: "POST" }, identity) as Attempt;
    const submitted = await mockFetch(`/tests/attempts/${attempt.id}/submit`, { method: "POST" }, identity) as TestResult;
    const review = { question_id: "q1", number: 1, prompt: "Question", correct: false, your_answer: null, correct_answer: null, explanation: null, lesson: null };
    for (const field of ["correct_answer", "explanation"]) {
      const leakedAnswer = { ...answer, [field]: "private grading data" };
      const leakedReview = { ...submitted, review: [{ ...review, [field]: "private grading data" }] };
      expect(() => checkLearnerResponse("/lessons/l-2-2/answers", "POST", 200, leakedAnswer)).toThrow(/hợp đồng/);
      expect(() => checkLearnerResponse("/lessons/l-2-2", "GET", 200, { ...lesson, answers: [leakedAnswer] })).toThrow(/hợp đồng/);
      expect(() => checkLearnerResponse(`/tests/attempts/${attempt.id}/submit`, "POST", 200, leakedReview)).toThrow(/hợp đồng/);
      expect(() => checkLearnerResponse("/tests/l-2-t", "GET", 200, { ...result, last_result: leakedReview })).toThrow(/hợp đồng/);
      expect(matchesLearnerSchema("AnswerResult", leakedAnswer)).toBe(false);
    }
    expect(matchesLearnerSchema("AnswerResult", answer)).toBe(true);
    expect(matchesLearnerSchema("TestResult", { ...submitted, review: [review] })).toBe(true);
  });

  it("rejects extra answer metadata and hidden test fields in learner payloads", async () => {
    expect(matchesLearnerSchema("Question", { id: "q1", type: "text", prompt: "Question", correct_answer: "secret" })).toBe(false);
    expect(matchesLearnerSchema("TestQuestion", { id: "q1", type: "text", prompt: "Question", explanation: "secret" })).toBe(false);
    const exercise = await mockFetch("/exercises/counter-full", undefined, identity) as Exercise;
    expect(matchesLearnerSchema("Exercise", { ...exercise, hidden_tests: ["secret"] })).toBe(false);
    expect(matchesLearnerSchema("Exercise", { ...exercise, tests: [{ name: "sample", hidden_test: "secret" }] })).toBe(false);
    expect(matchesLearnerSchema("Exercise", exercise)).toBe(true);
  });

  it("serves contract-shaped auth, profile, projects, badges and member pages", async () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
    assertSchema("AuthSession", await mockFetch("/auth/session", { method: "POST" }, identity));
    assertSchema("Me", await mockFetch("/me", undefined, identity));
    const project = await mockFetch("/me/projects", { method: "POST", body: JSON.stringify({ title: "Demo", tags: [] }) }, identity);
    assertSchema("Project", project);
    for (const path of ["/me/projects", "/me/badges", "/me/certificates", "/me/learning", "/members/featured", "/public/stats", "/public/partners"]) {
      checkLearnerResponse(path, "GET", 200, await mockFetch(path, undefined, identity));
    }
    const first = await mockFetch("/members?limit=2", undefined, identity) as MembersPage;
    assertSchema("MembersPage", first);
    const next = await mockFetch(`/members?limit=2&cursor=${first.next_cursor}`, undefined, identity) as MembersPage;
    assertSchema("MembersPage", next);
    expect(new Set([...first.items, ...next.items].map((m) => m.id)).size).toBe(4);
    for (const m of first.items) {
      const detail = await mockFetch(`/members/${m.handle}`, undefined, identity);
      assertSchema("MemberDetail", detail);
    }
  });

  it("serves catalog, lesson, test and exercise data without answer keys in questions", async () => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
    checkLearnerResponse("/tracks", "GET", 200, await mockFetch("/tracks", undefined, identity));
    const courses = await mockFetch("/courses", undefined, identity) as CourseSummary[];
    for (const course of courses) {
      assertSchema("CourseSummary", course);
      const detail = await mockFetch(`/courses/${course.slug}`, undefined, identity) as CourseDetail;
      assertSchema("CourseDetail", detail);
      for (const chapter of detail.chapters.filter((c) => c.status !== "locked")) {
        for (const lesson of chapter.lessons) {
          const path = lesson.kind === "test" ? `/tests/${lesson.id}` : `/lessons/${lesson.id}`;
          const data = await mockFetch(path, undefined, identity);
          assertSchema(lesson.kind === "test" ? "TestInfo" : "LessonDetail", data);
        }
      }
    }
    const attempt = await mockFetch("/tests/l-2-t/attempts", { method: "POST" }, identity) as Attempt;
    assertSchema("Attempt", attempt);
    expect(JSON.stringify(attempt.questions)).not.toMatch(/correct_answer|"answer"|explanation/);
    assertSchema("SavedAttempt", await mockFetch(`/tests/attempts/${attempt.id}`, { method: "PATCH", body: JSON.stringify({ answers: {}, flagged: [] }) }, identity));
    assertSchema("TestResult", await mockFetch(`/tests/attempts/${attempt.id}/submit`, { method: "POST" }, identity));
    assertSchema("Exercise", await mockFetch("/exercises/counter-full", undefined, identity));
    assertSchema("LessonSubtitlesResponse", await mockFetch("/lessons/l-2-1/subtitles", undefined, identity));
    assertSchema(
      "LessonSubtitlesResponse",
      await mockFetch("/lessons/l-2-2/subtitles?video_asset_id=11111111-1111-4111-8111-111111111102", undefined, identity),
    );
  });
});
