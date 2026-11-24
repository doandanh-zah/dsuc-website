import "server-only";
import { mockLessonBody, mockTest } from "./academy-content";
import { normalizeAnswer } from "@/lib/academy/lesson";
import type { MockGradeRequest, MockGradeResult } from "@/lib/api/mock-grading";

function sameIdSet(given: unknown, expected: string[]): boolean {
  if (!Array.isArray(given) || given.length === 0 || expected.length === 0) return false;
  const givenSet = new Set(given);
  if (givenSet.size !== given.length) return false;
  const expectedSet = new Set(expected);
  if (givenSet.size !== expectedSet.size) return false;
  for (const x of expectedSet) if (!givenSet.has(x)) return false;
  return true;
}

/** Only correctness leaves the mock server; answer keys and explanations stay here. */
export function gradeMockRequests(requests: MockGradeRequest[]): MockGradeResult[] {
  return requests.map((request) => {
    if (request.kind === "lesson") {
      const question = mockLessonBody(request.id, request.title, request.lessonKind).questions.find((q) => q.id === request.question_id);
      const ans = typeof request.answer === "string" ? request.answer : "";
      const correct = question?.type === "choice"
        ? typeof request.answer === "string" && ans === question.answer
        : question?.type === "multi_choice"
          ? sameIdSet(request.answer, question.answer)
          : question?.type === "text"
            ? typeof request.answer === "string" && normalizeAnswer(ans) === normalizeAnswer(question.answer)
            : false;
      return { key: request.key, correct: { [request.question_id]: correct } };
    }
    const questions = mockTest(request.id, request.title, request.lessons).questions;
    return { key: request.key, correct: Object.fromEntries(questions.map((q) => {
      const rawGiven = request.answers[q.id];
      const given = typeof rawGiven === "string" ? rawGiven : "";
      const correct = q.type === "choice"
        ? typeof rawGiven === "string" && given === String.fromCharCode(97 + q.answer)
        : q.type === "multi_choice"
          ? sameIdSet(rawGiven, q.answer.map((idx) => String.fromCharCode(97 + idx)))
          : typeof rawGiven === "string" && Boolean(given.trim()) && normalizeAnswer(given) === normalizeAnswer(q.answer);
      return [q.id, correct];
    })) };
  });
}
