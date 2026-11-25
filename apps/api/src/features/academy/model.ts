import { randomInt } from "node:crypto";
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
export type LearnerAnswer = string | string[];
export interface PrivateQuestion {
  id: string;
  type: "choice" | "multi_choice" | "text" | "code";
  prompt: string;
  options?: { id: string; text: string }[];
  correct_answer?: string | string[];
  explanation?: string | null;
  playground_url?: string | null;
  test_count?: number | null;
  exercise_id?: string;
  /** Choice and multi_choice questions only; absent in older snapshots means false. */
  shuffle_options?: boolean;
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
  /** Absent in older snapshots: false / null (every question). */
  shuffle_questions?: boolean;
  questions_per_attempt?: number | null;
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
  answers: Record<string, LearnerAnswer>;
  flagged: string[];
  saved_at: Date | null;
  submitted_at: Date | null;
  result: unknown;
}
export interface State {
  completed: Map<string, Date>;
  answers: Map<string, { answer: LearnerAnswer; correct: boolean }>;
  attempts: AttemptRow[];
  certificate: { id: string; issued_at: Date; revoked_at: Date | null } | null;
}
export type Query = Pick<PoolClient, "query">;
function integer(value: unknown, min: number, max: number): value is number {
  return (
    Number.isInteger(value) && Number(value) >= min && Number(value) <= max
  );
}
/** Unbiased Fisher-Yates over a copy; `pick` is injectable for tests. */
export function shuffled<T>(
  items: readonly T[],
  pick: (maxExclusive: number) => number = (n) => randomInt(n),
): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = pick(i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
/** Number of questions one attempt draws from a published test. */
export function drawSize(test: PrivateTest): number {
  const n = test.questions_per_attempt;
  return typeof n === "number" && n >= 1
    ? Math.min(n, test.questions.length)
    : test.questions.length;
}
/**
 * Draw the question set for a new attempt: a random subset when
 * questions_per_attempt is set, optionally reordered, with shuffled options for
 * flagged choice questions. The result is persisted on the attempt, so resume,
 * save, submit, grading and review all use exactly this set and order.
 */
export function drawAttemptQuestions(
  test: PrivateTest,
  pick?: (maxExclusive: number) => number,
): PrivateQuestion[] {
  const size = drawSize(test);
  let qs = [...test.questions];
  if (size < qs.length) {
    // Draw first (random subset), then keep bank order unless shuffling.
    const chosen = new Set(shuffled(qs, pick).slice(0, size).map((q) => q.id));
    qs = qs.filter((q) => chosen.has(q.id));
  }
  if (test.shuffle_questions === true) qs = shuffled(qs, pick);
  return qs.map((q) =>
    (q.type === "choice" || q.type === "multi_choice") &&
    q.shuffle_options === true
      ? { ...q, options: shuffled(q.options!, pick) }
      : q,
  );
}
export function publicQuestion(q: PrivateQuestion, shuffleNow = false) {
  if (q.type === "choice" || q.type === "multi_choice")
    return {
      id: q.id,
      type: q.type,
      prompt: q.prompt,
      options: (shuffleNow && q.shuffle_options === true
        ? shuffled(q.options!)
        : q.options!
      ).map((o) => ({ id: o.id, text: o.text })),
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
  if (q.shuffle_options !== undefined && typeof q.shuffle_options !== "boolean")
    return false;
  if (q.type === "code")
    return (
      !test &&
      typeof q.exercise_id === "string" &&
      uuid.test(q.exercise_id) &&
      (q.playground_url == null || safeText(q.playground_url, 2000)) &&
      (q.test_count == null || integer(q.test_count, 0, 1000))
    );
  if (q.type !== "choice" && q.type !== "multi_choice" && q.type !== "text")
    return false;
  if (q.type === "multi_choice" && !Array.isArray(q.correct_answer))
    return false;
  const keys = Array.isArray(q.correct_answer)
    ? q.correct_answer
    : [q.correct_answer];
  if (
    !keys.length ||
    keys.length > 20 ||
    !keys.every((k) => safeText(k, 4000) && k.length > 0)
  )
    return false;
  if (q.type === "multi_choice" && new Set(keys).size !== keys.length)
    return false;
  if (q.type === "choice" || q.type === "multi_choice") {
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
function nonSvgHttpUrl(value: unknown): boolean {
  if (!httpUrl(value)) return false;
  try {
    const u = new URL(value as string);
    return !/\.svg$/i.test(decodeURIComponent(u.pathname));
  } catch {
    return false;
  }
}
const MEDIA_ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
function validTimeRange(start: unknown, end: unknown): boolean {
  const sOk = start == null || integer(start, 0, 864000);
  const eOk = end == null || integer(end, 1, 864000);
  if (!sOk || !eOk) return false;
  if (start != null && end != null && (end as number) <= (start as number)) return false;
  return true;
}
function validReadingMedia(media: unknown): boolean {
  if (media === undefined) return true;
  if (!Array.isArray(media) || media.length > 6) return false;
  const seen = new Set<string>();
  for (const item of media) {
    if (!isObject(item)) return false;
    if (typeof item.id !== "string" || !MEDIA_ID_RE.test(item.id) || seen.has(item.id)) return false;
    seen.add(item.id);
    if (!safeText(item.title, 200) || !(item.title as string).trim()) return false;
    if (!httpUrl(item.video_url)) return false;
    if (item.poster_url != null && !nonSvgHttpUrl(item.poster_url)) return false;
    if (item.video_asset_id != null && (typeof item.video_asset_id !== "string" || !uuid.test(item.video_asset_id))) return false;
    if (!validTimeRange(item.start_seconds, item.end_seconds)) return false;
  }
  return true;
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
      ) &&
      validReadingMedia(value.media)
    );
  if (kind === "video")
    return (
      httpUrl(value.video_url) &&
      (value.poster_url == null || nonSvgHttpUrl(value.poster_url)) &&
      (value.summary == null || safeText(value.summary, 20000)) &&
      (value.video_asset_id == null || (typeof value.video_asset_id === "string" && uuid.test(value.video_asset_id))) &&
      validTimeRange(value.start_seconds, value.end_seconds) &&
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
export function publicContent(
  v: Record<string, unknown>,
  kind: string,
  subtitleMap?: ReadonlyMap<string, unknown[]>,
) {
  if (kind === "reading") {
    const out: Record<string, unknown> = {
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
    if (Array.isArray(v.media)) {
      out.media = (v.media as Record<string, unknown>[]).map((m) => {
        const assetId = typeof m.video_asset_id === "string" ? m.video_asset_id : null;
        return {
          id: m.id,
          title: m.title,
          video_url: m.video_url,
          poster_url: m.poster_url ?? null,
          video_asset_id: assetId,
          start_seconds: m.start_seconds ?? null,
          end_seconds: m.end_seconds ?? null,
          subtitles: assetId ? (subtitleMap?.get(assetId) ?? []) : [],
        };
      });
    }
    return out;
  }
  if (kind === "video") {
    const assetId = typeof v.video_asset_id === "string" ? v.video_asset_id : null;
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
      ...(assetId !== null || v.video_asset_id !== undefined ? { video_asset_id: assetId } : {}),
      ...(v.start_seconds !== undefined ? { start_seconds: v.start_seconds ?? null } : {}),
      ...(v.end_seconds !== undefined ? { end_seconds: v.end_seconds ?? null } : {}),
      ...(assetId ? { subtitles: subtitleMap?.get(assetId) ?? [] } : {}),
    };
  }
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
          (t.shuffle_questions !== undefined &&
            typeof t.shuffle_questions !== "boolean") ||
          !Array.isArray(t.questions) ||
          (t.questions_per_attempt != null &&
            !integer(t.questions_per_attempt, 1, t.questions.length)) ||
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
export function correct(
  q: PrivateQuestion,
  answer: LearnerAnswer | undefined,
): boolean {
  if (q.type === "code" || answer === undefined) return false;
  if (q.type === "multi_choice") {
    if (!Array.isArray(answer) || !Array.isArray(q.correct_answer)) return false;
    if (!answer.every((a) => typeof a === "string")) return false;
    const given = new Set(answer);
    if (given.size !== answer.length) return false;
    const expected = new Set(q.correct_answer);
    return (
      given.size === expected.size && [...expected].every((k) => given.has(k))
    );
  }
  if (typeof answer !== "string") return false;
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
