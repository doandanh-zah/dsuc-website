// Lesson content in Admin (docs/BE-ACADEMY-AUTHORING.md §2–3, 5, 6):
//
//   GET   /admin/tables/lessons?filter[course_id]=<id>&limit=100 → { items: AdminLessonRow[], next_cursor }
//   PATCH /admin/tables/lessons/<id>  { content }                → AdminLessonRow
//
// The backend stores any JSON object as a draft and checks it per lesson kind only when the course is
// published (422 `invalid_course`, `field = lessons.<id>`). This module turns a stored `content` into an
// editor draft (lenient: an empty or half-written lesson still opens), back into the exact wire shape
// (no extra keys: the tables reject unknown fields), and runs the publish checks early in the browser.
// Title, duration and visibility are structure: they are saved with PATCH /admin/courses/<id>.

import type { LessonKind } from "@/lib/academy/catalog";
import { slugify, videoEmbed, type LessonContent } from "@/lib/academy/lesson";
import type { ApiFetch } from "@/lib/api/client";
import type { ApiError } from "@/lib/api/errors";
import { id, isRecord, text } from "./parse";

export const ADMIN_LESSON_PATHS = {
  list: (courseId: string, cursor?: string | null) =>
    `/admin/tables/lessons?filter[course_id]=${encodeURIComponent(courseId)}&limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
  lesson: (lessonId: string) => `/admin/tables/lessons/${encodeURIComponent(lessonId)}`,
} as const;

/** Lesson kinds with a `content` object (a test uses its `tests` row and questions instead). */
export type ContentKind = "video" | "reading" | "slide" | "quiz";
export const CONTENT_KINDS: readonly ContentKind[] = ["video", "reading", "slide", "quiz"];
export const isContentKind = (k: LessonKind): k is ContentKind => (CONTENT_KINDS as readonly string[]).includes(k);

/* ---------- limits (§3) ---------- */

export const LIMITS = {
  url: 4000,
  summary: 20000,
  resourceTitle: 1000,
  markdown: 100000,
  fileName: 200,
  filePath: 1000,
  language: 100,
  code: 100000,
  line: 100000,
  alt: 2000,
  intro: 20000,
  /** Code panel tabs the learner page shows (lib/academy/lesson.ts keeps the first 6). */
  files: 6,
  /** Embedded video media items allowed in a reading lesson (backend max 6). */
  media: 6,
  mediaTitle: 200,
  maxSeconds: 864000,
} as const;

export const MEDIA_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;

/* ---------- editor drafts ---------- */

export type ResourceKind = "pdf" | "github" | "link";
export const RESOURCE_KINDS: readonly ResourceKind[] = ["pdf", "github", "link"];
export type ResourceDraft = { title: string; url: string; kind: ResourceKind };
export type VideoDraft = {
  type: "video";
  video_url: string;
  poster_url: string;
  summary: string;
  resources: ResourceDraft[];
  video_asset_id?: string | null;
  start_seconds?: number | null;
  end_seconds?: number | null;
};

export type ReadingMediaDraft = {
  id: string;
  title: string;
  video_asset_id: string | null;
  video_url: string;
  poster_url: string;
  start_seconds: number | null;
  end_seconds: number | null;
};

export type FileDraft = { name: string; path: string; language: string; code: string; highlight: [number, number][] };
export type ReadingDraft = { type: "reading"; markdown: string; files: FileDraft[]; media?: ReadingMediaDraft[] };

export type PageDraft = { image_url: string; alt: string };
export type SlideDraft = { type: "slide"; pages: PageDraft[]; pdf_url: string };

export type QuizDraft = { type: "quiz"; intro: string };

export type ContentDraft = VideoDraft | ReadingDraft | SlideDraft | QuizDraft;

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const optSec = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && Number.isInteger(v) ? v : null;

export function isSvgUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  try {
    const u = new URL(trimmed);
    return /\.svg$/i.test(decodeURIComponent(u.pathname));
  } catch {
    return /\.svg(?:[?#]|$)/i.test(trimmed);
  }
}

function parseRanges(v: unknown): [number, number][] {
  if (!Array.isArray(v)) return [];
  const out: [number, number][] = [];
  for (const r of v) {
    if (!Array.isArray(r)) continue;
    const a = r[0];
    const b = r.length > 1 ? r[1] : r[0];
    if (Number.isInteger(a) && Number.isInteger(b)) out.push([Math.min(a, b), Math.max(a, b)]);
  }
  return out;
}

export function emptyDraft(kind: ContentKind): ContentDraft {
  if (kind === "video") {
    return {
      type: "video",
      video_url: "",
      poster_url: "",
      summary: "",
      resources: [],
      video_asset_id: null,
      start_seconds: null,
      end_seconds: null,
    };
  }
  if (kind === "reading") return { type: "reading", markdown: "", files: [], media: [] };
  if (kind === "quiz") return { type: "quiz", intro: "" };
  return { type: "slide", pages: [], pdf_url: "" };
}

/**
 * A stored `content` (any JSON, or null) as an editor draft for `kind`. Missing or wrong-typed fields
 * become empty values; content of another type opens as an empty draft of this kind.
 */
export function parseContentDraft(kind: ContentKind, v: unknown): ContentDraft {
  if (!isRecord(v) || v.type !== kind) return emptyDraft(kind);
  if (kind === "quiz") return { type: "quiz", intro: str(v.intro) };
  if (kind === "video") {
    return {
      type: "video",
      video_url: str(v.video_url),
      poster_url: str(v.poster_url),
      summary: str(v.summary),
      resources: Array.isArray(v.resources)
        ? v.resources.filter(isRecord).map((r) => ({
            title: str(r.title),
            url: str(r.url),
            kind: RESOURCE_KINDS.find((k) => k === r.kind) ?? "link",
          }))
        : [],
      video_asset_id: text(v.video_asset_id),
      start_seconds: optSec(v.start_seconds),
      end_seconds: optSec(v.end_seconds),
    };
  }
  if (kind === "reading") {
    return {
      type: "reading",
      markdown: str(v.markdown),
      files: Array.isArray(v.files)
        ? v.files.filter(isRecord).map((f) => ({
            name: str(f.name),
            path: str(f.path),
            language: str(f.language),
            code: str(f.code),
            highlight: parseRanges(f.highlight),
          }))
        : [],
      media: Array.isArray(v.media)
        ? v.media.filter(isRecord).map((m) => ({
            id: str(m.id),
            title: str(m.title),
            video_asset_id: text(m.video_asset_id),
            video_url: str(m.video_url),
            poster_url: str(m.poster_url),
            start_seconds: optSec(m.start_seconds),
            end_seconds: optSec(m.end_seconds),
          }))
        : [],
    };
  }
  return {
    type: "slide",
    pdf_url: str(v.pdf_url),
    pages: Array.isArray(v.pages) ? v.pages.filter(isRecord).map((p) => ({ image_url: str(p.image_url), alt: str(p.alt) })) : [],
  };
}

/**
 * The draft in the wire shape of §3. Strings are trimmed (code and markdown keep their inner layout);
 * optional fields left empty are omitted, never sent as "".
 */
export function serializeContent(d: ContentDraft): Record<string, unknown> {
  if (d.type === "quiz") return d.intro.trim() ? { type: "quiz", intro: d.intro.trim() } : { type: "quiz" };
  if (d.type === "video") {
    const out: Record<string, unknown> = { type: "video", video_url: d.video_url.trim() };
    if (d.poster_url.trim()) out.poster_url = d.poster_url.trim();
    if (d.summary.trim()) out.summary = d.summary.trim();
    if (d.video_asset_id?.trim()) out.video_asset_id = d.video_asset_id.trim();
    if (d.start_seconds != null) out.start_seconds = d.start_seconds;
    if (d.end_seconds != null) out.end_seconds = d.end_seconds;
    out.resources = d.resources.map((r) => ({ title: r.title.trim(), url: r.url.trim(), kind: r.kind }));
    return out;
  }
  if (d.type === "reading") {
    const out: Record<string, unknown> = {
      type: "reading",
      markdown: d.markdown.replace(/\r\n/g, "\n"),
      files: d.files.map((f) => {
        const file: Record<string, unknown> = { name: f.name.trim() };
        if (f.path.trim()) file.path = f.path.trim();
        file.language = f.language.trim() || "text";
        file.code = f.code.replace(/\r\n/g, "\n");
        file.highlight = f.highlight.map(([a, b]) => [a, b]);
        return file;
      }),
    };
    const media = d.media ?? [];
    if (media.length > 0) {
      out.media = media.map((m) => {
        const item: Record<string, unknown> = {
          id: m.id.trim(),
          title: m.title.trim(),
          video_url: m.video_url.trim(),
        };
        if (m.video_asset_id?.trim()) item.video_asset_id = m.video_asset_id.trim();
        if (m.poster_url.trim()) item.poster_url = m.poster_url.trim();
        if (m.start_seconds != null) item.start_seconds = m.start_seconds;
        if (m.end_seconds != null) item.end_seconds = m.end_seconds;
        return item;
      });
    }
    return out;
  }
  const out: Record<string, unknown> = {
    type: "slide",
    pages: d.pages.map((p) => ({ image_url: p.image_url.trim(), alt: p.alt.trim() })),
  };
  if (d.pdf_url.trim()) out.pdf_url = d.pdf_url.trim();
  return out;
}

/* ---------- checks (§3, run again by the backend on publish) ---------- */

/** No NUL and no lone surrogate (the backend rejects both). */
export function validText(s: string): boolean {
  if (s.includes("\0")) return false;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const n = s.charCodeAt(i + 1);
      if (!(n >= 0xdc00 && n <= 0xdfff)) return false;
      i += 1;
    } else if (c >= 0xdc00 && c <= 0xdfff) return false;
  }
  return true;
}

/** http(s) only, no user/password, ≤ 4000 characters. */
export function urlError(s: string): string | null {
  const v = s.trim();
  if (!v) return "Nhập link.";
  if (v.length > LIMITS.url) return `Link tối đa ${LIMITS.url} ký tự.`;
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    return "Link không hợp lệ. Dán link đầy đủ, bắt đầu bằng https://.";
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return "Chỉ nhận link http hoặc https.";
  if (u.username || u.password) return "Link không được chứa tên đăng nhập hoặc mật khẩu.";
  return null;
}

export type VideoSource =
  | { kind: "empty" }
  | { kind: "youtube" | "vimeo" | "file"; label: string }
  | { kind: "invalid"; message: string };

/** What the learner page will do with a video link (lib/academy/lesson.ts `videoEmbed`). */
export function videoSource(url: string): VideoSource {
  if (!url.trim()) return { kind: "empty" };
  const bad = urlError(url);
  if (bad) return { kind: "invalid", message: bad };
  const embed = videoEmbed(url.trim());
  if (embed.kind === "file") return { kind: "file", label: "File video" };
  if (embed.kind === "iframe") {
    return embed.src.includes("vimeo") ? { kind: "vimeo", label: "Vimeo" } : { kind: "youtube", label: "YouTube · phát qua youtube-nocookie.com" };
  }
  return { kind: "invalid", message: "Chỉ nhận link YouTube, Vimeo hoặc file .mp4, .webm, .ogg." };
}

/** YouTube thumbnail of a video link, for "Lấy từ YouTube"; null for other links. */
export function youtubePoster(url: string): string | null {
  const embed = videoSource(url).kind === "youtube" ? videoEmbed(url.trim()) : null;
  return embed?.kind === "iframe" ? embed.thumbnail : null;
}

export type ContentProblem = { field: string; message: string };

const tooLong = (s: string, max: number) => s.length > max;

/**
 * What the backend would reject on publish for a visible lesson, in words, with the editor field it
 * belongs to (`video_url`, `resources.1.url`, `files.0.name`, `pages.2.alt` …). Empty when publishable.
 * Slide pages also need alt text here: the backend allows an empty alt, DSUC does not (screen readers).
 */
export function contentProblems(d: ContentDraft): ContentProblem[] {
  const out: ContentProblem[] = [];
  const add = (field: string, message: string) => out.push({ field, message });
  const checkText = (field: string, label: string, s: string, max: number) => {
    if (tooLong(s, max)) add(field, `${label} tối đa ${max.toLocaleString("vi-VN")} ký tự.`);
    else if (!validText(s)) add(field, `${label} có ký tự không hợp lệ.`);
  };
  const checkUrl = (field: string, label: string, s: string) => {
    const e = urlError(s);
    if (e) add(field, `${label}: ${e.charAt(0).toLowerCase()}${e.slice(1)}`);
  };

  if (d.type === "quiz") {
    checkText("intro", "Lời dẫn", d.intro, LIMITS.intro);
    return out;
  }

  if (d.type === "video") {
    const src = videoSource(d.video_url);
    if (src.kind === "empty") add("video_url", "Chưa có link video.");
    else if (src.kind === "invalid") add("video_url", `Link video: ${src.message.charAt(0).toLowerCase()}${src.message.slice(1)}`);
    if (d.poster_url.trim()) {
      checkUrl("poster_url", "Ảnh bìa", d.poster_url);
      if (isSvgUrl(d.poster_url)) add("poster_url", "Ảnh bìa: không chấp nhận tệp .svg.");
    }
    if (d.start_seconds != null && (!Number.isInteger(d.start_seconds) || d.start_seconds < 0 || d.start_seconds > LIMITS.maxSeconds)) {
      add("start_seconds", `Thời điểm bắt đầu phải là số nguyên từ 0 đến ${LIMITS.maxSeconds.toLocaleString("vi-VN")} giây.`);
    }
    if (d.end_seconds != null && (!Number.isInteger(d.end_seconds) || d.end_seconds < 1 || d.end_seconds > LIMITS.maxSeconds)) {
      add("end_seconds", `Thời điểm kết thúc phải là số nguyên từ 1 đến ${LIMITS.maxSeconds.toLocaleString("vi-VN")} giây.`);
    }
    if (d.start_seconds != null && d.end_seconds != null && d.end_seconds <= d.start_seconds) {
      add("end_seconds", "Thời điểm kết thúc phải lớn hơn thời điểm bắt đầu.");
    }
    checkText("summary", "Tóm tắt", d.summary, LIMITS.summary);
    d.resources.forEach((r, i) => {
      const n = `Tài liệu ${i + 1}`;
      if (!r.title.trim()) add(`resources.${i}.title`, `${n}: chưa có tên.`);
      else checkText(`resources.${i}.title`, `${n}: tên`, r.title, LIMITS.resourceTitle);
      checkUrl(`resources.${i}.url`, n, r.url);
    });
    return out;
  }

  if (d.type === "reading") {
    if (!d.markdown.trim()) add("markdown", "Bài đọc chưa có nội dung.");
    else checkText("markdown", "Nội dung", d.markdown, LIMITS.markdown);
    if (d.files.length > LIMITS.files) add("files", `Tối đa ${LIMITS.files} khối code (học viên chỉ thấy ${LIMITS.files} tab).`);
    const names = new Set<string>();
    d.files.forEach((f, i) => {
      const n = `Khối code ${i + 1}`;
      if (!f.name.trim()) add(`files.${i}.name`, `${n}: chưa có tên file.`);
      else {
        checkText(`files.${i}.name`, `${n}: tên file`, f.name, LIMITS.fileName);
        if (names.has(f.name.trim())) add(`files.${i}.name`, `${n}: tên file trùng với khối khác.`);
        names.add(f.name.trim());
      }
      checkText(`files.${i}.path`, `${n}: đường dẫn`, f.path, LIMITS.filePath);
      checkText(`files.${i}.language`, `${n}: ngôn ngữ`, f.language, LIMITS.language);
      if (!f.code.trim()) add(`files.${i}.code`, `${n}: chưa có code.`);
      else checkText(`files.${i}.code`, `${n}: code`, f.code, LIMITS.code);
      if (f.highlight.some(([a, b]) => a < 0 || b > LIMITS.line)) add(`files.${i}.highlight`, `${n}: số dòng tô từ 0 đến ${LIMITS.line}.`);
    });
    const media = d.media ?? [];
    if (media.length > LIMITS.media) add("media", `Tối đa ${LIMITS.media} video nhúng trong một bài đọc.`);
    const mediaIds = new Set<string>();
    media.forEach((m, i) => {
      const n = `Video nhúng ${i + 1}`;
      const slug = m.id.trim();
      if (!slug) add(`media.${i}.id`, `${n}: chưa có mã slug.`);
      else if (!MEDIA_ID_PATTERN.test(slug)) add(`media.${i}.id`, `${n}: mã slug chỉ gồm chữ thường, số, '-' hoặc '_' (tối đa 64 ký tự, bắt đầu bằng chữ/số).`);
      else if (mediaIds.has(slug)) add(`media.${i}.id`, `${n}: mã slug '${slug}' bị trùng.`);
      if (slug) mediaIds.add(slug);

      if (!m.title.trim()) add(`media.${i}.title`, `${n}: chưa có tiêu đề.`);
      else checkText(`media.${i}.title`, `${n}: tiêu đề`, m.title, LIMITS.mediaTitle);

      const src = videoSource(m.video_url);
      if (src.kind === "empty") add(`media.${i}.video_url`, `${n}: chưa có link video.`);
      else if (src.kind === "invalid") add(`media.${i}.video_url`, `${n}: ${src.message.charAt(0).toLowerCase()}${src.message.slice(1)}`);

      if (m.poster_url.trim()) {
        checkUrl(`media.${i}.poster_url`, `${n}: ảnh bìa`, m.poster_url);
        if (isSvgUrl(m.poster_url)) add(`media.${i}.poster_url`, `${n}: ảnh bìa không chấp nhận tệp .svg.`);
      }
      if (m.start_seconds != null && (!Number.isInteger(m.start_seconds) || m.start_seconds < 0 || m.start_seconds > LIMITS.maxSeconds)) {
        add(`media.${i}.start_seconds`, `${n}: thời điểm bắt đầu không hợp lệ.`);
      }
      if (m.end_seconds != null && (!Number.isInteger(m.end_seconds) || m.end_seconds < 1 || m.end_seconds > LIMITS.maxSeconds)) {
        add(`media.${i}.end_seconds`, `${n}: thời điểm kết thúc không hợp lệ.`);
      }
      if (m.start_seconds != null && m.end_seconds != null && m.end_seconds <= m.start_seconds) {
        add(`media.${i}.end_seconds`, `${n}: thời điểm kết thúc phải lớn hơn thời điểm bắt đầu.`);
      }
    });
    return out;
  }

  if (!d.pages.length) add("pages", "Slide chưa có trang nào.");
  d.pages.forEach((p, i) => {
    const n = `Trang ${pageLabel(i)}`;
    checkUrl(`pages.${i}.image_url`, `${n}: ảnh`, p.image_url);
    if (!p.alt.trim()) add(`pages.${i}.alt`, `${n}: thiếu chữ thay thế.`);
    else checkText(`pages.${i}.alt`, `${n}: chữ thay thế`, p.alt, LIMITS.alt);
  });
  if (d.pdf_url.trim()) checkUrl("pdf_url", "Link PDF", d.pdf_url);
  return out;
}

/** "04" for the fourth page. */
export const pageLabel = (index: number) => String(index + 1).padStart(2, "0");

/**
 * The draft as the learner page would receive it, for "Xem như học viên" (built in the browser: the
 * learner API only serves the published snapshot). Null while it cannot be shown yet.
 */
export function learnerContent(d: ContentDraft): LessonContent | null {
  if (d.type === "quiz") return { type: "quiz", intro: d.intro.trim() || null };
  if (d.type === "video") {
    if (videoSource(d.video_url).kind === "invalid" || !d.video_url.trim()) return null;
    return {
      type: "video",
      video_url: d.video_url.trim(),
      poster_url: urlError(d.poster_url) ? null : d.poster_url.trim(),
      summary: d.summary.trim() || null,
      resources: d.resources
        .filter((r) => r.title.trim() && !urlError(r.url))
        .map((r) => ({ title: r.title.trim(), url: r.url.trim(), kind: r.kind })),
    };
  }
  if (d.type === "reading") {
    if (!d.markdown.trim()) return null;
    return {
      type: "reading",
      markdown: d.markdown,
      files: d.files
        .filter((f) => f.name.trim() && f.code.trim())
        .slice(0, LIMITS.files)
        .map((f) => ({ name: f.name.trim(), path: f.path.trim() || null, language: f.language.trim().toLowerCase() || "text", code: f.code, highlight: f.highlight })),
    };
  }
  const pages = d.pages.filter((p) => !urlError(p.image_url)).map((p) => ({ image_url: p.image_url.trim(), alt: p.alt.trim() }));
  return { type: "slide", pages, pdf_url: urlError(d.pdf_url) ? null : d.pdf_url.trim() };
}

/* ---------- reading helpers ---------- */

export type TocItem = { level: 2 | 3; title: string; id: string };

/** `##` and `###` headings outside code fences, for the generated table of contents. */
export function tocOf(md: string): TocItem[] {
  const out: TocItem[] = [];
  let fenced = false;
  for (const line of md.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    if (fenced) continue;
    const m = /^(#{2,3})\s+(.+?)\s*#*\s*$/.exec(line);
    if (m) {
      const title = m[2].replace(/[*_`]/g, "");
      out.push({ level: m[1].length as 2 | 3, title, id: slugify(title) });
    }
  }
  return out;
}

/** "10-15, 20" → [[10, 15], [20, 20]]; null when the text is not a list of lines and ranges. */
export function parseHighlight(s: string): [number, number][] | null {
  const parts = s.split(",").map((p) => p.trim()).filter(Boolean);
  const out: [number, number][] = [];
  for (const p of parts) {
    const m = /^(\d{1,6})(?:\s*[-–]\s*(\d{1,6}))?$/.exec(p);
    if (!m) return null;
    const a = Number(m[1]);
    const b = Number(m[2] ?? m[1]);
    if (a > LIMITS.line || b > LIMITS.line) return null;
    out.push([Math.min(a, b), Math.max(a, b)]);
  }
  return out;
}

/** [[10, 15], [20, 20]] → "10-15, 20". */
export const highlightText = (ranges: [number, number][]) => ranges.map(([a, b]) => (a === b ? String(a) : `${a}-${b}`)).join(", ");

/** Language label of a file name for the code panel ("lib.rs" → "rust"). */
export function languageOf(name: string): string {
  const ext = /\.([a-z0-9]+)$/i.exec(name.trim())?.[1]?.toLowerCase() ?? "";
  const map: Record<string, string> = {
    rs: "rust",
    ts: "typescript",
    tsx: "tsx",
    js: "javascript",
    jsx: "jsx",
    json: "json",
    toml: "toml",
    md: "markdown",
    sh: "bash",
    py: "python",
    sol: "solidity",
    yml: "yaml",
    yaml: "yaml",
    css: "css",
    html: "html",
  };
  return map[ext] ?? "text";
}

export type Selection = { start: number; end: number };
export type MarkdownAction = "h2" | "h3" | "bold" | "italic" | "link" | "list" | "code";

/**
 * Applies a toolbar action to `value` at the selection; returns the new text and selection.
 * Headings and lists prefix each selected line; bold, italic and link wrap the selection;
 * "code" inserts a fenced block.
 */
export function applyMarkdown(value: string, sel: Selection, action: MarkdownAction): { value: string; selection: Selection } {
  const before = value.slice(0, sel.start);
  const picked = value.slice(sel.start, sel.end);
  const after = value.slice(sel.end);
  const wrap = (left: string, right: string, placeholder: string) => {
    const inner = picked || placeholder;
    const start = before.length + left.length;
    return { value: `${before}${left}${inner}${right}${after}`, selection: { start, end: start + inner.length } };
  };
  if (action === "bold") return wrap("**", "**", "chữ đậm");
  if (action === "italic") return wrap("_", "_", "chữ nghiêng");
  if (action === "link") {
    const inner = picked || "chữ của link";
    const start = before.length + inner.length + 3;
    return { value: `${before}[${inner}](https://)${after}`, selection: { start, end: start + 8 } };
  }
  if (action === "code") {
    const lead = before && !before.endsWith("\n") ? "\n" : "";
    const block = `${lead}\`\`\`rust\n${picked || "// code"}\n\`\`\`\n`;
    const start = before.length + lead.length + 8;
    return { value: `${before}${block}${after}`, selection: { start, end: start + (picked || "// code").length } };
  }
  const prefix = action === "h2" ? "## " : action === "h3" ? "### " : "- ";
  const lineStart = before.lastIndexOf("\n") + 1;
  const head = value.slice(0, lineStart);
  const lines = value.slice(lineStart, sel.end).split("\n");
  const body = lines.map((l) => prefix + l.replace(/^(#{1,6}\s+|[-*]\s+)/, "")).join("\n");
  const next = `${head}${body}${after}`;
  return { value: next, selection: { start: lineStart + prefix.length, end: lineStart + body.length } };
}

/** Markdown for an uploaded image: `![alt](url)` on its own line. */
export function imageMarkdown(value: string, at: number, url: string, alt: string): { value: string; caret: number } {
  const before = value.slice(0, at);
  const after = value.slice(at);
  const lead = before && !before.endsWith("\n") ? "\n\n" : "";
  const safeAlt = alt.replace(/[[\]\n]/g, " ").trim();
  const md = `${lead}![${safeAlt}](${url})\n`;
  return { value: `${before}${md}${after}`, caret: before.length + md.length };
}

/** An uploaded image URL as stored in content: a site path (dev sample image) becomes absolute. */
export function absoluteUpload(url: string, origin = globalThis.location?.origin ?? "https://dsuc.website"): string {
  return url.startsWith("/") && !url.startsWith("//") ? new URL(url, origin).href : url;
}

/* ---------- rows and API ---------- */

export type AdminLessonRow = {
  id: string;
  course_id: string | null;
  chapter_id: string | null;
  kind: LessonKind | null;
  title: string;
  content: unknown;
  visible: boolean;
};

export function parseAdminLessonRow(v: unknown): AdminLessonRow | null {
  if (!isRecord(v)) return null;
  const lessonId = id(v.id);
  if (!lessonId) return null;
  const kinds: readonly LessonKind[] = ["video", "reading", "slide", "quiz", "test"];
  return {
    id: lessonId,
    course_id: id(v.course_id),
    chapter_id: id(v.chapter_id),
    kind: kinds.find((k) => k === v.kind) ?? null,
    title: text(v.title) ?? "",
    content: v.content ?? null,
    visible: v.visible !== false,
  };
}

const MAX_PAGES = 20;

export function adminLessonsApi(fetcher: ApiFetch) {
  return {
    /** Every lesson row of a course (follows `next_cursor`, at most 2 000 rows). */
    async list(courseId: string): Promise<AdminLessonRow[]> {
      const out: AdminLessonRow[] = [];
      let cursor: string | null = null;
      for (let page = 0; page < MAX_PAGES; page++) {
        const res: unknown = await fetcher(ADMIN_LESSON_PATHS.list(courseId, cursor));
        const items = isRecord(res) && Array.isArray(res.items) ? res.items : [];
        for (const item of items) {
          const row = parseAdminLessonRow(item);
          if (row) out.push(row);
        }
        cursor = isRecord(res) ? text(res.next_cursor) : null;
        if (!cursor) break;
      }
      return out;
    },
    async saveContent(lessonId: string, content: Record<string, unknown> | null): Promise<AdminLessonRow> {
      const row = parseAdminLessonRow(await fetcher(ADMIN_LESSON_PATHS.lesson(lessonId), { method: "PATCH", body: JSON.stringify({ content }) }));
      if (!row) throw new Error("Phản hồi từ máy chủ không hợp lệ.");
      return row;
    },
  };
}

/** Lesson id from a publish error `field = "lessons.<id>"`; null for errors about the whole course. */
export function invalidLessonId(e: Pick<ApiError, "code" | "field"> | null | undefined): string | null {
  if (!e || e.code !== "invalid_course" || typeof e.field !== "string") return null;
  const m = /^lessons\.(.+)$/.exec(e.field);
  return m ? m[1] : null;
}

/** Admin path of a lesson editor (served through a rewrite to /admin/lesson-edit). */
export const lessonEditPath = (courseId: string, lessonId: string) =>
  `/admin/courses/${encodeURIComponent(courseId)}/lessons/${encodeURIComponent(lessonId)}`;

/** Admin-host "/courses/<c>/lessons/<l>" or legacy "/admin/courses/<c>/lessons/<l>" → ids. */
export function lessonRouteFromPath(pathname: string): { courseId: string; lessonId: string } | null {
  const m = /^(?:\/admin)?\/courses\/([^/]+)\/lessons\/([^/]+)\/?$/.exec(pathname);
  if (!m) return null;
  try {
    return { courseId: decodeURIComponent(m[1]), lessonId: decodeURIComponent(m[2]) };
  } catch {
    return null;
  }
}
