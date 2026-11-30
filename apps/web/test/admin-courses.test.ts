import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseCourseDetail, parseCourseSummaries } from "@/lib/academy/catalog";
import {
  ADMIN_COURSE_PATHS,
  adminCoursesApi,
  countChanges,
  lessonNumbers,
  moveLesson,
  newChapter,
  newLesson,
  parseAdminCourse,
  publishProblems,
  slugError,
  slugFromTitle,
  stepSlot,
  type CourseDraft,
} from "@/lib/admin/courses";
import { adminLessonsApi } from "@/lib/admin/lesson-content";
import type { ApiFetch } from "@/lib/api/client";
import { MOCK_ME_STORAGE_KEY, mockFetch, type MockIdentity } from "@/lib/api/mock";
import { readMockAudit } from "@/lib/api/mock-admin";
import { auditDiff } from "@/lib/admin/audit";

const draft = (over: Partial<CourseDraft> = {}): CourseDraft => ({
  slug: "khoa-a",
  title: "Khoá A",
  track_key: "developer",
  description: "",
  cover_url: null,
  certificate: true,
  sequential: true,
  members_only: false,
  visibility: "public",
  chapters: [
    {
      id: "ch1",
      title: "Một",
      lessons: [
        { id: "a", title: "A", kind: "video", visible: true, duration_minutes: 5, question_count: null },
        { id: "b", title: "B", kind: "reading", visible: false, duration_minutes: null, question_count: null },
        { id: "t", title: "Test", kind: "test", visible: true, duration_minutes: null, question_count: 4 },
      ],
    },
    { id: "ch2", title: "Hai", lessons: [{ id: "c", title: "C", kind: "slide", visible: true, duration_minutes: null, question_count: null }] },
  ],
  ...over,
});

describe("admin course contract", () => {
  it("builds the paths", () => {
    expect(ADMIN_COURSE_PATHS.courses("product")).toBe("/admin/courses?track=product");
    expect(ADMIN_COURSE_PATHS.publish("c/1")).toBe("/admin/courses/c%2F1/publish");
    expect(ADMIN_COURSE_PATHS.track("media")).toBe("/admin/tracks/media");
  });

  it("parses a course and drops malformed lessons", () => {
    const c = parseAdminCourse({
      id: "c-1",
      status: "weird",
      draft: { ...draft(), chapters: [{ id: "x", title: "X", lessons: [{ id: "l", kind: "nope" }, { id: "m", kind: "quiz", title: "Q" }] }] },
      published: null,
    });
    expect(c?.status).toBe("draft");
    expect(c?.draft.chapters[0].lessons.map((l) => l.id)).toEqual(["m"]);
    expect(parseAdminCourse({ id: "c-1", draft: { title: "no slug" } })).toBeNull();
  });

  it("numbers lessons by order, optionally skipping hidden ones", () => {
    const d = draft();
    expect([...lessonNumbers(d.chapters)]).toEqual([["a", "1.1"], ["b", "1.2"], ["t", "1.3"], ["c", "2.1"]]);
    expect(lessonNumbers(d.chapters, true).get("t")).toBe("1.2");
  });

  it("moves lessons inside and across chapters", () => {
    const d = draft();
    const down = moveLesson(d.chapters, { chapter: 0, index: 0 }, stepSlot(d.chapters, { chapter: 0, index: 0 }, 1)!);
    expect(down[0].lessons.map((l) => l.id)).toEqual(["b", "a", "t"]);
    const across = moveLesson(d.chapters, { chapter: 0, index: 2 }, stepSlot(d.chapters, { chapter: 0, index: 2 }, 1)!);
    expect(across[0].lessons.map((l) => l.id)).toEqual(["a", "b"]);
    expect(across[1].lessons.map((l) => l.id)).toEqual(["t", "c"]);
    expect(stepSlot(d.chapters, { chapter: 0, index: 0 }, -1)).toBeNull();
    expect(d.chapters[0].lessons).toHaveLength(3);
  });

  it("counts changes against the published version", () => {
    const pub = draft();
    expect(countChanges(null, pub)).toBe(1);
    expect(countChanges(pub, structuredClone(pub))).toBe(0);
    const next = structuredClone(pub);
    next.title = "Khoá B";
    next.chapters[0].lessons[1].visible = true;
    next.chapters[1].lessons.push(newLesson("video", "Mới"));
    expect(countChanges(pub, next)).toBe(3);
  });

  it("validates slugs and what blocks publishing", () => {
    expect(slugFromTitle("Rust & Anchor cho người mới")).toBe("rust-anchor-cho-nguoi-moi");
    expect(slugError("Có dấu")).not.toBeNull();
    expect(slugError("ok-slug-1")).toBeNull();
    expect(publishProblems(draft())).toEqual([]);
    const bad = draft({ track_key: null, chapters: [{ ...newChapter(""), lessons: [newLesson("test", "x"), newLesson("test", "y")] }] });
    expect(publishProblems(bad)).toEqual([
      "Chọn track cho khoá.",
      "Cần ít nhất một bài đang hiện.",
      "Chương 1 chưa có tên.",
      "Chương 1 có nhiều hơn một bài test.",
    ]);
  });
});

describe("mock /admin/courses shares the catalog with /academy", () => {
  const admin: MockIdentity = { did: "did:privy:admin" };
  let store: Map<string, string>;
  const fetcher: ApiFetch = (path, init) => mockFetch(path, init, admin) as never;
  const api = adminCoursesApi(fetcher);
  const learnerCourses = async () => parseCourseSummaries(await fetcher("/courses"));
  const setMe = (me: Record<string, unknown>) => store.set(MOCK_ME_STORAGE_KEY, JSON.stringify(me));

  beforeEach(() => {
    store = new Map();
    setMe({ role: "member", position: "president", display_name: "Admin Test" });
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("is admin only", async () => {
    setMe({ role: "member", position: "media_lead" });
    await expect(api.list()).rejects.toMatchObject({ status: 403 });
    await expect(api.tracks()).rejects.toMatchObject({ status: 403 });
  });

  it("lists seeded courses with status, counts and pending changes", async () => {
    const rows = await api.list();
    const rust = rows.find((r) => r.id === "c-1")!;
    expect(rust).toMatchObject({ status: "published", chapter_count: 3, lesson_count: 13, pending_changes: 1 });
    expect(rows.find((r) => r.id === "c-7")).toMatchObject({ status: "draft", pending_changes: 1 });
    expect((await api.list("product")).every((r) => r.track_key === "product")).toBe(true);
    expect((await api.tracks()).map((t) => t.title)).toEqual(["Developer", "Product", "Media"]);
  });

  it("never shows a draft course or a hidden lesson to learners", async () => {
    expect((await learnerCourses()).some((c) => c.slug === "pitch-du-an-web3")).toBe(false);
    await expect(fetcher("/courses/pitch-du-an-web3")).rejects.toMatchObject({ status: 404 });
    // The hidden draft lesson l-3-4 of Rust & Anchor is not served.
    const rust = parseCourseDetail(await fetcher("/courses/rust-anchor-co-ban"))!;
    expect(rust.chapters.flatMap((c) => c.lessons).some((l) => l.id === "l-3-4")).toBe(false);
    await expect(fetcher("/lessons/l-3-4")).rejects.toMatchObject({ status: 404 });
  });

  it("saves drafts without touching what learners see, then publishes", async () => {
    const course = await api.get("c-1");
    const chapters = structuredClone(course.draft.chapters);
    chapters[0].lessons[0].title = "Account và chương trình (mới)";
    const saved = await api.save("c-1", { title: "Rust & Anchor 2026", chapters, base_updated_at: course.updated_at });
    expect(saved.pending_changes).toBe(3);
    expect(saved.published?.title).toBe("Rust & Anchor cho người mới");

    let detail = parseCourseDetail(await fetcher("/courses/rust-anchor-co-ban"))!;
    expect(detail.title).toBe("Rust & Anchor cho người mới");
    expect(detail.chapters[0].lessons[0].title).toBe("Account và chương trình");

    // A save based on an old copy is refused.
    await expect(api.save("c-1", { title: "x", base_updated_at: course.updated_at })).rejects.toMatchObject({ status: 409 });

    const published = await api.publish("c-1");
    expect(published).toMatchObject({ status: "published", pending_changes: 0 });
    detail = parseCourseDetail(await fetcher("/courses/rust-anchor-co-ban"))!;
    expect(detail.title).toBe("Rust & Anchor 2026");
    expect(detail.chapters[0].lessons[0].title).toBe("Account và chương trình (mới)");
    expect(detail.chapters[2].lessons.some((l) => l.id === "l-3-4")).toBe(false);

    const rows = readMockAudit();
    expect(rows.map((a) => `${a.table_name}.${a.action}`)).toEqual(["courses.publish", "courses.update"]);
    expect(auditDiff(rows[1].before, rows[1].after).map((c) => c.field)).toEqual(["title", "chapters"]);
  });

  it("renumbers learner lessons by order after a move", async () => {
    const course = await api.get("c-1");
    const chapters = moveLesson(course.draft.chapters, { chapter: 1, index: 3 }, { chapter: 1, index: 0 });
    await api.save("c-1", { chapters, base_updated_at: course.updated_at });
    await api.publish("c-1");
    const detail = parseCourseDetail(await fetcher("/courses/rust-anchor-co-ban"))!;
    expect(detail.chapters[1].lessons.slice(0, 2).map((l) => [l.number, l.title])).toEqual([
      ["2.1", "Tóm tắt token SPL"],
      ["2.2", "Mint và token account"],
    ]);
  });

  it("creates, publishes, hides and deletes a course", async () => {
    await expect(api.create({ title: "Trùng", slug: "rust-anchor-co-ban", track_key: "developer" })).rejects.toMatchObject({ status: 409 });
    const created = await api.create({ title: "Khoá mới", slug: "khoa-moi", track_key: "media" });
    expect(created.status).toBe("draft");
    await expect(api.publish(created.id)).rejects.toMatchObject({ status: 422 });

    const chapter = { ...newChapter("Bắt đầu"), lessons: [{ ...newLesson("video", "Chào"), visible: true }] };
    await api.save(created.id, { chapters: [chapter], base_updated_at: created.updated_at });
    // A visible lesson without content blocks publishing and points at that lesson.
    await expect(api.publish(created.id)).rejects.toMatchObject({ status: 422, code: "invalid_course", field: `lessons.${chapter.lessons[0].id}` });
    await adminLessonsApi(fetcher).saveContent(chapter.lessons[0].id, { type: "video", video_url: "https://youtu.be/dQw4w9WgXcQ", resources: [] });
    await api.publish(created.id);
    expect((await learnerCourses()).some((c) => c.slug === "khoa-moi")).toBe(true);

    const hidden = await api.unpublish(created.id);
    expect(hidden.status).toBe("hidden");
    expect((await learnerCourses()).some((c) => c.slug === "khoa-moi")).toBe(false);

    await api.remove(created.id);
    expect((await api.list()).some((r) => r.id === created.id)).toBe(false);
    expect(readMockAudit().map((a) => `${a.table_name}.${a.action}`)).toEqual([
      "courses.delete",
      "courses.unpublish",
      "courses.publish",
      "lessons.update",
      "courses.update",
      "courses.create",
    ]);
  });

  it("refuses lesson ids owned by another course", async () => {
    const course = await api.get("c-2");
    const chapters = structuredClone(course.draft.chapters);
    chapters[0].lessons.push({ ...newLesson("video", "Trộm"), id: "l-1-1" });
    await expect(api.save("c-2", { chapters, base_updated_at: course.updated_at })).rejects.toMatchObject({ status: 409 });
  });

  it("marks member-only courses as locked for community accounts while keeping syllabus previewable", async () => {
    const course = await api.get("c-6");
    const saved = await api.save("c-6", { visibility: "member_only", members_only: false, base_updated_at: course.updated_at });
    expect(saved.draft.visibility).toBe("member_only");
    expect(saved.draft.members_only).toBe(true);
    await api.publish("c-6");
    const asMember = (await learnerCourses()).find((c) => c.slug === "nghien-cuu-nguoi-dung");
    expect(asMember).toMatchObject({ visibility: "member_only", access_locked: false });
    setMe({ role: "community" });
    const asCommunity = (await learnerCourses()).find((c) => c.slug === "nghien-cuu-nguoi-dung");
    expect(asCommunity).toMatchObject({ visibility: "member_only", access_locked: true, progress: null });
    const detail = parseCourseDetail(await fetcher("/courses/nghien-cuu-nguoi-dung"))!;
    expect(detail.visibility).toBe("member_only");
    expect(detail.access_locked).toBe(true);
    expect(detail.progress).toBeNull();
    expect(detail.chapters.length).toBeGreaterThan(0);
    expect(detail.chapters.every((ch) => ch.status === "locked")).toBe(true);
    const firstLesson = detail.chapters[0].lessons[0];
    await expect(fetcher(`/lessons/${firstLesson.id}`)).rejects.toMatchObject({ status: 403, code: "members_only" });
  });

  it("creates a course with member_only visibility", async () => {
    const created = await api.create({ title: "Khoá nội bộ", slug: "khoa-noi-bo", track_key: "product", visibility: "member_only" });
    expect(created.draft.visibility).toBe("member_only");
    expect(created.draft.members_only).toBe(true);
    const rows = await api.list();
    expect(rows.find((r) => r.id === created.id)?.visibility).toBe("member_only");
  });

  it("drops the certificate and the chapter locks when switched off", async () => {
    const course = await api.get("c-1");
    await api.save("c-1", { certificate: false, sequential: false, base_updated_at: course.updated_at });
    await api.publish("c-1");
    store.set("dsuc.mockAcademy", JSON.stringify({ v: 1, completed: {}, tests: {} }));
    const detail = parseCourseDetail(await fetcher("/courses/rust-anchor-co-ban"))!;
    expect(detail.certificate).toEqual({ requirement: "Khoá này không cấp chứng chỉ.", earned_at: null });
    expect(detail.chapters.some((c) => c.status === "locked")).toBe(false);
  });

  it("manages tracks: order, rename, refuse deleting a used one", async () => {
    const added = await api.createTrack({ title: "Design", description: null });
    expect(added.key).toBe("design");
    const order = await api.reorderTracks(["media", "developer", "product", "design"]);
    expect(order.map((t) => t.key)).toEqual(["media", "developer", "product", "design"]);
    expect(((await fetcher("/tracks")) as { key: string }[]).map((t) => t.key)).toEqual(["media", "developer", "product", "design"]);
    await api.updateTrack("design", { title: "Thiết kế", description: "UI" });
    await expect(api.deleteTrack("media")).rejects.toMatchObject({ status: 409 });
    await api.deleteTrack("design");
    expect((await api.tracks()).map((t) => t.key)).toEqual(["media", "developer", "product"]);
    expect(readMockAudit().map((a) => `${a.table_name}.${a.action}.${a.record_id}`)).toEqual([
      "tracks.delete.design",
      "tracks.update.design",
      "tracks.update.order",
      "tracks.create.design",
    ]);
  });
});
