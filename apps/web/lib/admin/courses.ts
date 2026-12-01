// TEMPORARY contract for Admin · Khoá học (docs/DECISIONS.md, 2026-11-18). Backend has not published
// these endpoints yet; shapes are checked at runtime like lib/academy/*.
//
//   GET    /admin/tracks                 → AdminTrack[]            (display order, with course_count)
//   POST   /admin/tracks                 { title, description }   → AdminTrack
//   PATCH  /admin/tracks/:key            { title?, description? } → AdminTrack
//   PUT    /admin/tracks/order           { keys: string[] }       → AdminTrack[]
//   DELETE /admin/tracks/:key            → 204; 409 `track_not_empty` while a course uses it
//
//   GET    /admin/courses?track=         → AdminCourseRow[]
//   POST   /admin/courses                { title, slug, track_key } → AdminCourse (a draft, never published)
//   GET    /admin/courses/:id            → AdminCourse             (draft + the published version)
//   PATCH  /admin/courses/:id            Partial<CourseDraft> & { base_updated_at } → AdminCourse
//                                          saves the DRAFT only; `chapters`, when sent, replaces the whole
//                                          structure (chapters, lessons, order, visibility). 409 `stale_draft`
//                                          when base_updated_at is not the stored updated_at, 409 `slug_taken`.
//   POST   /admin/courses/:id/publish    → AdminCourse             (draft becomes what learners see; 422 `invalid_course`)
//   POST   /admin/courses/:id/unpublish  → AdminCourse             (learners no longer see the course; status "hidden")
//   DELETE /admin/courses/:id            → 204
//
// Every write adds an audit row (lib/admin/audit.ts). Admin only (403 otherwise). Learner endpoints
// (GET /courses, /courses/:slug, /lessons/:id …) read the PUBLISHED version only, without hidden lessons,
// and never a draft. Lesson numbers are not stored: they follow the order (chapter.index).
// Lesson and chapter ids are created by the browser (UUID) so a new lesson can be edited before it is saved.

import { LESSON_KINDS, type CourseVisibility, type LessonKind } from "@/lib/academy/catalog";
import { slugify } from "@/lib/academy/lesson";
import type { ApiFetch } from "@/lib/api/client";
import { parsePublishEmailNotification, type CoursePublishEmailNotification } from "./emails";
import { id, isRecord, parseList, text, timestamp } from "./parse";

export type { CourseVisibility };

export const ADMIN_COURSE_PATHS = {
  tracks: "/admin/tracks",
  track: (key: string) => `/admin/tracks/${encodeURIComponent(key)}`,
  trackOrder: "/admin/tracks/order",
  courses: (track?: string | null) => (track ? `/admin/courses?track=${encodeURIComponent(track)}` : "/admin/courses"),
  course: (courseId: string) => `/admin/courses/${encodeURIComponent(courseId)}`,
  publish: (courseId: string) => `/admin/courses/${encodeURIComponent(courseId)}/publish`,
  unpublish: (courseId: string) => `/admin/courses/${encodeURIComponent(courseId)}/unpublish`,
} as const;

/** draft = never published; published = learners see it; hidden = published once, then taken down. */
export type CourseStatus = "draft" | "published" | "hidden";
export const COURSE_STATUSES: readonly CourseStatus[] = ["draft", "published", "hidden"];

export const COURSE_STATUS_LABELS: Record<CourseStatus, string> = {
  draft: "Nháp",
  published: "Đã xuất bản",
  hidden: "Đang ẩn",
};

export const COURSE_VISIBILITIES: readonly CourseVisibility[] = ["public", "member_only"];

export const COURSE_VISIBILITY_LABELS: Record<CourseVisibility, string> = {
  public: "Public — mọi tài khoản đã đăng nhập",
  member_only: "Chỉ Member & Mentor",
};

export type AdminTrack = { key: string; title: string; description: string | null; course_count: number };

export type AdminCourseRow = {
  id: string;
  slug: string;
  title: string;
  track_key: string | null;
  status: CourseStatus;
  visibility?: CourseVisibility;
  chapter_count: number;
  lesson_count: number;
  learner_count: number;
  pending_changes: number;
  updated_at: string | null;
};

export type DraftLesson = {
  id: string;
  title: string;
  kind: LessonKind;
  /** Off = learners do not see the lesson (shown as "Nháp" in the editor). */
  visible: boolean;
  duration_minutes: number | null;
  question_count: number | null;
};

export type DraftChapter = { id: string; title: string; lessons: DraftLesson[] };

export type CourseDraft = {
  slug: string;
  title: string;
  track_key: string | null;
  description: string;
  cover_url: string | null;
  /** Passing the last test of the course earns a certificate. */
  certificate: boolean;
  /** Chapter n opens once the test of chapter n-1 is passed. */
  sequential: boolean;
  /** On = only members and mentors can learn it; off = every signed-in account. */
  members_only: boolean;
  /** Synced with members_only: "public" (all signed-in users) or "member_only" (members & mentors). */
  visibility: CourseVisibility;
  chapters: DraftChapter[];
};

export type AdminCourse = {
  id: string;
  status: CourseStatus;
  created_at: string | null;
  updated_at: string | null;
  published_at: string | null;
  learner_count: number;
  pending_changes: number;
  draft: CourseDraft;
  /** What learners see now; null while never published. */
  published: CourseDraft | null;
  /** Optional email delivery summary returned by POST /admin/courses/:id/publish. */
  email_notification?: CoursePublishEmailNotification;
};

export type CourseDraftPatch = Partial<CourseDraft> & { base_updated_at: string | null };
export type CreateCourseInput = { title: string; slug: string; track_key: string; visibility?: CourseVisibility };
export type TrackInput = { title: string; description: string | null };

/* ---------- parsing ---------- */

const count = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
const positiveOrNull = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : null);
const status = (v: unknown): CourseStatus => COURSE_STATUSES.find((s) => s === v) ?? "draft";
const visibilityOf = (v: Record<string, unknown>): CourseVisibility =>
  COURSE_VISIBILITIES.find((vis) => vis === v.visibility) ?? (v.members_only === true ? "member_only" : "public");

export function parseAdminTrack(v: unknown): AdminTrack | null {
  if (!isRecord(v)) return null;
  const key = text(v.key);
  const title = text(v.title);
  return key && title ? { key, title, description: text(v.description), course_count: count(v.course_count) } : null;
}

export const parseAdminTracks = (v: unknown) => parseList(v, parseAdminTrack);

export function parseAdminCourseRow(v: unknown): AdminCourseRow | null {
  if (!isRecord(v)) return null;
  const courseId = id(v.id);
  const slug = text(v.slug);
  const title = text(v.title);
  if (!courseId || !slug || !title) return null;
  const visibility =
    COURSE_VISIBILITIES.find((vis) => vis === v.visibility) ??
    (typeof v.members_only === "boolean" ? (v.members_only ? "member_only" : "public") : undefined);
  return {
    id: courseId,
    slug,
    title,
    track_key: text(v.track_key),
    status: status(v.status),
    ...(visibility ? { visibility } : {}),
    chapter_count: count(v.chapter_count),
    lesson_count: count(v.lesson_count),
    learner_count: count(v.learner_count),
    pending_changes: count(v.pending_changes),
    updated_at: timestamp(v.updated_at),
  };
}

export const parseAdminCourseRows = (v: unknown) => parseList(v, parseAdminCourseRow);

function parseDraftLesson(v: unknown): DraftLesson | null {
  if (!isRecord(v)) return null;
  const lessonId = id(v.id);
  const kind = LESSON_KINDS.find((k) => k === v.kind);
  if (!lessonId || !kind) return null;
  return {
    id: lessonId,
    title: typeof v.title === "string" ? v.title : "",
    kind,
    visible: v.visible !== false,
    duration_minutes: positiveOrNull(v.duration_minutes),
    question_count: positiveOrNull(v.question_count),
  };
}

function parseDraftChapter(v: unknown): DraftChapter | null {
  if (!isRecord(v)) return null;
  const chapterId = id(v.id);
  if (!chapterId) return null;
  return { id: chapterId, title: typeof v.title === "string" ? v.title : "", lessons: parseList(v.lessons, parseDraftLesson) };
}

export function parseCourseDraft(v: unknown): CourseDraft | null {
  if (!isRecord(v)) return null;
  const slug = text(v.slug);
  if (!slug) return null;
  const visibility = visibilityOf(v);
  return {
    slug,
    title: typeof v.title === "string" ? v.title : "",
    track_key: text(v.track_key),
    description: typeof v.description === "string" ? v.description : "",
    cover_url: text(v.cover_url),
    certificate: v.certificate !== false,
    sequential: v.sequential !== false,
    members_only: visibility === "member_only",
    visibility,
    chapters: parseList(v.chapters, parseDraftChapter),
  };
}

export function parseAdminCourse(v: unknown): AdminCourse | null {
  if (!isRecord(v)) return null;
  const courseId = id(v.id);
  const draft = parseCourseDraft(v.draft);
  if (!courseId || !draft) return null;
  const emailNotification = v.email_notification == null ? null : parsePublishEmailNotification(v.email_notification);
  return {
    id: courseId,
    status: status(v.status),
    created_at: timestamp(v.created_at),
    updated_at: timestamp(v.updated_at),
    published_at: timestamp(v.published_at),
    learner_count: count(v.learner_count),
    pending_changes: count(v.pending_changes),
    draft,
    published: v.published == null ? null : parseCourseDraft(v.published),
    ...(emailNotification ? { email_notification: emailNotification } : {}),
  };
}

/* ---------- client ---------- */

export function adminCoursesApi(fetcher: ApiFetch) {
  const json = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });
  const course = async (p: Promise<unknown>) => {
    const parsed = parseAdminCourse(await p);
    if (!parsed) throw new Error("Phản hồi từ máy chủ không hợp lệ.");
    return parsed;
  };
  const track = async (p: Promise<unknown>) => {
    const parsed = parseAdminTrack(await p);
    if (!parsed) throw new Error("Phản hồi từ máy chủ không hợp lệ.");
    return parsed;
  };
  return {
    tracks: async () => parseAdminTracks(await fetcher(ADMIN_COURSE_PATHS.tracks)),
    createTrack: (input: TrackInput) => track(fetcher(ADMIN_COURSE_PATHS.tracks, json("POST", input))),
    updateTrack: (key: string, input: TrackInput) => track(fetcher(ADMIN_COURSE_PATHS.track(key), json("PATCH", input))),
    reorderTracks: async (keys: string[]) => parseAdminTracks(await fetcher(ADMIN_COURSE_PATHS.trackOrder, json("PUT", { keys }))),
    deleteTrack: (key: string) => fetcher(ADMIN_COURSE_PATHS.track(key), { method: "DELETE" }).then(() => undefined),
    list: async (trackKey?: string | null) => parseAdminCourseRows(await fetcher(ADMIN_COURSE_PATHS.courses(trackKey))),
    get: (courseId: string) => course(fetcher(ADMIN_COURSE_PATHS.course(courseId))),
    create: (input: CreateCourseInput) => course(fetcher(ADMIN_COURSE_PATHS.courses(), json("POST", input))),
    save: (courseId: string, patch: CourseDraftPatch) => {
      const payload: CourseDraftPatch = { ...patch };
      if (payload.visibility !== undefined) delete payload.members_only;
      return course(fetcher(ADMIN_COURSE_PATHS.course(courseId), json("PATCH", payload)));
    },
    publish: (courseId: string, options?: { notify_learners?: boolean }) =>
      course(
        fetcher(
          ADMIN_COURSE_PATHS.publish(courseId),
          options?.notify_learners !== undefined
            ? json("POST", { notify_learners: options.notify_learners })
            : { method: "POST" },
        ),
      ),
    unpublish: (courseId: string) => course(fetcher(ADMIN_COURSE_PATHS.unpublish(courseId), { method: "POST" })),
    remove: (courseId: string) => fetcher(ADMIN_COURSE_PATHS.course(courseId), { method: "DELETE" }).then(() => undefined),
  };
}

/* ---------- rules shared by the editor and the mock ---------- */

export const MAX_TITLE_LENGTH = 120;
export const MAX_DESCRIPTION_LENGTH = 300;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** "Rust & Anchor cho người mới" → "rust-anchor-cho-nguoi-moi". */
export const slugFromTitle = (title: string) => slugify(title).slice(0, 60).replace(/-$/, "");

export function slugError(slug: string): string | null {
  if (!slug) return "Nhập đường dẫn.";
  if (slug.length > 60) return "Tối đa 60 ký tự.";
  if (!SLUG_RE.test(slug)) return "Chỉ dùng chữ thường không dấu, số và dấu gạch ngang.";
  return null;
}

export function titleError(title: string): string | null {
  const t = title.trim();
  if (!t) return "Nhập tên.";
  if (t.length > MAX_TITLE_LENGTH) return `Tối đa ${MAX_TITLE_LENGTH} ký tự.`;
  return null;
}

/** What blocks publishing, in words; empty when the draft can be published. */
export function publishProblems(d: CourseDraft): string[] {
  const out: string[] = [];
  const title = titleError(d.title);
  if (title) out.push(`Tên khoá: ${title.toLowerCase()}`);
  const slug = slugError(d.slug);
  if (slug) out.push(`Đường dẫn: ${slug.toLowerCase()}`);
  if (!d.track_key) out.push("Chọn track cho khoá.");
  if (!d.chapters.some((c) => c.lessons.some((l) => l.visible))) out.push("Cần ít nhất một bài đang hiện.");
  d.chapters.forEach((c, i) => {
    if (!c.title.trim()) out.push(`Chương ${i + 1} chưa có tên.`);
    if (c.lessons.filter((l) => l.kind === "test").length > 1) out.push(`Chương ${i + 1} có nhiều hơn một bài test.`);
    c.lessons.forEach((l, j) => {
      if (!l.title.trim()) out.push(`Bài ${i + 1}.${j + 1} chưa có tên.`);
    });
  });
  return out;
}

/** Display numbers by order: "2.3" for the third lesson of chapter 2. Never stored. */
export function lessonNumbers(chapters: DraftChapter[], onlyVisible = false): Map<string, string> {
  const out = new Map<string, string>();
  chapters.forEach((c, ci) => {
    let n = 0;
    for (const l of c.lessons) {
      if (onlyVisible && !l.visible) continue;
      n += 1;
      out.set(l.id, `${ci + 1}.${n}`);
    }
  });
  return out;
}

const INFO_FIELDS = ["title", "slug", "track_key", "description", "cover_url", "certificate", "sequential", "visibility"] as const;

/** Length of the longest common subsequence of two id lists. */
function lcs(a: string[], b: string[]): number {
  const row = new Array<number>(b.length + 1).fill(0);
  for (const x of a) {
    let prev = 0;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j];
      row[j] = x === b[j - 1] ? prev + 1 : Math.max(row[j], row[j - 1]);
      prev = keep;
    }
  }
  return row[b.length];
}

/** Items kept in both lists that changed place, counted as the fewest moves (common items minus LCS). */
function moves(before: string[], after: string[]): number {
  const both = new Set(before.filter((x) => after.includes(x)));
  const a = before.filter((x) => both.has(x));
  const b = after.filter((x) => both.has(x));
  return a.length - lcs(a, b);
}

/**
 * How many changes `draft` has over `published`: each info field; each chapter added, removed,
 * renamed or moved; each lesson added, removed, renamed, shown or hidden, moved or sent to another
 * chapter. A drag counts once, an insert does not count as moving the lessons after it.
 * A draft that was never published counts as one change.
 */
export function countChanges(published: CourseDraft | null, draft: CourseDraft): number {
  if (!published) return 1;
  let n = INFO_FIELDS.filter((f) => published[f] !== draft[f]).length;

  const chBefore = new Map(published.chapters.map((c) => [c.id, c]));
  const chAfter = new Map(draft.chapters.map((c) => [c.id, c]));
  for (const [cid, c] of chAfter) {
    const old = chBefore.get(cid);
    if (!old) n += 1;
    else if (old.title !== c.title) n += 1;
  }
  for (const cid of chBefore.keys()) if (!chAfter.has(cid)) n += 1;
  n += moves([...chBefore.keys()], [...chAfter.keys()]);

  const where = (d: CourseDraft) => new Map(d.chapters.flatMap((c) => c.lessons.map((l) => [l.id, { l, chapter: c.id }] as const)));
  const lb = where(published);
  const la = where(draft);
  for (const [lid, a] of la) {
    const b = lb.get(lid);
    if (!b) n += 1;
    else {
      if (b.l.title !== a.l.title) n += 1;
      if (b.l.visible !== a.l.visible) n += 1;
      if (b.chapter !== a.chapter) n += 1;
    }
  }
  for (const lid of lb.keys()) if (!la.has(lid)) n += 1;
  // Moves inside a chapter, among lessons that stayed in it.
  for (const c of draft.chapters) {
    const old = chBefore.get(c.id);
    if (!old) continue;
    const stayed = (ids: string[]) => ids.filter((x) => lb.get(x)?.chapter === c.id && la.get(x)?.chapter === c.id);
    n += moves(stayed(old.lessons.map((l) => l.id)), stayed(c.lessons.map((l) => l.id)));
  }
  return n;
}

/** Same content (field by field), used to tell whether the editor has unsaved edits. */
export function sameDraft(a: CourseDraft, b: CourseDraft): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * A new chapter or lesson id: a plain UUID, as the backend requires (chapters and lessons share one id
 * space per course, and ids never change).
 */
export function newId(): string {
  const uuid = globalThis.crypto?.randomUUID?.();
  if (uuid) return uuid;
  const hex = Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16));
  hex[12] = "4";
  hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const h = hex.join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function newLesson(kind: LessonKind, title: string): DraftLesson {
  return { id: newId(), title, kind, visible: false, duration_minutes: null, question_count: null };
}

export function newChapter(title: string): DraftChapter {
  return { id: newId(), title, lessons: [] };
}

/** Fields of one lesson the lesson editor changes; saved with the course structure. */
export type LessonMeta = Pick<DraftLesson, "title" | "visible" | "duration_minutes">;

/** Where a lesson sits in a draft, with its chapter; null when the draft no longer has it. */
export function findDraftLesson(d: CourseDraft, lessonId: string): { lesson: DraftLesson; chapter: DraftChapter; chapterIndex: number } | null {
  for (let i = 0; i < d.chapters.length; i++) {
    const lesson = d.chapters[i].lessons.find((l) => l.id === lessonId);
    if (lesson) return { lesson, chapter: d.chapters[i], chapterIndex: i };
  }
  return null;
}

/** `chapters` of `d` with one lesson's title, visibility and duration replaced; null when it is gone. */
export function withLessonMeta(d: CourseDraft, lessonId: string, meta: LessonMeta): DraftChapter[] | null {
  if (!findDraftLesson(d, lessonId)) return null;
  return d.chapters.map((c) => ({ ...c, lessons: c.lessons.map((l) => (l.id === lessonId ? { ...l, ...meta } : l)) }));
}

/** Position of a lesson: chapter index and index inside it. */
export type LessonSlot = { chapter: number; index: number };

/**
 * Moves the lesson at `from` so it sits at `to` (indexes in the target chapter before the move).
 * Returns a new chapter list; the input is not changed.
 */
export function moveLesson(chapters: DraftChapter[], from: LessonSlot, to: LessonSlot): DraftChapter[] {
  const lesson = chapters[from.chapter]?.lessons[from.index];
  if (!lesson || !chapters[to.chapter]) return chapters;
  const next = chapters.map((c) => ({ ...c, lessons: [...c.lessons] }));
  next[from.chapter].lessons.splice(from.index, 1);
  let index = to.index;
  if (from.chapter === to.chapter && to.index > from.index) index -= 1;
  const target = next[to.chapter].lessons;
  target.splice(Math.max(0, Math.min(target.length, index)), 0, lesson);
  return next;
}

/** Slot one step up or down from `slot`, crossing into the neighbour chapter at the edges; null at the ends. */
export function stepSlot(chapters: DraftChapter[], slot: LessonSlot, dir: -1 | 1): LessonSlot | null {
  const len = chapters[slot.chapter].lessons.length;
  if (dir === -1) {
    if (slot.index > 0) return { chapter: slot.chapter, index: slot.index - 1 };
    return slot.chapter > 0 ? { chapter: slot.chapter - 1, index: chapters[slot.chapter - 1].lessons.length } : null;
  }
  if (slot.index < len - 1) return { chapter: slot.chapter, index: slot.index + 2 };
  return slot.chapter < chapters.length - 1 ? { chapter: slot.chapter + 1, index: 0 } : null;
}

export function moveItem<T>(rows: readonly T[], from: number, to: number): T[] {
  const next = [...rows];
  if (from < 0 || from >= next.length) return next;
  const [moved] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(next.length, to)), 0, moved);
  return next;
}

/** "3 chương · 12 bài". */
export function contentLine(chapters: number, lessons: number): string {
  return `${chapters} chương · ${lessons} bài`;
}
