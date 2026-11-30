import { afterEach, describe, expect, it, vi } from "vitest";
import { courseSlugFromPath } from "@/components/academy/course-detail";
import {
  filterCourses,
  filtersFromParams,
  filtersToSearch,
  lessonHref,
  lessonMeta,
  nextLesson,
  parseCourseDetail,
  parseCourseSummaries,
  trackStats,
} from "@/lib/academy/catalog";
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
const base = { id: "c1", slug: "rust", title: "Rust", lesson_count: 3, duration_minutes: 30, level: "beginner" };

describe("catalog parsers", () => {
  it("keeps progress null when not started and clamps it otherwise", () => {
    const rows = parseCourseSummaries([
      { ...base, progress: null },
      { ...base, id: "c2", progress: 140, track_key: "developer" },
      { id: "bad" },
    ]);
    expect(rows.map((r) => r.progress)).toEqual([null, 100]);
    expect(rows[1].track_key).toBe("developer");
  });

  it("parses visibility and access_locked with safe defaults", () => {
    const rows = parseCourseSummaries([
      { ...base, id: "c-pub", progress: null },
      { ...base, id: "c-mem", visibility: "member_only", access_locked: true, progress: null },
      { ...base, id: "c-bad", visibility: "secret", access_locked: "yes", progress: 20 },
    ]);
    expect(rows.map((r) => [r.id, r.visibility, r.access_locked])).toEqual([
      ["c-pub", "public", false],
      ["c-mem", "member_only", true],
      ["c-bad", "public", false],
    ]);
    const detail = parseCourseDetail({ ...base, visibility: "member_only", access_locked: true, chapters: [] });
    expect(detail?.visibility).toBe("member_only");
    expect(detail?.access_locked).toBe(true);
  });

  it("drops unknown lesson kinds and keeps lock reasons only on locked chapters", () => {
    const d = parseCourseDetail({
      ...base,
      chapters: [
        { id: "a", number: 2, title: "B", status: "locked", lock_reason: "Mở sau", lessons: [] },
        {
          id: "b",
          number: 1,
          title: "A",
          status: "in_progress",
          lock_reason: "x",
          lessons: [
            { id: "l1", title: "Video", kind: "video", completed: true },
            { id: "l2", title: "Lạ", kind: "podcast" },
            { id: "l3", title: "Đọc", kind: "reading" },
          ],
        },
      ],
      track_position: { index: 4, total: 3 },
    });
    expect(d?.chapters.map((c) => c.id)).toEqual(["b", "a"]);
    expect(d?.chapters[0].lock_reason).toBeNull();
    expect(d?.chapters[1].lock_reason).toBe("Mở sau");
    expect(d?.chapters[0].lessons.map((l) => l.id)).toEqual(["l1", "l3"]);
    expect(d?.track_position).toBeNull();
    expect(d && nextLesson(d)?.id).toBe("l3");
  });
});

describe("catalog helpers", () => {
  const courses = parseCourseSummaries([
    { ...base, id: "a", track_key: "dev", progress: null },
    { ...base, id: "b", track_key: "dev", progress: 40 },
    { ...base, id: "c", track_key: "media", progress: 100 },
  ]);

  it("filters by status and track", () => {
    expect(filterCourses(courses, { status: "in_progress", track: null }).map((c) => c.id)).toEqual(["b"]);
    expect(filterCourses(courses, { status: "completed", track: null }).map((c) => c.id)).toEqual(["c"]);
    expect(filterCourses(courses, { status: null, track: "dev" }).map((c) => c.id)).toEqual(["a", "b"]);
  });

  it("round-trips filters through the URL and ignores unknown status", () => {
    const f = filtersFromParams(new URLSearchParams("status=completed&track=dev"));
    expect(filtersToSearch(f)).toBe("?status=completed&track=dev");
    expect(filtersFromParams(new URLSearchParams("status=lol"))).toEqual({ status: null, track: null });
  });

  it("averages track progress over its courses", () => {
    const stats = trackStats([{ key: "dev", title: "Dev", description: null }], courses);
    expect(stats[0]).toMatchObject({ course_count: 2, progress: 20 });
  });

  it("formats lesson meta and links", () => {
    expect(lessonMeta({ kind: "video", duration_minutes: 10, question_count: null })).toBe("Video · 10 phút");
    expect(lessonMeta({ kind: "test", duration_minutes: null, question_count: 8 })).toBe("Bài test · 8 câu");
    expect(lessonHref("rust", { id: "l-1", kind: "reading" })).toBe("/academy/rust/l-1");
    expect(lessonHref("rust", { id: "t 1", kind: "test" })).toBe("/academy/rust/test/t%201");
  });

  it("reads the course slug from the rewritten URL", () => {
    expect(courseSlugFromPath("/academy/rust-anchor-co-ban")).toBe("rust-anchor-co-ban");
    expect(courseSlugFromPath("/academy")).toBeNull();
    expect(courseSlugFromPath("/course-view")).toBeNull();
    expect(courseSlugFromPath("/academy/a/b")).toBeNull();
  });
});

describe("academy mock", () => {
  it("needs a signed-in user", async () => {
    await expect(mockFetch("/courses/rust-anchor-co-ban", undefined, null)).rejects.toMatchObject({ status: 401 });
  });

  it("serves the seed progress with chapter 3 locked behind the chapter 2 test", async () => {
    vi.stubGlobal("localStorage", memoryStorage());
    const d = parseCourseDetail(await mockFetch("/courses/rust-anchor-co-ban", undefined, me));
    expect(d?.chapters.map((c) => c.status)).toEqual(["completed", "in_progress", "locked"]);
    expect(d?.chapters[0].test_result).toEqual({ score: 9, total: 10, passed: true });
    expect(d && nextLesson(d)?.number).toBe("2.3");
    await expect(mockFetch("/courses/khong-co", undefined, me)).rejects.toMatchObject({ status: 404 });
  });

  it("keeps every later chapter locked while an earlier test is not passed", async () => {
    vi.stubGlobal("localStorage", memoryStorage({ [MOCK_ACADEMY_STORAGE_KEY]: JSON.stringify({ v: 1, completed: {}, tests: {} }) }));
    const d = parseCourseDetail(await mockFetch("/courses/rust-anchor-co-ban", undefined, me));
    expect(d?.chapters.map((c) => c.status)).toEqual(["not_started", "locked", "locked"]);
    expect(d?.progress).toBeNull();
  });

  it("unlocks the next chapter once the test is passed and feeds /me/learning", async () => {
    vi.stubGlobal(
      "localStorage",
      memoryStorage({
        [MOCK_ACADEMY_STORAGE_KEY]: JSON.stringify({
          v: 1,
          completed: { "l-1-t": "2026-11-16T00:00:00.000Z", "l-2-t": "2026-11-17T00:00:00.000Z" },
          tests: {
            "l-1-t": [{ score: 8, total: 10, passed: true, at: "2026-11-16T00:00:00.000Z" }],
            "l-2-t": [
              { score: 5, total: 8, passed: false, at: "2026-11-16T12:00:00.000Z" },
              { score: 7, total: 8, passed: true, at: "2026-11-17T00:00:00.000Z" },
            ],
          },
        }),
      }),
    );
    const d = parseCourseDetail(await mockFetch("/courses/rust-anchor-co-ban", undefined, me));
    expect(d?.chapters[1].test_result).toEqual({ score: 7, total: 8, passed: true });
    expect(d?.chapters[2].status).toBe("not_started");
    const learning = (await mockFetch("/me/learning", undefined, me)) as { course: { slug: string } }[];
    expect(learning.map((l) => l.course.slug)).toEqual(["rust-anchor-co-ban"]);
  });
});
