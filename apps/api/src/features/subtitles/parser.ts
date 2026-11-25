import { createHash } from "node:crypto";
import { AdminInputError, validUnicode, webUrl } from "../admin-users/common.ts";

export interface SubtitleCue {
  start_ms: number;
  end_ms: number;
  text: string;
  meta?: Record<string, unknown>;
}

export type SubtitleFormat = "manual" | "srt" | "vtt" | "transcript" | "cues_json";

export interface SplitOptions {
  max_chars?: number;
  max_duration_ms?: number;
}

export interface ValidationIssue {
  index: number | null;
  code: string;
  message: string;
}

export interface ValidationReport {
  valid: boolean;
  cue_count: number;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
}

export const LANG_PATTERN = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
export const MAX_CUES = 10000;
export const MAX_CUE_TEXT_CHARS = 1000;
export const MAX_CUE_META_BYTES = 512;

export function validateLang(value: unknown, field = "lang"): string {
  if (typeof value !== "string" || !LANG_PATTERN.test(value.trim())) {
    throw new AdminInputError(422, "invalid_lang", "Invalid BCP-47 language code", field);
  }
  return value.trim();
}

const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export function normalizeVideoSource(
  rawUrl: unknown,
  explicitProvider?: unknown,
): { provider: "youtube" | "html5"; external_id: string; source_url: string } {
  const urlStr = webUrl(rawUrl, "source_url");
  if (urlStr.length > 4096) {
    throw new AdminInputError(422, "invalid_field", "source_url exceeds 4096 characters", "source_url");
  }
  const u = new URL(urlStr);
  const host = u.hostname.toLowerCase();
  let ytId: string | null = null;
  if (host === "youtu.be") {
    const seg = u.pathname.replace(/^\/+/, "").split("/")[0] ?? "";
    if (YT_ID_RE.test(seg)) ytId = seg;
  } else if (host === "youtube.com" || host === "www.youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com" || host === "www.youtube-nocookie.com") {
    const v = u.searchParams.get("v");
    if (v && YT_ID_RE.test(v)) {
      ytId = v;
    } else {
      const m = u.pathname.match(/^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})(?:\/|$)/);
      if (m?.[1]) ytId = m[1];
    }
  }

  if (explicitProvider !== undefined && explicitProvider !== null && explicitProvider !== "youtube" && explicitProvider !== "html5") {
    throw new AdminInputError(422, "invalid_field", "provider must be youtube or html5", "provider");
  }

  if (ytId) {
    if (explicitProvider === "html5") {
      throw new AdminInputError(422, "invalid_field", "YouTube URL cannot use provider html5", "provider");
    }
    return {
      provider: "youtube",
      external_id: ytId,
      source_url: `https://www.youtube.com/watch?v=${ytId}`,
    };
  }

  if (explicitProvider === "youtube") {
    throw new AdminInputError(422, "invalid_field", "Could not extract a valid 11-character YouTube video ID", "source_url");
  }

  // Normalize HTML5 URL (strip hash, keep origin + pathname + search)
  const normalized = `${u.origin}${u.pathname}${u.search}`;
  const externalId = normalized.length <= 512
    ? normalized
    : `sha256:${createHash("sha256").update(normalized).digest("hex")}`;
  return {
    provider: "html5",
    external_id: externalId,
    source_url: normalized,
  };
}

export function sanitizeCueText(raw: string): string {
  // Strip raw HTML tags while preserving plain text lines.
  const stripped = raw
    .replace(/\r\n?/g, "\n")
    .replace(/<[^>]*>/g, "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n")
    .trim();
  return stripped;
}

function parseTimestampMs(raw: string): number | null {
  const s = raw.trim().replace(",", ".");
  const parts = s.split(":");
  if (parts.length < 2 || parts.length > 3) return null;
  let hours = 0;
  let minutes = 0;
  let secPart = "";
  if (parts.length === 3) {
    hours = Number(parts[0]);
    minutes = Number(parts[1]);
    secPart = parts[2] ?? "";
  } else {
    minutes = Number(parts[0]);
    secPart = parts[1] ?? "";
  }
  if (!Number.isInteger(hours) || hours < 0 || !Number.isInteger(minutes) || minutes < 0 || minutes > 59) {
    return null;
  }
  const secMatch = secPart.match(/^(\d{1,2})(?:\.(\d{1,3}))?$/);
  if (!secMatch) return null;
  const seconds = Number(secMatch[1]);
  if (seconds < 0 || seconds > 59) return null;
  const msStr = (secMatch[2] ?? "").padEnd(3, "0");
  const ms = msStr ? Number(msStr) : 0;
  return ((hours * 60 + minutes) * 60 + seconds) * 1000 + ms;
}

export function parseSrt(raw: string): SubtitleCue[] {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const blocks = text.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];
  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trimEnd()).filter((l) => l.trim().length > 0);
    if (lines.length < 2) continue;
    let timeLineIdx = 0;
    if (/^\d+$/.test(lines[0]!.trim()) && lines[1]?.includes("-->")) {
      timeLineIdx = 1;
    }
    const timeLine = lines[timeLineIdx] ?? "";
    const m = timeLine.match(/^(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3})\s*-->\s*(\d{1,2}:\d{2}:\d{2}[,.]\d{1,3})/);
    if (!m?.[1] || !m[2]) continue;
    const start_ms = parseTimestampMs(m[1]);
    const end_ms = parseTimestampMs(m[2]);
    if (start_ms === null || end_ms === null || end_ms <= start_ms) continue;
    const body = sanitizeCueText(lines.slice(timeLineIdx + 1).join("\n"));
    if (!body) continue;
    cues.push({ start_ms, end_ms, text: body });
  }
  return cues;
}

export function parseVtt(raw: string): SubtitleCue[] {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const blocks = text.split(/\n{2,}/);
  const cues: SubtitleCue[] = [];
  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trimEnd()).filter((l) => l.trim().length > 0);
    if (lines.length === 0) continue;
    const first = lines[0]!.trim();
    if (first.startsWith("WEBVTT") || first.startsWith("NOTE") || first.startsWith("STYLE") || first.startsWith("REGION")) {
      continue;
    }
    let timeLineIdx = 0;
    if (!first.includes("-->") && lines[1]?.includes("-->")) {
      timeLineIdx = 1;
    }
    const timeLine = lines[timeLineIdx] ?? "";
    const m = timeLine.match(/^((?:\d{1,2}:)?\d{1,2}:\d{2}(?:\.\d{1,3})?)\s*-->\s*((?:\d{1,2}:)?\d{1,2}:\d{2}(?:\.\d{1,3})?)/);
    if (!m?.[1] || !m[2]) continue;
    const start_ms = parseTimestampMs(m[1]);
    const end_ms = parseTimestampMs(m[2]);
    if (start_ms === null || end_ms === null || end_ms <= start_ms) continue;
    const body = sanitizeCueText(lines.slice(timeLineIdx + 1).join("\n"));
    if (!body) continue;
    cues.push({ start_ms, end_ms, text: body });
  }
  return cues;
}

/**
 * Supports:
 * - `[00:12] Hello` or `(01:23) Hello`
 * - `01:23 - Hello` or `01:02:03 Hello`
 * - YouTube 2-line copy-paste (`0:12\nHello world`)
 */
export function parseRawTranscript(raw: string): SubtitleCue[] {
  const lines = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
  const entries: Array<{ start_ms: number; text: string }> = [];
  let pendingStart: number | null = null;
  let pendingLines: string[] = [];

  const flush = () => {
    if (pendingStart !== null) {
      const body = sanitizeCueText(pendingLines.join("\n"));
      if (body) entries.push({ start_ms: pendingStart, text: body });
    }
    pendingStart = null;
    pendingLines = [];
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    // Pure timestamp line (YouTube copy-paste style: "0:12" or "1:02:03")
    const soloTs = trimmed.match(/^[\[(]?((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?)[\])]?$/);
    if (soloTs?.[1]) {
      const ts = parseTimestampMs(soloTs[1]);
      if (ts !== null) {
        flush();
        pendingStart = ts;
        continue;
      }
    }

    // Inline timestamp prefix: "[00:12] text" or "01:23 - text" or "01:23 text"
    const inlineTs = trimmed.match(/^[\[(]?((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?)[\])]?(?:\s*[-–—:]\s*|\s+)(.+)$/);
    if (inlineTs?.[1] && inlineTs[2]) {
      const ts = parseTimestampMs(inlineTs[1]);
      if (ts !== null) {
        flush();
        pendingStart = ts;
        pendingLines.push(inlineTs[2]);
        continue;
      }
    }

    if (pendingStart !== null) {
      pendingLines.push(trimmed);
    }
  }
  flush();

  const cues: SubtitleCue[] = [];
  for (let i = 0; i < entries.length; i++) {
    const cur = entries[i]!;
    const next = entries[i + 1];
    const end_ms = next && next.start_ms > cur.start_ms ? next.start_ms : cur.start_ms + 4000;
    cues.push({ start_ms: cur.start_ms, end_ms, text: cur.text });
  }
  return cues;
}

export function parseCuesJson(raw: string | unknown[]): SubtitleCue[] {
  let parsed: unknown = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new AdminInputError(422, "invalid_cues", "cues_json is not valid JSON", "raw_content");
    }
  }
  const arr = Array.isArray(parsed)
    ? parsed
    : (parsed && typeof parsed === "object" && Array.isArray((parsed as { cues?: unknown }).cues))
      ? (parsed as { cues: unknown[] }).cues
      : null;
  if (!arr) {
    throw new AdminInputError(422, "invalid_cues", "Expected an array of SubtitleCue objects", "cues");
  }
  if (arr.length > MAX_CUES) {
    throw new AdminInputError(422, "too_many_cues", `Maximum ${MAX_CUES} cues per track`, "cues");
  }
  return arr.map((item, idx) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new AdminInputError(422, "invalid_cue", `Cue at index ${idx} must be an object`, "cues");
    }
    const row = item as Record<string, unknown>;
    if (typeof row.start_ms !== "number" || !Number.isInteger(row.start_ms) || row.start_ms < 0) {
      throw new AdminInputError(422, "invalid_cue", `Cue ${idx}: start_ms must be integer >= 0`, "cues");
    }
    if (typeof row.end_ms !== "number" || !Number.isInteger(row.end_ms) || row.end_ms <= row.start_ms) {
      throw new AdminInputError(422, "invalid_cue", `Cue ${idx}: end_ms must be integer > start_ms`, "cues");
    }
    if (typeof row.text !== "string" || !validUnicode(row.text)) {
      throw new AdminInputError(422, "invalid_cue", `Cue ${idx}: invalid text`, "cues");
    }
    const cleaned = sanitizeCueText(row.text);
    if (!cleaned || [...cleaned].length > MAX_CUE_TEXT_CHARS) {
      throw new AdminInputError(422, "invalid_cue", `Cue ${idx}: text must be 1..${MAX_CUE_TEXT_CHARS} chars`, "cues");
    }
    const out: SubtitleCue = { start_ms: row.start_ms, end_ms: row.end_ms, text: cleaned };
    if (row.meta !== undefined && row.meta !== null) {
      if (typeof row.meta !== "object" || Array.isArray(row.meta)) {
        throw new AdminInputError(422, "invalid_cue", `Cue ${idx}: meta must be an object`, "cues");
      }
      if (Buffer.byteLength(JSON.stringify(row.meta), "utf8") > MAX_CUE_META_BYTES) {
        throw new AdminInputError(422, "invalid_cue", `Cue ${idx}: meta exceeds ${MAX_CUE_META_BYTES} bytes`, "cues");
      }
      out.meta = row.meta as Record<string, unknown>;
    }
    return out;
  });
}

export function parseRawSubtitles(raw: string, format: Exclude<SubtitleFormat, "manual">): SubtitleCue[] {
  if (!validUnicode(raw)) {
    throw new AdminInputError(422, "invalid_field", "Invalid Unicode in subtitle content", "raw_content");
  }
  switch (format) {
    case "srt": return parseSrt(raw);
    case "vtt": return parseVtt(raw);
    case "transcript": return parseRawTranscript(raw);
    case "cues_json": return parseCuesJson(raw);
  }
}

export function splitLongCues(cues: SubtitleCue[], options?: SplitOptions | null): SubtitleCue[] {
  if (!options) return cues;
  const maxChars = options.max_chars && options.max_chars >= 20 ? options.max_chars : 0;
  const maxDuration = options.max_duration_ms && options.max_duration_ms >= 1000 ? options.max_duration_ms : 0;
  if (!maxChars && !maxDuration) return cues;

  const out: SubtitleCue[] = [];
  for (const cue of cues) {
    const duration = cue.end_ms - cue.start_ms;
    const len = [...cue.text].length;
    const partsByChars = maxChars ? Math.ceil(len / maxChars) : 1;
    const partsByDur = maxDuration ? Math.ceil(duration / maxDuration) : 1;
    const targetParts = Math.max(partsByChars, partsByDur);
    if (targetParts <= 1 || duration < 400) {
      out.push(cue);
      continue;
    }

    const words = cue.text.split(/\s+/).filter(Boolean);
    if (words.length <= 1) {
      out.push(cue);
      continue;
    }

    const chunks: string[] = [];
    const targetLen = Math.ceil(len / targetParts);
    let current = "";
    for (const word of words) {
      if (current && [...current].length + 1 + [...word].length > targetLen && chunks.length < targetParts - 1) {
        chunks.push(current);
        current = word;
      } else {
        current = current ? `${current} ${word}` : word;
      }
    }
    if (current) chunks.push(current);

    const totalChars = chunks.reduce((acc, s) => acc + Math.max(1, [...s].length), 0);
    let cursor = cue.start_ms;
    for (let i = 0; i < chunks.length; i++) {
      const partText = chunks[i]!;
      const isLast = i === chunks.length - 1;
      const sliceDur = isLast
        ? Math.max(1, cue.end_ms - cursor)
        : Math.max(1, Math.round((duration * Math.max(1, [...partText].length)) / totalChars));
      const nextEnd = isLast ? cue.end_ms : Math.min(cue.end_ms - 1, cursor + sliceDur);
      if (nextEnd > cursor) {
        out.push({ start_ms: cursor, end_ms: nextEnd, text: partText, ...(cue.meta ? { meta: cue.meta } : {}) });
        cursor = nextEnd;
      }
    }
  }
  return out;
}

export function alignCuesWithReference(cues: SubtitleCue[], reference: SubtitleCue[]): SubtitleCue[] {
  if (reference.length === 0 || cues.length === 0) return cues;
  if (cues.length === reference.length) {
    return cues.map((cue, idx) => ({
      ...cue,
      start_ms: reference[idx]!.start_ms,
      end_ms: reference[idx]!.end_ms,
    }));
  }
  // Proportional mapping across reference span when cue counts differ
  const refStart = reference[0]!.start_ms;
  const refEnd = reference[reference.length - 1]!.end_ms;
  const srcStart = cues[0]!.start_ms;
  const srcEnd = cues[cues.length - 1]!.end_ms;
  const srcSpan = Math.max(1, srcEnd - srcStart);
  const refSpan = Math.max(1, refEnd - refStart);
  return cues.map((cue) => {
    const start_ms = Math.max(0, Math.round(refStart + ((cue.start_ms - srcStart) / srcSpan) * refSpan));
    const end_ms = Math.max(start_ms + 1, Math.round(refStart + ((cue.end_ms - srcStart) / srcSpan) * refSpan));
    return { ...cue, start_ms, end_ms };
  });
}

export function validateCues(cues: SubtitleCue[], videoDurationSeconds?: number | null): ValidationReport {
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];

  if (cues.length > MAX_CUES) {
    errors.push({ index: null, code: "too_many_cues", message: `Track exceeds maximum of ${MAX_CUES} cues` });
  }

  for (let i = 0; i < cues.length; i++) {
    const c = cues[i]!;
    if (!Number.isInteger(c.start_ms) || c.start_ms < 0) {
      errors.push({ index: i, code: "invalid_start_ms", message: "start_ms must be an integer >= 0" });
    }
    if (!Number.isInteger(c.end_ms) || c.end_ms <= c.start_ms) {
      errors.push({ index: i, code: "invalid_end_ms", message: "end_ms must be an integer > start_ms" });
    }
    if (i > 0 && c.start_ms < cues[i - 1]!.start_ms) {
      errors.push({ index: i, code: "non_monotonic_start", message: "start_ms must be non-decreasing" });
    }
    if (typeof c.text !== "string" || !validUnicode(c.text) || !c.text.trim()) {
      errors.push({ index: i, code: "empty_text", message: "Cue text must be non-empty plain text" });
    } else if ([...c.text].length > MAX_CUE_TEXT_CHARS) {
      errors.push({ index: i, code: "text_too_long", message: `Cue text exceeds ${MAX_CUE_TEXT_CHARS} characters` });
    }
    if (c.meta !== undefined) {
      if (typeof c.meta !== "object" || c.meta === null || Array.isArray(c.meta)) {
        errors.push({ index: i, code: "invalid_meta", message: "Cue meta must be a JSON object" });
      } else if (Buffer.byteLength(JSON.stringify(c.meta), "utf8") > MAX_CUE_META_BYTES) {
        errors.push({ index: i, code: "meta_too_large", message: `Cue meta exceeds ${MAX_CUE_META_BYTES} bytes` });
      }
    }

    // Soft warnings (non-blocking)
    if (i > 0 && c.start_ms < cues[i - 1]!.end_ms) {
      warnings.push({ index: i, code: "overlapping_cue", message: "Cue overlaps with previous cue" });
    }
    const dur = c.end_ms - c.start_ms;
    if (dur > 0 && dur < 300) {
      warnings.push({ index: i, code: "short_cue", message: "Cue duration is under 300ms" });
    } else if (dur > 10000) {
      warnings.push({ index: i, code: "long_cue", message: "Cue duration exceeds 10s" });
    }
    if (videoDurationSeconds && c.end_ms > videoDurationSeconds * 1000 + 2000) {
      warnings.push({ index: i, code: "exceeds_video_duration", message: "Cue end_ms exceeds video duration" });
    }
  }

  return {
    valid: errors.length === 0,
    cue_count: cues.length,
    errors: errors.slice(0, 100),
    warnings: warnings.slice(0, 100),
  };
}

export function cuesSha256(cues: SubtitleCue[]): string {
  return createHash("sha256").update(JSON.stringify(cues)).digest("hex");
}
