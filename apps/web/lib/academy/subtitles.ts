import { API_MOCK, API_URL } from "@/lib/env";
import { ApiError, apiErrorMessage } from "@/lib/api/errors";
import { currentAccessToken } from "@/lib/api/client";
import { checkLearnerResponse } from "@/lib/api/learner-contract";
import {
  LESSON_PATHS,
  type LessonSubtitlesResponse,
  type LessonSubtitleTrack,
  type SubtitleCue,
  type SubtitleTrackSummary,
} from "./lesson";

export type {
  LessonSubtitlesResponse,
  LessonSubtitleTrack,
  SubtitleCue,
  SubtitleTrackSummary,
};

export type SubtitleCacheEntry = {
  etag: string | null;
  response: LessonSubtitlesResponse;
  updatedAt: number;
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function nonNegInt(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : null;
}

function posInt(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) && v >= 1 ? Math.floor(v) : null;
}

function text(v: unknown): string | null {
  return typeof v === "string" && v.trim() !== "" ? v.trim() : null;
}

function parseCue(v: unknown): SubtitleCue | null {
  if (!isRecord(v)) return null;
  const startMs = nonNegInt(v.start_ms);
  const endMs = posInt(v.end_ms);
  if (startMs == null || endMs == null || typeof v.text !== "string") return null;
  const cue: SubtitleCue = { start_ms: startMs, end_ms: endMs, text: v.text };
  if (isRecord(v.meta)) cue.meta = v.meta;
  return cue;
}

function parseTrack(v: unknown): LessonSubtitleTrack | null {
  if (!isRecord(v)) return null;
  const lang = text(v.lang);
  const label = text(v.label);
  const updatedAt = text(v.updated_at);
  const version = posInt(v.version);
  const cueCount = nonNegInt(v.cue_count);
  if (!lang || !label || !updatedAt || version == null || cueCount == null || !Array.isArray(v.cues)) {
    return null;
  }
  const cues = v.cues.map(parseCue).filter((c): c is SubtitleCue => c !== null);
  cues.sort((a, b) => a.start_ms - b.start_ms || a.end_ms - b.end_ms);
  return {
    lang,
    label,
    is_default: v.is_default === true,
    version,
    cue_count: cueCount,
    updated_at: updatedAt,
    cues,
  };
}

export function parseLessonSubtitlesResponse(v: unknown): LessonSubtitlesResponse | null {
  if (!isRecord(v)) return null;
  const videoAssetId = text(v.video_asset_id);
  if (!videoAssetId || typeof v.clip !== "boolean" || !Array.isArray(v.tracks)) return null;
  const startSeconds = v.start_seconds === null ? null : nonNegInt(v.start_seconds);
  const endSeconds = v.end_seconds === null ? null : posInt(v.end_seconds);
  if (v.start_seconds !== null && startSeconds === null) return null;
  if (v.end_seconds !== null && endSeconds === null) return null;
  return {
    video_asset_id: videoAssetId,
    clip: v.clip,
    start_seconds: startSeconds,
    end_seconds: endSeconds,
    tracks: v.tracks.map(parseTrack).filter((t): t is LessonSubtitleTrack => t !== null),
  };
}

/** Normalized cache key by (video_asset_id, langs, clip) so lessons sharing a video_asset_id reuse cached tracks. */
export function subtitleCacheKey(videoAssetId: string, langs?: string[] | null, clip = false): string {
  const normLangs = langs && langs.length > 0
    ? [...new Set(langs.map((l) => l.trim().toLowerCase()).filter(Boolean))].sort().join(",")
    : "*";
  return `${videoAssetId.trim()}::${normLangs}::${clip ? "1" : "0"}`;
}

export class SubtitleCache {
  private readonly entries = new Map<string, SubtitleCacheEntry>();

  get(videoAssetId: string, langs?: string[] | null, clip = false): SubtitleCacheEntry | undefined {
    return this.entries.get(subtitleCacheKey(videoAssetId, langs, clip));
  }

  set(videoAssetId: string, langs: string[] | null | undefined, clip: boolean, entry: SubtitleCacheEntry): void {
    this.entries.set(subtitleCacheKey(videoAssetId, langs, clip), entry);
  }

  clear(): void {
    this.entries.clear();
  }

  get size(): number {
    return this.entries.size;
  }
}

export const subtitleCache = new SubtitleCache();

export type FetchLessonSubtitlesParams = {
  lessonId: string;
  videoAssetId?: string | null;
  langs?: string[];
  clip?: boolean;
  signal?: AbortSignal;
  cache?: SubtitleCache;
  mock?: boolean;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  getToken?: () => Promise<string | null>;
};

export type FetchLessonSubtitlesResult = {
  data: LessonSubtitlesResponse;
  fromCache: boolean;
  etag: string | null;
};

/**
 * Fetches published subtitle tracks for a Video Lesson or Reading Lesson media item.
 * Sends `If-None-Match` when a cached entry exists for `(video_asset_id, langs, clip)`
 * and seamlessly returns the cached payload on `304 Not Modified`.
 */
export async function fetchLessonSubtitles(params: FetchLessonSubtitlesParams): Promise<FetchLessonSubtitlesResult> {
  const {
    lessonId,
    videoAssetId = null,
    langs,
    clip = false,
    signal,
    cache = subtitleCache,
    mock = API_MOCK,
    baseUrl = API_URL,
    fetchImpl = fetch,
    getToken = currentAccessToken,
  } = params;

  const normalizedLangs = langs && langs.length > 0
    ? [...new Set(langs.map((l) => l.trim().toLowerCase()).filter(Boolean))].sort()
    : undefined;

  const cached = videoAssetId ? cache.get(videoAssetId, normalizedLangs, clip) : undefined;
  const ifNoneMatch = cached?.etag ?? null;

  if (mock) {
    if (process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_API_MOCK === "1") {
      const { mockLessonSubtitlesWithEtag } = await import("@/lib/api/mock-academy-subtitles");
      const res = mockLessonSubtitlesWithEtag(lessonId, {
        videoAssetId,
        langs: normalizedLangs,
        clip,
        ifNoneMatch,
      });
      if (res.status === 304 && cached) {
        return { data: cached.response, fromCache: true, etag: res.etag };
      }
      if (res.status === 200) {
        const entry: SubtitleCacheEntry = { etag: res.etag, response: res.body, updatedAt: Date.now() };
        cache.set(res.body.video_asset_id, normalizedLangs, clip, entry);
        if (videoAssetId && videoAssetId !== res.body.video_asset_id) {
          cache.set(videoAssetId, normalizedLangs, clip, entry);
        }
        return { data: res.body, fromCache: false, etag: res.etag };
      }
    }
    throw new ApiError(0, "mock_disabled", "Dữ liệu mẫu không được bật trong bản phát hành này.");
  }

  const path = LESSON_PATHS.subtitles(lessonId, {
    videoAssetId,
    langs: normalizedLangs,
    clip,
  });
  const url = `${baseUrl.replace(/\/+$/, "")}${path}`;
  const headers = new Headers({ Accept: "application/json" });
  const token = await getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (ifNoneMatch) headers.set("If-None-Match", ifNoneMatch);

  const res = await fetchImpl(url, {
    method: "GET",
    headers,
    cache: "no-store",
    signal,
  });

  if (res.status === 304) {
    if (cached) {
      return { data: cached.response, fromCache: true, etag: res.headers.get("ETag") ?? cached.etag };
    }
    // Unexpected 304 without a local entry: retry unconditionally without If-None-Match.
    headers.delete("If-None-Match");
    const retry = await fetchImpl(url, { method: "GET", headers, cache: "no-store", signal });
    if (!retry.ok) {
      throw new ApiError(retry.status, "http_error", apiErrorMessage(retry.status, "http_error"));
    }
    const rawRetry: unknown = await retry.json();
    checkLearnerResponse(path, "GET", retry.status, rawRetry);
    const parsedRetry = parseLessonSubtitlesResponse(rawRetry);
    if (!parsedRetry) throw new ApiError(retry.status, "invalid_response", "Dữ liệu phụ đề không hợp lệ.");
    const retryEtag = retry.headers.get("ETag");
    cache.set(parsedRetry.video_asset_id, normalizedLangs, clip, {
      etag: retryEtag,
      response: parsedRetry,
      updatedAt: Date.now(),
    });
    return { data: parsedRetry, fromCache: false, etag: retryEtag };
  }

  if (!res.ok) {
    let code = "http_error";
    try {
      const errBody: unknown = await res.json();
      if (isRecord(errBody) && isRecord(errBody.error) && typeof errBody.error.code === "string") {
        code = errBody.error.code;
      }
    } catch {
      // ignore non-json error body
    }
    throw new ApiError(res.status, code, apiErrorMessage(res.status, code));
  }

  const raw: unknown = await res.json();
  checkLearnerResponse(path, "GET", res.status, raw);
  const parsed = parseLessonSubtitlesResponse(raw);
  if (!parsed) {
    throw new ApiError(res.status, "invalid_response", "Dữ liệu phụ đề không hợp lệ.");
  }

  const etag = res.headers.get("ETag");
  const entry: SubtitleCacheEntry = { etag, response: parsed, updatedAt: Date.now() };
  cache.set(parsed.video_asset_id, normalizedLangs, clip, entry);
  if (videoAssetId && videoAssetId !== parsed.video_asset_id) {
    cache.set(videoAssetId, normalizedLangs, clip, entry);
  }
  return { data: parsed, fromCache: false, etag };
}

/** Picks primary and secondary tracks according to the learner's language mode. */
export type SubtitleLangMode = "bilingual" | "off" | string;

export function selectDisplayTracks(
  tracks: readonly LessonSubtitleTrack[],
  mode: SubtitleLangMode,
): { primary: LessonSubtitleTrack | null; secondary: LessonSubtitleTrack | null } {
  if (mode === "off" || tracks.length === 0) return { primary: null, secondary: null };
  const vi = tracks.find((t) => t.lang.toLowerCase() === "vi");
  const en = tracks.find((t) => t.lang.toLowerCase() === "en");
  const def = tracks.find((t) => t.is_default) ?? tracks[0];

  if (mode === "bilingual") {
    const primary = vi ?? def ?? null;
    const secondary = (primary?.lang.toLowerCase() === "vi" ? en : tracks.find((t) => t !== primary)) ?? null;
    return { primary, secondary };
  }

  const exact = tracks.find((t) => t.lang.toLowerCase() === mode.toLowerCase()) ?? null;
  return { primary: exact, secondary: null };
}
