import { requestMockGrades, type MockGradeRequest } from "./mock-grading";
// Academy in mock mode (NEXT_PUBLIC_API_MOCK=1): the published catalog of ./mock-academy-store.ts
// (edited in Admin · Khoá học) plus the user's progress, which lives in localStorage under
// "dsuc.mockAcademy" so a reload keeps it.
//   localStorage.removeItem("dsuc.mockAcademy")                                   // back to the sample progress
//   localStorage.setItem("dsuc.mockAcademy", JSON.stringify({ v: 1, completed: {}, tests: {} }))  // nothing learned yet
//
// Contract: lib/academy/catalog.ts. In a course that is learned in order (the default), chapter n is
// locked until the test of chapter n-1 is passed.

import type { Chapter, CourseDetail, CourseSummary } from "@/lib/academy/catalog";
import { type AnswerResult, type LessonContent, type LessonDetail, type Question } from "@/lib/academy/lesson";
import type { Attempt, TestInfo, TestResult } from "@/lib/academy/test";
import { CERTIFICATE_ISSUER, verifyHref } from "@/lib/academy/certificate";
import { SITE_URL } from "@/lib/env";
import { mockLessonBody, mockTest, type MockTest } from "./mock-academy-content";
import { mockLessonSubtitlesWithEtag } from "./mock-academy-subtitles";
import type { LearningItem } from "./home";
import { ApiError } from "./errors";
import { MOCK_ACADEMY_COURSES, type CourseSeed } from "./mock-academy-seed";
import { liveCourses, liveTracks, readCatalog } from "./mock-academy-store";
import type { Role } from "./types";

export const MOCK_ACADEMY_STORAGE_KEY = "dsuc.mockAcademy";

/**
 * Role of the account calling the mock (members-only courses are hidden from community accounts).
 * Set for the duration of one synchronous mock call by mockAcademyFetch / withViewer.
 */
let viewer: Role = "member";

export function withViewer<T>(role: Role, run: () => T): T {
  const before = viewer;
  viewer = role;
  try {
    return run();
  } finally {
    viewer = before;
  }
}

const MEMBER_ONLY_LOCK_REASON = "Khoá học dành riêng cho Member và Mentor DSUC.";

const canAccess = (seed: CourseSeed): boolean => !seed.members_only || viewer === "member" || viewer === "mentor";

/** Published courses in catalog order (community accounts still see member_only courses as locked). */
const courses = (): CourseSeed[] => liveCourses(null);

/** Seed progress: Solana basics and the content course done, Rust & Anchor halfway through chapter 2. */
const SEED_STATE: MockAcademyState = {
  v: 1,
  completed: Object.fromEntries(
    [
      ...seedLessonIds("solana-tu-con-so-0"),
      ...seedLessonIds("viet-noi-dung-cong-dong"),
      "l-1-1",
      "l-1-2",
      "l-1-t",
      "l-2-1",
      "l-2-2",
    ].map((lessonId) => [lessonId, "2026-11-16T14:20:00.000Z"]),
  ),
  tests: {
    "l-1-t": [{ score: 9, total: 10, passed: true, at: "2026-11-15T10:00:00.000Z" }],
    ...Object.fromEntries(
      [...seedLessonIds("solana-tu-con-so-0"), ...seedLessonIds("viet-noi-dung-cong-dong")]
        .filter((lessonId) => lessonId.endsWith("-t"))
        .map((lessonId) => [lessonId, [{ score: 4, total: 4, passed: true, at: "2026-11-02T09:00:00.000Z" }]]),
    ),
  },
};

/** Lesson ids of a seeded course (only used to build the sample progress). */
function seedLessonIds(slug: string): string[] {
  return (MOCK_ACADEMY_COURSES.find((c) => c.slug === slug)?.chapters ?? []).flatMap((ch) => ch.lessons.map((l) => l.id));
}

function lessonIds(slug: string): string[] {
  return (courses().find((c) => c.slug === slug)?.chapters ?? []).flatMap((ch) => ch.lessons.map((l) => l.id));
}

// ---- Progress state ----

export type MockTestResult = { score: number; total: number; passed: boolean; at: string };

export type MockAcademyState = {
  v: 1;
  /** lesson id → completed at. A test counts as completed once passed. */
  completed: Record<string, string>;
  /** test lesson id → submitted attempts, oldest first. */
  tests: Record<string, MockTestResult[]>;
  /** lesson id → question id → latest answer. */
  answers?: Record<string, Record<string, AnswerResult>>;
  /** Test attempts by id; `result` is set once submitted. */
  attempts?: Record<string, MockAttempt>;
};

export type MockAttempt = Omit<Attempt, "questions"> & { result: TestResult | null };

export const MOCK_TEST_RULES = { pass_percent: 70, max_attempts: 3, cooldown_minutes: 30, grace_seconds: 60 } as const;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

export function readAcademyState(): MockAcademyState {
  try {
    const raw = globalThis.localStorage?.getItem(MOCK_ACADEMY_STORAGE_KEY);
    if (raw == null) return structuredClone(SEED_STATE);
    const parsed: unknown = JSON.parse(raw);
    if (isRecord(parsed) && isRecord(parsed.completed) && isRecord(parsed.tests)) {
      return { ...(parsed as MockAcademyState), v: 1 };
    }
  } catch {
    // fall through to the seed
  }
  return structuredClone(SEED_STATE);
}

export function writeAcademyState(state: MockAcademyState): void {
  try {
    globalThis.localStorage?.setItem(MOCK_ACADEMY_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage full or blocked: progress lasts until the next read only.
  }
}

// ---- Derived views ----

const minutesOf = (c: CourseSeed) =>
  c.chapters.flatMap((ch) => ch.lessons).reduce((sum, l) => sum + (l.minutes ?? (l.questions ? l.questions : 0)), 0);
const lessonCount = (c: CourseSeed) => c.chapters.reduce((sum, ch) => sum + ch.lessons.length, 0);

function trackTitle(key: string): string {
  return liveTracks().find((t) => t.key === key)?.title ?? key;
}

function chaptersOf(seed: CourseSeed, state: MockAcademyState): Chapter[] {
  const accessLocked = !canAccess(seed);
  let previousTestPassed = true;
  return seed.chapters.map((ch, i) => {
    const lessons = ch.lessons.map((l, li) => ({
      id: l.id,
      number: `${i + 1}.${li + 1}`,
      title: l.title,
      kind: l.kind,
      duration_minutes: l.minutes ?? null,
      question_count: l.questions ?? null,
      completed: !accessLocked && l.id in state.completed,
    }));
    if (accessLocked) {
      return {
        id: ch.id ?? `${seed.id}-ch${i + 1}`,
        number: i + 1,
        title: ch.title,
        status: "locked",
        lock_reason: MEMBER_ONLY_LOCK_REASON,
        test_result: null,
        lessons,
      } satisfies Chapter;
    }
    const test = ch.lessons.find((l) => l.kind === "test");
    const attempts = test ? (state.tests[test.id] ?? []) : [];
    const best = attempts.reduce<MockTestResult | null>((b, a) => (!b || a.score > b.score ? a : b), null);
    const locked = seed.sequential !== false && !previousTestPassed;
    previousTestPassed = previousTestPassed && (test ? attempts.some((a) => a.passed) : true);
    const done = lessons.filter((l) => l.completed).length;
    return {
      id: ch.id ?? `${seed.id}-ch${i + 1}`,
      number: i + 1,
      title: ch.title,
      status: locked ? "locked" : done === lessons.length ? "completed" : done > 0 ? "in_progress" : "not_started",
      lock_reason: locked ? `Mở khi đạt bài test chương ${i}` : null,
      test_result: best ? { score: best.score, total: best.total, passed: attempts.some((a) => a.passed) } : null,
      lessons: locked ? lessons.map((l) => ({ ...l, completed: false })) : lessons,
    } satisfies Chapter;
  });
}

function progressOf(seed: CourseSeed, state: MockAcademyState): number | null {
  const ids = seed.chapters.flatMap((ch) => ch.lessons.map((l) => l.id));
  const done = ids.filter((lessonId) => lessonId in state.completed).length;
  return done === 0 ? null : Math.round((done / ids.length) * 100);
}

function summaryOf(seed: CourseSeed, state: MockAcademyState): CourseSummary {
  const locked = !canAccess(seed);
  return {
    id: seed.id,
    slug: seed.slug,
    title: seed.title,
    track: trackTitle(seed.track_key),
    track_key: seed.track_key,
    description: seed.description,
    cover_url: seed.cover_url,
    lesson_count: lessonCount(seed),
    duration_minutes: minutesOf(seed),
    level: seed.level,
    visibility: seed.members_only ? "member_only" : "public",
    access_locked: locked,
    progress: locked ? null : progressOf(seed, state),
  };
}

export function mockCourseSummaries(state = readAcademyState()): CourseSummary[] {
  return courses().map((c) => summaryOf(c, state));
}

export function mockCourseDetail(slug: string, state = readAcademyState()): CourseDetail | null {
  const all = courses();
  const seed = all.find((c) => c.slug === slug);
  if (!seed) return null;
  const inTrack = all.filter((c) => c.track_key === seed.track_key);
  const summary = summaryOf(seed, state);
  const lastDone = Object.entries(state.completed)
    .filter(([lessonId]) => lessonIds(slug).includes(lessonId))
    .map(([, at]) => at)
    .sort()
    .at(-1);
  return {
    ...summary,
    mentor: seed.mentor,
    track_position: { index: inTrack.indexOf(seed) + 1, total: inTrack.length },
    tags: seed.tags,
    prerequisites: seed.prerequisites.flatMap((s) => {
      const pre = all.find((c) => c.slug === s);
      return pre ? [{ slug: pre.slug, title: pre.title, completed: progressOf(pre, state) === 100 }] : [];
    }),
    certificate: certificateOf(seed.certificate !== false, summary.progress === 100 ? (lastDone ?? null) : null),
    chapters: chaptersOf(seed, state),
  };
}

const CERT_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** Stable code for the mock user's certificate of a course: DSUC-<course letters>-<6 chars>. */
export function mockCertificateCode(slug: string, earnedAt: string): string {
  const prefix = slug
    .split("-")
    .filter((w) => /^[a-z0-9]/.test(w))
    .map((w) => w[0].toUpperCase())
    .join("")
    .padEnd(2, "X")
    .slice(0, 2);
  // FNV-1a over slug + date, then base-32 digits.
  let h = 0x811c9dc5;
  for (const ch of `${slug}|${earnedAt}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  let tail = "";
  for (let i = 0; i < 6; i++) {
    tail += CERT_ALPHABET[h % CERT_ALPHABET.length];
    h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0;
  }
  return `DSUC-${prefix}-${tail}`;
}

/** The contract has no "no certificate" state (asked of Backend), so a course without one says so. */
function certificateOf(enabled: boolean, earnedAt: string | null): CourseDetail["certificate"] {
  if (!enabled) return { requirement: "Khoá này không cấp chứng chỉ.", earned_at: null };
  return {
    requirement: "Đạt mọi bài test chương từ 80% trở lên. Chứng chỉ hiện trên hồ sơ và có link xác minh.",
    earned_at: earnedAt,
  };
}

/** The mock user's certificates (a course at 100%), in the GET /me/certificates shape. */
export function mockMyCertificates(state = readAcademyState()) {
  return courses().flatMap((seed) => {
    const earned = mockCourseDetail(seed.slug, state)?.certificate.earned_at;
    if (!earned) return [];
    const id = mockCertificateCode(seed.slug, earned);
    return [{ id, course_slug: seed.slug, course_title: seed.title, issued_at: earned, certificate_url: `${SITE_URL}${verifyHref(id)}` }];
  });
}

/** The same certificates in the public GET /certificates/:code shape. */
export function mockEarnedCertificates(holderName: string, state = readAcademyState()) {
  return mockMyCertificates(state).map((c) => ({
    ...c,
    holder_name: holderName,
    issuer: CERTIFICATE_ISSUER,
    status: "valid" as const,
    revoked_at: null,
  }));
}

/** GET /me/learning from the same progress, so HOME and Profile follow what the user does in the Academy. */
export function mockLearningFromAcademy(state = readAcademyState()): LearningItem[] {
  return courses().flatMap((seed) => {
    const detail = mockCourseDetail(seed.slug, state);
    if (!detail || detail.progress == null) return [];
    const next = detail.chapters
      .filter((c) => c.status !== "locked")
      .flatMap((c) => c.lessons)
      .find((l) => !l.completed);
    const ids = lessonIds(seed.slug);
    const last = Object.entries(state.completed)
      .filter(([lessonId]) => ids.includes(lessonId))
      .map(([, at]) => at)
      .sort()
      .at(-1);
    return [
      {
        course: (() => {
          const s = summaryOf(seed, state);
          return { id: s.id, slug: s.slug, title: s.title, track: s.track, cover_url: s.cover_url, lesson_count: s.lesson_count, duration_minutes: s.duration_minutes, level: s.level };
        })(),
        progress: detail.progress,
        next_lesson:
          detail.progress >= 100 || !next
            ? null
            : {
                id: next.id,
                number: next.number,
                title: next.title,
                kind: next.kind === "video" ? "video" : "text",
                duration_minutes: next.duration_minutes,
              },
        last_activity_at: last ?? "2026-11-16T14:20:00.000Z",
      },
    ];
  });
}

function findLesson(lessonId: string) {
  for (const seed of courses()) {
    const flat = seed.chapters.flatMap((ch, ci) => ch.lessons.map((l, li) => ({ l, ci, li })));
    const index = flat.findIndex((x) => x.l.id === lessonId);
    if (index !== -1) return { seed, flat, index, ...flat[index] };
  }
  return null;
}

function bodyBody(init: RequestInit | undefined): Record<string, unknown> {
  try {
    const parsed: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    if (isRecord(parsed)) return parsed;
  } catch {
    // fall through
  }
  throw new ApiError(400, "bad_request", "Body không hợp lệ (mock).");
}

/** Looks the lesson up and refuses it while its course or chapter is locked, like the server does. */
function openLesson(lessonId: string, state: MockAcademyState) {
  const found = findLesson(lessonId);
  if (!found) throw new ApiError(404, "not_found", "Không tìm thấy bài học (mock).");
  if (!canAccess(found.seed)) {
    throw new ApiError(403, "members_only", MEMBER_ONLY_LOCK_REASON);
  }
  const chapter = chaptersOf(found.seed, state)[found.ci];
  if (chapter.status === "locked") {
    throw new ApiError(403, "lesson_locked", chapter.lock_reason ?? "Chương này chưa mở.");
  }
  return { ...found, chapter };
}

/**
 * Content Admin wrote and published for a lesson (the published snapshot), in the learner shape:
 * optional fields missing → null. Null when the lesson keeps its seeded body.
 */
function publishedContent(courseId: string, lessonId: string, kind: string): LessonContent | null {
  const stored = readCatalog().courses.find((c) => c.id === courseId)?.published_content;
  const v = stored && Object.hasOwn(stored, lessonId) ? stored[lessonId] : undefined;
  if (!isRecord(v) || v.type !== kind) return null;
  const s = (x: unknown) => (typeof x === "string" ? x : null);
  if (v.type === "video") {
    return {
      type: "video",
      video_url: s(v.video_url) ?? "about:blank",
      poster_url: s(v.poster_url),
      summary: s(v.summary),
      resources: (Array.isArray(v.resources) ? v.resources.filter(isRecord) : []).map((r) => ({
        title: s(r.title) ?? "",
        url: s(r.url) ?? "",
        kind: r.kind === "pdf" || r.kind === "github" ? r.kind : "link",
      })),
    };
  }
  if (v.type === "reading") {
    const files = Array.isArray(v.files) ? v.files.filter(isRecord) : [];
    return {
      type: "reading",
      markdown: s(v.markdown) ?? "",
      files: files.map((f) => ({
        name: s(f.name) ?? "",
        path: s(f.path),
        language: s(f.language) ?? "text",
        code: s(f.code) ?? "",
        highlight: Array.isArray(f.highlight) ? (f.highlight as [number, number][]) : [],
      })),
    };
  }
  if (v.type === "slide") {
    const pages = Array.isArray(v.pages) ? v.pages.filter(isRecord) : [];
    return { type: "slide", pages: pages.map((p) => ({ image_url: s(p.image_url) ?? "", alt: s(p.alt) ?? "" })), pdf_url: s(v.pdf_url) };
  }
  return null;
}

export function mockLessonDetail(lessonId: string, state = readAcademyState()): LessonDetail {
  const { seed, flat, index, l, ci, li, chapter } = openLesson(lessonId, state);
  if (l.kind === "test") throw new ApiError(404, "not_found", "Bài test dùng /tests (mock).");
  const body = mockLessonBody(l.id, l.title, l.kind);
  const link = (i: number) => {
    const x = flat[i];
    return x ? { id: x.l.id, number: `${x.ci + 1}.${x.li + 1}`, title: x.l.title, kind: x.l.kind, duration_minutes: x.l.minutes ?? null } : null;
  };
  const questions: Question[] = body.questions.map((q) => {
    if (q.type === "choice" || q.type === "multi_choice") return { id: q.id, type: q.type, prompt: q.prompt, options: q.options };
    if (q.type === "text") return { id: q.id, type: q.type, prompt: q.prompt };
    return q;
  });
  return {
    id: l.id,
    course_slug: seed.slug,
    course_title: seed.title,
    number: `${ci + 1}.${li + 1}`,
    title: l.title,
    kind: l.kind,
    duration_minutes: l.minutes ?? null,
    chapter: { number: ci + 1, title: chapter.title },
    completed: l.id in state.completed,
    prev: link(index - 1),
    next: link(index + 1),
    content: publishedContent(seed.id, l.id, l.kind) ?? body.content,
    questions,
    answers: Object.values(state.answers?.[l.id] ?? {}),
  };
}

function completeLesson(lessonId: string) {
  const state = readAcademyState();
  const { seed, l } = openLesson(lessonId, state);
  if (l.kind === "test") throw new ApiError(400, "bad_request", "Bài test hoàn thành khi đạt (mock).");
  if (!(l.id in state.completed)) state.completed[l.id] = new Date().toISOString();
  writeAcademyState(state);
  return { completed: true, course_progress: progressOf(seed, state) ?? 0 };
}

function answerQuestion(lessonId: string, init: RequestInit | undefined): AnswerResult {
  const state = readAcademyState();
  const { l } = openLesson(lessonId, state);
  if (l.kind === "test") throw new ApiError(400, "bad_request", "Bài test nộp qua /tests (mock).");
  const body = bodyBody(init);
  const question = mockLessonBody(l.id, l.title, l.kind).questions.find((q) => q.id === body.question_id);
  if (!question) throw new ApiError(404, "not_found", "Không có câu hỏi này (mock).");
  if (question.type === "code") throw new ApiError(400, "bad_request", "Bài code chấm trong Playground (mock).");
  let answer: string | string[];
  if (question.type === "multi_choice") {
    if (!Array.isArray(body.answer) || body.answer.length === 0 || !body.answer.every((x): x is string => typeof x === "string")) {
      throw new ApiError(422, "invalid_field", "Đáp án không hợp lệ.", "answer");
    }
    const validIds = new Set(question.options.map((o) => o.id));
    if (new Set(body.answer).size !== body.answer.length || body.answer.some((x) => !validIds.has(x))) {
      throw new ApiError(422, "invalid_field", "Đáp án không hợp lệ.", "answer");
    }
    answer = body.answer;
  } else {
    if (typeof body.answer !== "string") throw new ApiError(422, "invalid_field", "Đáp án không hợp lệ.", "answer");
    answer = body.answer.slice(0, 200);
    if (!answer.trim()) throw new ApiError(400, "bad_request", "Chưa có đáp án.");
  }
  const correct =
    gradeResults.get("answer")?.[question.id] === true;
  const result: AnswerResult = {
    question_id: question.id,
    answer,
    correct,
    correct_answer: null,
    explanation: null,
  };
  state.answers = { ...state.answers, [l.id]: { ...state.answers?.[l.id], [question.id]: result } };
  writeAcademyState(state);
  return result;
}

// ---- Chapter tests (the mock grades here; a real server must, and must never send answer keys) ----

function testOf(testId: string, state: MockAcademyState) {
  const found = openLesson(testId, state);
  if (found.l.kind !== "test") throw new ApiError(404, "not_found", "Không phải bài test (mock).");
  const chapterSeed = found.seed.chapters[found.ci];
  const lessonIdsOfChapter = chapterSeed.lessons.filter((l) => l.kind !== "test").map((l) => l.id);
  return { ...found, test: mockTest(testId, chapterSeed.title, lessonIdsOfChapter) };
}

function lessonRefOf(lessonId: string) {
  const f = findLesson(lessonId);
  return f ? { id: f.l.id, number: `${f.ci + 1}.${f.li + 1}`, title: f.l.title } : null;
}

function publicQuestions(test: MockTest) {
  return test.questions.map((q) =>
    q.type === "choice" || q.type === "multi_choice"
      ? { id: q.id, type: q.type, prompt: q.prompt, options: q.options.map((text, i) => ({ id: String.fromCharCode(97 + i), text })) }
      : { id: q.id, type: q.type, prompt: q.prompt },
  );
}

function grade(attempt: MockAttempt, state: MockAcademyState, now: number): TestResult {
  const { seed, ci, test } = testOf(attempt.test_id, state);
  const review = test.questions.map((q, i) => {
    const rawGiven = attempt.answers[q.id];
    const given = typeof rawGiven === "string" ? rawGiven : Array.isArray(rawGiven) ? rawGiven.join(", ") : "";
    const optionIndex = typeof rawGiven === "string" && rawGiven ? rawGiven.charCodeAt(0) - 97 : -1;
    const correct =
      gradeResults.get(attempt.id)?.[q.id] === true;
    const multiLabels =
      q.type === "multi_choice" && Array.isArray(rawGiven)
        ? rawGiven.map((oid) => q.options[oid.charCodeAt(0) - 97]).filter((label): label is string => typeof label === "string")
        : null;
    return {
      question_id: q.id,
      number: i + 1,
      prompt: q.prompt,
      correct,
      your_answer:
        q.type === "choice"
          ? (q.options[optionIndex] ?? null)
          : q.type === "multi_choice"
            ? (multiLabels && multiLabels.length > 0 ? multiLabels : null)
            : (given.trim() || null),
      correct_answer: null,
      explanation: null,
      lesson: lessonRefOf(q.lesson),
    };
  });
  const score = review.filter((r) => r.correct).length;
  const total = review.length;
  const percent = Math.floor((score / total) * 100);
  const passed = percent >= MOCK_TEST_RULES.pass_percent;
  const used = (state.tests[attempt.test_id] ?? []).length + 1;
  const left = Math.max(0, MOCK_TEST_RULES.max_attempts - used);
  const next = seed.chapters[ci + 1];
  const nextFirst = next?.lessons[0];
  return {
    attempt_id: attempt.id,
    score,
    total,
    percent,
    passed,
    pass_percent: MOCK_TEST_RULES.pass_percent,
    duration_seconds: Math.round((Math.min(now, Date.parse(attempt.expires_at)) - Date.parse(attempt.started_at)) / 1000),
    attempt_number: attempt.attempt_number,
    max_attempts: MOCK_TEST_RULES.max_attempts,
    attempts_left: left,
    next_attempt_at: !passed && left > 0 ? new Date(now + MOCK_TEST_RULES.cooldown_minutes * 60_000).toISOString() : null,
    submitted_at: new Date(now).toISOString(),
    auto_submitted: now > Date.parse(attempt.expires_at),
    review,
    unlocked:
      passed && next
        ? {
            chapter_number: ci + 2,
            title: next.title,
            lesson_count: next.lessons.length,
            first_lesson: nextFirst ? { id: nextFirst.id, number: `${ci + 2}.1`, title: nextFirst.title, kind: nextFirst.kind, duration_minutes: nextFirst.minutes ?? null } : null,
          }
        : null,
  };
}

/** Records a graded attempt: result list for chapter locks, completion when passed. */
function finish(attempt: MockAttempt, state: MockAcademyState, now: number): TestResult {
  const result = grade(attempt, state, now);
  attempt.result = result;
  state.tests[attempt.test_id] = [
    ...(state.tests[attempt.test_id] ?? []),
    { score: result.score, total: result.total, passed: result.passed, at: result.submitted_at },
  ];
  if (result.passed && !(attempt.test_id in state.completed)) state.completed[attempt.test_id] = result.submitted_at;
  return result;
}

/** Submits attempts whose time ran out (plus grace) with what was saved, like the server would. */
function settleExpired(state: MockAcademyState, now: number): boolean {
  let changed = false;
  for (const a of Object.values(state.attempts ?? {})) {
    if (!a.result && now > Date.parse(a.expires_at) + MOCK_TEST_RULES.grace_seconds * 1000) {
      finish(a, state, now);
      changed = true;
    }
  }
  return changed;
}

function attemptsOf(testId: string, state: MockAcademyState): MockAttempt[] {
  return Object.values(state.attempts ?? {})
    .filter((a) => a.test_id === testId)
    .sort((a, b) => a.started_at.localeCompare(b.started_at));
}

export function mockTestInfo(testId: string, now = Date.now()): TestInfo {
  const state = readAcademyState();
  if (settleExpired(state, now)) writeAcademyState(state);
  const { seed, ci, l, chapter, test } = testOf(testId, state);
  const results = state.tests[testId] ?? [];
  const attempts = attemptsOf(testId, state);
  const open = attempts.find((a) => !a.result);
  const last = [...attempts].reverse().find((a) => a.result)?.result ?? null;
  const passed = results.some((r) => r.passed);
  const lastFail = !passed ? results.at(-1) : undefined;
  const cooldownUntil = lastFail ? Date.parse(lastFail.at) + MOCK_TEST_RULES.cooldown_minutes * 60_000 : 0;
  return {
    id: l.id,
    course_slug: seed.slug,
    course_title: seed.title,
    chapter: { number: ci + 1, title: chapter.title },
    title: l.title,
    description: test.description,
    question_count: test.questions.length,
    time_limit_minutes: test.minutes,
    pass_percent: MOCK_TEST_RULES.pass_percent,
    max_attempts: MOCK_TEST_RULES.max_attempts,
    attempts_used: results.length,
    cooldown_minutes: MOCK_TEST_RULES.cooldown_minutes,
    next_attempt_at: cooldownUntil > now ? new Date(cooldownUntil).toISOString() : null,
    passed,
    is_final: ci === seed.chapters.length - 1 && seed.certificate !== false,
    open_attempt_id: open?.id ?? null,
    last_result: last,
  };
}

function publicAttempt(a: MockAttempt, test: MockTest): Attempt {
  return {
    id: a.id,
    test_id: a.test_id,
    attempt_number: a.attempt_number,
    started_at: a.started_at,
    expires_at: a.expires_at,
    questions: publicQuestions(test),
    answers: a.answers,
    flagged: a.flagged,
    saved_at: a.saved_at,
  };
}

function startAttempt(testId: string, now = Date.now()): Attempt {
  const info = mockTestInfo(testId, now);
  const state = readAcademyState();
  const { test } = testOf(testId, state);
  if (info.open_attempt_id) return publicAttempt(state.attempts![info.open_attempt_id], test);
  if (info.attempts_used >= info.max_attempts) throw new ApiError(409, "no_attempts_left", "Hết lượt làm. Nhờ mentor mở lại.");
  if (info.next_attempt_at) throw new ApiError(429, "cooldown", `Lượt tiếp mở lúc ${info.next_attempt_at}.`);
  const attempt: MockAttempt = {
    id: `att-${now.toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    test_id: testId,
    attempt_number: info.attempts_used + 1,
    started_at: new Date(now).toISOString(),
    expires_at: new Date(now + test.minutes * 60_000).toISOString(),
    answers: {},
    flagged: [],
    saved_at: null,
    result: null,
  };
  state.attempts = { ...state.attempts, [attempt.id]: attempt };
  writeAcademyState(state);
  return publicAttempt(attempt, test);
}

function ownAttempt(attemptId: string, state: MockAcademyState): MockAttempt {
  const a = state.attempts?.[attemptId];
  if (!a) throw new ApiError(404, "not_found", "Không tìm thấy lượt làm (mock).");
  return a;
}

function getAttempt(attemptId: string, now = Date.now()): Attempt {
  const state = readAcademyState();
  if (settleExpired(state, now)) writeAcademyState(state);
  const a = ownAttempt(attemptId, state);
  if (a.result) throw new ApiError(409, "attempt_closed", "Lượt này đã nộp.");
  return publicAttempt(a, testOf(a.test_id, state).test);
}

function saveAttempt(attemptId: string, init: RequestInit | undefined, now = Date.now()) {
  const state = readAcademyState();
  const a = ownAttempt(attemptId, state);
  if (a.result || now > Date.parse(a.expires_at) + MOCK_TEST_RULES.grace_seconds * 1000) {
    throw new ApiError(409, "attempt_closed", "Lượt này đã đóng.");
  }
  const body = bodyBody(init);
  const questions = testOf(a.test_id, state).test.questions;
  const byId = new Map(questions.map((q) => [q.id, q]));
  const ids = new Set(byId.keys());
  if (isRecord(body.answers)) {
    for (const [k, v] of Object.entries(body.answers)) {
      const q = byId.get(k);
      if (!q) continue;
      if (q.type === "multi_choice") {
        if (!Array.isArray(v) || !v.every((x): x is string => typeof x === "string")) {
          throw new ApiError(422, "invalid_field", "Đáp án không hợp lệ.", "answers");
        }
        const validIds = new Set(q.options.map((_, i) => String.fromCharCode(97 + i)));
        if (new Set(v).size !== v.length || v.some((x) => !validIds.has(x))) {
          throw new ApiError(422, "invalid_field", "Đáp án không hợp lệ.", "answers");
        }
        a.answers[k] = v;
      } else if (typeof v === "string") {
        a.answers[k] = v.slice(0, 200);
      }
    }
  }
  if (Array.isArray(body.flagged)) a.flagged = body.flagged.filter((f): f is string => typeof f === "string" && ids.has(f));
  a.saved_at = new Date(now).toISOString();
  writeAcademyState(state);
  return { saved_at: a.saved_at };
}

function submitAttempt(attemptId: string, now = Date.now()): TestResult {
  const state = readAcademyState();
  const a = ownAttempt(attemptId, state);
  if (a.result) return a.result;
  const result = finish(a, state, now);
  writeAcademyState(state);
  return result;
}

/** Academy routes of the mock backend; returns `undefined` when the path is not an Academy path. */
let gradeResults = new Map<string, Record<string, boolean>>();

export async function mockAcademyFetch(
  method: string,
  pathname: string,
  search: URLSearchParams,
  init?: RequestInit,
  role: Role = "member",
): Promise<unknown> {
  const requests = withViewer(role, () => pendingGrades(method, pathname, init));
  const results = requests.length ? await requestMockGrades(requests) : [];
  return withViewer(role, () => {
    const before = gradeResults;
    gradeResults = new Map(results.map((r) => [r.key, r.correct]));
    try { return academyRoute(method, pathname, search, init); }
    finally { gradeResults = before; }
  });
}

function pendingGrades(method: string, pathname: string, init?: RequestInit): MockGradeRequest[] {
  const state = readAcademyState();
  const answer = /^\/lessons\/([^/]+)\/answers$/.exec(pathname);
  if (method === "POST" && answer) {
    const { l } = openLesson(decodeURIComponent(answer[1]), state);
    if (l.kind === "test") return [];
    const body = bodyBody(init);
    const ans =
      typeof body.answer === "string"
        ? body.answer.slice(0, 200)
        : Array.isArray(body.answer) && body.answer.every((x): x is string => typeof x === "string")
          ? body.answer
          : "";
    return [{ key: "answer", kind: "lesson", id: l.id, title: l.title, lessonKind: l.kind,
      question_id: String(body.question_id ?? ""), answer: ans }];
  }
  if (!pathname.startsWith("/tests/")) return [];
  const submit = method === "POST" ? /^\/tests\/attempts\/([^/]+)\/submit$/.exec(pathname)?.[1] : null;
  return Object.values(state.attempts ?? {}).filter((a) => !a.result &&
    (a.id === submit || Date.now() > Date.parse(a.expires_at) + MOCK_TEST_RULES.grace_seconds * 1000))
    .map((a) => {
      const { seed, ci } = testOf(a.test_id, state);
      const chapter = seed.chapters[ci];
      return { key: a.id, kind: "test", id: a.test_id, title: chapter.title,
        lessons: chapter.lessons.filter((l) => l.kind !== "test").map((l) => l.id), answers: a.answers };
    });
}

function academyRoute(method: string, pathname: string, search: URLSearchParams, init?: RequestInit): unknown {
  const attemptRoute = /^\/tests\/attempts\/([^/]+)(\/submit)?$/.exec(pathname);
  if (attemptRoute) {
    const attemptId = decodeURIComponent(attemptRoute[1]);
    if (method === "GET" && !attemptRoute[2]) return getAttempt(attemptId);
    if (method === "PATCH" && !attemptRoute[2]) return saveAttempt(attemptId, init);
    if (method === "POST" && attemptRoute[2]) return submitAttempt(attemptId);
  }
  const testRoute = /^\/tests\/([^/]+)(\/attempts)?$/.exec(pathname);
  if (testRoute && testRoute[1] !== "attempts") {
    const testId = decodeURIComponent(testRoute[1]);
    if (method === "GET" && !testRoute[2]) return mockTestInfo(testId);
    if (method === "POST" && testRoute[2]) return startAttempt(testId);
  }
  const lesson = /^\/lessons\/([^/]+)(\/complete|\/answers|\/subtitles)?$/.exec(pathname);
  if (lesson) {
    const lessonId = decodeURIComponent(lesson[1]);
    if (method === "GET" && !lesson[2]) return mockLessonDetail(lessonId);
    if (method === "GET" && lesson[2] === "/subtitles") {
      // Ensure the lesson exists and is unlocked for the current viewer.
      openLesson(lessonId, readAcademyState());
      const langsParam = search.get("langs");
      const langs = langsParam ? langsParam.split(",").map((s) => s.trim()).filter(Boolean) : undefined;
      const clip = search.get("clip") === "true" || search.get("clip") === "1";
      const res = mockLessonSubtitlesWithEtag(lessonId, {
        videoAssetId: search.get("video_asset_id"),
        mediaId: search.get("media_id"),
        langs,
        clip,
      });
      if (res.status === 200) return res.body;
      return undefined;
    }
    if (method === "POST" && lesson[2] === "/complete") return completeLesson(lessonId);
    if (method === "POST" && lesson[2] === "/answers") return answerQuestion(lessonId, init);
  }
  if (method === "GET" && pathname === "/tracks") return liveTracks();
  if (method === "GET" && pathname === "/courses") {
    const rows = mockCourseSummaries();
    const limit = Number(search.get("limit"));
    return Number.isInteger(limit) && limit > 0 ? rows.slice(0, limit) : rows;
  }
  if (method === "GET" && pathname.startsWith("/courses/")) {
    const slug = decodeURIComponent(pathname.slice("/courses/".length));
    const detail = mockCourseDetail(slug);
    if (!detail) throw new ApiError(404, "not_found", "Không tìm thấy khoá học (mock).");
    return detail;
  }
  return undefined;
}
export { MOCK_ACADEMY_COURSES, MOCK_TRACKS, type CourseSeed } from "./mock-academy-seed";
