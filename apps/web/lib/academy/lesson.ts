// TEMPORARY contract for a lesson page (docs/DECISIONS.md, 2026-11-17). Checked at runtime.
//
//   GET  /lessons/:id            → LessonDetail; 403 `lesson_locked` while its chapter is locked; 404 when missing
//   POST /lessons/:id/complete   → { completed: true, course_progress }
//   POST /lessons/:id/answers    { question_id, answer } → AnswerResult
//
// Questions never carry the correct answer: the server checks an answer and only then returns
// `correct_answer` and `explanation`. Text answers are compared after normalizeAnswer().

import { LESSON_KINDS, type LessonKind } from "./catalog";

export const LESSON_PATHS = {
  lesson: (id: string) => `/lessons/${encodeURIComponent(id)}`,
  complete: (id: string) => `/lessons/${encodeURIComponent(id)}/complete`,
  answers: (id: string) => `/lessons/${encodeURIComponent(id)}/answers`,
} as const;

export type LessonLink = { id: string; number: string; title: string; kind: LessonKind };

export type Resource = { title: string; url: string; kind: "pdf" | "github" | "link" };

export type VideoContent = {
  type: "video";
  /** As the mentor entered it: a YouTube / Vimeo link or a direct .mp4 / .webm file. */
  video_url: string;
  poster_url: string | null;
  summary: string | null;
  resources: Resource[];
};

export type CodeFile = {
  name: string;
  /** Path shown under the code, e.g. programs/dsuc_token/src/lib.rs. */
  path: string | null;
  language: string;
  code: string;
  /** Lines the lesson talks about, 1-based inclusive ranges. */
  highlight: [number, number][];
};

export type ReadingContent = {
  type: "reading";
  /** Markdown. Raw HTML is not rendered. Links "#L10-15" or "#lib.rs:L10-15" jump to code lines. */
  markdown: string;
  files: CodeFile[];
};

export type SlidePage = { image_url: string; alt: string };

export type SlideContent = { type: "slide"; pages: SlidePage[]; pdf_url: string | null };

export type QuizContent = { type: "quiz"; intro: string | null };

export type LessonContent = VideoContent | ReadingContent | SlideContent | QuizContent;

export type ChoiceQuestion = { id: string; type: "choice"; prompt: string; options: { id: string; text: string }[] };
export type TextQuestion = { id: string; type: "text"; prompt: string };
export type CodeQuestion = {
  id: string;
  type: "code";
  prompt: string;
  playground_url: string | null;
  test_count: number | null;
};
export type Question = ChoiceQuestion | TextQuestion | CodeQuestion;

export type AnswerResult = {
  question_id: string;
  /** What the user answered: option id or text. */
  answer: string;
  correct: boolean;
  /** Option id or the expected text; given only after an answer. */
  correct_answer: string | null;
  explanation: string | null;
};

export type LessonDetail = {
  id: string;
  course_slug: string;
  course_title: string;
  number: string;
  title: string;
  kind: Exclude<LessonKind, "test">;
  duration_minutes: number | null;
  chapter: { number: number; title: string };
  completed: boolean;
  prev: LessonLink | null;
  next: LessonLink | null;
  content: LessonContent;
  questions: Question[];
  /** The user's latest answer per question. */
  answers: AnswerResult[];
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);
const raw = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);
const id = (v: unknown): string | null => (typeof v === "number" ? String(v) : text(v));
const positive = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : null;

function list<T>(rows: unknown, parse: (v: unknown) => T | null): T[] {
  return Array.isArray(rows) ? rows.map(parse).filter((r): r is T => r !== null) : [];
}

/** http(s) or a site path; anything else (javascript:, data:) is dropped. */
export function safeUrl(v: unknown): string | null {
  const s = text(v);
  if (!s) return null;
  if (s.startsWith("/") && !s.startsWith("//")) return s;
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Comparison rule for text answers (the server applies the same): trim, collapse spaces, ignore case. */
export function normalizeAnswer(s: string): string {
  return s.normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("vi");
}

function parseLink(v: unknown): LessonLink | null {
  if (!isRecord(v)) return null;
  const lessonId = id(v.id);
  const title = text(v.title);
  const kind = LESSON_KINDS.find((k) => k === v.kind);
  return lessonId && title && kind ? { id: lessonId, number: text(v.number) ?? "", title, kind } : null;
}

function parseResource(v: unknown): Resource | null {
  if (!isRecord(v)) return null;
  const title = text(v.title);
  const url = safeUrl(v.url);
  if (!title || !url) return null;
  return { title, url, kind: v.kind === "pdf" || v.kind === "github" ? v.kind : "link" };
}

function parseRanges(v: unknown): [number, number][] {
  return list(v, (r) => {
    if (!Array.isArray(r)) return null;
    const a = positive(r[0]);
    const b = positive(r[1] ?? r[0]);
    return a && b ? ([Math.min(a, b), Math.max(a, b)] as [number, number]) : null;
  });
}

function parseFile(v: unknown): CodeFile | null {
  if (!isRecord(v)) return null;
  const name = text(v.name);
  const code = typeof v.code === "string" ? v.code.replace(/\r\n/g, "\n").replace(/\n$/, "") : null;
  if (!name || code == null) return null;
  return {
    name,
    path: text(v.path),
    language: text(v.language)?.toLowerCase() ?? "text",
    code,
    highlight: parseRanges(v.highlight),
  };
}

function parseContent(v: unknown): LessonContent | null {
  if (!isRecord(v)) return null;
  switch (v.type) {
    case "video": {
      const url = safeUrl(v.video_url);
      return url
        ? { type: "video", video_url: url, poster_url: safeUrl(v.poster_url), summary: text(v.summary), resources: list(v.resources, parseResource) }
        : null;
    }
    case "reading": {
      const markdown = raw(v.markdown);
      return markdown ? { type: "reading", markdown, files: list(v.files, parseFile).slice(0, 6) } : null;
    }
    case "slide": {
      const pages = list(v.pages, (p) => {
        const url = isRecord(p) ? safeUrl(p.image_url) : null;
        return url && isRecord(p) ? { image_url: url, alt: text(p.alt) ?? "" } : null;
      });
      return pages.length ? { type: "slide", pages, pdf_url: safeUrl(v.pdf_url) } : null;
    }
    case "quiz":
      return { type: "quiz", intro: text(v.intro) };
    default:
      return null;
  }
}

function parseQuestion(v: unknown): Question | null {
  if (!isRecord(v)) return null;
  const qid = id(v.id);
  const prompt = text(v.prompt);
  if (!qid || !prompt) return null;
  if (v.type === "choice") {
    const options = list(v.options, (o) => {
      const oid = isRecord(o) ? id(o.id) : null;
      const t = isRecord(o) ? text(o.text) : null;
      return oid && t ? { id: oid, text: t } : null;
    });
    return options.length >= 2 ? { id: qid, type: "choice", prompt, options } : null;
  }
  if (v.type === "text") return { id: qid, type: "text", prompt };
  if (v.type === "code") {
    return { id: qid, type: "code", prompt, playground_url: safeUrl(v.playground_url), test_count: positive(v.test_count) };
  }
  return null;
}

export function parseAnswerResult(v: unknown): AnswerResult | null {
  if (!isRecord(v)) return null;
  const qid = id(v.question_id);
  const answer = typeof v.answer === "string" ? v.answer : null;
  if (!qid || answer == null) return null;
  return {
    question_id: qid,
    answer,
    correct: v.correct === true,
    correct_answer: text(v.correct_answer),
    explanation: text(v.explanation),
  };
}

export function parseLessonDetail(v: unknown): LessonDetail | null {
  if (!isRecord(v)) return null;
  const lessonId = id(v.id);
  const slug = text(v.course_slug);
  const title = text(v.title);
  const kind = LESSON_KINDS.find((k) => k === v.kind && k !== "test") as LessonDetail["kind"] | undefined;
  const content = parseContent(v.content);
  if (!lessonId || !slug || !title || !kind || !content) return null;
  const chapter = isRecord(v.chapter) ? v.chapter : {};
  return {
    id: lessonId,
    course_slug: slug,
    course_title: text(v.course_title) ?? slug,
    number: text(v.number) ?? "",
    title,
    kind,
    duration_minutes: positive(v.duration_minutes),
    chapter: { number: positive(chapter.number) ?? 0, title: text(chapter.title) ?? "" },
    completed: v.completed === true,
    prev: parseLink(v.prev),
    next: parseLink(v.next),
    content,
    questions: list(v.questions, parseQuestion).slice(0, 20),
    answers: list(v.answers, parseAnswerResult),
  };
}

// ---- Video ----

export type VideoEmbed =
  | { kind: "iframe"; src: string; thumbnail: string | null }
  | { kind: "file"; src: string }
  | { kind: "link"; src: string };

/** Only YouTube and Vimeo get an iframe; direct files play in <video>; anything else is a plain link. */
export function videoEmbed(url: string): VideoEmbed {
  let u: URL;
  try {
    u = new URL(url, "https://dsuc.website");
  } catch {
    return { kind: "link", src: url };
  }
  const host = u.hostname.replace(/^(www\.|m\.)/, "");
  const yt =
    host === "youtu.be"
      ? u.pathname.slice(1)
      : host === "youtube.com" || host === "youtube-nocookie.com"
        ? (u.searchParams.get("v") ?? /^\/(?:embed|shorts|live)\/([^/]+)/.exec(u.pathname)?.[1] ?? "")
        : "";
  if (yt && /^[\w-]{6,20}$/.test(yt)) {
    return {
      kind: "iframe",
      src: `https://www.youtube-nocookie.com/embed/${yt}?autoplay=1&rel=0&cc_lang_pref=vi`,
      thumbnail: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`,
    };
  }
  const vimeo = host === "vimeo.com" ? /^\/(\d+)/.exec(u.pathname)?.[1] : host === "player.vimeo.com" ? /^\/video\/(\d+)/.exec(u.pathname)?.[1] : null;
  if (vimeo) return { kind: "iframe", src: `https://player.vimeo.com/video/${vimeo}?autoplay=1`, thumbnail: null };
  if (/\.(mp4|webm|ogg)$/i.test(u.pathname)) return { kind: "file", src: u.toString() };
  return { kind: "link", src: u.toString() };
}

// ---- Reading ----

/** "Gọi Token Program bằng CPI" → "goi-token-program-bang-cpi". */
export function slugify(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** `## ` headings of a markdown body, for the in-lesson table of contents. */
export function markdownHeadings(md: string): { id: string; title: string }[] {
  const out: { id: string; title: string }[] = [];
  let fenced = false;
  for (const line of md.split("\n")) {
    if (/^\s*```/.test(line)) fenced = !fenced;
    const m = !fenced && /^##\s+(.+?)\s*#*\s*$/.exec(line);
    if (m) out.push({ id: slugify(m[1].replace(/[*_`]/g, "")), title: m[1].replace(/[*_`]/g, "") });
  }
  return out;
}

export type LineRef = { file: string | null; from: number; to: number };

/** "#L10-15" or "#lib.rs:L4" → a line reference; null for any other link. */
export function parseLineRef(href: string | undefined): LineRef | null {
  const m = href && /^#(?:([^:]+):)?L(\d+)(?:-L?(\d+))?$/.exec(href);
  if (!m) return null;
  const from = Number(m[2]);
  const to = Number(m[3] ?? m[2]);
  if (!from || !to) return null;
  return { file: m[1] ? decodeURIComponent(m[1]) : null, from: Math.min(from, to), to: Math.max(from, to) };
}

export function inRanges(line: number, ranges: [number, number][]): boolean {
  return ranges.some(([a, b]) => line >= a && line <= b);
}
