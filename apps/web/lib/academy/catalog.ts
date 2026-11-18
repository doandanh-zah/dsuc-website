// TEMPORARY contract for the Academy catalog (docs/DECISIONS.md, 2026-11-17).
// Backend has not published these endpoints yet. Shapes are checked at runtime, so a malformed
// row is dropped instead of breaking the page.
//
//   GET /tracks          → Track[]          (learning paths, in display order)
//   GET /courses         → CourseSummary[]  (published courses + the caller's progress)
//   GET /courses/:slug   → CourseDetail     (chapters, lessons, lock state, progress); 404 when missing

import { parseCertificateCode } from "@/lib/academy/certificate";
import { clampProgress, parseCourse, type Course } from "@/lib/api/home";

export const ACADEMY_PATHS = {
  tracks: "/tracks",
  courses: "/courses",
  course: (slug: string) => `/courses/${encodeURIComponent(slug)}`,
} as const;

export type Track = {
  /** Stable key, also used in the URL filter (?track=developer). */
  key: string;
  title: string;
  description: string | null;
};

export type CourseSummary = Course & {
  track_key: string | null;
  description: string | null;
  /** The caller's progress 0–100; null when they have not started. */
  progress: number | null;
};

export type LessonKind = "video" | "reading" | "slide" | "quiz" | "test";

export type LessonSummary = {
  id: string;
  /** Display number inside the course, e.g. "2.3". */
  number: string;
  title: string;
  kind: LessonKind;
  duration_minutes: number | null;
  /** Questions in a quiz or chapter test. */
  question_count: number | null;
  completed: boolean;
};

export type ChapterStatus = "not_started" | "in_progress" | "completed" | "locked";

export type ChapterTestResult = { score: number; total: number; passed: boolean };

export type Chapter = {
  id: string;
  number: number;
  title: string;
  status: ChapterStatus;
  /** Why a locked chapter is locked, e.g. "Mở khi đạt bài test chương 2". */
  lock_reason: string | null;
  /** Best result of the chapter test, when the user has taken it. */
  test_result: ChapterTestResult | null;
  lessons: LessonSummary[];
};

export type CourseRef = { slug: string; title: string; completed: boolean };

export type CourseDetail = CourseSummary & {
  mentor: { handle: string | null; display_name: string } | null;
  /** Position of this course in its track, e.g. 2 of 5. */
  track_position: { index: number; total: number } | null;
  tags: string[];
  prerequisites: CourseRef[];
  /** `code` is set once earned; the public check is /verify/<code>. */
  certificate: { requirement: string; earned_at: string | null; code: string | null };
  chapters: Chapter[];
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const id = (v: unknown): string | null => (typeof v === "number" ? String(v) : text(v));
const positive = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : null;
const count = (v: unknown): number => positive(v) ?? 0;

function parseList<T>(rows: unknown, parse: (v: unknown) => T | null): T[] {
  if (!Array.isArray(rows)) return [];
  return rows.map(parse).filter((row): row is T => row !== null);
}

export const LESSON_KINDS: readonly LessonKind[] = ["video", "reading", "slide", "quiz", "test"];
const CHAPTER_STATUSES: readonly ChapterStatus[] = ["not_started", "in_progress", "completed", "locked"];

export function parseTrack(v: unknown): Track | null {
  if (!isRecord(v)) return null;
  const key = text(v.key);
  const title = text(v.title);
  if (!key || !title) return null;
  return { key, title, description: text(v.description) };
}

export const parseTracks = (rows: unknown) => parseList(rows, parseTrack);

export function parseCourseSummary(v: unknown): CourseSummary | null {
  const course = parseCourse(v);
  if (!course || !isRecord(v)) return null;
  return {
    ...course,
    track_key: text(v.track_key),
    description: text(v.description),
    progress: v.progress == null ? null : clampProgress(v.progress),
  };
}

export const parseCourseSummaries = (rows: unknown) => parseList(rows, parseCourseSummary);

export function parseLessonSummary(v: unknown): LessonSummary | null {
  if (!isRecord(v)) return null;
  const lessonId = id(v.id);
  const title = text(v.title);
  const kind = LESSON_KINDS.find((k) => k === v.kind);
  if (!lessonId || !title || !kind) return null;
  return {
    id: lessonId,
    number: text(v.number) ?? "",
    title,
    kind,
    duration_minutes: positive(v.duration_minutes),
    question_count: positive(v.question_count),
    completed: v.completed === true,
  };
}

function parseTestResult(v: unknown): ChapterTestResult | null {
  if (!isRecord(v)) return null;
  const total = positive(v.total);
  if (!total || typeof v.score !== "number" || !Number.isFinite(v.score)) return null;
  return { score: Math.min(total, Math.max(0, Math.round(v.score))), total, passed: v.passed === true };
}

export function parseChapter(v: unknown): Chapter | null {
  if (!isRecord(v)) return null;
  const chapterId = id(v.id);
  const title = text(v.title);
  if (!chapterId || !title) return null;
  const status = CHAPTER_STATUSES.find((s) => s === v.status) ?? "not_started";
  return {
    id: chapterId,
    number: count(v.number),
    title,
    status,
    lock_reason: status === "locked" ? text(v.lock_reason) : null,
    test_result: parseTestResult(v.test_result),
    lessons: parseList(v.lessons, parseLessonSummary),
  };
}

function parseCourseRef(v: unknown): CourseRef | null {
  if (!isRecord(v)) return null;
  const slug = text(v.slug);
  const title = text(v.title);
  return slug && title ? { slug, title, completed: v.completed === true } : null;
}

export function parseCourseDetail(v: unknown): CourseDetail | null {
  const summary = parseCourseSummary(v);
  if (!summary || !isRecord(v)) return null;
  const mentorName = isRecord(v.mentor) ? text(v.mentor.display_name) : null;
  const pos = isRecord(v.track_position) ? v.track_position : null;
  const index = positive(pos?.index);
  const total = positive(pos?.total);
  const cert = isRecord(v.certificate) ? v.certificate : {};
  return {
    ...summary,
    mentor: mentorName && isRecord(v.mentor) ? { handle: text(v.mentor.handle), display_name: mentorName } : null,
    track_position: index && total && index <= total ? { index, total } : null,
    tags: Array.isArray(v.tags) ? v.tags.map(text).filter((t): t is string => t !== null).slice(0, 8) : [],
    prerequisites: parseList(v.prerequisites, parseCourseRef),
    certificate: {
      requirement: text(cert.requirement) ?? "",
      earned_at: text(cert.earned_at),
      code: text(cert.earned_at) ? parseCertificateCode(cert.code) : null,
    },
    chapters: parseList(v.chapters, parseChapter).sort((a, b) => a.number - b.number),
  };
}

// ---- Helpers shared by the catalog and course pages ----

export type CourseStatusFilter = "in_progress" | "completed";
export type CatalogFilters = { status: CourseStatusFilter | null; track: string | null };

export function filtersFromParams(params: { get(name: string): string | null }): CatalogFilters {
  const status = params.get("status");
  return {
    status: status === "in_progress" || status === "completed" ? status : null,
    track: text(params.get("track")),
  };
}

export function filtersToSearch(f: CatalogFilters): string {
  const p = new URLSearchParams();
  if (f.status) p.set("status", f.status);
  if (f.track) p.set("track", f.track);
  const s = p.toString();
  return s ? `?${s}` : "";
}

export function filterCourses(courses: CourseSummary[], f: CatalogFilters): CourseSummary[] {
  return courses.filter((c) => {
    if (f.track && c.track_key !== f.track) return false;
    const p = c.progress ?? 0;
    if (f.status === "completed") return p >= 100;
    if (f.status === "in_progress") return p > 0 && p < 100;
    return true;
  });
}

export type TrackStats = Track & { course_count: number; progress: number };

/** Course count per track and the user's progress over the whole track (average of its courses). */
export function trackStats(tracks: Track[], courses: CourseSummary[]): TrackStats[] {
  return tracks.map((t) => {
    const own = courses.filter((c) => c.track_key === t.key);
    const progress = own.length ? Math.round(own.reduce((sum, c) => sum + (c.progress ?? 0), 0) / own.length) : 0;
    return { ...t, course_count: own.length, progress };
  });
}

export const LESSON_KIND_LABELS: Record<LessonKind, string> = {
  video: "Video",
  reading: "Đọc",
  slide: "Slide",
  quiz: "Quiz",
  test: "Bài test",
};

/** "Video · 10 phút", "Bài test · 10 câu". */
export function lessonMeta(l: Pick<LessonSummary, "kind" | "duration_minutes" | "question_count">): string {
  const extra =
    l.kind === "quiz" || l.kind === "test"
      ? l.question_count && `${l.question_count} câu`
      : l.duration_minutes && `${l.duration_minutes} phút`;
  return [LESSON_KIND_LABELS[l.kind], extra].filter(Boolean).join(" · ");
}

/** Lessons the user can open, in course order (locked chapters skipped). */
export function openLessons(course: Pick<CourseDetail, "chapters">): LessonSummary[] {
  return course.chapters.filter((c) => c.status !== "locked").flatMap((c) => c.lessons);
}

/** The lesson to resume: the first open lesson not completed yet; null when everything open is done. */
export function nextLesson(course: Pick<CourseDetail, "chapters">): LessonSummary | null {
  return openLessons(course).find((l) => !l.completed) ?? null;
}

export function lessonHref(courseSlug: string, lesson: Pick<LessonSummary, "id" | "kind">): string {
  const base = `/academy/${encodeURIComponent(courseSlug)}`;
  return lesson.kind === "test"
    ? `${base}/test/${encodeURIComponent(lesson.id)}`
    : `${base}/${encodeURIComponent(lesson.id)}`;
}
