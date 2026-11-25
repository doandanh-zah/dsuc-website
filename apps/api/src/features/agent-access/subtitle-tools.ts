import { AdminInputError, uuidPattern } from "../admin-users/common.ts";
import {
  abortSubtitleImport,
  commitSubtitleImport,
  deleteSubtitleTrack,
  getSubtitleRevision,
  getSubtitleTrack,
  getVideoDetail,
  listSubtitleRevisions,
  listVideos,
  patchSubtitleTrack,
  publishSubtitleTrack,
  putSubtitleImportChunk,
  rollbackSubtitleTrack,
  startSubtitleImport,
  upsertVideo,
  validateSubtitleTrack,
} from "../subtitles/service.ts";
import { ACADEMY_SCOPE } from "./config.ts";
import type { JsonSchema } from "./schema.ts";
import type { ToolDef } from "./tools.ts";

const uuid = (description: string): JsonSchema => ({
  type: "string",
  pattern: "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$",
  description,
});
const obj = (
  properties: Record<string, JsonSchema>,
  required: string[],
  additionalProperties = false,
): JsonSchema & { type: "object" } => ({ type: "object", properties, required, additionalProperties });

const idOf = (args: Record<string, unknown>, key: string) => {
  const v = args[key];
  if (typeof v !== "string" || !uuidPattern.test(v)) {
    throw new AdminInputError(422, "invalid_field", "Invalid UUID", key);
  }
  return v.toLowerCase();
};
const strOf = (args: Record<string, unknown>, key: string) => {
  const v = args[key];
  if (typeof v !== "string" || !v.trim()) {
    throw new AdminInputError(422, "invalid_field", `Missing ${key}`, key);
  }
  return v.trim();
};
const without = (args: Record<string, unknown>, ...keys: string[]) =>
  Object.fromEntries(Object.entries(args).filter(([k]) => !keys.includes(k)));

const langProp: JsonSchema = {
  type: "string",
  pattern: "^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$",
  description: "BCP-47 language code, e.g. vi, en, ja, zh-Hans.",
};
const importFormatProp: JsonSchema = {
  type: "string",
  enum: ["srt", "vtt", "transcript", "cues_json"],
};
const splitOptionsProp: JsonSchema = obj({
  max_chars: { type: "integer", minimum: 20, maximum: 500 },
  max_duration_ms: { type: "integer", minimum: 1000, maximum: 60000 },
}, []);

export const subtitleAcademyTools: ToolDef[] = [
  {
    name: "list_videos",
    scope: ACADEMY_SCOPE,
    readOnly: true,
    description: "List shared Academy video assets (filterable by q and provider).",
    inputSchema: obj({
      q: { type: "string", maxLength: 200 },
      provider: { type: "string", enum: ["youtube", "html5"] },
      cursor: { type: "string" },
      limit: { type: "integer", minimum: 1, maximum: 100 },
    }, []),
    run: (ctx, a) => {
      const params = new URLSearchParams();
      if (typeof a.q === "string" && a.q) params.set("q", a.q);
      if (typeof a.provider === "string") params.set("provider", a.provider);
      if (typeof a.cursor === "string") params.set("cursor", a.cursor);
      if (typeof a.limit === "number") params.set("limit", String(a.limit));
      return listVideos(ctx.db, params);
    },
  },
  {
    name: "get_video",
    scope: ACADEMY_SCOPE,
    readOnly: true,
    description: "Get a shared video asset with its subtitle tracks metadata and lesson usages.",
    inputSchema: obj({ video_id: uuid("Video asset id.") }, ["video_id"]),
    run: (ctx, a) => getVideoDetail(ctx.db, idOf(a, "video_id")),
  },
  {
    name: "upsert_video",
    scope: ACADEMY_SCOPE,
    readOnly: false,
    description: "Create or resolve a shared Academy video asset by normalized (provider, external_id). source_url must be https.",
    inputSchema: obj({
      source_url: { type: "string", maxLength: 4096, description: "https YouTube or HTML5 video URL." },
      provider: { type: "string", enum: ["youtube", "html5"] },
      title: { type: "string", minLength: 1, maxLength: 200 },
      duration_seconds: { type: ["integer", "null"], minimum: 1, maximum: 86400 },
      default_lang: { type: ["string", "null"] },
      metadata: { type: "object" },
    }, ["source_url", "title"]),
    run: async (ctx, a) => {
      if (typeof a.source_url !== "string" || !/^https:\/\//i.test(a.source_url.trim())) {
        throw new AdminInputError(422, "invalid_field", "Only https URLs are accepted", "source_url");
      }
      const res = await upsertVideo(ctx.db, ctx.actor, a);
      return { created: res.created, ...res.video };
    },
  },
  {
    name: "get_subtitle_track",
    scope: ACADEMY_SCOPE,
    readOnly: true,
    description: "Read a subtitle track's draft metadata and cues, optionally filtered by start_ms/end_ms and paginated by offset/limit.",
    inputSchema: obj({
      video_id: uuid("Video asset id."),
      lang: langProp,
      start_ms: { type: "integer", minimum: 0 },
      end_ms: { type: "integer", minimum: 0 },
      offset: { type: "integer", minimum: 0 },
      limit: { type: "integer", minimum: 1, maximum: 500 },
    }, ["video_id", "lang"]),
    run: (ctx, a) => getSubtitleTrack(ctx.db, idOf(a, "video_id"), strOf(a, "lang"), {
      start_ms: typeof a.start_ms === "number" ? a.start_ms : undefined,
      end_ms: typeof a.end_ms === "number" ? a.end_ms : undefined,
      offset: typeof a.offset === "number" ? a.offset : undefined,
      limit: typeof a.limit === "number" ? a.limit : undefined,
    }),
  },
  {
    name: "patch_subtitle_cues",
    scope: ACADEMY_SCOPE,
    readOnly: false,
    description: "Patch subtitle track metadata, shift timestamps (shift_ms), edit/delete specific cues (cue_patches), or append cues. Requires base_updated_at for optimistic locking.",
    inputSchema: obj({
      video_id: uuid("Video asset id."),
      lang: langProp,
      base_updated_at: { type: "string", description: "Current updated_at from get_subtitle_track." },
      label: { type: "string", minLength: 1, maxLength: 80 },
      is_default: { type: "boolean" },
      draft_metadata: { type: "object" },
      shift_ms: { type: "integer", minimum: -36000000, maximum: 36000000 },
      cue_patches: { type: "array", maxItems: 500, items: { type: "object" } },
      append_cues: { type: "array", maxItems: 500, items: { type: "object" } },
    }, ["video_id", "lang", "base_updated_at"]),
    run: (ctx, a) => patchSubtitleTrack(ctx.db, ctx.actor, idOf(a, "video_id"), strOf(a, "lang"), without(a, "video_id", "lang")),
  },
  {
    name: "start_subtitle_import",
    scope: ACADEMY_SCOPE,
    readOnly: false,
    description: "Start a staged chunked subtitle import session (creates draft track if absent). Upload chunks <= 150 KB with append_subtitle_import_chunk, then call commit_subtitle_import.",
    inputSchema: obj({
      video_id: uuid("Video asset id."),
      lang: langProp,
      format: importFormatProp,
      expected_chunks: { type: "integer", minimum: 1, maximum: 200 },
      expected_sha256: { type: ["string", "null"] },
      label: { type: "string", minLength: 1, maxLength: 80 },
      is_default: { type: "boolean" },
    }, ["video_id", "lang", "format", "expected_chunks"]),
    run: (ctx, a) => startSubtitleImport(ctx.db, ctx.actor, idOf(a, "video_id"), strOf(a, "lang"), without(a, "video_id", "lang")),
  },
  {
    name: "append_subtitle_import_chunk",
    scope: ACADEMY_SCOPE,
    readOnly: false,
    description: "Idempotently upload one chunk (<= 150 KB) of a staged subtitle import session by chunk_index (0-based). Safe to retry.",
    inputSchema: obj({
      video_id: uuid("Video asset id."),
      lang: langProp,
      session_id: uuid("Import session id."),
      chunk_index: { type: "integer", minimum: 0, maximum: 199 },
      payload: { type: "string", maxLength: 153600, description: "UTF-8 chunk text (<= 150 KB)." },
      sha256: { type: "string", description: "Optional 64-char hex SHA-256 of payload." },
    }, ["video_id", "lang", "session_id", "chunk_index", "payload"]),
    run: (ctx, a) => putSubtitleImportChunk(
      ctx.db,
      ctx.actor,
      idOf(a, "video_id"),
      strOf(a, "lang"),
      idOf(a, "session_id"),
      a.chunk_index as number,
      without(a, "video_id", "lang", "session_id", "chunk_index"),
    ),
  },
  {
    name: "commit_subtitle_import",
    scope: ACADEMY_SCOPE,
    readOnly: false,
    expensive: true,
    description: "Assemble all uploaded chunks, parse/split/align/validate cues, and atomically commit into the track draft.",
    inputSchema: obj({
      video_id: uuid("Video asset id."),
      lang: langProp,
      session_id: uuid("Import session id."),
      base_updated_at: { type: "string" },
      split_options: splitOptionsProp,
      align_with_lang: langProp,
      draft_metadata: { type: "object" },
    }, ["video_id", "lang", "session_id"]),
    run: (ctx, a) => commitSubtitleImport(
      ctx.db,
      ctx.actor,
      idOf(a, "video_id"),
      strOf(a, "lang"),
      idOf(a, "session_id"),
      without(a, "video_id", "lang", "session_id"),
    ),
  },
  {
    name: "abort_subtitle_import",
    scope: ACADEMY_SCOPE,
    readOnly: false,
    description: "Abort an open staged subtitle import session and discard its uploaded chunks.",
    inputSchema: obj({
      video_id: uuid("Video asset id."),
      lang: langProp,
      session_id: uuid("Import session id."),
    }, ["video_id", "lang", "session_id"]),
    run: async (ctx, a) => {
      await abortSubtitleImport(ctx.db, ctx.actor, idOf(a, "video_id"), strOf(a, "lang"), idOf(a, "session_id"));
      return { aborted: true };
    },
  },
  {
    name: "validate_subtitle_track",
    scope: ACADEMY_SCOPE,
    readOnly: true,
    description: "Validate the draft cues of a subtitle track and return structured errors and warnings.",
    inputSchema: obj({ video_id: uuid("Video asset id."), lang: langProp }, ["video_id", "lang"]),
    run: (ctx, a) => validateSubtitleTrack(ctx.db, idOf(a, "video_id"), strOf(a, "lang")),
  },
  {
    name: "publish_subtitle_track",
    scope: ACADEMY_SCOPE,
    readOnly: false,
    destructive: true,
    expensive: true,
    description: "Publish draft cues as a new immutable revision live for all lessons using this video asset. Requires base_updated_at.",
    inputSchema: obj({
      video_id: uuid("Video asset id."),
      lang: langProp,
      base_updated_at: { type: "string" },
      change_note: { type: "string", maxLength: 500 },
    }, ["video_id", "lang", "base_updated_at"]),
    run: (ctx, a) => publishSubtitleTrack(ctx.db, ctx.actor, idOf(a, "video_id"), strOf(a, "lang"), without(a, "video_id", "lang")),
  },
  {
    name: "list_subtitle_revisions",
    scope: ACADEMY_SCOPE,
    readOnly: true,
    description: "List immutable revision history for a subtitle track.",
    inputSchema: obj({ video_id: uuid("Video asset id."), lang: langProp }, ["video_id", "lang"]),
    run: (ctx, a) => listSubtitleRevisions(ctx.db, idOf(a, "video_id"), strOf(a, "lang")),
  },
  {
    name: "get_subtitle_revision",
    scope: ACADEMY_SCOPE,
    readOnly: true,
    description: "Get a specific immutable revision of a subtitle track with optional cue pagination.",
    inputSchema: obj({
      video_id: uuid("Video asset id."),
      lang: langProp,
      version: { type: "integer", minimum: 1 },
      offset: { type: "integer", minimum: 0 },
      limit: { type: "integer", minimum: 1, maximum: 500 },
    }, ["video_id", "lang", "version"]),
    run: (ctx, a) => getSubtitleRevision(ctx.db, idOf(a, "video_id"), strOf(a, "lang"), a.version as number, {
      offset: typeof a.offset === "number" ? a.offset : undefined,
      limit: typeof a.limit === "number" ? a.limit : undefined,
    }),
  },
  {
    name: "rollback_subtitle_track",
    scope: ACADEMY_SCOPE,
    readOnly: false,
    destructive: true,
    expensive: true,
    description: "Append a new published revision copying cues from target_version (append-only rollback).",
    inputSchema: obj({
      video_id: uuid("Video asset id."),
      lang: langProp,
      target_version: { type: "integer", minimum: 1 },
      sync_draft: { type: "boolean", description: "Default true: also sync draft_cues to target_version." },
      change_note: { type: "string", maxLength: 500 },
    }, ["video_id", "lang", "target_version"]),
    run: (ctx, a) => rollbackSubtitleTrack(ctx.db, ctx.actor, idOf(a, "video_id"), strOf(a, "lang"), without(a, "video_id", "lang")),
  },
  {
    name: "delete_subtitle_track",
    scope: ACADEMY_SCOPE,
    readOnly: false,
    destructive: true,
    description: "Delete a subtitle track and all of its revision history.",
    inputSchema: obj({ video_id: uuid("Video asset id."), lang: langProp }, ["video_id", "lang"]),
    run: async (ctx, a) => {
      await deleteSubtitleTrack(ctx.db, ctx.actor, idOf(a, "video_id"), strOf(a, "lang"));
      return { deleted: true };
    },
  },
];
