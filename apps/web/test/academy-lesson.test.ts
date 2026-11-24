vi.mock("server-only", () => ({}));
vi.mock("@/lib/api/mock-grading", async () => {
  const { gradeMockRequests } = await import("@/lib/mock-server/grade");
  return { requestMockGrades: async (requests: Parameters<typeof gradeMockRequests>[0]) => gradeMockRequests(requests) };
});
import { afterEach, describe, expect, it, vi } from "vitest";
import { academyRouteFromPath } from "@/components/academy/lesson/lesson-view";
import {
  markdownHeadings,
  normalizeAnswer,
  parseLessonDetail,
  parseLineRef,
  safeUrl,
  slugify,
  videoEmbed,
} from "@/lib/academy/lesson";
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

afterEach(() => vi.unstubAllGlobals());

const me = { did: "did:privy:test" };
const post = (body: unknown): RequestInit => ({ method: "POST", body: JSON.stringify(body) });

describe("lesson helpers", () => {
  it("normalizes text answers: trim, spaces, case", () => {
    expect(normalizeAnswer("  Mint_To ")).toBe("mint_to");
    expect(normalizeAnswer("find  PROGRAM\taddress")).toBe("find program address");
  });

  it("embeds only YouTube, Vimeo and direct files", () => {
    expect(videoEmbed("https://youtu.be/M7lc1UVf-VE")).toMatchObject({ kind: "iframe", src: expect.stringContaining("youtube-nocookie.com/embed/M7lc1UVf-VE") });
    expect(videoEmbed("https://www.youtube.com/watch?v=M7lc1UVf-VE&t=3").kind).toBe("iframe");
    expect(videoEmbed("https://vimeo.com/76979871")).toMatchObject({ kind: "iframe", src: "https://player.vimeo.com/video/76979871?autoplay=1" });
    expect(videoEmbed("https://cdn.example.com/a.mp4").kind).toBe("file");
    expect(videoEmbed("https://evil.example.com/embed").kind).toBe("link");
  });

  it("drops unsafe URLs", () => {
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("//evil.com/x")).toBeNull();
    expect(safeUrl("/images/a.png")).toBe("/images/a.png");
  });

  it("reads line references from links", () => {
    expect(parseLineRef("#L10-15")).toEqual({ file: null, from: 10, to: 15 });
    expect(parseLineRef("#Cargo.toml:L9")).toEqual({ file: "Cargo.toml", from: 9, to: 9 });
    expect(parseLineRef("#L15-10")).toEqual({ file: null, from: 10, to: 15 });
    expect(parseLineRef("#mint-la-gi")).toBeNull();
    expect(parseLineRef("https://x.com")).toBeNull();
  });

  it("lists ## headings outside code fences with Vietnamese-safe ids", () => {
    const md = "## Mint là gì\n\ntext\n\n```\n## not a heading\n```\n\n## Gọi **Token** Program\n### small";
    expect(markdownHeadings(md)).toEqual([
      { id: "mint-la-gi", title: "Mint là gì" },
      { id: "goi-token-program", title: "Gọi Token Program" },
    ]);
    expect(slugify("Đánh dấu đã học")).toBe("danh-dau-da-hoc");
  });

  it("parses the lesson route from the rewritten URL", () => {
    expect(academyRouteFromPath("/academy/rust/l-2-2")).toEqual({ kind: "lesson", course: "rust", lesson: "l-2-2" });
    expect(academyRouteFromPath("/academy/rust/test/l-2-t")).toEqual({ kind: "test", course: "rust", test: "l-2-t" });
    expect(academyRouteFromPath("/academy/rust")).toBeNull();
    expect(academyRouteFromPath("/lesson-view")).toBeNull();
  });

  it("rejects lessons with unknown content and strips bad resources", () => {
    const base = { id: "l1", course_slug: "rust", title: "A", kind: "video", chapter: { number: 1, title: "C" } };
    expect(parseLessonDetail({ ...base, content: { type: "podcast" } })).toBeNull();
    const d = parseLessonDetail({
      ...base,
      content: {
        type: "video",
        video_url: "https://youtu.be/M7lc1UVf-VE",
        resources: [
          { title: "ok", url: "https://spl.solana.com", kind: "link" },
          { title: "bad", url: "javascript:alert(1)" },
        ],
      },
      questions: [{ id: "q", type: "choice", prompt: "?", options: [{ id: "a", text: "only one" }] }],
    });
    expect(d?.content.type === "video" && d.content.resources.map((r) => r.title)).toEqual(["ok"]);
    expect(d?.questions).toEqual([]);
  });
});

describe("lesson mock", () => {
  it("never sends answer keys with the lesson", async () => {
    vi.stubGlobal("localStorage", memoryStorage());
    const raw = await mockFetch("/lessons/l-2-2", undefined, me);
    expect(JSON.stringify(raw)).not.toContain('"answer":"b"');
    const d = parseLessonDetail(raw);
    expect(d).toMatchObject({ course_slug: "rust-anchor-co-ban", number: "2.2", kind: "reading" });
    expect(d?.content.type === "reading" && d.content.files.map((f) => f.name)).toEqual(["lib.rs", "Cargo.toml", "tests/dsuc.ts"]);
    expect(d?.prev?.number).toBe("2.1");
    expect(d?.next?.number).toBe("2.3");
  });

  it("checks answers on the server side and remembers them", async () => {
    vi.stubGlobal("localStorage", memoryStorage());
    const wrong = await mockFetch("/lessons/l-2-2/answers", post({ question_id: "q1", answer: "a" }), me);
    expect(wrong).toMatchObject({ correct: false, correct_answer: null });
    const right = await mockFetch("/lessons/l-2-2/answers", post({ question_id: "q2", answer: "  MINT_TO " }), me);
    expect(right).toMatchObject({ correct: true });
    await expect(mockFetch("/lessons/l-2-2/answers", post({ question_id: "q3", answer: "x" }), me)).rejects.toMatchObject({ status: 400 });
    const d = parseLessonDetail(await mockFetch("/lessons/l-2-2", undefined, me));
    expect(d?.answers.map((a) => [a.question_id, a.correct])).toEqual([
      ["q1", false],
      ["q2", true],
    ]);
  });

  it("grades multi_choice lesson answers by exact set match and rejects malformed inputs", async () => {
    vi.stubGlobal("localStorage", memoryStorage());
    for (const bad of ["a", [], ["a", "a"], ["a", "unknown"]]) {
      await expect(mockFetch("/lessons/l-2-2/answers", post({ question_id: "q4", answer: bad }), me)).rejects.toMatchObject({ status: 422 });
    }
    const partial = await mockFetch("/lessons/l-2-2/answers", post({ question_id: "q4", answer: ["a", "b"] }), me);
    expect(partial).toMatchObject({ question_id: "q4", answer: ["a", "b"], correct: false, correct_answer: null });
    const exact = await mockFetch("/lessons/l-2-2/answers", post({ question_id: "q4", answer: ["c", "a", "b"] }), me);
    expect(exact).toMatchObject({ question_id: "q4", answer: ["c", "a", "b"], correct: true, correct_answer: null });
    const d = parseLessonDetail(await mockFetch("/lessons/l-2-2", undefined, me));
    expect(d?.answers.find((a) => a.question_id === "q4")).toMatchObject({ answer: ["c", "a", "b"], correct: true });
  });

  it("marks a lesson done and raises course progress", async () => {
    vi.stubGlobal("localStorage", memoryStorage());
    const res = (await mockFetch("/lessons/l-2-3/complete", { method: "POST" }, me)) as { course_progress: number };
    expect(res.course_progress).toBe(50);
    expect(JSON.parse(globalThis.localStorage.getItem(MOCK_ACADEMY_STORAGE_KEY) ?? "{}").completed).toHaveProperty("l-2-3");
  });

  it("refuses lessons of a locked chapter", async () => {
    vi.stubGlobal("localStorage", memoryStorage());
    await expect(mockFetch("/lessons/l-3-1", undefined, me)).rejects.toMatchObject({ status: 403, code: "lesson_locked" });
    await expect(mockFetch("/lessons/l-3-1/complete", { method: "POST" }, me)).rejects.toMatchObject({ status: 403 });
    await expect(mockFetch("/lessons/nope", undefined, me)).rejects.toMatchObject({ status: 404 });
  });
});
