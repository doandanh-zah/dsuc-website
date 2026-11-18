// TEMPORARY contract for the signed-in home page (docs/DECISIONS.md, 2026-11-17).
// Backend has not published these endpoints yet; the shapes below are what the frontend
// expects and are checked at runtime, so a malformed row is dropped instead of breaking the page.
//
//   GET /members/featured  → FeaturedMember[]   (members and mentors chosen by the board)
//   GET /me/learning       → LearningItem[]     (courses the user started, any order)
//   GET /courses?limit=3   → Course[]           (published courses, newest first)

import { parseCertificateCode } from "@/lib/academy/certificate";
import type { Role, SocialLinks } from "./types";

export type { SocialLinks };

export const HOME_PATHS = {
  featuredMembers: "/members/featured",
  myLearning: "/me/learning",
  courses: (limit: number) => `/courses?limit=${limit}`,
} as const;

export type FeaturedMember = {
  id: string;
  handle: string;
  display_name: string | null;
  avatar_url: string | null;
  role: Role;
  position: string | null;
  department: string | null;
  /** Club number shown as #001 on the card. */
  member_number: number;
  socials: SocialLinks | null;
};

export type CourseLevel = "beginner" | "intermediate" | "advanced";

export type Course = {
  id: string;
  slug: string;
  title: string;
  /** Learning path, e.g. "Solana Developer". */
  track: string | null;
  cover_url: string | null;
  lesson_count: number;
  duration_minutes: number;
  level: CourseLevel;
};

export type LessonRef = {
  id: string;
  /** Display number inside the course, e.g. "2.3". */
  number: string;
  title: string;
  kind: "video" | "text";
  duration_minutes: number | null;
};

export type LearningItem = {
  course: Course;
  /** 0–100. */
  progress: number;
  /** The lesson to resume; null when the course is complete. */
  next_lesson: LessonRef | null;
  last_activity_at: string;
  /** Set when the course is complete and the certificate issued; links to /verify/<code>. */
  certificate_code: string | null;
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const id = (v: unknown): string | null => (typeof v === "number" ? String(v) : text(v));
const count = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

const ROLES: readonly Role[] = ["community", "member", "mentor"];
const LEVELS: readonly CourseLevel[] = ["beginner", "intermediate", "advanced"];

function parseSocials(v: unknown): SocialLinks | null {
  if (!isRecord(v)) return null;
  return { x: text(v.x), github: text(v.github), telegram: text(v.telegram), website: text(v.website) };
}

export function parseFeaturedMember(v: unknown): FeaturedMember | null {
  if (!isRecord(v)) return null;
  const memberId = id(v.id);
  const handle = text(v.handle);
  const role = ROLES.find((r) => r === v.role);
  if (!memberId || !handle || !role) return null;
  return {
    id: memberId,
    handle,
    display_name: text(v.display_name),
    avatar_url: text(v.avatar_url),
    role,
    position: role === "member" ? text(v.position) : null,
    department: text(v.department),
    member_number: count(v.member_number),
    socials: parseSocials(v.socials),
  };
}

export function parseCourse(v: unknown): Course | null {
  if (!isRecord(v)) return null;
  const courseId = id(v.id);
  const slug = text(v.slug);
  const title = text(v.title);
  if (!courseId || !slug || !title) return null;
  return {
    id: courseId,
    slug,
    title,
    track: text(v.track),
    cover_url: text(v.cover_url),
    lesson_count: count(v.lesson_count),
    duration_minutes: count(v.duration_minutes),
    level: LEVELS.find((l) => l === v.level) ?? "beginner",
  };
}

function parseLesson(v: unknown): LessonRef | null {
  if (!isRecord(v)) return null;
  const lessonId = id(v.id);
  const title = text(v.title);
  if (!lessonId || !title) return null;
  return {
    id: lessonId,
    number: text(v.number) ?? "",
    title,
    kind: v.kind === "video" ? "video" : "text",
    duration_minutes: count(v.duration_minutes) || null,
  };
}

export function clampProgress(v: unknown): number {
  if (typeof v !== "number" || !Number.isFinite(v)) return 0;
  return Math.min(100, Math.max(0, Math.round(v)));
}

export function parseLearningItem(v: unknown): LearningItem | null {
  if (!isRecord(v)) return null;
  const course = parseCourse(v.course);
  if (!course) return null;
  const progress = clampProgress(v.progress);
  return {
    course,
    progress,
    next_lesson: progress >= 100 ? null : parseLesson(v.next_lesson),
    last_activity_at: text(v.last_activity_at) ?? "",
    certificate_code: progress >= 100 ? parseCertificateCode(v.certificate_code) : null,
  };
}

function parseList<T>(rows: unknown, parse: (v: unknown) => T | null): T[] {
  if (!Array.isArray(rows)) return [];
  return rows.map(parse).filter((row): row is T => row !== null);
}

export const parseFeaturedMembers = (rows: unknown) => parseList(rows, parseFeaturedMember);
export const parseCourses = (rows: unknown) => parseList(rows, parseCourse);

/** Learning items, most recent activity first. */
export function parseLearning(rows: unknown): LearningItem[] {
  return parseList(rows, parseLearningItem).sort((a, b) => b.last_activity_at.localeCompare(a.last_activity_at));
}

/** The course to resume: the most recent one that is not finished. */
export function currentCourse(items: LearningItem[]): LearningItem | null {
  return items.find((item) => item.progress < 100) ?? null;
}

/** Where a course lives in the Academy. */
export function courseHref(course: Pick<Course, "slug">): string {
  return `/academy/${encodeURIComponent(course.slug)}`;
}

/** Card number, e.g. 7 → "#007". */
export function memberNumberLabel(n: number): string {
  return n > 0 ? `#${String(n).padStart(3, "0")}` : "#—";
}
