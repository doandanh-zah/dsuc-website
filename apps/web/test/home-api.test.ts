import { afterEach, describe, expect, it, vi } from "vitest";
import {
  clampProgress,
  currentCourse,
  memberNumberLabel,
  parseCourses,
  parseFeaturedMembers,
  parseLearning,
} from "@/lib/api/home";
import { mockFetch } from "@/lib/api/mock";
import { MOCK_FEATURED_STORAGE_KEY } from "@/lib/api/mock-home";

afterEach(() => vi.unstubAllGlobals());

const course = { id: "c1", slug: "rust", title: "Rust", lesson_count: 12, duration_minutes: 480, level: "beginner" };

describe("home API parsers", () => {
  it("drops malformed members and clears position for non-members", () => {
    const rows = parseFeaturedMembers([
      { id: 1, handle: "a", role: "member", position: "president", member_number: 1 },
      { id: 2, handle: "b", role: "mentor", position: "president" },
      { id: 3, role: "member" },
      { id: 4, handle: "d", role: "admin" },
      "junk",
    ]);
    expect(rows.map((r) => r.handle)).toEqual(["a", "b"]);
    expect(rows[0]).toMatchObject({ id: "1", position: "president", member_number: 1 });
    expect(rows[1].position).toBeNull();
  });

  it("returns [] for a non-array body", () => {
    expect(parseCourses({ error: "x" })).toEqual([]);
    expect(parseFeaturedMembers(null)).toEqual([]);
  });

  it("defaults unknown course levels and counts", () => {
    expect(parseCourses([{ ...course, level: "expert", lesson_count: -3 }])[0]).toMatchObject({
      level: "beginner",
      lesson_count: 0,
    });
  });

  it("sorts learning by last activity and picks the latest unfinished course", () => {
    const items = parseLearning([
      { course: { ...course, id: "old" }, progress: 40, last_activity_at: "2026-01-01" },
      { course: { ...course, id: "done" }, progress: 100, last_activity_at: "2026-03-01", next_lesson: { id: "l", title: "x" } },
      { course: { ...course, id: "new" }, progress: 20, last_activity_at: "2026-02-01" },
    ]);
    expect(items.map((i) => i.course.id)).toEqual(["done", "new", "old"]);
    expect(items[0].next_lesson).toBeNull();
    expect(currentCourse(items)?.course.id).toBe("new");
    expect(currentCourse(items.filter((i) => i.progress === 100))).toBeNull();
  });

  it("clamps progress and formats card numbers", () => {
    expect([clampProgress(-5), clampProgress(42.4), clampProgress(120), clampProgress("x")]).toEqual([0, 42, 100, 0]);
    expect(memberNumberLabel(7)).toBe("#007");
    expect(memberNumberLabel(0)).toBe("#—");
  });
});

describe("mock home endpoints", () => {
  const me = { did: "did:privy:x" };

  it("needs a signed-in user", async () => {
    await expect(mockFetch("/members/featured", undefined, null)).rejects.toMatchObject({ status: 401 });
  });

  it("serves sample data that passes the parsers, and honours ?limit", async () => {
    vi.stubGlobal("localStorage", { getItem: () => null });
    expect(parseFeaturedMembers(await mockFetch("/members/featured", undefined, me)).length).toBeGreaterThan(8);
    expect(parseCourses(await mockFetch("/courses?limit=2", undefined, me))).toHaveLength(2);
    expect(currentCourse(parseLearning(await mockFetch("/me/learning", undefined, me)))).not.toBeNull();
  });

  it("lets localStorage replace a list, e.g. with [] for the empty state", async () => {
    vi.stubGlobal("localStorage", { getItem: (k: string) => (k === MOCK_FEATURED_STORAGE_KEY ? "[]" : null) });
    await expect(mockFetch("/members/featured", undefined, me)).resolves.toEqual([]);
  });
});
