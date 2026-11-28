import type * as Contract from "@/lib/api/learner-types";
// API contract for a lesson page (docs/DECISIONS.md, 2026-11-17). Checked at runtime.
//
//   GET  /lessons/:id            → LessonDetail; 403 `lesson_locked` while its chapter is locked; 404 when missing
//   POST /lessons/:id/complete   → { completed: true, course_progress }
//   POST /lessons/:id/answers    { question_id, answer } → AnswerResult
//
// The server checks answers. Learner responses never expose solution keys or explanations;
// discard these fields defensively while retaining the user's answer and the server outcome.

import { LESSON_KINDS } from "./catalog";

export const LESSON_PATHS = {
  lesson: (id: string) => `/lessons/${encodeURIComponent(id)}`,
  complete: (id: string) => `/lessons/${encodeURIComponent(id)}/complete`,
  answers: (id: string) => `/lessons/${encodeURIComponent(id)}/answers`,
  subtitles: (
    id: string,
    params?: { videoAssetId?: string | null; mediaId?: string | null; langs?: string[]; clip?: boolean },
  ) => {
    const query = new URLSearchParams();
    if (params?.videoAssetId) query.set("video_asset_id", params.videoAssetId);
    if (params?.mediaId && params.mediaId.trim() !== "") query.set("media_id", params.mediaId.trim());
    if (params?.langs && params.langs.length > 0) query.set("langs", params.langs.join(","));
    if (params?.clip) query.set("clip", "true");
    const qs = query.toString();
    return `/lessons/${encodeURIComponent(id)}/subtitles${qs ? `?${qs}` : ""}`;
  },
} as const;

export type LessonLink = Contract.LessonRef;

export type Resource = Contract.VideoContent["resources"][number];

export type SubtitleTrackSummary = Contract.SubtitleTrackSummary;
export type ReadingMediaItem = Contract.ReadingMediaItem;
export type SubtitleCue = Contract.SubtitleCue;
export type LessonSubtitleTrack = Contract.LessonSubtitleTrack;
export type LessonSubtitlesResponse = Contract.LessonSubtitlesResponse;

export type VideoContent = Contract.VideoContent;

export type CodeFile = Contract.ReadingContent["files"][number];

export type ReadingContent = Contract.ReadingContent;

export type SlidePage = Contract.SlideContent["pages"][number];

export type SlideContent = Contract.SlideContent;

export type QuizContent = Contract.QuizContent;

export type LessonContent = Contract.LessonContent;

export type ChoiceQuestion = Contract.ChoiceQuestion;
export type MultiChoiceQuestion = Contract.MultiChoiceQuestion;
export type TextQuestion = Contract.TextQuestion;
export type CodeQuestion = Contract.CodeQuestion;
export type Question = Contract.Question;

export type AnswerResult = Contract.AnswerResult;

export type LessonDetail = Contract.LessonDetail;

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
  return lessonId && title && kind ? { id: lessonId, number: text(v.number) ?? "", title, kind, duration_minutes: positive(v.duration_minutes) } : null;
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

const nonNegative = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null;

const MEDIA_ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;

export function parseSubtitleTrackSummary(v: unknown): SubtitleTrackSummary | null {
  if (!isRecord(v)) return null;
  const lang = text(v.lang);
  const label = text(v.label);
  const updatedAt = text(v.updated_at);
  const version = positive(v.version);
  const cueCount = nonNegative(v.cue_count);
  if (!lang || !label || !updatedAt || version == null || cueCount == null) return null;
  return {
    lang,
    label,
    is_default: v.is_default === true,
    version,
    cue_count: cueCount,
    updated_at: updatedAt,
  };
}

function parseReadingMediaItem(v: unknown): ReadingMediaItem | null {
  if (!isRecord(v)) return null;
  const mediaId = text(v.id);
  const title = text(v.title);
  const url = v.video_url === "about:blank" ? v.video_url : safeUrl(v.video_url);
  if (!mediaId || !MEDIA_ID_RE.test(mediaId) || !title || !url) return null;
  const item: ReadingMediaItem = {
    id: mediaId,
    title,
    video_url: url,
    poster_url: safeUrl(v.poster_url),
  };
  if (v.video_asset_id !== undefined) item.video_asset_id = text(v.video_asset_id);
  if (v.start_seconds !== undefined) item.start_seconds = nonNegative(v.start_seconds);
  if (v.end_seconds !== undefined) item.end_seconds = positive(v.end_seconds);
  if (Array.isArray(v.subtitles)) item.subtitles = list(v.subtitles, parseSubtitleTrackSummary);
  return item;
}

function parseContent(v: unknown): LessonContent | null {
  if (!isRecord(v)) return null;
  switch (v.type) {
    case "video": {
      // The mock uses the standard blank URI for media that has not been supplied.
      const url = v.video_url === "about:blank" ? v.video_url : safeUrl(v.video_url);
      if (!url) return null;
      const content: VideoContent = {
        type: "video",
        video_url: url,
        poster_url: safeUrl(v.poster_url),
        summary: text(v.summary),
        resources: list(v.resources, parseResource),
      };
      if (v.video_asset_id !== undefined) content.video_asset_id = text(v.video_asset_id);
      if (v.start_seconds !== undefined) content.start_seconds = nonNegative(v.start_seconds);
      if (v.end_seconds !== undefined) content.end_seconds = positive(v.end_seconds);
      if (Array.isArray(v.subtitles)) content.subtitles = list(v.subtitles, parseSubtitleTrackSummary);
      return content;
    }
    case "reading": {
      const markdown = raw(v.markdown);
      if (!markdown) return null;
      const content: ReadingContent = {
        type: "reading",
        markdown,
        files: list(v.files, parseFile).slice(0, 6),
      };
      if (Array.isArray(v.media)) {
        const seen = new Set<string>();
        const media: ReadingMediaItem[] = [];
        for (const item of list(v.media, parseReadingMediaItem)) {
          if (seen.has(item.id)) continue;
          seen.add(item.id);
          media.push(item);
          if (media.length >= 6) break;
        }
        content.media = media;
      }
      return content;
    }
    case "slide": {
      const pages = list(v.pages, (p) => {
        const url = isRecord(p) ? safeUrl(p.image_url) : null;
        return url && isRecord(p) ? { image_url: url, alt: text(p.alt) ?? "" } : null;
      });
      return Array.isArray(v.pages) && (v.pages.length === 0 || pages.length > 0)
        ? { type: "slide", pages, pdf_url: safeUrl(v.pdf_url) }
        : null;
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
  if (v.type === "choice" || v.type === "multi_choice") {
    const options = list(v.options, (o) => {
      const oid = isRecord(o) ? id(o.id) : null;
      const t = isRecord(o) ? text(o.text) : null;
      return oid && t ? { id: oid, text: t } : null;
    });
    return options.length >= 2 ? { id: qid, type: v.type, prompt, options } : null;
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
  const answer =
    typeof v.answer === "string"
      ? v.answer
      : Array.isArray(v.answer) && v.answer.every((x): x is string => typeof x === "string")
        ? v.answer
        : null;
  if (!qid || answer == null) return null;
  return {
    question_id: qid,
    answer,
    correct: v.correct === true,
    correct_answer: null,
    explanation: null,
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
    questions: list(v.questions, parseQuestion),
    answers: list(v.answers, parseAnswerResult),
  };
}

// ---- Video ----

export type VideoEmbed =
  | { kind: "iframe"; src: string; thumbnail: string | null; provider?: "youtube" | "vimeo"; videoId?: string }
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
      provider: "youtube",
      videoId: yt,
      src: `https://www.youtube-nocookie.com/embed/${yt}?autoplay=1&rel=0&enablejsapi=1&cc_lang_pref=vi`,
      thumbnail: `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`,
    };
  }
  const vimeo = host === "vimeo.com" ? /^\/(\d+)/.exec(u.pathname)?.[1] : host === "player.vimeo.com" ? /^\/video\/(\d+)/.exec(u.pathname)?.[1] : null;
  if (vimeo) return { kind: "iframe", provider: "vimeo", videoId: vimeo, src: `https://player.vimeo.com/video/${vimeo}?autoplay=1`, thumbnail: null };
  if (/\.(mp4|webm|ogg)$/i.test(u.pathname)) return { kind: "file", src: u.toString() };
  return { kind: "link", src: u.toString() };
}

/** Formats milliseconds into MM:SS or H:MM:SS for subtitle timestamps and segment badges. */
export function formatTimestampMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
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

/** "#media:cpi-walkthrough" → "cpi-walkthrough"; null for any other link. */
export function parseMediaRef(href: string | undefined): string | null {
  const m = href && /^#media:([a-z0-9][a-z0-9_-]{0,63})$/.exec(href);
  return m ? m[1] : null;
}

export function inRanges(line: number, ranges: number[][]): boolean {
  return ranges.some(([a, b]) => line >= a && line <= b);
}
