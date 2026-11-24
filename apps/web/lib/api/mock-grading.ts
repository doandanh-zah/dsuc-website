import { ApiError } from "./errors";

export type MockGradeRequest =
  | { key: string; kind: "lesson"; id: string; title: string; lessonKind: "video" | "reading" | "slide" | "quiz"; question_id: string; answer: string | string[] }
  | { key: string; kind: "test"; id: string; title: string; lessons: string[]; answers: Record<string, string | string[]> };
export type MockGradeResult = { key: string; correct: Record<string, boolean> };

export async function requestMockGrades(requests: MockGradeRequest[]): Promise<MockGradeResult[]> {
  const response = await fetch("/api/mock-academy", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(requests),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new ApiError(response.status, "mock_grading_failed", "Không thể chấm bài mẫu. Vui lòng thử lại.");
  return response.json();
}
