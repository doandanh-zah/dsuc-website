import "server-only";
import { mockLessonBody, mockTest } from "./academy-content";
import { normalizeAnswer } from "@/lib/academy/lesson";
import type { MockGradeRequest, MockGradeResult } from "@/lib/api/mock-grading";

/** Only correctness leaves the mock server; answer keys and explanations stay here. */
export function gradeMockRequests(requests: MockGradeRequest[]): MockGradeResult[] {
  return requests.map((request) => {
    if (request.kind === "lesson") {
      const question = mockLessonBody(request.id, request.title, request.lessonKind).questions.find((q) => q.id === request.question_id);
      const correct = question?.type === "choice" ? request.answer === question.answer
        : question?.type === "text" ? normalizeAnswer(request.answer) === normalizeAnswer(question.answer) : false;
      return { key: request.key, correct: { [request.question_id]: correct } };
    }
    const questions = mockTest(request.id, request.title, request.lessons).questions;
    return { key: request.key, correct: Object.fromEntries(questions.map((q) => {
      const given = request.answers[q.id] ?? "";
      const correct = q.type === "choice" ? given === String.fromCharCode(97 + q.answer)
        : Boolean(given.trim()) && normalizeAnswer(given) === normalizeAnswer(q.answer);
      return [q.id, correct];
    })) };
  });
}
