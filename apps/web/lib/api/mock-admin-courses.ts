// Admin · Khoá học in mock mode: /admin/tracks and /admin/courses over the shared catalog store
// (./mock-academy-store.ts), so a publish here shows up in /academy. Contract: lib/admin/courses.ts.
// Every write adds an audit row.

import { LESSON_KINDS } from "@/lib/academy/catalog";
import type { AuditChange } from "@/lib/admin/audit";
import {
  COURSE_VISIBILITIES,
  countChanges,
  parseCourseDraft,
  publishProblems,
  slugError,
  slugFromTitle,
  titleError,
  type AdminCourse,
  type AdminCourseRow,
  type AdminTrack,
  type CourseDraft,
  type CourseVisibility,
  type DraftChapter,
} from "@/lib/admin/courses";
import { contentProblems, isContentKind, parseContentDraft } from "@/lib/admin/lesson-content";
import { ApiError } from "./errors";
import { writeAudit } from "./mock-admin";
import { mockNotifyCoursePublished } from "./mock-admin-emails";
import { mockLessonBody } from "./mock-academy-content";
import { checkPublishQuestions, mockAdminQuestionTables, publishedExerciseIds } from "./mock-admin-questions";
import { courseStatus, readCatalog, writeCatalog, type MockCatalog, type StoredCourse } from "./mock-academy-store";
import type { Me } from "./types";

function body(init: RequestInit | undefined): Record<string, unknown> {
  try {
    const parsed: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : {};
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch {
    // fall through
  }
  throw new ApiError(400, "bad_request", "Body không hợp lệ (mock).");
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const lessonTotal = (d: CourseDraft) => d.chapters.reduce((n, c) => n + c.lessons.length, 0);

function resolveVisibility(input: Record<string, unknown>, fallback: CourseVisibility): CourseVisibility {
  const hasVis = "visibility" in input && input.visibility !== undefined;
  const hasMembers = "members_only" in input && input.members_only !== undefined;
  let vis: CourseVisibility | undefined;
  if (hasVis) {
    if (typeof input.visibility !== "string" || !COURSE_VISIBILITIES.includes(input.visibility as CourseVisibility)) {
      throw new ApiError(400, "invalid_visibility", "Quyền truy cập không hợp lệ.");
    }
    vis = input.visibility as CourseVisibility;
  }
  let membersOnly: boolean | undefined;
  if (hasMembers) {
    if (typeof input.members_only !== "boolean") {
      throw new ApiError(400, "invalid_members_only", "Trường members_only không hợp lệ.");
    }
    membersOnly = input.members_only;
  }
  if (vis !== undefined && membersOnly !== undefined && (vis === "member_only") !== membersOnly) {
    throw new ApiError(400, "invalid_visibility", "visibility và members_only xung đột.");
  }
  if (vis !== undefined) return vis;
  if (membersOnly !== undefined) return membersOnly ? "member_only" : "public";
  return fallback;
}

function trackRows(catalog: MockCatalog): AdminTrack[] {
  return catalog.tracks.map((t) => ({
    ...t,
    course_count: catalog.courses.filter((c) => c.draft.track_key === t.key).length,
  }));
}

/** Backend rule (BE-ACADEMY-AUTHORING §6): never published = 1; else structure changes + 1 if content changed. */
function pendingChanges(c: StoredCourse): number {
  if (!c.published) return 1;
  return countChanges(c.published, c.draft) + (c.content_changed ? 1 : 0);
}

function row(c: StoredCourse): AdminCourseRow {
  return {
    id: c.id,
    slug: c.draft.slug,
    title: c.draft.title,
    track_key: c.draft.track_key,
    status: courseStatus(c),
    visibility: c.draft.visibility,
    chapter_count: c.draft.chapters.length,
    lesson_count: lessonTotal(c.draft),
    learner_count: c.learner_count,
    pending_changes: pendingChanges(c),
    updated_at: c.updated_at,
  };
}

function full(c: StoredCourse): AdminCourse {
  return {
    id: c.id,
    status: courseStatus(c),
    created_at: c.created_at,
    updated_at: c.updated_at,
    published_at: c.published_at,
    learner_count: c.learner_count,
    pending_changes: pendingChanges(c),
    draft: c.draft,
    published: c.published,
  };
}

function trackTitle(catalog: MockCatalog, key: string | null): string | null {
  return key ? (catalog.tracks.find((t) => t.key === key)?.title ?? key) : null;
}

const onOff = (b: boolean) => (b ? "Bật" : "Tắt");

/** Audit changes for the info fields; structure changes are summed up in one line. */
/** A course draft as an audit snapshot: settings plus chapter and lesson titles. */
function draftSnapshot(d: CourseDraft): Record<string, unknown> {
  const { chapters, ...settings } = d;
  return { ...settings, chapters: chapters.map((c) => ({ id: c.id, title: c.title, lessons: c.lessons.map((l) => l.title) })) };
}

function draftChanges(catalog: MockCatalog, before: CourseDraft, after: CourseDraft): AuditChange[] {
  const fields: [string, (d: CourseDraft) => string | null][] = [
    ["Tên khoá", (d) => d.title || null],
    ["Đường dẫn", (d) => d.slug],
    ["Track", (d) => trackTitle(catalog, d.track_key)],
    ["Mô tả", (d) => d.description || null],
    ["Ảnh bìa", (d) => d.cover_url],
    ["Chứng chỉ", (d) => onOff(d.certificate)],
    ["Học theo thứ tự", (d) => onOff(d.sequential)],
    ["Quyền truy cập", (d) => (d.visibility === "member_only" ? "Chỉ Member & Mentor" : "Public")],
  ];
  const out = fields.map(([field, get]) => ({ field, before: get(before), after: get(after) })).filter((c) => c.before !== c.after);
  if (JSON.stringify(before.chapters) !== JSON.stringify(after.chapters)) {
    out.push({
      field: "Chương và bài",
      before: `${before.chapters.length} chương · ${lessonTotal(before)} bài`,
      after: `${after.chapters.length} chương · ${lessonTotal(after)} bài`,
    });
  }
  return out;
}

/** Checks a chapter list sent by the editor: ids unique and not owned by another course. */
function checkChapters(v: unknown, catalog: MockCatalog, courseId: string): DraftChapter[] {
  const parsed = parseCourseDraft({ slug: "x", chapters: v });
  if (!Array.isArray(v) || !parsed || parsed.chapters.length !== v.length) {
    throw new ApiError(400, "invalid_chapters", "Danh sách chương không hợp lệ.");
  }
  const owned = new Set<string>();
  for (const c of catalog.courses) {
    if (c.id === courseId) continue;
    for (const d of [c.draft, c.published]) d?.chapters.forEach((ch) => (owned.add(ch.id), ch.lessons.forEach((l) => owned.add(l.id))));
  }
  const seen = new Set<string>();
  for (const ch of parsed.chapters) {
    for (const itemId of [ch.id, ...ch.lessons.map((l) => l.id)]) {
      if (seen.has(itemId) || owned.has(itemId)) throw new ApiError(409, "id_conflict", `Mã ${itemId} đã được dùng.`);
      seen.add(itemId);
    }
    for (const l of ch.lessons) {
      if (!LESSON_KINDS.includes(l.kind)) throw new ApiError(400, "invalid_kind", "Loại bài không hợp lệ.");
      l.title = l.title.slice(0, 120);
    }
    ch.title = ch.title.slice(0, 120);
  }
  return parsed.chapters;
}

function slugTaken(catalog: MockCatalog, slug: string, except: string | null): boolean {
  return catalog.courses.some((c) => c.id !== except && (c.draft.slug === slug || c.published?.slug === slug));
}

function tracks(method: string, pathname: string, init: RequestInit | undefined, me: Me): unknown {
  const catalog = readCatalog();
  if (pathname === "/admin/tracks" && method === "GET") return trackRows(catalog);
  if (pathname === "/admin/tracks" && method === "POST") {
    const input = body(init);
    const title = str(input.title);
    const err = titleError(title);
    if (err) throw new ApiError(400, "invalid_title", err);
    let key = slugFromTitle(title) || "track";
    while (catalog.tracks.some((t) => t.key === key)) key = `${key}-2`;
    const track = { key, title, description: str(input.description) || null };
    catalog.tracks.push(track);
    writeCatalog(catalog);
    writeAudit({ actor_user_id: me.id, action: "create", table_name: "tracks", record_id: key, before: null, after: { ...track } });
    return trackRows(catalog).find((t) => t.key === key);
  }
  if (pathname === "/admin/tracks/order" && method === "PUT") {
    const keys = body(init).keys;
    const current = catalog.tracks.map((t) => t.key);
    if (!Array.isArray(keys) || keys.length !== current.length || !current.every((k) => keys.includes(k))) {
      throw new ApiError(400, "invalid_order", "Thứ tự track không hợp lệ.");
    }
    const before = catalog.tracks.map((t) => t.key);
    catalog.tracks = keys.map((k) => catalog.tracks.find((t) => t.key === k)!);
    writeCatalog(catalog);
    writeAudit({
      actor_user_id: me.id,
      action: "update",
      table_name: "tracks",
      record_id: "order",
      before: { order: before },
      after: { order: catalog.tracks.map((t) => t.key) },
    });
    return trackRows(catalog);
  }
  const m = /^\/admin\/tracks\/([^/]+)$/.exec(pathname);
  if (!m) return undefined;
  const key = decodeURIComponent(m[1]);
  const index = catalog.tracks.findIndex((t) => t.key === key);
  if (index === -1) throw new ApiError(404, "not_found", "Không tìm thấy track (mock).");
  const before = catalog.tracks[index];
  if (method === "PATCH") {
    const input = body(init);
    const title = "title" in input ? str(input.title) : before.title;
    const err = titleError(title);
    if (err) throw new ApiError(400, "invalid_title", err);
    const after = { ...before, title, description: "description" in input ? str(input.description) || null : before.description };
    catalog.tracks[index] = after;
    writeCatalog(catalog);
    writeAudit({ actor_user_id: me.id, action: "update", table_name: "tracks", record_id: key, before: { ...before }, after: { ...after } });
    return trackRows(catalog)[index];
  }
  if (method === "DELETE") {
    if (catalog.courses.some((c) => c.draft.track_key === key || c.published?.track_key === key)) {
      throw new ApiError(409, "track_not_empty", "Track còn khoá học. Chuyển các khoá sang track khác trước khi xoá.");
    }
    catalog.tracks.splice(index, 1);
    writeCatalog(catalog);
    writeAudit({ actor_user_id: me.id, action: "delete", table_name: "tracks", record_id: key, before: { ...before }, after: null });
    return null;
  }
  return undefined;
}

function courses(method: string, pathname: string, params: URLSearchParams, init: RequestInit | undefined, me: Me): unknown {
  const catalog = readCatalog();
  const now = new Date().toISOString();

  if (pathname === "/admin/courses" && method === "GET") {
    const track = params.get("track");
    return catalog.courses.filter((c) => !track || c.draft.track_key === track).map(row);
  }
  if (pathname === "/admin/courses" && method === "POST") {
    const input = body(init);
    const title = str(input.title);
    const slug = str(input.slug) || slugFromTitle(title);
    const trackKey = str(input.track_key);
    const err = titleError(title) ?? slugError(slug);
    if (err) throw new ApiError(400, "invalid_course", err);
    if (!catalog.tracks.some((t) => t.key === trackKey)) throw new ApiError(400, "invalid_track", "Chọn track.");
    if (slugTaken(catalog, slug, null)) throw new ApiError(409, "slug_taken", "Đường dẫn này đã có khoá khác dùng.");
    const vis = resolveVisibility(input, "public");
    const course: StoredCourse = {
      id: `c-${globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36)}`,
      created_at: now,
      updated_at: now,
      published_at: null,
      hidden: false,
      learner_count: 0,
      level: "beginner",
      mentor: null,
      tags: [],
      prerequisites: [],
      published: null,
      draft: {
        slug,
        title,
        track_key: trackKey,
        description: "",
        cover_url: null,
        certificate: true,
        sequential: true,
        members_only: vis === "member_only",
        visibility: vis,
        chapters: [],
      },
    };
    catalog.courses.push(course);
    writeCatalog(catalog);
    writeAudit({ actor_user_id: me.id, action: "create", table_name: "courses", record_id: course.id, before: null, after: { status: "draft", ...draftSnapshot(course.draft) } });
    return full(course);
  }

  const m = /^\/admin\/courses\/([^/]+)(\/publish|\/unpublish)?$/.exec(pathname);
  if (!m) return undefined;
  const index = catalog.courses.findIndex((c) => c.id === decodeURIComponent(m[1]));
  if (index === -1) throw new ApiError(404, "not_found", "Không tìm thấy khoá học (mock).");
  const course = catalog.courses[index];

  if (!m[2] && method === "GET") return full(course);

  if (!m[2] && method === "PATCH") {
    const input = body(init);
    if (input.base_updated_at !== course.updated_at) {
      throw new ApiError(409, "stale_draft", "Bản nháp vừa được người khác sửa. Tải lại để xem bản mới nhất.");
    }
    const next: CourseDraft = { ...course.draft };
    if ("title" in input) next.title = str(input.title).slice(0, 120);
    if ("slug" in input) {
      const slug = str(input.slug);
      const err = slugError(slug);
      if (err) throw new ApiError(400, "invalid_slug", err);
      if (slugTaken(catalog, slug, course.id)) throw new ApiError(409, "slug_taken", "Đường dẫn này đã có khoá khác dùng.");
      next.slug = slug;
    }
    if ("track_key" in input) {
      const key = str(input.track_key);
      if (!catalog.tracks.some((t) => t.key === key)) throw new ApiError(400, "invalid_track", "Track không tồn tại.");
      next.track_key = key;
    }
    if ("description" in input) next.description = str(input.description).slice(0, 300);
    if ("cover_url" in input) next.cover_url = str(input.cover_url) || null;
    for (const flag of ["certificate", "sequential"] as const) {
      if (typeof input[flag] === "boolean") next[flag] = input[flag];
    }
    if ("visibility" in input || "members_only" in input) {
      const vis = resolveVisibility(input, next.visibility);
      next.visibility = vis;
      next.members_only = vis === "member_only";
    }
    if ("chapters" in input) next.chapters = checkChapters(input.chapters, catalog, course.id);
    const changes = draftChanges(catalog, course.draft, next);
    const saved: StoredCourse = { ...course, draft: next, updated_at: now };
    catalog.courses[index] = saved;
    writeCatalog(catalog);
    if (changes.length) {
      writeAudit({ actor_user_id: me.id, action: "update", table_name: "courses", record_id: course.id, before: draftSnapshot(course.draft), after: draftSnapshot(next) });
    }
    return full(saved);
  }

  if (m[2] === "/publish" && method === "POST") {
    const problems = publishProblems(course.draft);
    if (problems.length) throw new ApiError(422, "invalid_course", problems.join(" "));
    for (const ch of course.draft.chapters) {
      for (const l of ch.lessons) {
        if (!l.visible || !isContentKind(l.kind)) continue;
        // Seeded lessons keep their learner body (some are placeholders); only Admin-written or new ones are checked.
        const written = Boolean(course.content && Object.hasOwn(course.content, l.id));
        if (!written && course.published?.chapters.some((ch) => ch.lessons.some((x) => x.id === l.id))) continue;
        const content = lessonContent(course, l.id, l.title, l.kind);
        const found = content === null ? [{ message: "Bài chưa có nội dung." }] : contentProblems(parseContentDraft(l.kind, content));
        if (found.length) throw new ApiError(422, "invalid_course", found[0].message, `lessons.${l.id}`);
      }
    }
    const questionIds = checkPublishQuestions(course);
    const published: StoredCourse = {
      ...course,
      published_question_ids: questionIds,
      published_exercise_ids: publishedExerciseIds(course, questionIds),
      published: structuredClone(course.draft),
      published_content: structuredClone(course.content ?? {}),
      content_changed: false,
      hidden: false,
      published_at: now,
      updated_at: now,
    };
    catalog.courses[index] = published;
    writeCatalog(catalog);
    writeAudit({
      actor_user_id: me.id,
      action: "publish",
      table_name: "courses",
      record_id: course.id,
      before: { status: courseStatus(course), ...(course.published ? draftSnapshot(course.published) : {}) },
      after: { status: "published", ...draftSnapshot(course.draft) },
    });
    const publishInput = body(init);
    const notifyLearners = publishInput.notify_learners === true;
    const emailNotification = notifyLearners
      ? mockNotifyCoursePublished(me, {
          id: published.id,
          slug: published.draft.slug,
          title: published.draft.title,
          description: published.draft.description,
          members_only: published.draft.visibility === "member_only" || published.draft.members_only,
        })
      : undefined;
    return emailNotification ? { ...full(published), email_notification: emailNotification } : full(published);
  }

  if (m[2] === "/unpublish" && method === "POST") {
    if (!course.published) throw new ApiError(409, "not_published", "Khoá chưa xuất bản.");
    const hidden: StoredCourse = { ...course, hidden: true, updated_at: now };
    catalog.courses[index] = hidden;
    writeCatalog(catalog);
    writeAudit({
      actor_user_id: me.id,
      action: "unpublish",
      table_name: "courses",
      record_id: course.id,
      before: { status: courseStatus(course) },
      after: { status: "hidden" },
    });
    return full(hidden);
  }

  if (!m[2] && method === "DELETE") {
    catalog.courses.splice(index, 1);
    writeCatalog(catalog);
    writeAudit({ actor_user_id: me.id, action: "delete", table_name: "courses", record_id: course.id, before: { status: courseStatus(course), ...draftSnapshot(course.draft) }, after: null });
    return null;
  }
  return undefined;
}

/** Seeded media use site paths; the real backend only stores http(s) URLs, so the editor sees absolute ones. */
function absoluteUrls<T>(v: T): T {
  if (Array.isArray(v)) return v.map(absoluteUrls) as T;
  if (!v || typeof v !== "object") return v;
  const origin = globalThis.location?.origin ?? "https://dsuc.website";
  return Object.fromEntries(
    Object.entries(v).map(([k, x]) => [k, (k.endsWith("_url") || k === "url") && typeof x === "string" && x.startsWith("/") && !x.startsWith("//") ? new URL(x, origin).href : absoluteUrls(x)]),
  ) as T;
}

/** Content of a lesson in the draft: what Admin wrote, else the seeded learner body (no questions). */
function lessonContent(course: StoredCourse, lessonId: string, title: string, kind: string): unknown {
  if (course.content && Object.hasOwn(course.content, lessonId)) return course.content[lessonId];
  if (kind === "test") return null;
  if (!course.published?.chapters.some((ch) => ch.lessons.some((l) => l.id === lessonId))) return null;
  const seeded = structuredClone(mockLessonBody(lessonId, title, kind as "video" | "reading" | "slide" | "quiz").content) as Record<string, unknown>;
  // The seed marks a missing video with about:blank; the editor shows it as an empty link.
  if (seeded.type === "video" && seeded.video_url === "about:blank") seeded.video_url = "";
  for (const key of Object.keys(seeded)) if (seeded[key] === null) delete seeded[key];
  return absoluteUrls(seeded);
}

const LESSON_FIELDS = ["id", "course_id", "chapter_id", "title", "kind", "visible", "sort_order", "content"];

function lessonRows(course: StoredCourse) {
  return course.draft.chapters.flatMap((ch) =>
    ch.lessons.map((l, i) => ({
      id: l.id,
      course_id: course.id,
      chapter_id: ch.id,
      title: l.title,
      kind: l.kind,
      visible: l.visible,
      sort_order: i + 1,
      content: lessonContent(course, l.id, l.title, l.kind),
    })),
  );
}

/** /admin/tables/lessons over the catalog: list by course, PATCH `content` (BE-ACADEMY-AUTHORING §3). */
function lessonTable(method: string, pathname: string, params: URLSearchParams, init: RequestInit | undefined, me: Me): unknown {
  const catalog = readCatalog();
  if (pathname === "/admin/tables/lessons" && method === "GET") {
    const courseId = params.get("filter[course_id]");
    const rows = catalog.courses.filter((c) => !courseId || c.id === courseId).flatMap(lessonRows);
    const offset = Math.max(0, Number(params.get("cursor")) || 0);
    const limit = Math.min(100, Math.max(1, Number(params.get("limit")) || 20));
    return { items: rows.slice(offset, offset + limit), next_cursor: offset + limit < rows.length ? String(offset + limit) : null, total: rows.length };
  }
  const m = /^\/admin\/tables\/lessons\/([^/]+)$/.exec(pathname);
  if (!m) return undefined;
  const lessonId = decodeURIComponent(m[1]);
  const index = catalog.courses.findIndex((c) => c.draft.chapters.some((ch) => ch.lessons.some((l) => l.id === lessonId)));
  if (index === -1) {
    if (catalog.courses.some((c) => c.published?.chapters.some((ch) => ch.lessons.some((l) => l.id === lessonId)))) {
      throw new ApiError(409, "content_retained", "Bài đã gỡ khỏi bản nháp, chỉ còn để đọc (mock).");
    }
    throw new ApiError(404, "not_found", "Không tìm thấy bài (mock).");
  }
  const course = catalog.courses[index];
  if (method === "GET") return lessonRows(course).find((r) => r.id === lessonId);
  if (method !== "PATCH") return undefined;
  const input = body(init);
  for (const key of Object.keys(input)) {
    if (!LESSON_FIELDS.includes(key)) throw new ApiError(422, "unknown_field", `Bảng lessons không có cột ${key}.`, key);
    if (key !== "content") throw new ApiError(422, "invalid_field", `Mock chỉ sửa cột content; ${key} sửa qua PATCH /admin/courses.`, key);
  }
  const content = input.content;
  if (content !== null && (typeof content !== "object" || Array.isArray(content) || JSON.stringify(content).length > 180_000)) {
    throw new ApiError(422, "invalid_field", "Nội dung bài không hợp lệ.", "content");
  }
  const before = lessonRows(course).find((r) => r.id === lessonId);
  const now = new Date().toISOString();
  const saved: StoredCourse = { ...course, content: { ...course.content, [lessonId]: content }, content_changed: true, updated_at: now };
  catalog.courses[index] = saved;
  writeCatalog(catalog);
  const after = lessonRows(saved).find((r) => r.id === lessonId);
  writeAudit({ actor_user_id: me.id, action: "update", table_name: "lessons", record_id: lessonId, before: { content: before?.content ?? null }, after: { content } });
  return after;
}

/** /admin/tracks… and /admin/courses…; `undefined` for other paths. The caller has checked admin. */
export function mockAdminCoursesFetch(method: string, pathname: string, params: URLSearchParams, init: RequestInit | undefined, me: Me): unknown {
  if (pathname === "/admin/tracks" || pathname.startsWith("/admin/tracks/")) return tracks(method, pathname, init, me);
  if (pathname === "/admin/courses" || pathname.startsWith("/admin/courses/")) return courses(method, pathname, params, init, me);
  if (pathname === "/admin/tables/lessons" || pathname.startsWith("/admin/tables/lessons/")) return lessonTable(method, pathname, params, init, me);
  if (/^\/admin\/tables\/(questions|tests|exercises)(\/|$)/.test(pathname)) return mockAdminQuestionTables(method, pathname, params, init, me);
  return undefined;
}
