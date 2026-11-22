import { fullCaseFold } from "./case-fold.ts";
import type { PoolClient, QueryResultRow } from "pg";

export class AcademyError extends Error {
  readonly status: number;
  readonly code: string;
  readonly field?: string;
  readonly retryAfter?: number;
  constructor(
    status: number,
    code: string,
    message: string,
    field?: string,
    retryAfter?: number,
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.field = field;
    this.retryAfter = retryAfter;
  }
}
export function missing(): never {
  throw new AcademyError(404, "not_found", "Resource not found");
}
export function invalid(field?: string): never {
  throw new AcademyError(422, "invalid_field", "Invalid field", field);
}
export const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
export const uuid =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function safeText(value: unknown, max = 10000): value is string {
  return (
    typeof value === "string" &&
    [...value].length <= max &&
    !/[\u0000\ud800-\udfff]/u.test(value)
  );
}
export function answerFold(value: string): string {
  return fullCaseFold(
    value.normalize("NFC").trim().replace(/\s+/gu, " "),
  ).normalize("NFC");
}
export interface PrivateQuestion {
  id: string;
  type: "choice" | "text" | "code";
  prompt: string;
  options?: { id: string; text: string }[];
  correct_answer?: string | string[];
  explanation?: string | null;
  playground_url?: string | null;
  test_count?: number | null;
  exercise_id?: string;
}
export interface Lesson {
  id: string;
  title: string;
  kind: "video" | "reading" | "slide" | "quiz" | "test";
  visible: boolean;
  duration_minutes: number | null;
  question_count: number | null;
}
export interface Chapter {
  id: string;
  title: string;
  lessons: Lesson[];
}
export interface PrivateTest {
  description: string | null;
  time_limit_minutes: number;
  pass_percent: number;
  max_attempts: number;
  cooldown_minutes: number;
  is_final: boolean;
  questions: PrivateQuestion[];
}
export interface Publication {
  slug: string;
  title: string;
  track_key: string | null;
  description: string;
  cover_url: string | null;
  certificate: boolean;
  sequential: boolean;
  members_only: boolean;
  chapters: Chapter[];
  _academy: {
    version: 1;
    level: "beginner" | "intermediate" | "advanced";
    mentor: { handle: string | null; display_name: string } | null;
    tags: string[];
    prerequisites: string[];
    lessons: Record<
      string,
      { content: Record<string, unknown>; questions: PrivateQuestion[] }
    >;
    tests: Record<string, PrivateTest>;
  };
}
export interface CourseRow extends QueryResultRow {
  id: string;
  status: string;
  published: unknown;
  published_at: Date | null;
  track_title: string | null;
  track_order: number | null;
}
export interface Course extends Omit<CourseRow, "published"> {
  published: Publication;
}
export interface AttemptPolicy {
  version: 1;
  course_id: string;
  course_slug: string;
  course_title: string;
  chapter_id: string;
  chapter_number: number;
  chapter_title: string;
  lesson_id: string;
  pass_percent: number;
  max_attempts: number;
  cooldown_minutes: number;
  time_limit_minutes: number;
  is_final: boolean;
  certificate_enabled: boolean;
}
export interface AttemptRow extends QueryResultRow {
  id: string;
  user_id: string;
  test_id: string;
  attempt_number: number;
  started_at: Date;
  expires_at: Date;
  questions_snapshot: unknown;
  policy_snapshot: unknown;
  answers: Record<string, string>;
  flagged: string[];
  saved_at: Date | null;
  submitted_at: Date | null;
  result: unknown;
}
export interface State {
  completed: Map<string, Date>;
  answers: Map<string, { answer: string; correct: boolean }>;
  attempts: AttemptRow[];
  certificate: { id: string; issued_at: Date; revoked_at: Date | null } | null;
}
export type Query = Pick<PoolClient, "query">;
function integer(value: unknown, min: number, max: number): value is number {
  return (
    Number.isInteger(value) && Number(value) >= min && Number(value) <= max
  );
}
export function publicQuestion(q: PrivateQuestion) {
  if (q.type === "choice")
    return {
      id: q.id,
      type: q.type,
      prompt: q.prompt,
      options: q.options!.map((o) => ({ id: o.id, text: o.text })),
    };
  if (q.type === "code")
    return {
      id: q.id,
      type: q.type,
      prompt: q.prompt,
      playground_url: q.playground_url ?? null,
      test_count: q.test_count ?? null,
    };
  return { id: q.id, type: q.type, prompt: q.prompt };
}
function question(q: unknown, test: boolean): q is PrivateQuestion {
  if (
    !isObject(q) ||
    !safeText(q.id, 100) ||
    !uuid.test(q.id) ||
    !safeText(q.prompt, 20000)
  )
    return false;
  if (q.type === "code")
    return (
      !test &&
      typeof q.exercise_id === "string" &&
      uuid.test(q.exercise_id) &&
      (q.playground_url == null || safeText(q.playground_url, 2000)) &&
      (q.test_count == null || integer(q.test_count, 0, 1000))
    );
  if (q.type !== "choice" && q.type !== "text") return false;
  const keys = Array.isArray(q.correct_answer)
    ? q.correct_answer
    : [q.correct_answer];
  if (!keys.length || !keys.every((k) => safeText(k, 4000) && k.length > 0))
    return false;
  if (q.type === "choice") {
    if (
      !Array.isArray(q.options) ||
      q.options.length < 2 ||
      q.options.length > 20 ||
      !q.options.every(
        (o) => isObject(o) && safeText(o.id, 100) && safeText(o.text, 4000),
      )
    )
      return false;
    if (
      new Set(q.options.map((o) => (o as { id: string }).id)).size !==
      q.options.length
    )
      return false;
    const options = q.options as Record<string, unknown>[];
    if (!keys.every((k) => options.some((o) => o.id === k))) return false;
  }
  return true;
}
function httpUrl(value: unknown): boolean {
  if (!safeText(value, 4000)) return false;
  try {
    const url = new URL(value);
    return (
      ["http:", "https:"].includes(url.protocol) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}
function content(
  value: unknown,
  kind: string,
): value is Record<string, unknown> {
  if (!isObject(value) || value.type !== kind) return false;
  if (kind === "reading")
    return (
      safeText(value.markdown, 100000) &&
      Array.isArray(value.files) &&
      value.files.every(
        (f) =>
          isObject(f) &&
          safeText(f.name, 200) &&
          (f.path == null || safeText(f.path, 1000)) &&
          safeText(f.language, 100) &&
          safeText(f.code, 100000) &&
          Array.isArray(f.highlight) &&
          f.highlight.every(
            (h) => Array.isArray(h) && h.every((n) => integer(n, 0, 100000)),
          ),
      )
    );
  if (kind === "video")
    return (
      httpUrl(value.video_url) &&
      (value.poster_url == null || httpUrl(value.poster_url)) &&
      (value.summary == null || safeText(value.summary, 20000)) &&
      Array.isArray(value.resources) &&
      value.resources.every(
        (r) =>
          isObject(r) &&
          safeText(r.title, 1000) &&
          httpUrl(r.url) &&
          ["pdf", "github", "link"].includes(String(r.kind)),
      )
    );
  if (kind === "slide")
    return (
      Array.isArray(value.pages) &&
      value.pages.every(
        (p) => isObject(p) && httpUrl(p.image_url) && safeText(p.alt, 2000),
      ) &&
      (value.pdf_url == null || httpUrl(value.pdf_url))
    );
  return (
    kind === "quiz" && (value.intro == null || safeText(value.intro, 20000))
  );
}
/** Public DTOs are reconstructed, never spread from a privileged publication. */
export function publicContent(v: Record<string, unknown>, kind: string) {
  if (kind === "reading")
    return {
      type: kind,
      markdown: v.markdown,
      files: (v.files as Record<string, unknown>[]).map((f) => ({
        name: f.name,
        path: f.path ?? null,
        language: f.language,
        code: f.code,
        highlight: f.highlight,
      })),
    };
  if (kind === "video")
    return {
      type: kind,
      video_url: v.video_url,
      poster_url: v.poster_url ?? null,
      summary: v.summary ?? null,
      resources: (v.resources as Record<string, unknown>[]).map((r) => ({
        title: r.title,
        url: r.url,
        kind: r.kind,
      })),
    };
  if (kind === "slide")
    return {
      type: kind,
      pages: (v.pages as Record<string, unknown>[]).map((p) => ({
        image_url: p.image_url,
        alt: p.alt,
      })),
      pdf_url: v.pdf_url ?? null,
    };
  return { type: "quiz", intro: v.intro ?? null };
}
export function publication(
  value: unknown,
  onInvalidLesson?: (lessonId: string) => void,
): Publication | null {
  if (
    !isObject(value) ||
    !safeText(value.slug, 200) ||
    !safeText(value.title, 300) ||
    !safeText(value.description, 20000) ||
    (value.track_key !== null && !safeText(value.track_key, 1000)) ||
    (value.cover_url !== null && !httpUrl(value.cover_url)) ||
    ![value.certificate, value.sequential, value.members_only].every(
      (v) => typeof v === "boolean",
    ) ||
    !Array.isArray(value.chapters) ||
    !isObject(value._academy)
  )
    return null;
  const a = value._academy;
  if (
    a.version !== 1 ||
    !["beginner", "intermediate", "advanced"].includes(String(a.level)) ||
    !Array.isArray(a.tags) ||
    !a.tags.every((t) => safeText(t, 100)) ||
    !Array.isArray(a.prerequisites) ||
    !a.prerequisites.every((s) => safeText(s, 200)) ||
    !isObject(a.lessons) ||
    !isObject(a.tests)
  )
    return null;
  if (
    a.mentor !== null &&
    (!isObject(a.mentor) ||
      !safeText(a.mentor.display_name, 200) ||
      (a.mentor.handle !== null && !safeText(a.mentor.handle, 100)))
  )
    return null;
  const ids = new Set<string>();
  for (const ch of value.chapters) {
    if (
      !isObject(ch) ||
      !safeText(ch.id, 100) ||
      !uuid.test(ch.id) ||
      ids.has(ch.id) ||
      !safeText(ch.title, 300) ||
      !Array.isArray(ch.lessons)
    )
      return null;
    ids.add(ch.id);
    for (const l of ch.lessons) {
      if (
        !isObject(l) ||
        !safeText(l.id, 100) ||
        !uuid.test(l.id) ||
        ids.has(l.id) ||
        !safeText(l.title, 300) ||
        !["video", "reading", "slide", "quiz", "test"].includes(
          String(l.kind),
        ) ||
        typeof l.visible !== "boolean" ||
        (l.duration_minutes !== null &&
          !integer(l.duration_minutes, 0, 100000)) ||
        (l.question_count !== null && !integer(l.question_count, 0, 10000))
      )
        return null;
      ids.add(l.id);
      if (!l.visible) continue;
      if (l.kind === "test") {
        const t = a.tests[l.id];
        if (
          !isObject(t) ||
          !(t.description === null || safeText(t.description, 20000)) ||
          !integer(t.time_limit_minutes, 1, 1440) ||
          !integer(t.pass_percent, 0, 100) ||
          !integer(t.max_attempts, 1, 100) ||
          !integer(t.cooldown_minutes, 0, 10080) ||
          typeof t.is_final !== "boolean" ||
          !Array.isArray(t.questions) ||
          !t.questions.length ||
          t.questions.length > 200 ||
          !t.questions.every((q) => question(q, true)) ||
          new Set(t.questions.map((q) => (q as PrivateQuestion).id)).size !==
            t.questions.length
        ) {
          onInvalidLesson?.(l.id);
          return null;
        }
      } else {
        const body = a.lessons[l.id];
        if (
          !isObject(body) ||
          !content(body.content, String(l.kind)) ||
          !Array.isArray(body.questions) ||
          body.questions.length > 200 ||
          !body.questions.every((q) => question(q, false)) ||
          new Set(body.questions.map((q) => (q as PrivateQuestion).id)).size !==
            body.questions.length
        ) {
          onInvalidLesson?.(l.id);
          return null;
        }
      }
    }
  }
  return value as unknown as Publication;
}
export function attemptPolicy(value: unknown): AttemptPolicy {
  if (
    !isObject(value) ||
    value.version !== 1 ||
    !["course_id", "chapter_id", "lesson_id"].every(
      (k) => typeof value[k] === "string" && uuid.test(String(value[k])),
    ) ||
    !safeText(value.course_slug, 200) ||
    !safeText(value.course_title, 300) ||
    !safeText(value.chapter_title, 300) ||
    !integer(value.chapter_number, 1, 10000) ||
    !integer(value.pass_percent, 0, 100) ||
    !integer(value.max_attempts, 1, 100) ||
    !integer(value.cooldown_minutes, 0, 10080) ||
    !integer(value.time_limit_minutes, 1, 1440) ||
    typeof value.is_final !== "boolean" ||
    typeof value.certificate_enabled !== "boolean"
  )
    throw new AcademyError(
      409,
      "attempt_policy_unavailable",
      "Attempt policy unavailable",
    );
  return value as unknown as AttemptPolicy;
}
export function privateQuestions(value: unknown): PrivateQuestion[] {
  if (
    !Array.isArray(value) ||
    !value.length ||
    !value.every((q) => question(q, true))
  )
    throw new AcademyError(
      409,
      "attempt_policy_unavailable",
      "Attempt questions unavailable",
    );
  return value as PrivateQuestion[];
}
export function correct(q: PrivateQuestion, answer: string): boolean {
  if (q.type === "code") return false;
  const keys = Array.isArray(q.correct_answer)
    ? q.correct_answer
    : [q.correct_answer!];
  return q.type === "choice"
    ? keys.includes(answer)
    : keys.some((key) => answerFold(key) === answerFold(answer));
}
export function visibleLessons(course: Course) {
  return course.published.chapters.flatMap((chapter, ci) =>
    chapter.lessons
      .filter((l) => l.visible)
      .map((lesson, li) => ({
        chapter,
        chapterIndex: ci,
        lesson,
        number: `${ci + 1}.${li + 1}`,
      })),
  );
}
export function lessonRef(item: ReturnType<typeof visibleLessons>[number]) {
  return {
    id: item.lesson.id,
    number: item.number,
    title: item.lesson.title,
    kind: item.lesson.kind,
    duration_minutes: item.lesson.duration_minutes,
  };
}
