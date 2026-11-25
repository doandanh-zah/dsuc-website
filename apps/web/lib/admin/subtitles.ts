// Admin Video & Subtitle API client (contracts/openapi.yaml + apps/api/src/routes/subtitles.ts).
//
// Endpoints:
//   GET/POST   /admin/videos
//   GET/PATCH/DELETE /admin/videos/{id}
//   GET/PUT/PATCH/DELETE /admin/videos/{id}/subtitles/{lang}
//   POST       /admin/videos/{id}/subtitles/{lang}/validate
//   POST       /admin/videos/{id}/subtitles/{lang}/publish
//   GET        /admin/videos/{id}/subtitles/{lang}/revisions
//   GET        /admin/videos/{id}/subtitles/{lang}/revisions/{version}
//   POST       /admin/videos/{id}/subtitles/{lang}/rollback

import type { ApiFetch } from "@/lib/api/client";
import { isRecord, text } from "./parse";

export type VideoProvider = "youtube" | "html5";
export type SubtitleFormat = "manual" | "srt" | "vtt" | "transcript" | "cues_json";

export type SubtitleCue = {
  start_ms: number;
  end_ms: number;
  text: string;
  meta?: Record<string, unknown>;
};

export type SplitOptions = {
  max_chars?: number;
  max_duration_ms?: number;
};

export type ValidationIssue = {
  index: number | null;
  code: string;
  message: string;
};

export type ValidationReport = {
  valid: boolean;
  cue_count: number;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
};

export type VideoTrackBadge = {
  lang: string;
  label: string;
  is_default: boolean;
  published_version: number | null;
  pending_changes: boolean;
  draft_cue_count: number;
};

export type VideoAssetItem = {
  id: string;
  provider: VideoProvider;
  external_id: string;
  source_url: string;
  title: string;
  duration_seconds: number | null;
  default_lang: string | null;
  metadata: Record<string, unknown>;
  track_count: number;
  published_track_count: number;
  usage_count?: number;
  tracks?: VideoTrackBadge[];
  created_at: string;
  updated_at: string;
};

export type VideoListResponse = {
  items: VideoAssetItem[];
  next_cursor: string | null;
};

export type VideoUsage = {
  lesson_id: string;
  lesson_title: string;
  lesson_kind: string;
  course_id: string;
  course_slug: string;
  course_title: string;
  source: "draft" | "published" | string;
};

export type SubtitleTrackSummary = {
  id: string;
  lang: string;
  label: string;
  is_default: boolean;
  draft_cue_count: number;
  draft_source_format: string;
  draft_metadata: Record<string, unknown>;
  published_revision_id: string | null;
  published_version: number | null;
  published_cue_count: number | null;
  published_at: string | null;
  latest_version: number;
  pending_changes: boolean;
  updated_at: string;
};

export type VideoAssetDetail = {
  id: string;
  provider: VideoProvider;
  external_id: string;
  source_url: string;
  title: string;
  duration_seconds: number | null;
  default_lang: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
  tracks: SubtitleTrackSummary[];
  usages: VideoUsage[];
};

export type SubtitleTrackDetail = SubtitleTrackSummary & {
  video_asset_id: string;
  total_filtered_cues: number;
  cues: SubtitleCue[];
};

export type SubtitleTrackMutationResult = {
  id: string;
  video_asset_id: string;
  lang: string;
  label: string;
  is_default: boolean;
  draft_cue_count: number;
  draft_source_format: string;
  draft_metadata: Record<string, unknown>;
  published_revision_id: string | null;
  latest_version: number;
  pending_changes: boolean;
  updated_at: string;
  validation: ValidationReport;
};

export type SubtitlePublishResult = {
  track_id: string;
  video_asset_id: string;
  lang: string;
  revision_id: string;
  version: number;
  cue_count: number;
  content_sha256: string;
  change_note: string | null;
  published_at: string;
  updated_at: string;
};

export type SubtitleRevisionSummary = {
  id: string;
  version: number;
  cue_count: number;
  content_sha256: string;
  source_format: string;
  change_note: string | null;
  rolled_back_from_version: number | null;
  metadata: Record<string, unknown>;
  created_at: string;
  created_by: string;
  via_client_id: string | null;
  is_published: boolean;
};

export type SubtitleRevisionList = {
  track_id: string;
  video_asset_id: string;
  lang: string;
  published_revision_id: string | null;
  items: SubtitleRevisionSummary[];
};

export type SubtitleRevisionDetail = Omit<SubtitleRevisionSummary, "is_published"> & {
  track_id: string;
  video_asset_id: string;
  lang: string;
  cues: SubtitleCue[];
};

export type SubtitleRollbackResult = {
  track_id: string;
  video_asset_id: string;
  lang: string;
  revision_id: string;
  version: number;
  rolled_back_from_version: number;
  sync_draft: boolean;
  cue_count: number;
  content_sha256: string;
  published_at: string;
  updated_at: string;
};

export type UpsertVideoInput = {
  source_url: string;
  title: string;
  provider?: VideoProvider;
  duration_seconds?: number | null;
  default_lang?: string | null;
  metadata?: Record<string, unknown>;
};

export type UpdateVideoInput = {
  title?: string;
  duration_seconds?: number | null;
  default_lang?: string | null;
  metadata?: Record<string, unknown>;
  source_url?: string;
};

export type PutSubtitleInput = {
  label?: string;
  is_default?: boolean;
  cues?: SubtitleCue[];
  raw_content?: string;
  format?: Exclude<SubtitleFormat, "manual">;
  split_options?: SplitOptions;
  align_with_lang?: string | null;
  draft_metadata?: Record<string, unknown>;
  base_updated_at?: string;
};

export type CuePatch = {
  index: number;
  start_ms?: number;
  end_ms?: number;
  text?: string;
  meta?: Record<string, unknown> | null;
  delete?: boolean;
};

export type PatchSubtitleInput = {
  base_updated_at: string;
  label?: string;
  is_default?: boolean;
  draft_metadata?: Record<string, unknown>;
  shift_ms?: number;
  cue_patches?: CuePatch[];
  append_cues?: SubtitleCue[];
};

export type PublishSubtitleInput = {
  base_updated_at: string;
  change_note?: string;
};

export type RollbackSubtitleInput = {
  target_version: number;
  sync_draft?: boolean;
  change_note?: string;
};

export const ADMIN_VIDEO_PATHS = {
  list: (query?: { q?: string; provider?: VideoProvider | ""; cursor?: string | null; limit?: number }) => {
    const sp = new URLSearchParams();
    if (query?.q?.trim()) sp.set("q", query.q.trim());
    if (query?.provider) sp.set("provider", query.provider);
    if (query?.cursor) sp.set("cursor", query.cursor);
    if (query?.limit) sp.set("limit", String(query.limit));
    const qs = sp.toString();
    return qs ? `/admin/videos?${qs}` : "/admin/videos";
  },
  detail: (id: string) => `/admin/videos/${encodeURIComponent(id)}`,
  track: (id: string, lang: string, query?: { start_ms?: number; end_ms?: number; offset?: number; limit?: number }) => {
    const sp = new URLSearchParams();
    if (query?.start_ms !== undefined) sp.set("start_ms", String(query.start_ms));
    if (query?.end_ms !== undefined) sp.set("end_ms", String(query.end_ms));
    if (query?.offset !== undefined) sp.set("offset", String(query.offset));
    if (query?.limit !== undefined) sp.set("limit", String(query.limit));
    const qs = sp.toString();
    const base = `/admin/videos/${encodeURIComponent(id)}/subtitles/${encodeURIComponent(lang)}`;
    return qs ? `${base}?${qs}` : base;
  },
  validate: (id: string, lang: string) =>
    `/admin/videos/${encodeURIComponent(id)}/subtitles/${encodeURIComponent(lang)}/validate`,
  publish: (id: string, lang: string) =>
    `/admin/videos/${encodeURIComponent(id)}/subtitles/${encodeURIComponent(lang)}/publish`,
  revisions: (id: string, lang: string) =>
    `/admin/videos/${encodeURIComponent(id)}/subtitles/${encodeURIComponent(lang)}/revisions`,
  revision: (id: string, lang: string, version: number, query?: { offset?: number; limit?: number }) => {
    const sp = new URLSearchParams();
    if (query?.offset !== undefined) sp.set("offset", String(query.offset));
    if (query?.limit !== undefined) sp.set("limit", String(query.limit));
    const qs = sp.toString();
    const base = `/admin/videos/${encodeURIComponent(id)}/subtitles/${encodeURIComponent(lang)}/revisions/${version}`;
    return qs ? `${base}?${qs}` : base;
  },
  rollback: (id: string, lang: string) =>
    `/admin/videos/${encodeURIComponent(id)}/subtitles/${encodeURIComponent(lang)}/rollback`,
} as const;

export const LANG_PATTERN = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

export const COMMON_LANGUAGES: { code: string; label: string }[] = [
  { code: "vi", label: "Tiếng Việt" },
  { code: "en", label: "English" },
  { code: "ja", label: "日本語" },
  { code: "ko", label: "한국어" },
  { code: "zh-Hans", label: "中文 (简体)" },
];

/** Admin path of a video subtitle editor (served through rewrite to /admin/video-edit). */
export const videoEditPath = (videoId: string) => `/admin/videos/${encodeURIComponent(videoId)}`;

/** Extracts video id from `/admin/videos/<id>` or `/videos/<id>`. */
export function videoIdFromPath(pathname: string): string | null {
  const m = /^(?:\/admin)?\/videos\/([^/]+)\/?$/.exec(pathname);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return null;
  }
}

const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;

/** Extract an 11-character YouTube video ID from a URL, or null if not YouTube. */
export function extractYouTubeId(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl.trim());
    const host = u.hostname.toLowerCase();
    if (host === "youtu.be") {
      const seg = u.pathname.replace(/^\/+/, "").split("/")[0] ?? "";
      return YT_ID_RE.test(seg) ? seg : null;
    }
    if (
      host === "youtube.com" ||
      host === "www.youtube.com" ||
      host === "m.youtube.com" ||
      host === "youtube-nocookie.com" ||
      host === "www.youtube-nocookie.com"
    ) {
      const v = u.searchParams.get("v");
      if (v && YT_ID_RE.test(v)) return v;
      const m = u.pathname.match(/^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})(?:\/|$)/);
      if (m?.[1]) return m[1];
    }
  } catch {
    return null;
  }
  return null;
}

/** Auto-detect provider from a video URL. Returns null when URL is empty or invalid. */
export function detectVideoProvider(rawUrl: string): VideoProvider | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    return extractYouTubeId(trimmed) ? "youtube" : "html5";
  } catch {
    return null;
  }
}

/** Format milliseconds into `MM:SS.mmm` or `HH:MM:SS.mmm`. */
export function formatMs(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const totalSec = Math.floor(safe / 1000);
  const millis = safe % 1000;
  const hours = Math.floor(totalSec / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  const mmm = String(millis).padStart(3, "0");
  return hours > 0 ? `${String(hours).padStart(2, "0")}:${mm}:${ss}.${mmm}` : `${mm}:${ss}.${mmm}`;
}

/** Parse `MM:SS(.mmm)` or `HH:MM:SS(.mmm)` or seconds into milliseconds. */
export function parseTimeInput(raw: string): number | null {
  const s = raw.trim().replace(",", ".");
  if (!s) return null;
  if (/^\d+(?:\.\d{1,3})?$/.test(s)) {
    return Math.round(Number(s) * 1000);
  }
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
  if (!Number.isInteger(hours) || hours < 0 || !Number.isInteger(minutes) || minutes < 0 || minutes > 59) return null;
  const secMatch = /^(\d{1,2})(?:\.(\d{1,3}))?$/.exec(secPart);
  if (!secMatch) return null;
  const seconds = Number(secMatch[1]);
  if (seconds < 0 || seconds > 59) return null;
  const msStr = (secMatch[2] ?? "").padEnd(3, "0");
  const ms = msStr ? Number(msStr) : 0;
  return ((hours * 60 + minutes) * 60 + seconds) * 1000 + ms;
}

/** Format duration seconds into `M:SS` or `H:MM:SS`. */
export function formatDurationSeconds(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "—";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function asObject(v: unknown): Record<string, unknown> {
  return isRecord(v) ? v : {};
}

function num(v: unknown, fallback = 0): number {
  return typeof v === "number" && Number.isFinite(v) ? v : fallback;
}

function optNum(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function parseCue(v: unknown): SubtitleCue | null {
  if (!isRecord(v)) return null;
  if (typeof v.start_ms !== "number" || typeof v.end_ms !== "number" || typeof v.text !== "string") return null;
  const cue: SubtitleCue = { start_ms: v.start_ms, end_ms: v.end_ms, text: v.text };
  if (isRecord(v.meta)) cue.meta = v.meta;
  return cue;
}

function parseValidationIssue(v: unknown): ValidationIssue | null {
  if (!isRecord(v)) return null;
  const code = text(v.code);
  const message = text(v.message);
  if (!code || !message) return null;
  return {
    index: typeof v.index === "number" && Number.isInteger(v.index) ? v.index : null,
    code,
    message,
  };
}

export function parseValidationReport(v: unknown): ValidationReport {
  const o = asObject(v);
  const errors = Array.isArray(o.errors) ? o.errors.map(parseValidationIssue).filter((x): x is ValidationIssue => x !== null) : [];
  const warnings = Array.isArray(o.warnings) ? o.warnings.map(parseValidationIssue).filter((x): x is ValidationIssue => x !== null) : [];
  return {
    valid: o.valid === true,
    cue_count: num(o.cue_count, 0),
    errors,
    warnings,
  };
}

function parseTrackSummary(v: unknown): SubtitleTrackSummary | null {
  if (!isRecord(v)) return null;
  const id = text(v.id);
  const lang = text(v.lang);
  if (!id || !lang) return null;
  return {
    id,
    lang,
    label: text(v.label) ?? lang.toUpperCase(),
    is_default: v.is_default === true,
    draft_cue_count: num(v.draft_cue_count, 0),
    draft_source_format: text(v.draft_source_format) ?? "manual",
    draft_metadata: asObject(v.draft_metadata),
    published_revision_id: text(v.published_revision_id),
    published_version: optNum(v.published_version),
    published_cue_count: optNum(v.published_cue_count),
    published_at: text(v.published_at),
    latest_version: num(v.latest_version, 0),
    pending_changes: v.pending_changes === true,
    updated_at: text(v.updated_at) ?? "",
  };
}

function parseUsage(v: unknown): VideoUsage | null {
  if (!isRecord(v)) return null;
  const lessonId = text(v.lesson_id);
  const courseId = text(v.course_id);
  if (!lessonId || !courseId) return null;
  return {
    lesson_id: lessonId,
    lesson_title: text(v.lesson_title) ?? "",
    lesson_kind: text(v.lesson_kind) ?? "",
    course_id: courseId,
    course_slug: text(v.course_slug) ?? "",
    course_title: text(v.course_title) ?? "",
    source: text(v.source) ?? "draft",
  };
}

function parseVideoItem(v: unknown): VideoAssetItem | null {
  if (!isRecord(v)) return null;
  const id = text(v.id);
  const provider = v.provider === "youtube" || v.provider === "html5" ? v.provider : null;
  if (!id || !provider) return null;
  const tracks = Array.isArray(v.tracks)
    ? v.tracks
        .filter(isRecord)
        .map((t): VideoTrackBadge | null => {
          const lang = text(t.lang);
          if (!lang) return null;
          return {
            lang,
            label: text(t.label) ?? lang.toUpperCase(),
            is_default: t.is_default === true,
            published_version: optNum(t.published_version),
            pending_changes: t.pending_changes === true,
            draft_cue_count: num(t.draft_cue_count, 0),
          };
        })
        .filter((x): x is VideoTrackBadge => x !== null)
    : undefined;
  return {
    id,
    provider,
    external_id: text(v.external_id) ?? "",
    source_url: text(v.source_url) ?? "",
    title: text(v.title) ?? "",
    duration_seconds: optNum(v.duration_seconds),
    default_lang: text(v.default_lang),
    metadata: asObject(v.metadata),
    track_count: num(v.track_count, tracks?.length ?? 0),
    published_track_count: num(v.published_track_count, tracks?.filter((t) => t.published_version != null).length ?? 0),
    usage_count: optNum(v.usage_count) ?? undefined,
    tracks,
    created_at: text(v.created_at) ?? "",
    updated_at: text(v.updated_at) ?? "",
  };
}

export function adminSubtitlesApi(fetcher: ApiFetch) {
  return {
    async listVideos(query?: { q?: string; provider?: VideoProvider | ""; cursor?: string | null; limit?: number }): Promise<VideoListResponse> {
      const raw = asObject(await fetcher(ADMIN_VIDEO_PATHS.list({ limit: 50, ...query })));
      const items = Array.isArray(raw.items) ? raw.items.map(parseVideoItem).filter((x): x is VideoAssetItem => x !== null) : [];
      return { items, next_cursor: text(raw.next_cursor) };
    },

    async upsertVideo(input: UpsertVideoInput): Promise<VideoAssetItem> {
      const raw = await fetcher(ADMIN_VIDEO_PATHS.list(), {
        method: "POST",
        body: JSON.stringify(input),
      });
      const item = parseVideoItem(raw);
      if (!item) throw new Error("Phản hồi từ máy chủ không hợp lệ.");
      return item;
    },

    async getVideo(id: string): Promise<VideoAssetDetail> {
      const raw = asObject(await fetcher(ADMIN_VIDEO_PATHS.detail(id)));
      const base = parseVideoItem(raw);
      if (!base) throw new Error("Phản hồi từ máy chủ không hợp lệ.");
      const tracks = Array.isArray(raw.tracks)
        ? raw.tracks.map(parseTrackSummary).filter((x): x is SubtitleTrackSummary => x !== null)
        : [];
      const usages = Array.isArray(raw.usages)
        ? raw.usages.map(parseUsage).filter((x): x is VideoUsage => x !== null)
        : [];
      return {
        id: base.id,
        provider: base.provider,
        external_id: base.external_id,
        source_url: base.source_url,
        title: base.title,
        duration_seconds: base.duration_seconds,
        default_lang: base.default_lang,
        metadata: base.metadata,
        created_at: base.created_at,
        updated_at: base.updated_at,
        tracks,
        usages,
      };
    },

    async updateVideo(id: string, patch: UpdateVideoInput): Promise<VideoAssetItem> {
      const raw = await fetcher(ADMIN_VIDEO_PATHS.detail(id), {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      const item = parseVideoItem(raw);
      if (!item) throw new Error("Phản hồi từ máy chủ không hợp lệ.");
      return item;
    },

    async deleteVideo(id: string): Promise<void> {
      await fetcher(ADMIN_VIDEO_PATHS.detail(id), { method: "DELETE" });
    },

    async getTrack(
      videoId: string,
      lang: string,
      query?: { start_ms?: number; end_ms?: number; offset?: number; limit?: number },
    ): Promise<SubtitleTrackDetail> {
      const raw = asObject(await fetcher(ADMIN_VIDEO_PATHS.track(videoId, lang, query)));
      const summary = parseTrackSummary(raw);
      if (!summary) throw new Error("Phản hồi từ máy chủ không hợp lệ.");
      const cues = Array.isArray(raw.cues) ? raw.cues.map(parseCue).filter((x): x is SubtitleCue => x !== null) : [];
      return {
        ...summary,
        video_asset_id: text(raw.video_asset_id) ?? videoId,
        total_filtered_cues: num(raw.total_filtered_cues, cues.length),
        cues,
      };
    },

    async putTrack(videoId: string, lang: string, body: PutSubtitleInput): Promise<SubtitleTrackMutationResult> {
      const raw = asObject(
        await fetcher(ADMIN_VIDEO_PATHS.track(videoId, lang), {
          method: "PUT",
          body: JSON.stringify(body),
        }),
      );
      const id = text(raw.id);
      if (!id) throw new Error("Phản hồi từ máy chủ không hợp lệ.");
      return {
        id,
        video_asset_id: text(raw.video_asset_id) ?? videoId,
        lang: text(raw.lang) ?? lang,
        label: text(raw.label) ?? lang.toUpperCase(),
        is_default: raw.is_default === true,
        draft_cue_count: num(raw.draft_cue_count, 0),
        draft_source_format: text(raw.draft_source_format) ?? "manual",
        draft_metadata: asObject(raw.draft_metadata),
        published_revision_id: text(raw.published_revision_id),
        latest_version: num(raw.latest_version, 0),
        pending_changes: raw.pending_changes === true,
        updated_at: text(raw.updated_at) ?? "",
        validation: parseValidationReport(raw.validation),
      };
    },

    async patchTrack(videoId: string, lang: string, body: PatchSubtitleInput): Promise<SubtitleTrackMutationResult> {
      const raw = asObject(
        await fetcher(ADMIN_VIDEO_PATHS.track(videoId, lang), {
          method: "PATCH",
          body: JSON.stringify(body),
        }),
      );
      const id = text(raw.id);
      if (!id) throw new Error("Phản hồi từ máy chủ không hợp lệ.");
      return {
        id,
        video_asset_id: text(raw.video_asset_id) ?? videoId,
        lang: text(raw.lang) ?? lang,
        label: text(raw.label) ?? lang.toUpperCase(),
        is_default: raw.is_default === true,
        draft_cue_count: num(raw.draft_cue_count, 0),
        draft_source_format: text(raw.draft_source_format) ?? "manual",
        draft_metadata: asObject(raw.draft_metadata),
        published_revision_id: text(raw.published_revision_id),
        latest_version: num(raw.latest_version, 0),
        pending_changes: raw.pending_changes === true,
        updated_at: text(raw.updated_at) ?? "",
        validation: parseValidationReport(raw.validation),
      };
    },

    async deleteTrack(videoId: string, lang: string): Promise<void> {
      await fetcher(ADMIN_VIDEO_PATHS.track(videoId, lang), { method: "DELETE" });
    },

    async validateTrack(videoId: string, lang: string): Promise<ValidationReport> {
      return parseValidationReport(
        await fetcher(ADMIN_VIDEO_PATHS.validate(videoId, lang), { method: "POST" }),
      );
    },

    async publishTrack(videoId: string, lang: string, body: PublishSubtitleInput): Promise<SubtitlePublishResult> {
      const raw = asObject(
        await fetcher(ADMIN_VIDEO_PATHS.publish(videoId, lang), {
          method: "POST",
          body: JSON.stringify(body),
        }),
      );
      return {
        track_id: text(raw.track_id) ?? "",
        video_asset_id: text(raw.video_asset_id) ?? videoId,
        lang: text(raw.lang) ?? lang,
        revision_id: text(raw.revision_id) ?? "",
        version: num(raw.version, 1),
        cue_count: num(raw.cue_count, 0),
        content_sha256: text(raw.content_sha256) ?? "",
        change_note: text(raw.change_note),
        published_at: text(raw.published_at) ?? "",
        updated_at: text(raw.updated_at) ?? "",
      };
    },

    async listRevisions(videoId: string, lang: string): Promise<SubtitleRevisionList> {
      const raw = asObject(await fetcher(ADMIN_VIDEO_PATHS.revisions(videoId, lang)));
      const items = Array.isArray(raw.items)
        ? raw.items
            .filter(isRecord)
            .map((r): SubtitleRevisionSummary | null => {
              const id = text(r.id);
              if (!id) return null;
              return {
                id,
                version: num(r.version, 1),
                cue_count: num(r.cue_count, 0),
                content_sha256: text(r.content_sha256) ?? "",
                source_format: text(r.source_format) ?? "manual",
                change_note: text(r.change_note),
                rolled_back_from_version: optNum(r.rolled_back_from_version),
                metadata: asObject(r.metadata),
                created_at: text(r.created_at) ?? "",
                created_by: text(r.created_by) ?? "",
                via_client_id: text(r.via_client_id),
                is_published: r.is_published === true,
              };
            })
            .filter((x): x is SubtitleRevisionSummary => x !== null)
        : [];
      return {
        track_id: text(raw.track_id) ?? "",
        video_asset_id: text(raw.video_asset_id) ?? videoId,
        lang: text(raw.lang) ?? lang,
        published_revision_id: text(raw.published_revision_id),
        items,
      };
    },

    async getRevision(
      videoId: string,
      lang: string,
      version: number,
      query?: { offset?: number; limit?: number },
    ): Promise<SubtitleRevisionDetail> {
      const raw = asObject(await fetcher(ADMIN_VIDEO_PATHS.revision(videoId, lang, version, query)));
      const cues = Array.isArray(raw.cues) ? raw.cues.map(parseCue).filter((x): x is SubtitleCue => x !== null) : [];
      return {
        id: text(raw.id) ?? "",
        track_id: text(raw.track_id) ?? "",
        video_asset_id: text(raw.video_asset_id) ?? videoId,
        lang: text(raw.lang) ?? lang,
        version: num(raw.version, version),
        cue_count: num(raw.cue_count, cues.length),
        content_sha256: text(raw.content_sha256) ?? "",
        source_format: text(raw.source_format) ?? "manual",
        change_note: text(raw.change_note),
        rolled_back_from_version: optNum(raw.rolled_back_from_version),
        metadata: asObject(raw.metadata),
        created_at: text(raw.created_at) ?? "",
        created_by: text(raw.created_by) ?? "",
        via_client_id: text(raw.via_client_id),
        cues,
      };
    },

    async rollbackTrack(videoId: string, lang: string, body: RollbackSubtitleInput): Promise<SubtitleRollbackResult> {
      const raw = asObject(
        await fetcher(ADMIN_VIDEO_PATHS.rollback(videoId, lang), {
          method: "POST",
          body: JSON.stringify(body),
        }),
      );
      return {
        track_id: text(raw.track_id) ?? "",
        video_asset_id: text(raw.video_asset_id) ?? videoId,
        lang: text(raw.lang) ?? lang,
        revision_id: text(raw.revision_id) ?? "",
        version: num(raw.version, 1),
        rolled_back_from_version: num(raw.rolled_back_from_version, body.target_version),
        sync_draft: raw.sync_draft !== false,
        cue_count: num(raw.cue_count, 0),
        content_sha256: text(raw.content_sha256) ?? "",
        published_at: text(raw.published_at) ?? "",
        updated_at: text(raw.updated_at) ?? "",
      };
    },
  };
}
