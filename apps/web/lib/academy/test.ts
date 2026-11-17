// TEMPORARY contract for chapter tests (docs/DECISIONS.md, 2026-11-17). Checked at runtime.
//
//   GET   /tests/:id                     → TestInfo        (403 `lesson_locked` while the chapter is locked)
//   POST  /tests/:id/attempts            → Attempt         (resumes the open attempt if there is one;
//                                                           409 `no_attempts_left`, 429 `cooldown` with next_attempt_at)
//   GET   /tests/attempts/:id            → Attempt         (resume after a reload)
//   PATCH /tests/attempts/:id            { answers?, flagged? } → { saved_at }   (409 once submitted or expired)
//   POST  /tests/attempts/:id/submit     → TestResult
//
// THE SERVER GRADES. Attempt questions never carry the correct answer; the browser only learns
// right/wrong from TestResult after submitting. The server also enforces the time limit
// (expires_at plus a short grace), the attempt limit and the cooldown. Grading in the browser
// exists only inside the mock (lib/api/mock-academy.ts).

export const TEST_PATHS = {
  test: (id: string) => `/tests/${encodeURIComponent(id)}`,
  start: (id: string) => `/tests/${encodeURIComponent(id)}/attempts`,
  attempt: (id: string) => `/tests/attempts/${encodeURIComponent(id)}`,
  submit: (id: string) => `/tests/attempts/${encodeURIComponent(id)}/submit`,
} as const;

export type TestQuestion =
  | { id: string; type: "choice"; prompt: string; options: { id: string; text: string }[] }
  | { id: string; type: "text"; prompt: string };

export type LessonRefLite = { id: string; number: string; title: string };

export type ReviewItem = {
  question_id: string;
  number: number;
  prompt: string;
  correct: boolean;
  /** Text of what the user answered (option text, not id); null when skipped. */
  your_answer: string | null;
  correct_answer: string | null;
  explanation: string | null;
  /** The lesson to review for this question. */
  lesson: LessonRefLite | null;
};

export type TestResult = {
  attempt_id: string;
  score: number;
  total: number;
  /** 0–100, rounded down. */
  percent: number;
  passed: boolean;
  pass_percent: number;
  duration_seconds: number;
  attempt_number: number;
  max_attempts: number;
  attempts_left: number;
  /** When the next attempt opens (failed attempts only); null = now or never. */
  next_attempt_at: string | null;
  submitted_at: string;
  /** True when time ran out and the server submitted what was saved. */
  auto_submitted: boolean;
  review: ReviewItem[];
  /** The chapter this pass opened, if any. */
  unlocked: { chapter_number: number; title: string; lesson_count: number; first_lesson: LessonRefLite & { kind: string } | null } | null;
};

export type TestInfo = {
  id: string;
  course_slug: string;
  course_title: string;
  chapter: { number: number; title: string };
  title: string;
  description: string | null;
  question_count: number;
  time_limit_minutes: number;
  pass_percent: number;
  max_attempts: number;
  attempts_used: number;
  cooldown_minutes: number;
  next_attempt_at: string | null;
  passed: boolean;
  /** Last test of the course: passing it earns the certificate. */
  is_final: boolean;
  open_attempt_id: string | null;
  last_result: TestResult | null;
};

export type Attempt = {
  id: string;
  test_id: string;
  attempt_number: number;
  started_at: string;
  expires_at: string;
  questions: TestQuestion[];
  /** question id → option id or text. */
  answers: Record<string, string>;
  flagged: string[];
  saved_at: string | null;
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const id = (v: unknown): string | null => (typeof v === "number" ? String(v) : text(v));
const int = (v: unknown, min = 0): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(min, Math.floor(v)) : min);
function list<T>(rows: unknown, parse: (v: unknown) => T | null): T[] {
  return Array.isArray(rows) ? rows.map(parse).filter((r): r is T => r !== null) : [];
}
const isoOrNull = (v: unknown): string | null => {
  const s = text(v);
  return s && !Number.isNaN(Date.parse(s)) ? s : null;
};

function parseLessonRef(v: unknown): LessonRefLite | null {
  if (!isRecord(v)) return null;
  const lid = id(v.id);
  const title = text(v.title);
  return lid && title ? { id: lid, number: text(v.number) ?? "", title } : null;
}

export function parseTestQuestion(v: unknown): TestQuestion | null {
  if (!isRecord(v)) return null;
  const qid = id(v.id);
  const prompt = text(v.prompt);
  if (!qid || !prompt) return null;
  if (v.type === "text") return { id: qid, type: "text", prompt };
  if (v.type !== "choice") return null;
  const options = list(v.options, (o) => {
    const oid = isRecord(o) ? id(o.id) : null;
    const t = isRecord(o) ? text(o.text) : null;
    return oid && t ? { id: oid, text: t } : null;
  }).slice(0, 6);
  return options.length >= 2 ? { id: qid, type: "choice", prompt, options } : null;
}

function parseReview(v: unknown): ReviewItem | null {
  if (!isRecord(v)) return null;
  const qid = id(v.question_id);
  const prompt = text(v.prompt);
  if (!qid || !prompt) return null;
  return {
    question_id: qid,
    number: int(v.number, 1),
    prompt,
    correct: v.correct === true,
    your_answer: text(v.your_answer),
    correct_answer: text(v.correct_answer),
    explanation: text(v.explanation),
    lesson: parseLessonRef(v.lesson),
  };
}

export function parseTestResult(v: unknown): TestResult | null {
  if (!isRecord(v)) return null;
  const attemptId = id(v.attempt_id);
  const total = int(v.total);
  if (!attemptId || total <= 0) return null;
  const score = Math.min(total, int(v.score));
  const u = isRecord(v.unlocked) ? v.unlocked : null;
  const first = u && isRecord(u.first_lesson) ? parseLessonRef(u.first_lesson) : null;
  return {
    attempt_id: attemptId,
    score,
    total,
    percent: Math.min(100, int(v.percent)),
    passed: v.passed === true,
    pass_percent: Math.min(100, int(v.pass_percent)),
    duration_seconds: int(v.duration_seconds),
    attempt_number: int(v.attempt_number, 1),
    max_attempts: int(v.max_attempts, 1),
    attempts_left: int(v.attempts_left),
    next_attempt_at: isoOrNull(v.next_attempt_at),
    submitted_at: isoOrNull(v.submitted_at) ?? "",
    auto_submitted: v.auto_submitted === true,
    review: list(v.review, parseReview).sort((a, b) => a.number - b.number),
    unlocked:
      u && text(u.title)
        ? {
            chapter_number: int(u.chapter_number, 1),
            title: text(u.title) ?? "",
            lesson_count: int(u.lesson_count),
            first_lesson: first && isRecord(u.first_lesson) ? { ...first, kind: text(u.first_lesson.kind) ?? "video" } : null,
          }
        : null,
  };
}

export function parseTestInfo(v: unknown): TestInfo | null {
  if (!isRecord(v)) return null;
  const testId = id(v.id);
  const slug = text(v.course_slug);
  const title = text(v.title);
  const count = int(v.question_count);
  if (!testId || !slug || !title || count <= 0) return null;
  const chapter = isRecord(v.chapter) ? v.chapter : {};
  return {
    id: testId,
    course_slug: slug,
    course_title: text(v.course_title) ?? slug,
    chapter: { number: int(chapter.number), title: text(chapter.title) ?? "" },
    title,
    description: text(v.description),
    question_count: count,
    time_limit_minutes: int(v.time_limit_minutes, 1),
    pass_percent: Math.min(100, int(v.pass_percent)),
    max_attempts: int(v.max_attempts, 1),
    attempts_used: int(v.attempts_used),
    cooldown_minutes: int(v.cooldown_minutes),
    next_attempt_at: isoOrNull(v.next_attempt_at),
    passed: v.passed === true,
    is_final: v.is_final === true,
    open_attempt_id: id(v.open_attempt_id),
    last_result: parseTestResult(v.last_result),
  };
}

export function parseAttempt(v: unknown): Attempt | null {
  if (!isRecord(v)) return null;
  const attemptId = id(v.id);
  const testId = id(v.test_id);
  const expires = isoOrNull(v.expires_at);
  const questions = list(v.questions, parseTestQuestion);
  if (!attemptId || !testId || !expires || !questions.length) return null;
  const ids = new Set(questions.map((q) => q.id));
  const answers: Record<string, string> = {};
  if (isRecord(v.answers)) {
    for (const [k, a] of Object.entries(v.answers)) if (ids.has(k) && typeof a === "string") answers[k] = a;
  }
  return {
    id: attemptId,
    test_id: testId,
    attempt_number: int(v.attempt_number, 1),
    started_at: isoOrNull(v.started_at) ?? expires,
    expires_at: expires,
    questions,
    answers,
    flagged: Array.isArray(v.flagged) ? v.flagged.filter((f): f is string => typeof f === "string" && ids.has(f)) : [],
    saved_at: isoOrNull(v.saved_at),
  };
}

// ---- Helpers ----

/** 1112 → "18:32"; 3725 → "1:02:05". Negative counts as 0. */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}

export function isAnswered(answer: string | undefined): boolean {
  return typeof answer === "string" && answer.trim() !== "";
}

/** Numbers (1-based) of unanswered and flagged questions. */
export function attemptSummary(questions: TestQuestion[], answers: Record<string, string>, flagged: string[]) {
  const unanswered = questions.flatMap((q, i) => (isAnswered(answers[q.id]) ? [] : [i + 1]));
  const flaggedNumbers = questions.flatMap((q, i) => (flagged.includes(q.id) ? [i + 1] : []));
  return { answered: questions.length - unanswered.length, unanswered, flagged: flaggedNumbers };
}

/** Lessons to review after a test, most wrong answers first: "2.1 Mint và token account · 4 / 6 câu sai". */
export function lessonsToReview(review: ReviewItem[]): { lesson: LessonRefLite; wrong: number; total: number }[] {
  const by = new Map<string, { lesson: LessonRefLite; wrong: number; total: number }>();
  for (const r of review) {
    if (!r.lesson) continue;
    const row = by.get(r.lesson.id) ?? { lesson: r.lesson, wrong: 0, total: 0 };
    row.total += 1;
    if (!r.correct) row.wrong += 1;
    by.set(r.lesson.id, row);
  }
  return [...by.values()].filter((r) => r.wrong > 0).sort((a, b) => b.wrong - a.wrong || a.lesson.number.localeCompare(b.lesson.number));
}

export type StartState =
  | { kind: "resume" }
  | { kind: "ready" }
  | { kind: "cooldown"; until: string }
  | { kind: "exhausted" };

/** Whether the user can start (or resume) an attempt right now. */
export function startState(info: Pick<TestInfo, "open_attempt_id" | "attempts_used" | "max_attempts" | "next_attempt_at">, now: number): StartState {
  if (info.open_attempt_id) return { kind: "resume" };
  if (info.attempts_used >= info.max_attempts) return { kind: "exhausted" };
  if (info.next_attempt_at && Date.parse(info.next_attempt_at) > now) return { kind: "cooldown", until: info.next_attempt_at };
  return { kind: "ready" };
}

export const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"];
