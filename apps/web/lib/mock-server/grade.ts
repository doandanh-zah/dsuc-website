import "server-only";
import { mockLessonBody, mockTest } from "./academy-content";
import { normalizeAnswer } from "@/lib/academy/lesson";
import type { MockGradeRequest, MockGradeResult } from "@/lib/api/mock-grading";

/** Only correctness leaves the mock server; answer keys and explanations stay here. */
export function gradeMockRequests(requests: MockGradeRequest[]): MockGradeResult[] {
  return requests.map((request) => {
    if (request.kind === "lesson") {
      const question = mockLessonBody(request.id, request.title, request.lessonKind).questions.find((q) => q.id === request.question_id);
      const ans = typeof request.answer === "string" ? request.answer : "";
      const correct = question?.type === "choice" ? ans === question.answer
        : question?.type === "text" ? normalizeAnswer(ans) === normalizeAnswer(question.answer) : false;
      return { key: request.key, correct: { [request.question_id]: correct } };
    }
    const questions = mockTest(request.id, request.title, request.lessons).questions;
    return { key: request.key, correct: Object.fromEntries(questions.map((q) => {
      const rawGiven = request.answers[q.id];
      const given = typeof rawGiven === "string" ? rawGiven : "";
      const correct = q.type === "choice" ? given === String.fromCharCode(97 + q.answer)
        : Boolean(given.trim()) && normalizeAnswer(given) === normalizeAnswer(q.answer);
      return [q.id, correct];
    })) };
  });
}
