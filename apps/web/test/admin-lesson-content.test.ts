import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseLessonDetail } from "@/lib/academy/lesson";
import { adminCoursesApi, newId, newLesson, withLessonMeta, findDraftLesson } from "@/lib/admin/courses";
import {
  ADMIN_LESSON_PATHS,
  absoluteUpload,
  adminLessonsApi,
  applyMarkdown,
  contentProblems,
  emptyDraft,
  highlightText,
  imageMarkdown,
  invalidLessonId,
  learnerContent,
  lessonEditPath,
  lessonRouteFromPath,
  parseContentDraft,
  parseHighlight,
  serializeContent,
  tocOf,
  urlError,
  validText,
  videoSource,
  youtubePoster,
} from "@/lib/admin/lesson-content";
import { unsavedChanges } from "@/components/admin/lessons/lesson-editor";
import type { ApiFetch } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import { MOCK_ME_STORAGE_KEY, mockFetch, type MockIdentity } from "@/lib/api/mock";
import { readMockAudit } from "@/lib/api/mock-admin";

// The JSON examples of docs/BE-ACADEMY-AUTHORING.md §3, verbatim.
const VIDEO = {
  type: "video",
  video_url: "https://cdn.example.com/intro.mp4",
  poster_url: "https://cdn.example.com/intro.jpg",
  summary: "Tóm tắt (≤ 20000 ký tự, tuỳ chọn)",
  resources: [{ title: "Slide PDF", url: "https://example.com/deck.pdf", kind: "pdf" }],
};
const READING = {
  type: "reading",
  markdown: "# Tiêu đề\n\nNội dung (≤ 100000 ký tự)",
  files: [{ name: "lib.rs", path: "programs/demo/src/lib.rs", language: "rust", code: "pub fn hello() {}", highlight: [[1, 3]] }],
};
const SLIDE = {
  type: "slide",
  pages: [{ image_url: "https://cdn.example.com/s1.png", alt: "Trang 1" }],
  pdf_url: "https://cdn.example.com/deck.pdf",
};

describe("content parse and serialize (BE-ACADEMY-AUTHORING §3)", () => {
  it("round-trips the documented examples exactly", () => {
    expect(serializeContent(parseContentDraft("video", VIDEO))).toEqual(VIDEO);
    expect(serializeContent(parseContentDraft("reading", READING))).toEqual(READING);
    expect(serializeContent(parseContentDraft("slide", SLIDE))).toEqual(SLIDE);
    for (const c of [VIDEO, READING, SLIDE]) expect(contentProblems(parseContentDraft(c.type as "video", c))).toEqual([]);
  });

  it("omits empty optional fields and never sends extra keys", () => {
    const video = serializeContent({ type: "video", video_url: " https://youtu.be/abcdefghijk ", poster_url: " ", summary: "", resources: [] });
    expect(video).toEqual({ type: "video", video_url: "https://youtu.be/abcdefghijk", resources: [] });
    const reading = serializeContent({ type: "reading", markdown: "a\r\nb", files: [{ name: " x.ts ", path: "", language: "", code: "1\r\n2", highlight: [] }] });
    expect(reading).toEqual({ type: "reading", markdown: "a\nb", files: [{ name: "x.ts", language: "text", code: "1\n2", highlight: [] }] });
    expect(serializeContent({ type: "slide", pages: [], pdf_url: "" })).toEqual({ type: "slide", pages: [] });
    const extra = parseContentDraft("video", { ...VIDEO, secret: 1, resources: [{ ...VIDEO.resources[0], x: 2 }] });
    expect(Object.keys(serializeContent(extra))).toEqual(["type", "video_url", "poster_url", "summary", "resources"]);
    expect(Object.keys((serializeContent(extra).resources as object[])[0])).toEqual(["title", "url", "kind"]);
  });

  it("opens null, malformed or other-type content as an empty draft", () => {
    expect(parseContentDraft("reading", null)).toEqual(emptyDraft("reading"));
    expect(parseContentDraft("video", READING)).toEqual(emptyDraft("video"));
    expect(parseContentDraft("slide", { type: "slide", pages: [1, { image_url: 3, alt: "x" }] })).toEqual({ type: "slide", pdf_url: "", pages: [{ image_url: "", alt: "x" }] });
    expect(parseContentDraft("reading", { type: "reading", markdown: "m", files: [{ name: "a", code: "c", highlight: [[5, 2], [7], ["x"]] }] })).toMatchObject({
      files: [{ name: "a", path: "", language: "", code: "c", highlight: [[2, 5], [7, 7]] }],
    });
  });
});

describe("publish checks in the browser", () => {
  it("lists what the backend would refuse, by field", () => {
    const fields = (c: unknown, kind: "video" | "reading" | "slide") => contentProblems(parseContentDraft(kind, c)).map((p) => p.field);
    expect(fields({ type: "video", video_url: "", resources: [{ title: "", url: "ftp://x" }] }, "video")).toEqual(["video_url", "resources.0.title", "resources.0.url"]);
    expect(fields({ type: "video", video_url: "https://example.com/page", resources: [] }, "video")).toEqual(["video_url"]);
    expect(fields({ type: "reading", markdown: " ", files: [{ name: "a", code: "x" }, { name: "a", code: "" }] }, "reading")).toEqual(["markdown", "files.1.name", "files.1.code"]);
    expect(fields({ type: "slide", pages: [] }, "slide")).toEqual(["pages"]);
    expect(fields({ type: "slide", pages: [{ image_url: "javascript:alert(1)", alt: "" }], pdf_url: "http://u:p@x.y/a.pdf" }, "slide")).toEqual(["pages.0.image_url", "pages.0.alt", "pdf_url"]);
    const tooMany = { type: "reading", markdown: "m", files: Array.from({ length: 7 }, (_, i) => ({ name: `f${i}`, code: "x" })) };
    expect(fields(tooMany, "reading")).toEqual(["files"]);
  });

  it("checks URLs and text like the backend", () => {
    expect(urlError("https://a.b/c")).toBeNull();
    expect(urlError("data:text/html,x")).toMatch(/http/);
    expect(urlError("https://user:pw@a.b")).toMatch(/mật khẩu/);
    expect(urlError(`https://a.b/${"x".repeat(4000)}`)).toMatch(/4000/);
    expect(validText("ok 👍")).toBe(true);
    expect(validText("a\0b")).toBe(false);
    expect(validText("a\ud800b")).toBe(false);
  });

  it("recognises video sources the learner page can play", () => {
    expect(videoSource("https://youtu.be/dQw4w9WgXcQ")).toMatchObject({ kind: "youtube" });
    expect(videoSource("https://vimeo.com/123456")).toMatchObject({ kind: "vimeo" });
    expect(videoSource("https://cdn.x/a.webm")).toMatchObject({ kind: "file" });
    expect(videoSource("https://drive.google.com/file/d/x")).toMatchObject({ kind: "invalid" });
    expect(videoSource("")).toEqual({ kind: "empty" });
    expect(youtubePoster("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe("https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg");
    expect(youtubePoster("https://vimeo.com/1")).toBeNull();
  });

  it("builds the learner preview from the draft, null while not showable", () => {
    expect(learnerContent(parseContentDraft("video", VIDEO))).toMatchObject({ type: "video", poster_url: VIDEO.poster_url });
    expect(learnerContent(emptyDraft("video"))).toBeNull();
    expect(learnerContent(emptyDraft("reading"))).toBeNull();
    expect(learnerContent(parseContentDraft("reading", READING))).toMatchObject({ files: [{ name: "lib.rs", path: "programs/demo/src/lib.rs" }] });
    expect(learnerContent({ type: "slide", pages: [{ image_url: "bad", alt: "" }], pdf_url: "" })).toEqual({ type: "slide", pages: [], pdf_url: null });
  });
});

describe("reading helpers", () => {
  it("generates the table of contents from ## and ### outside code", () => {
    expect(tocOf("# T\n## Gọi **CPI**\n```\n## not\n```\n### Cấp quyền\n#### deep")).toEqual([
      { level: 2, title: "Gọi CPI", id: "goi-cpi" },
      { level: 3, title: "Cấp quyền", id: "cap-quyen" },
    ]);
  });

  it("parses highlighted lines", () => {
    expect(parseHighlight("10-15, 20")).toEqual([[10, 15], [20, 20]]);
    expect(parseHighlight("9–4")).toEqual([[4, 9]]);
    expect(parseHighlight("")).toEqual([]);
    expect(parseHighlight("a")).toBeNull();
    expect(parseHighlight("200000")).toBeNull();
    expect(highlightText([[10, 15], [20, 20]])).toBe("10-15, 20");
  });

  it("applies toolbar actions at the selection", () => {
    expect(applyMarkdown("ab cd", { start: 3, end: 5 }, "bold")).toEqual({ value: "ab **cd**", selection: { start: 5, end: 7 } });
    expect(applyMarkdown("x\nline", { start: 3, end: 3 }, "h2").value).toBe("x\n## line");
    expect(applyMarkdown("## a", { start: 0, end: 4 }, "h3").value).toBe("### a");
    expect(applyMarkdown("a\nb", { start: 0, end: 3 }, "list").value).toBe("- a\n- b");
    expect(applyMarkdown("t", { start: 1, end: 1 }, "code").value).toBe("t\n```rust\n// code\n```\n");
    expect(applyMarkdown("go", { start: 0, end: 2 }, "link").value).toBe("[go](https://)");
  });

  it("inserts an uploaded image with its alt text", () => {
    expect(imageMarkdown("intro", 5, "https://i.ibb.co/x.png", "Luồng [CPI]\n")).toEqual({ value: "intro\n\n![Luồng  CPI](https://i.ibb.co/x.png)\n", caret: 45 });
  });
});

describe("routes, ids and errors", () => {
  it("maps the lesson editor URL both ways", () => {
    expect(lessonEditPath("c 1", "l/2")).toBe("/admin/courses/c%201/lessons/l%2F2");
    expect(lessonRouteFromPath("/courses/c1/lessons/l2")).toEqual({ courseId: "c1", lessonId: "l2" });
    expect(lessonRouteFromPath("/admin/courses/c%201/lessons/l%2F2/")).toEqual({ courseId: "c 1", lessonId: "l/2" });
    expect(lessonRouteFromPath("/admin/courses/c1")).toBeNull();
    expect(ADMIN_LESSON_PATHS.list("c1", "100")).toBe("/admin/tables/lessons?filter[course_id]=c1&limit=100&cursor=100");
  });

  it("creates plain UUIDs for chapters and lessons (the backend refuses anything else)", () => {
    const re = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    expect(newId()).toMatch(re);
    expect(newLesson("video", "x").id).toMatch(re);
    vi.stubGlobal("crypto", {});
    try {
      expect(newId()).toMatch(re);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("stores uploads as absolute URLs (the backend accepts only http(s))", () => {
    expect(absoluteUpload("/dsuc-mark.png", "http://localhost:3000")).toBe("http://localhost:3000/dsuc-mark.png");
    expect(absoluteUpload("https://i.ibb.co/x.png")).toBe("https://i.ibb.co/x.png");
  });

  it("reads the lesson a publish error points at", () => {
    expect(invalidLessonId(new ApiError(422, "invalid_course", "x", "lessons.abc"))).toBe("abc");
    expect(invalidLessonId(new ApiError(422, "invalid_course", "x"))).toBeNull();
    expect(invalidLessonId(new ApiError(422, "invalid_field", "x", "lessons.abc"))).toBeNull();
  });

  it("describes unsaved edits for the leave dialog", () => {
    const meta = { title: "A", visible: false, duration_minutes: 10 };
    expect(unsavedChanges(meta, meta, false)).toEqual([]);
    expect(unsavedChanges(meta, { title: "B", visible: true, duration_minutes: null }, true)).toEqual([
      "Đổi tiêu đề bài",
      "Đổi thời lượng: 10 → — phút",
      "Hiện bài với học viên",
      "Sửa nội dung bài",
    ]);
  });
});

describe("mock /admin/tables/lessons over the course catalog", () => {
  const admin: MockIdentity = { did: "did:privy:admin" };
  let store: Map<string, string>;
  const fetcher: ApiFetch = (path, init) => mockFetch(path, init, admin) as never;
  const courses = adminCoursesApi(fetcher);
  const lessons = adminLessonsApi(fetcher);

  beforeEach(() => {
    store = new Map([[MOCK_ME_STORAGE_KEY, JSON.stringify({ role: "member", position: "president" })]]);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("lists every lesson of a course across pages, with content", async () => {
    const rows = await lessons.list("c-1");
    expect(rows).toHaveLength(13);
    expect(rows.every((r) => r.course_id === "c-1" && r.chapter_id)).toBe(true);
    const test = rows.find((r) => r.kind === "test")!;
    expect(test.content).toBeNull();
    expect(rows.find((r) => r.kind === "reading")?.content).toMatchObject({ type: "reading" });
  });

  it("saves content as a draft, moves updated_at, counts one pending change and audits", async () => {
    const before = await courses.get("c-1");
    const rows = await lessons.list("c-1");
    const reading = rows.find((r) => r.kind === "reading" && r.visible && r.chapter_id === rows[0].chapter_id)!;
    const saved = await lessons.saveContent(reading.id, READING);
    expect(saved.content).toEqual(READING);
    const after = await courses.get("c-1");
    expect(after.updated_at).not.toBe(before.updated_at);
    expect(after.pending_changes).toBe(before.pending_changes + 1);
    // The old updated_at is now stale for the structure.
    await expect(courses.save("c-1", { title: "x", base_updated_at: before.updated_at })).rejects.toMatchObject({ status: 409, code: "stale_draft" });
    expect(readMockAudit()[0]).toMatchObject({ table_name: "lessons", action: "update", record_id: reading.id });
    // Learners keep the published body until publish.
    const reader = parseLessonDetail(await fetcher(`/lessons/${reading.id}`));
    expect(reader?.content).not.toMatchObject({ markdown: READING.markdown });
    await courses.publish("c-1");
    const lesson = parseLessonDetail(await fetcher(`/lessons/${reading.id}`));
    expect(lesson?.content).toMatchObject({ type: "reading", markdown: READING.markdown, files: [{ name: "lib.rs" }] });
    expect((await courses.get("c-1")).pending_changes).toBe(0);
  });

  it("refuses fields other than content and malformed content", async () => {
    const id = (await lessons.list("c-1"))[0].id;
    const patch = (body: unknown) => fetcher(`/admin/tables/lessons/${id}`, { method: "PATCH", body: JSON.stringify(body) });
    await expect(patch({ content: {}, secret: 1 })).rejects.toMatchObject({ status: 422, code: "unknown_field", field: "secret" });
    await expect(patch({ content: [1] })).rejects.toMatchObject({ status: 422, code: "invalid_field", field: "content" });
    await expect(patch({ content: "x" })).rejects.toMatchObject({ status: 422, field: "content" });
    await expect(lessons.saveContent("nope", null)).rejects.toMatchObject({ status: 404 });
  });

  it("points a refused publish at the lesson whose content is invalid", async () => {
    const rows = await lessons.list("c-1");
    const video = rows.find((r) => r.kind === "video" && r.visible)!;
    await lessons.saveContent(video.id, { type: "video", video_url: "https://example.com/page", resources: [] });
    await expect(courses.publish("c-1")).rejects.toMatchObject({ status: 422, code: "invalid_course", field: `lessons.${video.id}` });
  });

  it("saves one lesson's title, visibility and duration onto the latest structure", async () => {
    const course = await courses.get("c-1");
    const id = course.draft.chapters[0].lessons[0].id;
    const chapters = withLessonMeta(course.draft, id, { title: "Mới", visible: false, duration_minutes: 12 })!;
    const saved = await courses.save("c-1", { chapters, base_updated_at: course.updated_at });
    expect(findDraftLesson(saved.draft, id)?.lesson).toMatchObject({ title: "Mới", visible: false, duration_minutes: 12 });
    expect(withLessonMeta(saved.draft, "missing", { title: "", visible: true, duration_minutes: null })).toBeNull();
  });
});
