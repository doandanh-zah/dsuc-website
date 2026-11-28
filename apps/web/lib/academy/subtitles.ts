import { API_MOCK, API_URL } from "@/lib/env";
import { ApiError, apiErrorMessage } from "@/lib/api/errors";
import {
  apiWarmth,
  COLD_BUDGET_MS,
  currentAccessToken,
  notifySessionExpired,
  refreshAccessToken,
  WAKING_NOTICE_MS,
  type ApiWarmth,
} from "@/lib/api/client";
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
  /** Lessons that have already verified access to this cached revision in this session. */
  verifiedLessons?: Set<string>;
};

const DEFAULT_TIMEOUT_MS = 20_000;
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_RETRY_DELAY_BASE_MS = 500;
const COLD_RETRY_STATUSES = new Set([502, 503, 504]);
const RETRYABLE_STATUSES = new Set([500, 502, 503, 504]);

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
  const startSeconds =
    v.start_seconds === null || v.start_seconds === undefined ? null : nonNegInt(v.start_seconds);
  const endSeconds =
    v.end_seconds === null || v.end_seconds === undefined ? null : posInt(v.end_seconds);
  if (v.start_seconds !== null && v.start_seconds !== undefined && startSeconds === null) return null;
  if (v.end_seconds !== null && v.end_seconds !== undefined && endSeconds === null) return null;
  return {
    video_asset_id: videoAssetId,
    clip: v.clip,
    start_seconds: startSeconds,
    end_seconds: endSeconds,
    tracks: v.tracks.map(parseTrack).filter((t): t is LessonSubtitleTrack => t !== null),
  };
}

function normalizeLangList(langs?: readonly string[] | null): string[] | undefined {
  if (!langs || langs.length === 0) return undefined;
  const normalized = [...new Set(langs.map((l) => l.trim().toLowerCase()).filter(Boolean))].sort();
  return normalized.length > 0 ? normalized : undefined;
}

/**
 * Normalized cache key by `(video_asset_id, langs, clip, segmentKey)` so lessons sharing a
 * `video_asset_id` reuse cached tracks while clipped requests stay strictly isolated per segment.
 */
export function subtitleCacheKey(
  videoAssetId: string,
  langs?: string[] | null,
  clip = false,
  segmentKey?: string | null,
): string {
  const normLangs = normalizeLangList(langs)?.join(",") ?? "*";
  const normSeg = clip && segmentKey && segmentKey.trim() !== "" ? `::${segmentKey.trim()}` : "";
  return `${videoAssetId.trim()}::${normLangs}::${clip ? "1" : "0"}${normSeg}`;
}

/** Coalescing key scoped to `(lessonId, videoAssetId, mediaId, langs, clip, segmentKey)`. */
export function subtitleInFlightKey(
  lessonId: string,
  videoAssetId?: string | null,
  langs?: string[] | null,
  clip = false,
  segmentKey?: string | null,
  mediaId?: string | null,
): string {
  const normLangs = normalizeLangList(langs)?.join(",") ?? "*";
  const normAsset = (videoAssetId ?? "").trim();
  const normMedia = (clip || !normAsset) && mediaId && mediaId.trim() !== "" ? mediaId.trim() : "";
  const normSeg = clip && segmentKey && segmentKey.trim() !== "" ? segmentKey.trim() : "";
  return `${lessonId.trim()}::${normAsset}::${normMedia}::${normLangs}::${clip ? "1" : "0"}::${normSeg}`;
}

/** Verifies whether cached tracks match the latest published metadata from `GET /lessons/{id}`. */
export function tracksMatchExpected(
  cachedTracks: readonly LessonSubtitleTrack[],
  expectedTracks: readonly SubtitleTrackSummary[],
  normalizedLangs?: readonly string[],
): boolean {
  const relevantExpected =
    normalizedLangs && normalizedLangs.length > 0
      ? expectedTracks.filter((t) => normalizedLangs.includes(t.lang.toLowerCase()))
      : expectedTracks;

  if (cachedTracks.length !== relevantExpected.length) return false;

  const byLang = new Map<string, LessonSubtitleTrack>();
  for (const track of cachedTracks) {
    byLang.set(track.lang.toLowerCase(), track);
  }

  for (const exp of relevantExpected) {
    const cached = byLang.get(exp.lang.toLowerCase());
    if (!cached) return false;
    if (cached.version !== exp.version || cached.updated_at !== exp.updated_at) {
      return false;
    }
  }
  return true;
}

export class SubtitleCache {
  private readonly entries = new Map<string, SubtitleCacheEntry>();
  private readonly inFlight = new Map<string, Promise<FetchLessonSubtitlesResult>>();

  get(
    videoAssetId: string,
    langs?: string[] | null,
    clip = false,
    segmentKey?: string | null,
  ): SubtitleCacheEntry | undefined {
    return this.entries.get(subtitleCacheKey(videoAssetId, langs, clip, segmentKey));
  }

  set(
    videoAssetId: string,
    langs: string[] | null | undefined,
    clip: boolean,
    entry: SubtitleCacheEntry,
    segmentKey?: string | null,
  ): void {
    this.entries.set(subtitleCacheKey(videoAssetId, langs, clip, segmentKey), entry);
  }

  getInFlight(key: string): Promise<FetchLessonSubtitlesResult> | undefined {
    return this.inFlight.get(key);
  }

  setInFlight(key: string, promise: Promise<FetchLessonSubtitlesResult>): void {
    this.inFlight.set(key, promise);
  }

  deleteInFlight(key: string): void {
    this.inFlight.delete(key);
  }

  clear(): void {
    this.entries.clear();
    this.inFlight.clear();
  }

  get size(): number {
    return this.entries.size;
  }

  get inFlightSize(): number {
    return this.inFlight.size;
  }
}

export const subtitleCache = new SubtitleCache();

export type FetchLessonSubtitlesParams = {
  lessonId: string;
  videoAssetId?: string | null;
  /** Optional ReadingMediaItem.id slug for reading lessons to disambiguate clipped segments. */
  mediaId?: string | null;
  langs?: string[];
  clip?: boolean;
  /** Optional segment discriminator used to isolate cache entries when `clip === true`. */
  segmentKey?: string | null;
  /** Published track metadata from `GET /lessons/{id}` for revision-aware cache validation. */
  expectedTracks?: SubtitleTrackSummary[];
  /** Bypass local cache and ETag revalidation (used by explicit Retry). */
  forceRefresh?: boolean;
  signal?: AbortSignal;
  cache?: SubtitleCache;
  mock?: boolean;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  getToken?: () => Promise<string | null>;
  refreshToken?: () => Promise<string | null>;
  warmth?: ApiWarmth;
  timeoutMs?: number;
  maxRetries?: number;
  retryDelayBaseMs?: number;
};

export type FetchLessonSubtitlesResult = {
  data: LessonSubtitlesResponse;
  fromCache: boolean;
  etag: string | null;
};

function abortError(signal?: AbortSignal): unknown {
  return signal?.reason ?? new DOMException("Aborted", "AbortError");
}

/** Races a shared in-flight promise against a caller-specific AbortSignal without cancelling the shared fetch. */
function raceWithAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(abortError(signal));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError(signal));
    signal.addEventListener("abort", onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableError(err: unknown): boolean {
  return (
    err instanceof ApiError &&
    (err.code === "timeout" || err.code === "network_error" || RETRYABLE_STATUSES.has(err.status))
  );
}

async function parseErrorResponse(res: Response, fallbackCode?: string): Promise<ApiError> {
  let code = fallbackCode ?? (res.status >= 500 ? "server_error" : "http_error");
  try {
    const errBody: unknown = await res.json();
    if (isRecord(errBody) && isRecord(errBody.error) && typeof errBody.error.code === "string" && !fallbackCode) {
      code = errBody.error.code;
    }
  } catch {
    // ignore non-json error body
  }
  return new ApiError(res.status, code, apiErrorMessage(res.status, code));
}

/**
 * Fetches published subtitle tracks for a Video Lesson or Reading Lesson media item.
 * - Coalesces concurrent requests sharing `(lessonId, videoAssetId, langs, clip, segmentKey)`
 *   without letting a single caller's abort cancel the shared request.
 * - Validates cached tracks against `expectedTracks` (version & `updated_at`), bypassing stale
 *   ETags automatically when a newer revision is published.
 * - Retries transient network/5xx/timeout errors (sharing `apiWarmth` cold-start budget) and
 *   refreshes the access token once on HTTP 401.
 */
export async function fetchLessonSubtitles(params: FetchLessonSubtitlesParams): Promise<FetchLessonSubtitlesResult> {
  const {
    lessonId,
    videoAssetId = null,
    mediaId = null,
    langs,
    clip = false,
    segmentKey = null,
    expectedTracks,
    forceRefresh = false,
    signal,
    cache = subtitleCache,
    mock = API_MOCK,
    baseUrl = API_URL,
    fetchImpl = fetch,
    getToken = currentAccessToken,
    refreshToken = params.getToken ?? refreshAccessToken,
    warmth = apiWarmth,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxRetries = DEFAULT_MAX_RETRIES,
    retryDelayBaseMs = DEFAULT_RETRY_DELAY_BASE_MS,
  } = params;

  if (signal?.aborted) {
    throw abortError(signal);
  }

  const normalizedLangs = normalizeLangList(langs);
  const normalizedMediaId = text(mediaId);
  const normalizedSegmentKey = text(segmentKey);
  const effectiveSegmentKey = clip
    ? `${lessonId.trim()}::${normalizedMediaId ?? ""}::${normalizedSegmentKey ?? ""}`
    : null;
  const cached = videoAssetId ? cache.get(videoAssetId, normalizedLangs, clip, effectiveSegmentKey) : undefined;
  const revisionMatches = cached
    ? expectedTracks === undefined || tracksMatchExpected(cached.response.tracks, expectedTracks, normalizedLangs)
    : false;

  // Same-lesson fast path: access already verified in this session and revision matches.
  if (!forceRefresh && cached && revisionMatches && cached.verifiedLessons?.has(lessonId)) {
    return { data: cached.response, fromCache: true, etag: cached.etag };
  }

  const inFlightKey = subtitleInFlightKey(
    lessonId,
    videoAssetId,
    normalizedLangs,
    clip,
    effectiveSegmentKey,
    normalizedMediaId,
  );
  if (!forceRefresh) {
    const existing = cache.getInFlight(inFlightKey);
    if (existing) {
      return raceWithAbort(existing, signal);
    }
  }

  const canUseCachedOn304 = !forceRefresh && Boolean(cached) && revisionMatches;
  const ifNoneMatch = canUseCachedOn304 ? (cached?.etag ?? null) : null;
  const usingDefaultAuth = params.getToken === undefined && params.refreshToken === undefined;

  const storeEntry = (
    parsed: LessonSubtitlesResponse,
    etag: string | null,
  ): FetchLessonSubtitlesResult => {
    const entry: SubtitleCacheEntry = {
      etag,
      response: parsed,
      updatedAt: Date.now(),
      verifiedLessons: new Set([lessonId]),
    };
    cache.set(parsed.video_asset_id, normalizedLangs, clip, entry, effectiveSegmentKey);
    if (videoAssetId && videoAssetId !== parsed.video_asset_id) {
      cache.set(videoAssetId, normalizedLangs, clip, entry, effectiveSegmentKey);
    }
    return { data: parsed, fromCache: false, etag };
  };

  const execute = async (): Promise<FetchLessonSubtitlesResult> => {
    if (mock) {
      if (process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_API_MOCK === "1") {
        const { mockLessonSubtitlesWithEtag } = await import("@/lib/api/mock-academy-subtitles");
        let res = mockLessonSubtitlesWithEtag(lessonId, {
          videoAssetId,
          mediaId: normalizedMediaId,
          langs: normalizedLangs,
          clip,
          ifNoneMatch,
        });
        if (res.status === 304) {
          if (canUseCachedOn304 && cached) {
            cached.verifiedLessons ??= new Set();
            cached.verifiedLessons.add(lessonId);
            return { data: cached.response, fromCache: true, etag: res.etag };
          }
          res = mockLessonSubtitlesWithEtag(lessonId, {
            videoAssetId,
            mediaId: normalizedMediaId,
            langs: normalizedLangs,
            clip,
            ifNoneMatch: null,
          });
        }
        if (res.status === 200) {
          return storeEntry(res.body, res.etag);
        }
      }
      throw new ApiError(0, "mock_disabled", "Dữ liệu mẫu không được bật trong bản phát hành này.");
    }

    const path = LESSON_PATHS.subtitles(lessonId, {
      videoAssetId,
      mediaId: normalizedMediaId,
      langs: normalizedLangs,
      clip,
    });
    const url = `${baseUrl.replace(/\/+$/, "")}${path}`;

    const runAttempt = async (attemptTimeoutMs: number): Promise<FetchLessonSubtitlesResult> => {
      const attemptController = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        attemptController.abort();
      }, attemptTimeoutMs);

      const send = async (token: string | null, etagHeader: string | null): Promise<Response> => {
        const headers = new Headers({ Accept: "application/json" });
        if (token) headers.set("Authorization", `Bearer ${token}`);
        if (etagHeader) headers.set("If-None-Match", etagHeader);
        const res = await fetchImpl(url, {
          method: "GET",
          headers,
          cache: "no-store",
          signal: attemptController.signal,
        });
        if (!COLD_RETRY_STATUSES.has(res.status)) {
          warmth.markAwake();
        }
        return res;
      };

      const parseSuccess = async (res: Response): Promise<FetchLessonSubtitlesResult> => {
        const raw: unknown = await res.json();
        checkLearnerResponse(path, "GET", res.status, raw);
        const parsed = parseLessonSubtitlesResponse(raw);
        if (!parsed) {
          throw new ApiError(res.status, "invalid_response", "Dữ liệu phụ đề không hợp lệ.");
        }
        return storeEntry(parsed, res.headers.get("ETag"));
      };

      try {
        let activeToken = await getToken();
        let res = await send(activeToken, ifNoneMatch);

        if (res.status === 401) {
          const fresh = await refreshToken();
          if (fresh) {
            activeToken = fresh;
            res = await send(activeToken, ifNoneMatch);
          }
          if (res.status === 401) {
            if (usingDefaultAuth) {
              await notifySessionExpired();
            }
            throw await parseErrorResponse(res, "session_expired");
          }
        }

        if (res.status === 304) {
          if (canUseCachedOn304 && cached) {
            cached.verifiedLessons ??= new Set();
            cached.verifiedLessons.add(lessonId);
            return { data: cached.response, fromCache: true, etag: res.headers.get("ETag") ?? cached.etag };
          }
          // Unexpected or stale 304: retry unconditionally without If-None-Match.
          const retry = await send(activeToken, null);
          if (!retry.ok) {
            throw await parseErrorResponse(retry);
          }
          return await parseSuccess(retry);
        }

        if (!res.ok) {
          throw await parseErrorResponse(res);
        }

        return await parseSuccess(res);
      } catch (err) {
        if (timedOut) {
          throw new ApiError(0, "timeout", "Máy chủ phản hồi quá lâu. Vui lòng thử lại.");
        }
        if (err instanceof ApiError) throw err;
        throw new ApiError(0, "network_error", "Không thể kết nối máy chủ. Kiểm tra kết nối rồi thử lại.");
      } finally {
        clearTimeout(timer);
      }
    };

    const isCold = warmth.isCold();
    const deadline = Date.now() + (isCold ? COLD_BUDGET_MS : timeoutMs * (maxRetries + 1) + 10_000);
    let endWait = () => {};
    const notice = isCold
      ? setTimeout(() => {
          endWait = warmth.beginWait();
        }, WAKING_NOTICE_MS)
      : null;

    try {
      for (let attempt = 0; ; attempt++) {
        const remaining = deadline - Date.now();
        const attemptTimeout = isCold ? Math.min(timeoutMs, Math.max(1_000, remaining)) : timeoutMs;
        try {
          return await runAttempt(attemptTimeout);
        } catch (err) {
          if (!isRetryableError(err)) throw err;
          const delay = Math.min(retryDelayBaseMs * 2 ** attempt, 8_000);
          if (!isCold && attempt >= maxRetries) throw err;
          if (isCold && attempt >= maxRetries && deadline - Date.now() - delay < 1_000) throw err;
          await sleep(delay);
        }
      }
    } finally {
      if (notice) clearTimeout(notice);
      endWait();
    }
  };

  const sharedPromise = execute();

  cache.setInFlight(inFlightKey, sharedPromise);
  sharedPromise
    .finally(() => {
      if (cache.getInFlight(inFlightKey) === sharedPromise) {
        cache.deleteInFlight(inFlightKey);
      }
    })
    .catch(() => {
      // Prevent unhandled rejection warnings when all callers abort before the shared request settles.
    });

  return raceWithAbort(sharedPromise, signal);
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
