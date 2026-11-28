import { createHash } from "node:crypto";
import type { PoolClient } from "pg";
import type { Account } from "../../accounts.ts";
import type { RouteDatabase } from "../../routes/types.ts";
import { auditVia, withAdminTransaction, writeAudit } from "../admin-users/audit.ts";
import {
  AdminInputError,
  bool,
  cursorScope,
  cursorTime,
  decodeCursor,
  encodeCursor,
  integer,
  missing,
  object,
  pageLimit,
  queryFields,
  text,
  uuid,
  validUnicode,
} from "../admin-users/common.ts";
import {
  alignCuesWithReference,
  cuesSha256,
  MAX_CUES,
  normalizeVideoSource,
  parseCuesJson,
  parseRawSubtitles,
  sanitizeCueText,
  splitLongCues,
  validateCues,
  validateLang,
  type SplitOptions,
  type SubtitleCue,
  type SubtitleFormat,
} from "./parser.ts";

export interface SubtitleTrackSummary {
  lang: string;
  label: string;
  is_default: boolean;
  version: number;
  cue_count: number;
  updated_at: string;
}

const SHA256_RE = /^[0-9a-f]{64}$/;
const IMPORT_TTL_MS = 60 * 60 * 1000;
const MAX_CHUNK_BYTES = 160 * 1024;
const MAX_ASSEMBLED_BYTES = 2 * 1024 * 1024;

function iso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function parseJsonObject(value: unknown, field: string, maxBytes = 16384): Record<string, unknown> {
  if (value === undefined || value === null) return {};
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new AdminInputError(422, "invalid_field", `${field} must be a JSON object`, field);
  }
  if (Buffer.byteLength(JSON.stringify(value), "utf8") > maxBytes) {
    throw new AdminInputError(422, "invalid_field", `${field} exceeds ${maxBytes} bytes`, field);
  }
  return value as Record<string, unknown>;
}

function parseSplitOptions(raw: unknown): SplitOptions | null {
  if (raw === undefined || raw === null) return null;
  const o = object(raw, ["max_chars", "max_duration_ms"]);
  const out: SplitOptions = {};
  if (o.max_chars !== undefined && o.max_chars !== null) out.max_chars = integer(o.max_chars, "split_options.max_chars", 20, 500);
  if (o.max_duration_ms !== undefined && o.max_duration_ms !== null) out.max_duration_ms = integer(o.max_duration_ms, "split_options.max_duration_ms", 1000, 60000);
  return out;
}

function checkOptimisticLock(actualUpdatedAt: Date | string, baseUpdatedAt: unknown) {
  if (typeof baseUpdatedAt !== "string" || !baseUpdatedAt.trim()) {
    throw new AdminInputError(422, "base_updated_at_required", "base_updated_at is required", "base_updated_at");
  }
  const expectedMs = Date.parse(baseUpdatedAt);
  const actualMs = actualUpdatedAt instanceof Date ? actualUpdatedAt.getTime() : Date.parse(actualUpdatedAt);
  if (!Number.isFinite(expectedMs) || Math.abs(actualMs - expectedMs) > 1) {
    throw new AdminInputError(409, "write_conflict", "Subtitle track was modified concurrently; reload and retry", "base_updated_at");
  }
}

async function videoUsageList(client: PoolClient, videoId: string) {
  const rows = (await client.query<{
    lesson_id: string;
    lesson_title: string;
    lesson_kind: string;
    course_id: string;
    course_slug: string;
    course_title: string;
    source: string;
  }>(
    `SELECT l.id::text AS lesson_id, l.title AS lesson_title, l.kind AS lesson_kind,
            c.id::text AS course_id, c.slug AS course_slug, COALESCE(c.draft->>'title', c.slug) AS course_title, 'draft' AS source
     FROM lessons l
     JOIN courses c ON c.id = l.course_id
     WHERE (l.content->>'video_asset_id' = $1)
        OR (jsonb_typeof(l.content->'media') = 'array' AND EXISTS (
            SELECT 1 FROM jsonb_array_elements(l.content->'media') m WHERE m->>'video_asset_id' = $1
          ))
     UNION
     SELECT (elem.key)::text AS lesson_id, '' AS lesson_title, COALESCE(elem.value->'content'->>'type', '') AS lesson_kind,
            c.id::text AS course_id, c.slug AS course_slug, COALESCE(c.published->>'title', c.slug) AS course_title, 'published' AS source
     FROM courses c,
          LATERAL jsonb_each(COALESCE(c.published->'_academy'->'lessons', '{}'::jsonb)) elem
     WHERE c.published IS NOT NULL
       AND ((elem.value->'content'->>'video_asset_id' = $1)
        OR (jsonb_typeof(elem.value->'content'->'media') = 'array' AND EXISTS (
            SELECT 1 FROM jsonb_array_elements(elem.value->'content'->'media') m WHERE m->>'video_asset_id' = $1
          )))`,
    [videoId],
  )).rows;
  return rows;
}

export async function listVideos(db: RouteDatabase, params: URLSearchParams) {
  queryFields(params, ["q", "provider", "cursor", "limit"]);
  const limit = pageLimit(params, 50);
  const q = params.get("q")?.trim() ?? "";
  const provider = params.get("provider")?.trim() ?? "";
  if (provider && provider !== "youtube" && provider !== "html5") {
    throw new AdminInputError(400, "invalid_query", "provider must be youtube or html5", "provider");
  }
  const scope = cursorScope({ route: "admin_videos", q, provider });
  const cursor = decodeCursor(params.get("cursor"), scope);

  const values: unknown[] = [];
  const where: string[] = [];
  if (q) {
    values.push(`%${q}%`);
    where.push(`(v.title ILIKE $${values.length} OR v.external_id ILIKE $${values.length} OR v.source_url ILIKE $${values.length})`);
  }
  if (provider) {
    values.push(provider);
    where.push(`v.provider = $${values.length}`);
  }
  if (cursor) {
    values.push(cursor.at, cursor.id);
    where.push(`(v.updated_at, v.id) < ($${values.length - 1}::timestamptz, $${values.length}::uuid)`);
  }
  values.push(limit + 1);
  const sql = `
    SELECT v.id::text, v.provider, v.external_id, v.source_url, v.title,
           v.duration_seconds, v.default_lang, v.metadata, v.created_at, v.updated_at,
           ${cursorTime("v.updated_at")} AS cursor_at,
           (SELECT count(*)::int FROM subtitle_tracks st WHERE st.video_asset_id = v.id) AS track_count,
           (SELECT count(*)::int FROM subtitle_tracks st WHERE st.video_asset_id = v.id AND st.published_revision_id IS NOT NULL) AS published_track_count
    FROM video_assets v
    ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
    ORDER BY v.updated_at DESC, v.id DESC
    LIMIT $${values.length}
  `;
  const rows = (await db.query<{
    id: string; provider: string; external_id: string; source_url: string; title: string;
    duration_seconds: number | null; default_lang: string | null; metadata: Record<string, unknown>;
    created_at: Date; updated_at: Date; cursor_at: string; track_count: number; published_track_count: number;
  }>(sql, values)).rows;
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  return {
    items: page.map((r) => ({
      id: r.id,
      provider: r.provider,
      external_id: r.external_id,
      source_url: r.source_url,
      title: r.title,
      duration_seconds: r.duration_seconds,
      default_lang: r.default_lang,
      metadata: r.metadata,
      track_count: r.track_count,
      published_track_count: r.published_track_count,
      created_at: iso(r.created_at),
      updated_at: iso(r.updated_at),
    })),
    next_cursor: hasMore && page.length ? encodeCursor(scope, page[page.length - 1]!) : null,
  };
}

export async function upsertVideo(db: RouteDatabase, actorId: string, raw: unknown) {
  const row = object(raw, ["source_url", "provider", "title", "duration_seconds", "default_lang", "metadata"], ["source_url", "title"]);
  const normalized = normalizeVideoSource(row.source_url, row.provider);
  const title = text(row.title, "title", 200, false, true)!;
  const durationSeconds = row.duration_seconds === undefined || row.duration_seconds === null
    ? null
    : integer(row.duration_seconds, "duration_seconds", 1, 86400);
  const defaultLang = row.default_lang === undefined || row.default_lang === null || row.default_lang === ""
    ? null
    : validateLang(row.default_lang, "default_lang");
  const metadata = parseJsonObject(row.metadata, "metadata");

  return withAdminTransaction(db, actorId, async (client) => {
    const existing = (await client.query<{
      id: string; provider: string; external_id: string; source_url: string; title: string;
      duration_seconds: number | null; default_lang: string | null; metadata: Record<string, unknown>;
      created_at: Date; updated_at: Date;
    }>(
      `SELECT id::text, provider, external_id, source_url, title, duration_seconds, default_lang, metadata, created_at, updated_at
       FROM video_assets WHERE provider = $1 AND external_id = $2 FOR UPDATE`,
      [normalized.provider, normalized.external_id],
    )).rows[0];

    if (existing) {
      return {
        created: false,
        video: {
          ...existing,
          created_at: iso(existing.created_at),
          updated_at: iso(existing.updated_at),
        },
      };
    }

    const inserted = (await client.query<{
      id: string; provider: string; external_id: string; source_url: string; title: string;
      duration_seconds: number | null; default_lang: string | null; metadata: Record<string, unknown>;
      created_at: Date; updated_at: Date;
    }>(
      `INSERT INTO video_assets (provider, external_id, source_url, title, duration_seconds, default_lang, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
       RETURNING id::text, provider, external_id, source_url, title, duration_seconds, default_lang, metadata, created_at, updated_at`,
      [normalized.provider, normalized.external_id, normalized.source_url, title, durationSeconds, defaultLang, JSON.stringify(metadata)],
    )).rows[0]!;

    await writeAudit(client, {
      actorId,
      action: "create",
      table: "video_assets",
      recordId: inserted.id,
      before: null,
      after: { provider: inserted.provider, external_id: inserted.external_id, title: inserted.title },
    });

    return {
      created: true,
      video: {
        ...inserted,
        created_at: iso(inserted.created_at),
        updated_at: iso(inserted.updated_at),
      },
    };
  });
}

export async function getVideoDetail(db: RouteDatabase, videoId: string) {
  const client = await db.connect();
  try {
    const video = (await client.query<{
      id: string; provider: string; external_id: string; source_url: string; title: string;
      duration_seconds: number | null; default_lang: string | null; metadata: Record<string, unknown>;
      created_at: Date; updated_at: Date;
    }>(
      `SELECT id::text, provider, external_id, source_url, title, duration_seconds, default_lang, metadata, created_at, updated_at
       FROM video_assets WHERE id = $1`,
      [videoId],
    )).rows[0];
    if (!video) missing();

    const tracks = (await client.query<{
      id: string; lang: string; label: string; is_default: boolean;
      draft_cue_count: number; draft_source_format: string; draft_metadata: Record<string, unknown>;
      published_revision_id: string | null; latest_version: number; pending_changes: boolean;
      updated_at: Date; published_version: number | null; published_cue_count: number | null;
      published_at: Date | null;
    }>(
      `SELECT st.id::text, st.lang, st.label, st.is_default, st.draft_cue_count,
              st.draft_source_format, st.draft_metadata, st.published_revision_id::text,
              st.latest_version, st.pending_changes, st.updated_at,
              sr.version AS published_version, sr.cue_count AS published_cue_count, sr.created_at AS published_at
       FROM subtitle_tracks st
       LEFT JOIN subtitle_revisions sr ON sr.id = st.published_revision_id
       WHERE st.video_asset_id = $1
       ORDER BY st.is_default DESC, st.lang ASC`,
      [videoId],
    )).rows;

    const usages = await videoUsageList(client, videoId);

    return {
      ...video,
      created_at: iso(video.created_at),
      updated_at: iso(video.updated_at),
      tracks: tracks.map((t) => ({
        id: t.id,
        lang: t.lang,
        label: t.label,
        is_default: t.is_default,
        draft_cue_count: t.draft_cue_count,
        draft_source_format: t.draft_source_format,
        draft_metadata: t.draft_metadata,
        published_revision_id: t.published_revision_id,
        published_version: t.published_version,
        published_cue_count: t.published_cue_count,
        published_at: t.published_at ? iso(t.published_at) : null,
        latest_version: t.latest_version,
        pending_changes: t.pending_changes,
        updated_at: iso(t.updated_at),
      })),
      usages,
    };
  } finally {
    client.release();
  }
}

export async function updateVideo(db: RouteDatabase, actorId: string, videoId: string, raw: unknown) {
  const patch = object(raw, ["title", "duration_seconds", "default_lang", "metadata", "source_url"]);
  return withAdminTransaction(db, actorId, async (client) => {
    const current = (await client.query<{
      id: string; provider: string; external_id: string; source_url: string; title: string;
      duration_seconds: number | null; default_lang: string | null; metadata: Record<string, unknown>;
    }>(
      "SELECT id::text, provider, external_id, source_url, title, duration_seconds, default_lang, metadata FROM video_assets WHERE id = $1 FOR UPDATE",
      [videoId],
    )).rows[0];
    if (!current) missing();

    const nextTitle = Object.hasOwn(patch, "title") ? text(patch.title, "title", 200, false, true)! : current.title;
    const nextDuration = Object.hasOwn(patch, "duration_seconds")
      ? (patch.duration_seconds === null ? null : integer(patch.duration_seconds, "duration_seconds", 1, 86400))
      : current.duration_seconds;
    const nextDefaultLang = Object.hasOwn(patch, "default_lang")
      ? (patch.default_lang === null || patch.default_lang === "" ? null : validateLang(patch.default_lang, "default_lang"))
      : current.default_lang;
    const nextMeta = Object.hasOwn(patch, "metadata") ? parseJsonObject(patch.metadata, "metadata") : current.metadata;
    let nextSource = current.source_url;
    let nextProvider = current.provider;
    let nextExternal = current.external_id;
    if (Object.hasOwn(patch, "source_url")) {
      const norm = normalizeVideoSource(patch.source_url);
      nextSource = norm.source_url;
      nextProvider = norm.provider;
      nextExternal = norm.external_id;
    }

    const updated = (await client.query<{
      id: string; provider: string; external_id: string; source_url: string; title: string;
      duration_seconds: number | null; default_lang: string | null; metadata: Record<string, unknown>;
      created_at: Date; updated_at: Date;
    }>(
      `UPDATE video_assets
       SET provider = $2, external_id = $3, source_url = $4, title = $5,
           duration_seconds = $6, default_lang = $7, metadata = $8::jsonb, updated_at = now()
       WHERE id = $1
       RETURNING id::text, provider, external_id, source_url, title, duration_seconds, default_lang, metadata, created_at, updated_at`,
      [videoId, nextProvider, nextExternal, nextSource, nextTitle, nextDuration, nextDefaultLang, JSON.stringify(nextMeta)],
    )).rows[0]!;

    await writeAudit(client, {
      actorId,
      action: "update",
      table: "video_assets",
      recordId: videoId,
      before: { title: current.title, duration_seconds: current.duration_seconds, default_lang: current.default_lang },
      after: { title: updated.title, duration_seconds: updated.duration_seconds, default_lang: updated.default_lang },
    });

    return {
      ...updated,
      created_at: iso(updated.created_at),
      updated_at: iso(updated.updated_at),
    };
  });
}

export async function deleteVideo(db: RouteDatabase, actorId: string, videoId: string) {
  return withAdminTransaction(db, actorId, async (client) => {
    const current = (await client.query<{ id: string; title: string }>(
      "SELECT id::text, title FROM video_assets WHERE id = $1 FOR UPDATE",
      [videoId],
    )).rows[0];
    if (!current) missing();

    const usages = await videoUsageList(client, videoId);
    if (usages.length > 0) {
      throw new AdminInputError(409, "record_in_use", `Video asset is still referenced by ${usages.length} lesson(s)`);
    }

    // Clear circular FK before deleting tracks/video
    await client.query("UPDATE subtitle_tracks SET published_revision_id = NULL WHERE video_asset_id = $1", [videoId]);
    await client.query("DELETE FROM video_assets WHERE id = $1", [videoId]);

    await writeAudit(client, {
      actorId,
      action: "delete",
      table: "video_assets",
      recordId: videoId,
      before: { title: current.title },
      after: null,
    });
  });
}

function sliceCues(
  cues: SubtitleCue[],
  options: { start_ms?: number | null; end_ms?: number | null; offset?: number; limit?: number },
) {
  let filtered = cues;
  if (options.start_ms !== undefined && options.start_ms !== null) {
    filtered = filtered.filter((c) => c.end_ms > options.start_ms!);
  }
  if (options.end_ms !== undefined && options.end_ms !== null) {
    filtered = filtered.filter((c) => c.start_ms < options.end_ms!);
  }
  const total = filtered.length;
  const offset = options.offset ?? 0;
  const limit = options.limit ?? filtered.length;
  return {
    total,
    cues: filtered.slice(offset, offset + limit),
  };
}

export async function getSubtitleTrack(
  db: RouteDatabase,
  videoId: string,
  rawLang: string,
  options: { start_ms?: number | null; end_ms?: number | null; offset?: number; limit?: number } = {},
) {
  const lang = validateLang(rawLang);
  const row = (await db.query<{
    id: string; video_asset_id: string; lang: string; label: string; is_default: boolean;
    draft_cues: SubtitleCue[]; draft_cue_count: number; draft_source_format: string;
    draft_metadata: Record<string, unknown>; published_revision_id: string | null;
    latest_version: number; pending_changes: boolean; updated_at: Date;
    published_version: number | null; published_cue_count: number | null; published_at: Date | null;
  }>(
    `SELECT st.id::text, st.video_asset_id::text, st.lang, st.label, st.is_default,
            st.draft_cues, st.draft_cue_count, st.draft_source_format, st.draft_metadata,
            st.published_revision_id::text, st.latest_version, st.pending_changes, st.updated_at,
            sr.version AS published_version, sr.cue_count AS published_cue_count, sr.created_at AS published_at
     FROM subtitle_tracks st
     LEFT JOIN subtitle_revisions sr ON sr.id = st.published_revision_id
     WHERE st.video_asset_id = $1 AND st.lang = $2`,
    [videoId, lang],
  )).rows[0];
  if (!row) missing();

  const sliced = sliceCues(row.draft_cues ?? [], options);
  return {
    id: row.id,
    video_asset_id: row.video_asset_id,
    lang: row.lang,
    label: row.label,
    is_default: row.is_default,
    draft_cue_count: row.draft_cue_count,
    draft_source_format: row.draft_source_format,
    draft_metadata: row.draft_metadata,
    published_revision_id: row.published_revision_id,
    published_version: row.published_version,
    published_cue_count: row.published_cue_count,
    published_at: row.published_at ? iso(row.published_at) : null,
    latest_version: row.latest_version,
    pending_changes: row.pending_changes,
    updated_at: iso(row.updated_at),
    total_filtered_cues: sliced.total,
    cues: sliced.cues,
  };
}

export async function putSubtitleTrack(
  db: RouteDatabase,
  actorId: string,
  videoId: string,
  rawLang: string,
  raw: unknown,
) {
  const lang = validateLang(rawLang);
  const body = object(raw, [
    "label", "is_default", "cues", "raw_content", "format",
    "split_options", "align_with_lang", "draft_metadata", "base_updated_at",
  ]);
  const splitOptions = parseSplitOptions(body.split_options);
  const alignWithLang = body.align_with_lang === undefined || body.align_with_lang === null || body.align_with_lang === ""
    ? null
    : validateLang(body.align_with_lang, "align_with_lang");
  const draftMeta = body.draft_metadata !== undefined ? parseJsonObject(body.draft_metadata, "draft_metadata") : undefined;

  let cues: SubtitleCue[];
  let sourceFormat: SubtitleFormat = "manual";
  if (body.cues !== undefined) {
    cues = parseCuesJson(body.cues as unknown[]);
    sourceFormat = body.format === "cues_json" ? "cues_json" : "manual";
  } else if (typeof body.raw_content === "string") {
    const fmt = body.format;
    if (fmt !== "srt" && fmt !== "vtt" && fmt !== "transcript" && fmt !== "cues_json") {
      throw new AdminInputError(422, "invalid_field", "format must be srt, vtt, transcript, or cues_json", "format");
    }
    sourceFormat = fmt;
    cues = parseRawSubtitles(body.raw_content, fmt);
  } else {
    throw new AdminInputError(422, "invalid_field", "Provide either cues[] or raw_content + format", "cues");
  }

  return withAdminTransaction(db, actorId, async (client) => {
    const video = (await client.query<{ id: string; duration_seconds: number | null }>(
      "SELECT id::text, duration_seconds FROM video_assets WHERE id = $1 FOR UPDATE",
      [videoId],
    )).rows[0];
    if (!video) missing();

    if (alignWithLang) {
      const refTrack = (await client.query<{ draft_cues: SubtitleCue[] }>(
        "SELECT draft_cues FROM subtitle_tracks WHERE video_asset_id = $1 AND lang = $2",
        [videoId, alignWithLang],
      )).rows[0];
      if (!refTrack) {
        throw new AdminInputError(422, "reference_track_not_found", `Reference track '${alignWithLang}' not found`, "align_with_lang");
      }
      cues = alignCuesWithReference(cues, refTrack.draft_cues ?? []);
    }

    if (splitOptions) {
      cues = splitLongCues(cues, splitOptions);
    }

    const report = validateCues(cues, video.duration_seconds);
    if (!report.valid) {
      throw new AdminInputError(422, "invalid_cues", report.errors[0]?.message ?? "Invalid cues", "cues");
    }

    const existing = (await client.query<{
      id: string; label: string; is_default: boolean; draft_cue_count: number;
      draft_metadata: Record<string, unknown>; updated_at: Date;
    }>(
      "SELECT id::text, label, is_default, draft_cue_count, draft_metadata, updated_at FROM subtitle_tracks WHERE video_asset_id = $1 AND lang = $2 FOR UPDATE",
      [videoId, lang],
    )).rows[0];

    if (existing) {
      checkOptimisticLock(existing.updated_at, body.base_updated_at);
      const nextLabel = body.label !== undefined ? text(body.label, "label", 80, false, true)! : existing.label;
      const nextDefault = body.is_default !== undefined ? bool(body.is_default, "is_default") : existing.is_default;
      const nextMeta = draftMeta !== undefined ? draftMeta : existing.draft_metadata;
      if (nextDefault && !existing.is_default) {
        await client.query("UPDATE subtitle_tracks SET is_default = false WHERE video_asset_id = $1 AND is_default = true", [videoId]);
      }

      const updated = (await client.query<{
        id: string; updated_at: Date; latest_version: number; published_revision_id: string | null;
      }>(
        `UPDATE subtitle_tracks
         SET label = $2, is_default = $3, draft_cues = $4::jsonb, draft_cue_count = $5,
             draft_source_format = $6, draft_metadata = $7::jsonb, pending_changes = true,
             updated_at = clock_timestamp(), updated_by = $8
         WHERE id = $1
         RETURNING id::text, updated_at, latest_version, published_revision_id::text`,
        [existing.id, nextLabel, nextDefault, JSON.stringify(cues), cues.length, sourceFormat, JSON.stringify(nextMeta), actorId],
      )).rows[0]!;

      await writeAudit(client, {
        actorId,
        action: "subtitle_draft_put",
        table: "subtitle_tracks",
        recordId: existing.id,
        before: { video_asset_id: videoId, lang, cue_count: existing.draft_cue_count },
        after: { video_asset_id: videoId, lang, cue_count: cues.length, source_format: sourceFormat },
      });

      return {
        created: false,
        track: {
          id: updated.id,
          video_asset_id: videoId,
          lang,
          label: nextLabel,
          is_default: nextDefault,
          draft_cue_count: cues.length,
          draft_source_format: sourceFormat,
          draft_metadata: nextMeta,
          published_revision_id: updated.published_revision_id,
          latest_version: updated.latest_version,
          pending_changes: true,
          updated_at: iso(updated.updated_at),
          validation: report,
        },
      };
    }

    const label = text(body.label ?? lang.toUpperCase(), "label", 80, false, true)!;
    const isDefault = body.is_default !== undefined ? bool(body.is_default, "is_default") : false;
    const nextMeta = draftMeta ?? {};
    if (isDefault) {
      await client.query("UPDATE subtitle_tracks SET is_default = false WHERE video_asset_id = $1 AND is_default = true", [videoId]);
    }

    const inserted = (await client.query<{ id: string; updated_at: Date }>(
      `INSERT INTO subtitle_tracks (
         video_asset_id, lang, label, is_default, draft_cues, draft_cue_count,
         draft_source_format, draft_metadata, pending_changes, updated_by
       )
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8::jsonb, true, $9)
       RETURNING id::text, updated_at`,
      [videoId, lang, label, isDefault, JSON.stringify(cues), cues.length, sourceFormat, JSON.stringify(nextMeta), actorId],
    )).rows[0]!;

    await writeAudit(client, {
      actorId,
      action: "subtitle_track_create",
      table: "subtitle_tracks",
      recordId: inserted.id,
      before: null,
      after: { video_asset_id: videoId, lang, cue_count: cues.length, source_format: sourceFormat },
    });

    return {
      created: true,
      track: {
        id: inserted.id,
        video_asset_id: videoId,
        lang,
        label,
        is_default: isDefault,
        draft_cue_count: cues.length,
        draft_source_format: sourceFormat,
        draft_metadata: nextMeta,
        published_revision_id: null,
        latest_version: 0,
        pending_changes: true,
        updated_at: iso(inserted.updated_at),
        validation: report,
      },
    };
  });
}

export async function patchSubtitleTrack(
  db: RouteDatabase,
  actorId: string,
  videoId: string,
  rawLang: string,
  raw: unknown,
) {
  const lang = validateLang(rawLang);
  const body = object(raw, ["base_updated_at", "label", "is_default", "draft_metadata", "shift_ms", "cue_patches", "append_cues"], ["base_updated_at"]);

  return withAdminTransaction(db, actorId, async (client) => {
    const video = (await client.query<{ duration_seconds: number | null }>(
      "SELECT duration_seconds FROM video_assets WHERE id = $1",
      [videoId],
    )).rows[0];
    if (!video) missing();

    const existing = (await client.query<{
      id: string; label: string; is_default: boolean; draft_cues: SubtitleCue[];
      draft_cue_count: number; draft_source_format: string; draft_metadata: Record<string, unknown>;
      published_revision_id: string | null; latest_version: number; updated_at: Date;
    }>(
      `SELECT id::text, label, is_default, draft_cues, draft_cue_count, draft_source_format,
              draft_metadata, published_revision_id::text, latest_version, updated_at
       FROM subtitle_tracks WHERE video_asset_id = $1 AND lang = $2 FOR UPDATE`,
      [videoId, lang],
    )).rows[0];
    if (!existing) missing();

    checkOptimisticLock(existing.updated_at, body.base_updated_at);

    let cues: SubtitleCue[] = structuredClone(existing.draft_cues ?? []);
    const nextLabel = body.label !== undefined ? text(body.label, "label", 80, false, true)! : existing.label;
    const nextDefault = body.is_default !== undefined ? bool(body.is_default, "is_default") : existing.is_default;
    const nextMeta = body.draft_metadata !== undefined ? parseJsonObject(body.draft_metadata, "draft_metadata") : existing.draft_metadata;

    if (body.shift_ms !== undefined && body.shift_ms !== null) {
      const shift = integer(body.shift_ms, "shift_ms", -36000000, 36000000);
      cues = cues.map((c) => {
        const start_ms = c.start_ms + shift;
        const end_ms = c.end_ms + shift;
        if (start_ms < 0) {
          throw new AdminInputError(422, "invalid_shift", "shift_ms would produce negative start_ms", "shift_ms");
        }
        return { ...c, start_ms, end_ms };
      });
    }

    if (body.cue_patches !== undefined) {
      if (!Array.isArray(body.cue_patches) || body.cue_patches.length > 500) {
        throw new AdminInputError(422, "invalid_field", "cue_patches must be an array of at most 500 items", "cue_patches");
      }
      const deletedIndices = new Set<number>();
      for (const p of body.cue_patches) {
        const patch = object(p, ["index", "start_ms", "end_ms", "text", "meta", "delete"], ["index"]);
        const idx = integer(patch.index, "cue_patches.index", 0, Math.max(0, cues.length - 1));
        if (idx >= cues.length) {
          throw new AdminInputError(422, "invalid_field", `Cue index ${idx} out of range`, "cue_patches");
        }
        if (patch.delete === true) {
          deletedIndices.add(idx);
          continue;
        }
        const target = cues[idx]!;
        if (patch.start_ms !== undefined) target.start_ms = integer(patch.start_ms, "start_ms", 0, 864000000);
        if (patch.end_ms !== undefined) target.end_ms = integer(patch.end_ms, "end_ms", 1, 864000000);
        if (patch.text !== undefined) {
          if (typeof patch.text !== "string" || !validUnicode(patch.text)) {
            throw new AdminInputError(422, "invalid_field", "Invalid cue text", "cue_patches");
          }
          target.text = sanitizeCueText(patch.text);
        }
        if (patch.meta !== undefined) {
          if (patch.meta === null) delete target.meta;
          else target.meta = parseJsonObject(patch.meta, "meta", 512);
        }
      }
      if (deletedIndices.size > 0) {
        cues = cues.filter((_, i) => !deletedIndices.has(i));
      }
    }

    if (body.append_cues !== undefined) {
      const extra = parseCuesJson(body.append_cues as unknown[]);
      cues = [...cues, ...extra];
    }

    const report = validateCues(cues, video.duration_seconds);
    if (!report.valid) {
      throw new AdminInputError(422, "invalid_cues", report.errors[0]?.message ?? "Invalid cues", "cue_patches");
    }

    if (nextDefault && !existing.is_default) {
      await client.query("UPDATE subtitle_tracks SET is_default = false WHERE video_asset_id = $1 AND is_default = true", [videoId]);
    }

    const updated = (await client.query<{ updated_at: Date }>(
      `UPDATE subtitle_tracks
       SET label = $2, is_default = $3, draft_cues = $4::jsonb, draft_cue_count = $5,
           draft_metadata = $6::jsonb, pending_changes = true, updated_at = clock_timestamp(), updated_by = $7
       WHERE id = $1
       RETURNING updated_at`,
      [existing.id, nextLabel, nextDefault, JSON.stringify(cues), cues.length, JSON.stringify(nextMeta), actorId],
    )).rows[0]!;

    await writeAudit(client, {
      actorId,
      action: "subtitle_draft_patch",
      table: "subtitle_tracks",
      recordId: existing.id,
      before: { video_asset_id: videoId, lang, cue_count: existing.draft_cue_count },
      after: { video_asset_id: videoId, lang, cue_count: cues.length },
    });

    return {
      id: existing.id,
      video_asset_id: videoId,
      lang,
      label: nextLabel,
      is_default: nextDefault,
      draft_cue_count: cues.length,
      draft_source_format: existing.draft_source_format,
      draft_metadata: nextMeta,
      published_revision_id: existing.published_revision_id,
      latest_version: existing.latest_version,
      pending_changes: true,
      updated_at: iso(updated.updated_at),
      validation: report,
    };
  });
}

export async function validateSubtitleTrack(db: RouteDatabase, videoId: string, rawLang: string) {
  const lang = validateLang(rawLang);
  const row = (await db.query<{ draft_cues: SubtitleCue[]; duration_seconds: number | null }>(
    `SELECT st.draft_cues, v.duration_seconds
     FROM subtitle_tracks st
     JOIN video_assets v ON v.id = st.video_asset_id
     WHERE st.video_asset_id = $1 AND st.lang = $2`,
    [videoId, lang],
  )).rows[0];
  if (!row) missing();
  return validateCues(row.draft_cues ?? [], row.duration_seconds);
}

export async function publishSubtitleTrack(
  db: RouteDatabase,
  actorId: string,
  videoId: string,
  rawLang: string,
  raw: unknown,
) {
  const lang = validateLang(rawLang);
  const body = object(raw, ["base_updated_at", "change_note"], ["base_updated_at"]);
  const changeNote = body.change_note === undefined || body.change_note === null
    ? null
    : text(body.change_note, "change_note", 500, false, false);

  return withAdminTransaction(db, actorId, async (client) => {
    const video = (await client.query<{ duration_seconds: number | null }>(
      "SELECT duration_seconds FROM video_assets WHERE id = $1",
      [videoId],
    )).rows[0];
    if (!video) missing();

    const track = (await client.query<{
      id: string; draft_cues: SubtitleCue[]; draft_cue_count: number; draft_source_format: string;
      draft_metadata: Record<string, unknown>; latest_version: number; updated_at: Date;
    }>(
      `SELECT id::text, draft_cues, draft_cue_count, draft_source_format, draft_metadata, latest_version, updated_at
       FROM subtitle_tracks WHERE video_asset_id = $1 AND lang = $2 FOR UPDATE`,
      [videoId, lang],
    )).rows[0];
    if (!track) missing();

    checkOptimisticLock(track.updated_at, body.base_updated_at);

    const cues = track.draft_cues ?? [];
    const report = validateCues(cues, video.duration_seconds);
    if (!report.valid) {
      throw new AdminInputError(422, "invalid_cues", report.errors[0]?.message ?? "Draft cues failed validation");
    }

    const nextVersion = track.latest_version + 1;
    const sha = cuesSha256(cues);
    const viaClientId = auditVia.getStore()?.clientId ?? null;

    const rev = (await client.query<{ id: string; created_at: Date }>(
      `INSERT INTO subtitle_revisions (
         track_id, version, cues, cue_count, content_sha256, source_format,
         change_note, metadata, created_by, via_client_id
       )
       VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7, $8::jsonb, $9, $10::uuid)
       RETURNING id::text, created_at`,
      [
        track.id,
        nextVersion,
        JSON.stringify(cues),
        cues.length,
        sha,
        track.draft_source_format,
        changeNote,
        JSON.stringify(track.draft_metadata ?? {}),
        actorId,
        viaClientId,
      ],
    )).rows[0]!;

    const updated = (await client.query<{ updated_at: Date }>(
      `UPDATE subtitle_tracks
       SET published_revision_id = $2, latest_version = $3, pending_changes = false,
           updated_at = clock_timestamp(), updated_by = $4
       WHERE id = $1
       RETURNING updated_at`,
      [track.id, rev.id, nextVersion, actorId],
    )).rows[0]!;

    await writeAudit(client, {
      actorId,
      action: "subtitle_publish",
      table: "subtitle_tracks",
      recordId: track.id,
      before: { video_asset_id: videoId, lang, version: track.latest_version },
      after: {
        video_asset_id: videoId,
        lang,
        version: nextVersion,
        cue_count: cues.length,
        content_sha256: sha,
        change_note: changeNote,
      },
    });

    return {
      track_id: track.id,
      video_asset_id: videoId,
      lang,
      revision_id: rev.id,
      version: nextVersion,
      cue_count: cues.length,
      content_sha256: sha,
      change_note: changeNote,
      published_at: iso(rev.created_at),
      updated_at: iso(updated.updated_at),
    };
  });
}

export async function listSubtitleRevisions(db: RouteDatabase, videoId: string, rawLang: string) {
  const lang = validateLang(rawLang);
  const track = (await db.query<{ id: string; published_revision_id: string | null }>(
    "SELECT id::text, published_revision_id::text FROM subtitle_tracks WHERE video_asset_id = $1 AND lang = $2",
    [videoId, lang],
  )).rows[0];
  if (!track) missing();

  const rows = (await db.query<{
    id: string; version: number; cue_count: number; content_sha256: string;
    source_format: string; change_note: string | null; rolled_back_from_version: number | null;
    metadata: Record<string, unknown>; created_at: Date; created_by: string; via_client_id: string | null;
  }>(
    `SELECT id::text, version, cue_count, content_sha256, source_format, change_note,
            rolled_back_from_version, metadata, created_at, created_by::text, via_client_id::text
     FROM subtitle_revisions
     WHERE track_id = $1
     ORDER BY version DESC`,
    [track.id],
  )).rows;

  return {
    track_id: track.id,
    video_asset_id: videoId,
    lang,
    published_revision_id: track.published_revision_id,
    items: rows.map((r) => ({
      ...r,
      is_published: r.id === track.published_revision_id,
      created_at: iso(r.created_at),
    })),
  };
}

export async function getSubtitleRevision(
  db: RouteDatabase,
  videoId: string,
  rawLang: string,
  version: number,
  options: { offset?: number; limit?: number } = {},
) {
  const lang = validateLang(rawLang);
  const row = (await db.query<{
    id: string; track_id: string; version: number; cues: SubtitleCue[]; cue_count: number;
    content_sha256: string; source_format: string; change_note: string | null;
    rolled_back_from_version: number | null; metadata: Record<string, unknown>;
    created_at: Date; created_by: string; via_client_id: string | null;
  }>(
    `SELECT sr.id::text, sr.track_id::text, sr.version, sr.cues, sr.cue_count,
            sr.content_sha256, sr.source_format, sr.change_note, sr.rolled_back_from_version,
            sr.metadata, sr.created_at, sr.created_by::text, sr.via_client_id::text
     FROM subtitle_revisions sr
     JOIN subtitle_tracks st ON st.id = sr.track_id
     WHERE st.video_asset_id = $1 AND st.lang = $2 AND sr.version = $3`,
    [videoId, lang, version],
  )).rows[0];
  if (!row) missing();

  const sliced = sliceCues(row.cues ?? [], options);
  return {
    id: row.id,
    track_id: row.track_id,
    video_asset_id: videoId,
    lang,
    version: row.version,
    cue_count: row.cue_count,
    content_sha256: row.content_sha256,
    source_format: row.source_format,
    change_note: row.change_note,
    rolled_back_from_version: row.rolled_back_from_version,
    metadata: row.metadata,
    created_at: iso(row.created_at),
    created_by: row.created_by,
    via_client_id: row.via_client_id,
    cues: sliced.cues,
  };
}

export async function rollbackSubtitleTrack(
  db: RouteDatabase,
  actorId: string,
  videoId: string,
  rawLang: string,
  raw: unknown,
) {
  const lang = validateLang(rawLang);
  const body = object(raw, ["target_version", "sync_draft", "change_note"], ["target_version"]);
  const targetVersion = integer(body.target_version, "target_version", 1);
  const syncDraft = body.sync_draft === undefined ? true : bool(body.sync_draft, "sync_draft");
  const changeNote = body.change_note === undefined || body.change_note === null
    ? `Rollback to v${targetVersion}`
    : text(body.change_note, "change_note", 500, false, false);

  return withAdminTransaction(db, actorId, async (client) => {
    const track = (await client.query<{ id: string; latest_version: number }>(
      "SELECT id::text, latest_version FROM subtitle_tracks WHERE video_asset_id = $1 AND lang = $2 FOR UPDATE",
      [videoId, lang],
    )).rows[0];
    if (!track) missing();

    const target = (await client.query<{
      cues: SubtitleCue[]; cue_count: number; content_sha256: string; metadata: Record<string, unknown>;
    }>(
      "SELECT cues, cue_count, content_sha256, metadata FROM subtitle_revisions WHERE track_id = $1 AND version = $2",
      [track.id, targetVersion],
    )).rows[0];
    if (!target) missing();

    const nextVersion = track.latest_version + 1;
    const viaClientId = auditVia.getStore()?.clientId ?? null;
    const rev = (await client.query<{ id: string; created_at: Date }>(
      `INSERT INTO subtitle_revisions (
         track_id, version, cues, cue_count, content_sha256, source_format,
         change_note, rolled_back_from_version, metadata, created_by, via_client_id
       )
       VALUES ($1, $2, $3::jsonb, $4, $5, 'rollback', $6, $7, $8::jsonb, $9, $10::uuid)
       RETURNING id::text, created_at`,
      [
        track.id,
        nextVersion,
        JSON.stringify(target.cues),
        target.cue_count,
        target.content_sha256,
        changeNote,
        targetVersion,
        JSON.stringify(target.metadata ?? {}),
        actorId,
        viaClientId,
      ],
    )).rows[0]!;

    const updated = syncDraft
      ? (await client.query<{ updated_at: Date }>(
          `UPDATE subtitle_tracks
           SET published_revision_id = $2, latest_version = $3, draft_cues = $4::jsonb,
               draft_cue_count = $5, pending_changes = false, updated_at = clock_timestamp(), updated_by = $6
           WHERE id = $1
           RETURNING updated_at`,
          [track.id, rev.id, nextVersion, JSON.stringify(target.cues), target.cue_count, actorId],
        )).rows[0]!
      : (await client.query<{ updated_at: Date }>(
          `UPDATE subtitle_tracks
           SET published_revision_id = $2, latest_version = $3, pending_changes = true,
               updated_at = clock_timestamp(), updated_by = $4
           WHERE id = $1
           RETURNING updated_at`,
          [track.id, rev.id, nextVersion, actorId],
        )).rows[0]!;

    await writeAudit(client, {
      actorId,
      action: "subtitle_rollback",
      table: "subtitle_tracks",
      recordId: track.id,
      before: { video_asset_id: videoId, lang, version: track.latest_version },
      after: {
        video_asset_id: videoId,
        lang,
        version: nextVersion,
        target_version: targetVersion,
        sync_draft: syncDraft,
        cue_count: target.cue_count,
        content_sha256: target.content_sha256,
        change_note: changeNote,
      },
    });

    return {
      track_id: track.id,
      video_asset_id: videoId,
      lang,
      revision_id: rev.id,
      version: nextVersion,
      rolled_back_from_version: targetVersion,
      sync_draft: syncDraft,
      cue_count: target.cue_count,
      content_sha256: target.content_sha256,
      published_at: iso(rev.created_at),
      updated_at: iso(updated.updated_at),
    };
  });
}

export async function deleteSubtitleTrack(db: RouteDatabase, actorId: string, videoId: string, rawLang: string) {
  const lang = validateLang(rawLang);
  return withAdminTransaction(db, actorId, async (client) => {
    const track = (await client.query<{ id: string; latest_version: number; draft_cue_count: number }>(
      "SELECT id::text, latest_version, draft_cue_count FROM subtitle_tracks WHERE video_asset_id = $1 AND lang = $2 FOR UPDATE",
      [videoId, lang],
    )).rows[0];
    if (!track) missing();

    await client.query("UPDATE subtitle_tracks SET published_revision_id = NULL WHERE id = $1", [track.id]);
    await client.query("DELETE FROM subtitle_tracks WHERE id = $1", [track.id]);

    await writeAudit(client, {
      actorId,
      action: "subtitle_track_delete",
      table: "subtitle_tracks",
      recordId: track.id,
      before: { video_asset_id: videoId, lang, version: track.latest_version, cue_count: track.draft_cue_count },
      after: null,
    });
  });
}

// ── Staged Chunked Import ────────────────────────────────────────────────────

export async function startSubtitleImport(
  db: RouteDatabase,
  actorId: string,
  videoId: string,
  rawLang: string,
  raw: unknown,
) {
  const lang = validateLang(rawLang);
  const body = object(raw, ["format", "expected_chunks", "expected_sha256", "label", "is_default"], ["format", "expected_chunks"]);
  const fmt = body.format;
  if (fmt !== "srt" && fmt !== "vtt" && fmt !== "transcript" && fmt !== "cues_json") {
    throw new AdminInputError(422, "invalid_field", "format must be srt, vtt, transcript, or cues_json", "format");
  }
  const expectedChunks = integer(body.expected_chunks, "expected_chunks", 1, 200);
  const expectedSha = body.expected_sha256 === undefined || body.expected_sha256 === null || body.expected_sha256 === ""
    ? null
    : String(body.expected_sha256).toLowerCase();
  if (expectedSha && !SHA256_RE.test(expectedSha)) {
    throw new AdminInputError(422, "invalid_field", "expected_sha256 must be 64-char hex", "expected_sha256");
  }

  return withAdminTransaction(db, actorId, async (client) => {
    const video = await client.query("SELECT 1 FROM video_assets WHERE id = $1 FOR UPDATE", [videoId]);
    if (!video.rowCount) missing();

    let track = (await client.query<{ id: string }>(
      "SELECT id::text FROM subtitle_tracks WHERE video_asset_id = $1 AND lang = $2 FOR UPDATE",
      [videoId, lang],
    )).rows[0];

    if (!track) {
      const label = text(body.label ?? lang.toUpperCase(), "label", 80, false, true)!;
      const isDefault = body.is_default !== undefined ? bool(body.is_default, "is_default") : false;
      if (isDefault) {
        await client.query("UPDATE subtitle_tracks SET is_default = false WHERE video_asset_id = $1 AND is_default = true", [videoId]);
      }
      track = (await client.query<{ id: string }>(
        `INSERT INTO subtitle_tracks (video_asset_id, lang, label, is_default, draft_cues, draft_cue_count, draft_source_format, pending_changes, updated_by)
         VALUES ($1, $2, $3, $4, '[]'::jsonb, 0, $5, true, $6)
         RETURNING id::text`,
        [videoId, lang, label, isDefault, fmt, actorId],
      )).rows[0]!;
    }

    const expiresAt = new Date(Date.now() + IMPORT_TTL_MS);
    const viaClientId = auditVia.getStore()?.clientId ?? null;
    const session = (await client.query<{ id: string; created_at: Date }>(
      `INSERT INTO subtitle_import_sessions (track_id, format, expected_chunks, expected_sha256, status, expires_at, created_by, via_client_id)
       VALUES ($1, $2, $3, $4, 'open', $5, $6, $7::uuid)
       RETURNING id::text, created_at`,
      [track.id, fmt, expectedChunks, expectedSha, expiresAt, actorId, viaClientId],
    )).rows[0]!;

    return {
      session_id: session.id,
      track_id: track.id,
      video_asset_id: videoId,
      lang,
      format: fmt,
      expected_chunks: expectedChunks,
      expected_sha256: expectedSha,
      status: "open",
      expires_at: iso(expiresAt),
      created_at: iso(session.created_at),
    };
  });
}

export async function putSubtitleImportChunk(
  db: RouteDatabase,
  actorId: string,
  videoId: string,
  rawLang: string,
  sessionId: string,
  chunkIndex: number,
  raw: unknown,
) {
  const lang = validateLang(rawLang);
  const body = object(raw, ["payload", "sha256"], ["payload"]);
  if (typeof body.payload !== "string" || !validUnicode(body.payload)) {
    throw new AdminInputError(422, "invalid_field", "payload must be a valid UTF-8 string", "payload");
  }
  if (Buffer.byteLength(body.payload, "utf8") > MAX_CHUNK_BYTES) {
    throw new AdminInputError(422, "chunk_too_large", `Chunk exceeds ${MAX_CHUNK_BYTES} bytes`, "payload");
  }
  const actualSha = createHash("sha256").update(body.payload, "utf8").digest("hex");
  if (body.sha256 !== undefined && body.sha256 !== null) {
    const expected = String(body.sha256).toLowerCase();
    if (!SHA256_RE.test(expected) || expected !== actualSha) {
      throw new AdminInputError(422, "sha256_mismatch", "Chunk sha256 does not match payload", "sha256");
    }
  }

  return withAdminTransaction(db, actorId, async (client) => {
    const session = (await client.query<{
      id: string; expected_chunks: number; status: string; expires_at: Date;
    }>(
      `SELECT s.id::text, s.expected_chunks, s.status, s.expires_at
       FROM subtitle_import_sessions s
       JOIN subtitle_tracks st ON st.id = s.track_id
       WHERE s.id = $1 AND st.video_asset_id = $2 AND st.lang = $3
       FOR UPDATE OF s`,
      [sessionId, videoId, lang],
    )).rows[0];
    if (!session) missing();

    if (session.status !== "open") {
      throw new AdminInputError(409, "session_closed", `Import session is already ${session.status}`);
    }
    if (session.expires_at.getTime() <= Date.now()) {
      await client.query("UPDATE subtitle_import_sessions SET status = 'expired' WHERE id = $1", [sessionId]);
      throw new AdminInputError(409, "session_expired", "Import session has expired");
    }
    if (!Number.isInteger(chunkIndex) || chunkIndex < 0 || chunkIndex >= session.expected_chunks) {
      throw new AdminInputError(422, "invalid_chunk_index", `chunk_index must be 0..${session.expected_chunks - 1}`, "chunkIndex");
    }

    await client.query(
      `INSERT INTO subtitle_import_chunks (session_id, chunk_index, payload, sha256)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (session_id, chunk_index) DO UPDATE
         SET payload = EXCLUDED.payload, sha256 = EXCLUDED.sha256, uploaded_at = now()`,
      [sessionId, chunkIndex, body.payload, actualSha],
    );

    const received = (await client.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM subtitle_import_chunks WHERE session_id = $1",
      [sessionId],
    )).rows[0]!.n;

    return {
      session_id: sessionId,
      chunk_index: chunkIndex,
      sha256: actualSha,
      received_chunks: received,
      expected_chunks: session.expected_chunks,
    };
  });
}

export async function commitSubtitleImport(
  db: RouteDatabase,
  actorId: string,
  videoId: string,
  rawLang: string,
  sessionId: string,
  raw: unknown,
) {
  const lang = validateLang(rawLang);
  const body = raw === undefined || raw === null
    ? {}
    : object(raw, ["base_updated_at", "split_options", "align_with_lang", "draft_metadata"]);
  const splitOptions = parseSplitOptions(body.split_options);
  const alignWithLang = body.align_with_lang === undefined || body.align_with_lang === null || body.align_with_lang === ""
    ? null
    : validateLang(body.align_with_lang, "align_with_lang");
  const draftMeta = body.draft_metadata !== undefined ? parseJsonObject(body.draft_metadata, "draft_metadata") : undefined;

  return withAdminTransaction(db, actorId, async (client) => {
    const session = (await client.query<{
      id: string; track_id: string; format: Exclude<SubtitleFormat, "manual">;
      expected_chunks: number; expected_sha256: string | null; status: string; expires_at: Date;
    }>(
      `SELECT s.id::text, s.track_id::text, s.format, s.expected_chunks, s.expected_sha256, s.status, s.expires_at
       FROM subtitle_import_sessions s
       JOIN subtitle_tracks st ON st.id = s.track_id
       WHERE s.id = $1 AND st.video_asset_id = $2 AND st.lang = $3
       FOR UPDATE OF s, st`,
      [sessionId, videoId, lang],
    )).rows[0];
    if (!session) missing();

    if (session.status !== "open") {
      throw new AdminInputError(409, "session_closed", `Import session is already ${session.status}`);
    }
    if (session.expires_at.getTime() <= Date.now()) {
      await client.query("UPDATE subtitle_import_sessions SET status = 'expired' WHERE id = $1", [sessionId]);
      throw new AdminInputError(409, "session_expired", "Import session has expired");
    }

    const chunks = (await client.query<{ chunk_index: number; payload: string }>(
      "SELECT chunk_index, payload FROM subtitle_import_chunks WHERE session_id = $1 ORDER BY chunk_index ASC",
      [sessionId],
    )).rows;
    if (chunks.length !== session.expected_chunks) {
      throw new AdminInputError(422, "incomplete_chunks", `Received ${chunks.length}/${session.expected_chunks} chunks`);
    }
    for (let i = 0; i < session.expected_chunks; i++) {
      if (chunks[i]!.chunk_index !== i) {
        throw new AdminInputError(422, "missing_chunk", `Missing chunk index ${i}`);
      }
    }

    const assembled = chunks.map((c) => c.payload).join("");
    if (Buffer.byteLength(assembled, "utf8") > MAX_ASSEMBLED_BYTES) {
      throw new AdminInputError(422, "payload_too_large", `Assembled import exceeds ${MAX_ASSEMBLED_BYTES} bytes`);
    }
    if (session.expected_sha256) {
      const actual = createHash("sha256").update(assembled, "utf8").digest("hex");
      if (actual !== session.expected_sha256) {
        throw new AdminInputError(422, "sha256_mismatch", "Assembled payload sha256 does not match expected_sha256");
      }
    }

    const video = (await client.query<{ duration_seconds: number | null }>(
      "SELECT duration_seconds FROM video_assets WHERE id = $1",
      [videoId],
    )).rows[0]!;
    const track = (await client.query<{
      id: string; label: string; is_default: boolean; draft_cue_count: number;
      draft_metadata: Record<string, unknown>; published_revision_id: string | null;
      latest_version: number; updated_at: Date;
    }>(
      `SELECT id::text, label, is_default, draft_cue_count, draft_metadata, published_revision_id::text, latest_version, updated_at
       FROM subtitle_tracks WHERE id = $1 FOR UPDATE`,
      [session.track_id],
    )).rows[0]!;

    if (body.base_updated_at !== undefined) {
      checkOptimisticLock(track.updated_at, body.base_updated_at);
    }

    let cues = parseRawSubtitles(assembled, session.format);
    if (alignWithLang) {
      const refTrack = (await client.query<{ draft_cues: SubtitleCue[] }>(
        "SELECT draft_cues FROM subtitle_tracks WHERE video_asset_id = $1 AND lang = $2",
        [videoId, alignWithLang],
      )).rows[0];
      if (!refTrack) {
        throw new AdminInputError(422, "reference_track_not_found", `Reference track '${alignWithLang}' not found`, "align_with_lang");
      }
      cues = alignCuesWithReference(cues, refTrack.draft_cues ?? []);
    }
    if (splitOptions) cues = splitLongCues(cues, splitOptions);

    const report = validateCues(cues, video.duration_seconds);
    if (!report.valid) {
      throw new AdminInputError(422, "invalid_cues", report.errors[0]?.message ?? "Assembled cues failed validation");
    }

    const nextMeta = draftMeta !== undefined ? draftMeta : track.draft_metadata;
    const updated = (await client.query<{ updated_at: Date }>(
      `UPDATE subtitle_tracks
       SET draft_cues = $2::jsonb, draft_cue_count = $3, draft_source_format = $4,
           draft_metadata = $5::jsonb, pending_changes = true, updated_at = clock_timestamp(), updated_by = $6
       WHERE id = $1
       RETURNING updated_at`,
      [track.id, JSON.stringify(cues), cues.length, session.format, JSON.stringify(nextMeta), actorId],
    )).rows[0]!;

    await client.query("UPDATE subtitle_import_sessions SET status = 'committed' WHERE id = $1", [sessionId]);
    await client.query("DELETE FROM subtitle_import_chunks WHERE session_id = $1", [sessionId]);

    await writeAudit(client, {
      actorId,
      action: "subtitle_import_commit",
      table: "subtitle_tracks",
      recordId: track.id,
      before: { video_asset_id: videoId, lang, cue_count: track.draft_cue_count },
      after: { video_asset_id: videoId, lang, cue_count: cues.length, source_format: session.format, session_id: sessionId },
    });

    return {
      id: track.id,
      video_asset_id: videoId,
      lang,
      label: track.label,
      is_default: track.is_default,
      draft_cue_count: cues.length,
      draft_source_format: session.format,
      draft_metadata: nextMeta,
      published_revision_id: track.published_revision_id,
      latest_version: track.latest_version,
      pending_changes: true,
      updated_at: iso(updated.updated_at),
      validation: report,
    };
  });
}

export async function abortSubtitleImport(
  db: RouteDatabase,
  actorId: string,
  videoId: string,
  rawLang: string,
  sessionId: string,
) {
  const lang = validateLang(rawLang);
  return withAdminTransaction(db, actorId, async (client) => {
    const session = (await client.query<{ id: string }>(
      `SELECT s.id::text
       FROM subtitle_import_sessions s
       JOIN subtitle_tracks st ON st.id = s.track_id
       WHERE s.id = $1 AND st.video_asset_id = $2 AND st.lang = $3
       FOR UPDATE OF s`,
      [sessionId, videoId, lang],
    )).rows[0];
    if (!session) missing();

    await client.query("UPDATE subtitle_import_sessions SET status = 'aborted' WHERE id = $1 AND status = 'open'", [sessionId]);
    await client.query("DELETE FROM subtitle_import_chunks WHERE session_id = $1", [sessionId]);
  });
}

// ── Learner Subtitle Helpers ─────────────────────────────────────────────────

export async function loadPublishedSubtitleSummaries(
  client: PoolClient,
  videoAssetIds: readonly string[],
): Promise<Map<string, SubtitleTrackSummary[]>> {
  const result = new Map<string, SubtitleTrackSummary[]>();
  const unique = [...new Set(videoAssetIds.filter(Boolean))];
  if (unique.length === 0) return result;

  const rows = (await client.query<{
    video_asset_id: string; lang: string; label: string; is_default: boolean;
    version: number; cue_count: number; created_at: Date;
  }>(
    `SELECT st.video_asset_id::text, st.lang, st.label, st.is_default,
            sr.version, sr.cue_count, sr.created_at
     FROM subtitle_tracks st
     JOIN subtitle_revisions sr ON sr.id = st.published_revision_id
     WHERE st.video_asset_id = ANY($1::uuid[])
     ORDER BY st.is_default DESC, st.lang ASC`,
    [unique],
  )).rows;

  for (const r of rows) {
    const list = result.get(r.video_asset_id) ?? [];
    list.push({
      lang: r.lang,
      label: r.label,
      is_default: r.is_default,
      version: r.version,
      cue_count: r.cue_count,
      updated_at: iso(r.created_at),
    });
    result.set(r.video_asset_id, list);
  }
  return result;
}

export interface LearnerSubtitleTarget {
  video_asset_id: string;
  media_id?: string | null;
  start_seconds: number | null;
  end_seconds: number | null;
}

export async function fetchPublishedSubtitlesForTarget(
  client: PoolClient,
  target: LearnerSubtitleTarget,
  langs: string[] | null,
  clip: boolean,
  ifNoneMatch: string | undefined,
) {
  const values: unknown[] = [target.video_asset_id];
  let langClause = "";
  if (langs && langs.length > 0) {
    values.push(langs);
    langClause = "AND st.lang = ANY($2::text[])";
  }

  const rows = (await client.query<{
    lang: string; label: string; is_default: boolean;
    version: number; cue_count: number; content_sha256: string;
    cues: SubtitleCue[]; created_at: Date;
  }>(
    `SELECT st.lang, st.label, st.is_default, sr.version, sr.cue_count,
            sr.content_sha256, sr.cues, sr.created_at
     FROM subtitle_tracks st
     JOIN subtitle_revisions sr ON sr.id = st.published_revision_id
     WHERE st.video_asset_id = $1 ${langClause}
     ORDER BY st.is_default DESC, st.lang ASC`,
    values,
  )).rows;

  const etagSource = JSON.stringify({
    v: target.video_asset_id,
    m: target.media_id ?? null,
    clip,
    s: clip ? target.start_seconds : null,
    e: clip ? target.end_seconds : null,
    tracks: rows.map((r) => [r.lang, r.version, r.content_sha256, r.is_default, r.label]),
  });
  const etag = `"${createHash("sha256").update(etagSource).digest("hex").slice(0, 32)}"`;

  if (ifNoneMatch && ifNoneMatch.split(",").map((s) => s.trim()).includes(etag)) {
    return { notModified: true as const, etag };
  }

  const startMs = clip && target.start_seconds !== null ? target.start_seconds * 1000 : null;
  const endMs = clip && target.end_seconds !== null ? target.end_seconds * 1000 : null;

  const tracks = rows.map((r) => {
    const rawCues = r.cues ?? [];
    const filtered = clip && (startMs !== null || endMs !== null)
      ? rawCues.filter((c) => (startMs === null || c.end_ms > startMs) && (endMs === null || c.start_ms < endMs))
      : rawCues;
    return {
      lang: r.lang,
      label: r.label,
      is_default: r.is_default,
      version: r.version,
      cue_count: filtered.length,
      updated_at: iso(r.created_at),
      cues: filtered.slice(0, MAX_CUES),
    };
  });

  return {
    notModified: false as const,
    etag,
    body: {
      video_asset_id: target.video_asset_id,
      clip,
      start_seconds: target.start_seconds,
      end_seconds: target.end_seconds,
      tracks,
    },
  };
}
