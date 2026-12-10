import { AdminInputError, uuidPattern } from "../admin-users/common.ts";
import type { LessonKind } from "./model.ts";

const MEDIA_ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const CONTROL_RE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

function badContent(field: string, message: string): never {
  throw new AdminInputError(422, "invalid_field", message, field);
}

function safeString(value: unknown, field: string, maxLen: number): string {
  if (typeof value !== "string" || CONTROL_RE.test(value)) {
    badContent(field, "Must be a valid string");
  }
  if ([...value].length > maxLen) {
    badContent(field, `Must be at most ${maxLen} characters`);
  }
  return value;
}

function safeHttpUrl(value: unknown, field: string, allowSvg = true): string {
  const str = safeString(value, field, 4000);
  try {
    const u = new URL(str);
    if (!["http:", "https:"].includes(u.protocol) || u.username || u.password) {
      badContent(field, "Must be an http or https URL without credentials");
    }
    if (!allowSvg && /\.svg$/i.test(decodeURIComponent(u.pathname))) {
      badContent(field, "SVG URLs are not permitted");
    }
    return str;
  } catch (e) {
    if (e instanceof AdminInputError) throw e;
    badContent(field, "Invalid URL");
  }
}

function safeOptionalUuid(value: unknown, field: string): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string" || !uuidPattern.test(value)) {
    badContent(field, "Must be a valid UUID");
  }
  return value.toLowerCase();
}

function safeTimeRange(
  start: unknown,
  end: unknown,
  prefix: string,
): { start_seconds?: number | null; end_seconds?: number | null } {
  let s: number | null | undefined;
  let e: number | null | undefined;
  if (start !== undefined) {
    if (start === null) s = null;
    else if (typeof start === "number" && Number.isInteger(start) && start >= 0 && start <= 864000) s = start;
    else badContent(`${prefix}.start_seconds`, "Must be an integer between 0 and 864000");
  }
  if (end !== undefined) {
    if (end === null) e = null;
    else if (typeof end === "number" && Number.isInteger(end) && end >= 1 && end <= 864000) e = end;
    else badContent(`${prefix}.end_seconds`, "Must be an integer between 1 and 864000");
  }
  if (s != null && e != null && e <= s) {
    badContent(`${prefix}.end_seconds`, "end_seconds must be greater than start_seconds");
  }
  return {
    ...(start !== undefined ? { start_seconds: s } : {}),
    ...(end !== undefined ? { end_seconds: e } : {}),
  };
}

function normalizeHighlight(value: unknown, field: string): number[][] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) badContent(field, "Must be an array of line ranges");
  return value.map((range, i) => {
    if (!Array.isArray(range)) badContent(`${field}[${i}]`, "Must be an array of integers");
    return range.map((n, j) => {
      if (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 100000) {
        badContent(`${field}[${i}][${j}]`, "Must be an integer between 0 and 100000");
      }
      return n;
    });
  });
}

/**
 * Normalize and validate lesson content on write so draft persistence matches
 * publication rules (while keeping `null` valid for intentional incomplete drafts).
 */
export function normalizeAndValidateLessonContent(
  kind: LessonKind,
  raw: unknown,
): Record<string, unknown> | null {
  if (raw === null) return null;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    badContent("content", "Lesson content must be an object or null");
  }
  if (kind === "test") {
    badContent("content", "Test lessons do not store content; configure policy via tests");
  }
  const obj = raw as Record<string, unknown>;
  if (obj.type !== kind) {
    badContent("content.type", `Content type must equal lesson kind (${kind})`);
  }

  if (kind === "reading") {
    const markdown = safeString(obj.markdown, "content.markdown", 100000);
    const rawFiles = obj.files === undefined ? [] : obj.files;
    if (!Array.isArray(rawFiles)) badContent("content.files", "Must be an array");
    const files = rawFiles.map((entry, idx) => {
      const fField = `content.files[${idx}]`;
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        badContent(fField, "Must be an object");
      }
      const f = entry as Record<string, unknown>;
      const name = safeString(f.name, `${fField}.name`, 200);
      const path = f.path == null ? null : safeString(f.path, `${fField}.path`, 1000);
      const rawLang = f.language === undefined || f.language === null ? "text" : safeString(f.language, `${fField}.language`, 100);
      const language = rawLang.trim() || "text";
      const code = safeString(f.code, `${fField}.code`, 100000);
      const highlight = normalizeHighlight(f.highlight, `${fField}.highlight`);
      return { name, path, language, code, highlight };
    });

    const out: Record<string, unknown> = { type: "reading", markdown, files };
    if (obj.media !== undefined) {
      if (!Array.isArray(obj.media) || obj.media.length > 6) {
        badContent("content.media", "Must be an array of at most 6 media items");
      }
      const seenIds = new Set<string>();
      out.media = obj.media.map((entry, idx) => {
        const mField = `content.media[${idx}]`;
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
          badContent(mField, "Must be an object");
        }
        const m = entry as Record<string, unknown>;
        if (typeof m.id !== "string" || !MEDIA_ID_RE.test(m.id)) {
          badContent(`${mField}.id`, "Invalid media id format");
        }
        if (seenIds.has(m.id)) {
          badContent(`${mField}.id`, `Duplicate media id "${m.id}"`);
        }
        seenIds.add(m.id);
        const title = safeString(m.title, `${mField}.title`, 200);
        if (!title.trim()) badContent(`${mField}.title`, "Title cannot be blank");
        const video_url = safeHttpUrl(m.video_url, `${mField}.video_url`, true);
        const poster_url = m.poster_url == null ? null : safeHttpUrl(m.poster_url, `${mField}.poster_url`, false);
        const video_asset_id = safeOptionalUuid(m.video_asset_id, `${mField}.video_asset_id`);
        const range = safeTimeRange(m.start_seconds, m.end_seconds, mField);
        return {
          id: m.id,
          title,
          video_url,
          ...(m.poster_url !== undefined ? { poster_url } : {}),
          ...(video_asset_id !== undefined ? { video_asset_id } : {}),
          ...range,
        };
      });
    }
    return out;
  }

  if (kind === "video") {
    const video_url = safeHttpUrl(obj.video_url, "content.video_url", true);
    const poster_url = obj.poster_url == null ? null : safeHttpUrl(obj.poster_url, "content.poster_url", false);
    const summary = obj.summary == null ? null : safeString(obj.summary, "content.summary", 20000);
    const video_asset_id = safeOptionalUuid(obj.video_asset_id, "content.video_asset_id");
    const range = safeTimeRange(obj.start_seconds, obj.end_seconds, "content");
    const rawResources = obj.resources === undefined ? [] : obj.resources;
    if (!Array.isArray(rawResources)) badContent("content.resources", "Must be an array");
    const resources = rawResources.map((entry, idx) => {
      const rField = `content.resources[${idx}]`;
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        badContent(rField, "Must be an object");
      }
      const r = entry as Record<string, unknown>;
      const title = safeString(r.title, `${rField}.title`, 1000);
      const url = safeHttpUrl(r.url, `${rField}.url`, true);
      if (!["pdf", "github", "link"].includes(String(r.kind))) {
        badContent(`${rField}.kind`, "Must be one of pdf, github, link");
      }
      return { title, url, kind: String(r.kind) };
    });
    return {
      type: "video",
      video_url,
      ...(obj.poster_url !== undefined ? { poster_url } : {}),
      ...(obj.summary !== undefined ? { summary } : {}),
      ...(video_asset_id !== undefined ? { video_asset_id } : {}),
      ...range,
      resources,
    };
  }

  if (kind === "slide") {
    if (!Array.isArray(obj.pages)) badContent("content.pages", "Must be an array");
    const pages = obj.pages.map((entry, idx) => {
      const pField = `content.pages[${idx}]`;
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        badContent(pField, "Must be an object");
      }
      const p = entry as Record<string, unknown>;
      const image_url = safeHttpUrl(p.image_url, `${pField}.image_url`, true);
      const alt = p.alt === undefined || p.alt === null ? "" : safeString(p.alt, `${pField}.alt`, 2000);
      return { image_url, alt };
    });
    const pdf_url = obj.pdf_url == null ? null : safeHttpUrl(obj.pdf_url, "content.pdf_url", true);
    return {
      type: "slide",
      pages,
      ...(obj.pdf_url !== undefined ? { pdf_url } : {}),
    };
  }

  // quiz
  const intro = obj.intro == null ? null : safeString(obj.intro, "content.intro", 20000);
  return {
    type: "quiz",
    ...(obj.intro !== undefined ? { intro } : {}),
  };
}

export function extractReferencedVideoAssetIds(content: Record<string, unknown> | null): string[] {
  if (!content) return [];
  const ids: string[] = [];
  if (typeof content.video_asset_id === "string") ids.push(content.video_asset_id);
  if (Array.isArray(content.media)) {
    for (const m of content.media) {
      if (m && typeof m === "object" && typeof (m as Record<string, unknown>).video_asset_id === "string") {
        ids.push((m as Record<string, unknown>).video_asset_id as string);
      }
    }
  }
  return [...new Set(ids)];
}
