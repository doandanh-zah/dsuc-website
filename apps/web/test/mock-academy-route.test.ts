import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/mock-academy/route";

const grader = vi.hoisted(() => ({ imported: vi.fn(), grade: vi.fn() }));
vi.mock("@/lib/mock-server/grade", () => {
  grader.imported();
  return { gradeMockRequests: grader.grade };
});
const request = () => new Request("http://localhost/api/mock-academy", {
  method: "POST", body: JSON.stringify([{ kind: "lesson", id: "fixture", question_id: "question", answer: "answer" }]),
});
beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.unstubAllEnvs());

describe("mock grading release boundary", () => {
  it.each(["0", "1", ""])("does not import or invoke grading in production with mock=%s", async (flag) => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_API_MOCK", flag);
    expect((await POST(request())).status).toBe(404);
    expect(grader.imported).not.toHaveBeenCalled();
    expect(grader.grade).not.toHaveBeenCalled();
  });

  it("does not grade in real API development mode", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_API_MOCK", "0");
    expect((await POST(request())).status).toBe(404);
    expect(grader.imported).not.toHaveBeenCalled();
    expect(grader.grade).not.toHaveBeenCalled();
  });

  it("keeps the explicit development fixture route available", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("NEXT_PUBLIC_API_MOCK", "1");
    grader.grade.mockReturnValue([{ correct: false, correct_answer: null, explanation: null }]);
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(grader.grade).toHaveBeenCalledOnce();
    expect(await response.json()).toEqual([{ correct: false, correct_answer: null, explanation: null }]);
  });
});
