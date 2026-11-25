import type { IncomingMessage } from "node:http";
import type { RouteHandler } from "./types.ts";
import { isAdmin } from "../accounts.ts";
import { AcademyError } from "../features/academy/model.ts";
import { getLessonSubtitles } from "../features/academy/store.ts";
import { AdminInputError, integer, readAdminJson, uuidPattern, validUnicode } from "../features/admin-users/common.ts";
import {
  abortSubtitleImport,
  commitSubtitleImport,
  deleteSubtitleTrack,
  deleteVideo,
  getSubtitleRevision,
  getSubtitleTrack,
  getVideoDetail,
  listSubtitleRevisions,
  listVideos,
  patchSubtitleTrack,
  publishSubtitleTrack,
  putSubtitleImportChunk,
  putSubtitleTrack,
  rollbackSubtitleTrack,
  startSubtitleImport,
  updateVideo,
  upsertVideo,
  validateSubtitleTrack,
} from "../features/subtitles/service.ts";

const SUBTITLE_PUT_MAX_BYTES = 2 * 1024 * 1024;
const SUBTITLE_PUT_MAX_NODES = 100000;

async function readSubtitleJson(req: IncomingMessage, maxBytes = SUBTITLE_PUT_MAX_BYTES, maxNodes = SUBTITLE_PUT_MAX_NODES): Promise<unknown> {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] ?? "")) {
    throw new AdminInputError(400, "invalid_request", "Expected application/json");
  }
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const timer = setTimeout(() => fail(), 10000);
    timer.unref();
    const cleanup = () => {
      clearTimeout(timer);
      req.off("data", data);
      req.off("end", end);
      req.off("error", fail);
      req.off("aborted", fail);
    };
    const fail = () => {
      cleanup();
      req.resume();
      reject(new AdminInputError(400, "invalid_request", "Invalid request body"));
    };
    const data = (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) { fail(); return; }
      chunks.push(chunk);
    };
    const end = () => {
      cleanup();
      try {
        const value: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        let nodes = 0;
        const scan = (v: unknown, path: string, depth: number) => {
          if (++nodes > maxNodes || depth > 16) throw new AdminInputError(422, "invalid_field", "Payload too complex", path || "body");
          if (typeof v === "string" && !validUnicode(v)) throw new AdminInputError(422, "invalid_field", "Invalid Unicode", path || "body");
          if (v && typeof v === "object") {
            for (const [k, item] of Object.entries(v)) {
              if (!validUnicode(k)) throw new AdminInputError(422, "invalid_field", "Invalid Unicode key", path || "body");
              scan(item, path ? `${path}.${k}` : k, depth + 1);
            }
          }
        };
        scan(value, "", 0);
        resolve(value);
      } catch (e) {
        reject(e instanceof AdminInputError ? e : new AdminInputError(400, "invalid_request", "Invalid JSON"));
      }
    };
    req.on("data", data);
    req.on("end", end);
    req.on("error", fail);
    req.on("aborted", fail);
  });
}

async function readOptionalJson(req: IncomingMessage): Promise<unknown> {
  const len = req.headers["content-length"];
  const ct = req.headers["content-type"];
  if (!ct && (!len || len === "0")) return undefined;
  return readAdminJson(req);
}

function decodeSegment(raw: string): string {
  try { return decodeURIComponent(raw); } catch {
    throw new AdminInputError(400, "invalid_request", "Invalid path segment");
  }
}

function requireUuid(raw: string): string {
  const v = decodeSegment(raw);
  if (!uuidPattern.test(v)) throw new AdminInputError(404, "not_found", "Resource not found");
  return v;
}

function optIntParam(params: URLSearchParams, name: string, min: number, max: number): number | undefined {
  const raw = params.get(name);
  if (raw === null || raw === "") return undefined;
  if (!/^\d+$/.test(raw)) throw new AdminInputError(400, "invalid_query", `Invalid ${name}`, name);
  return integer(Number(raw), name, min, max);
}

export const handleSubtitles: RouteHandler = async (context) => {
  const { method, path, url, req, res, db, account } = context;

  // Learner: GET /lessons/{id}/subtitles
  const learnerMatch = path.match(/^\/lessons\/([^/]+)\/subtitles$/);
  if (method === "GET" && learnerMatch?.[1]) {
    if (!account) throw new Error("Authenticated context required");
    try {
      const lessonId = requireUuid(learnerMatch[1]);
      const ifNoneMatch = typeof req.headers["if-none-match"] === "string" ? req.headers["if-none-match"] : undefined;
      const result = await getLessonSubtitles(db, account, lessonId, url.searchParams, ifNoneMatch);
      res.setHeader("ETag", result.etag);
      if (result.notModified) {
        context.empty(304);
      } else {
        context.send(200, result.body);
      }
      return true;
    } catch (error) {
      if (error instanceof AcademyError || error instanceof AdminInputError) {
        context.fail(error.status, error.code, error.message, error.field);
        return true;
      }
      throw error;
    }
  }

  if (!/^\/admin\/videos(?:\/|$)/.test(path)) return false;
  if (!account || !isAdmin(account)) throw new Error("Admin context required");

  try {
    // GET/POST /admin/videos
    if (path === "/admin/videos") {
      if (method === "GET") {
        context.send(200, await listVideos(db, url.searchParams));
        return true;
      }
      if (method === "POST") {
        const resObj = await upsertVideo(db, account.id, await readAdminJson(req));
        context.send(resObj.created ? 201 : 200, resObj.video);
        return true;
      }
      return false;
    }

    // GET/PATCH/DELETE /admin/videos/{id}
    const videoMatch = path.match(/^\/admin\/videos\/([^/]+)$/);
    if (videoMatch?.[1]) {
      const videoId = requireUuid(videoMatch[1]);
      if (method === "GET") {
        context.send(200, await getVideoDetail(db, videoId));
        return true;
      }
      if (method === "PATCH") {
        context.send(200, await updateVideo(db, account.id, videoId, await readAdminJson(req)));
        return true;
      }
      if (method === "DELETE") {
        await deleteVideo(db, account.id, videoId);
        context.empty(204);
        return true;
      }
      return false;
    }

    // GET/PUT/PATCH/DELETE /admin/videos/{id}/subtitles/{lang}
    const trackMatch = path.match(/^\/admin\/videos\/([^/]+)\/subtitles\/([^/]+)$/);
    if (trackMatch?.[1] && trackMatch[2]) {
      const videoId = requireUuid(trackMatch[1]);
      const lang = decodeSegment(trackMatch[2]);
      if (method === "GET") {
        const start_ms = optIntParam(url.searchParams, "start_ms", 0, 864000000);
        const end_ms = optIntParam(url.searchParams, "end_ms", 0, 864000000);
        const offset = optIntParam(url.searchParams, "offset", 0, 100000);
        const limit = optIntParam(url.searchParams, "limit", 1, 500);
        context.send(200, await getSubtitleTrack(db, videoId, lang, { start_ms, end_ms, offset, limit }));
        return true;
      }
      if (method === "PUT") {
        const resObj = await putSubtitleTrack(db, account.id, videoId, lang, await readSubtitleJson(req));
        context.send(resObj.created ? 201 : 200, resObj.track);
        return true;
      }
      if (method === "PATCH") {
        context.send(200, await patchSubtitleTrack(db, account.id, videoId, lang, await readAdminJson(req)));
        return true;
      }
      if (method === "DELETE") {
        await deleteSubtitleTrack(db, account.id, videoId, lang);
        context.empty(204);
        return true;
      }
      return false;
    }

    // POST /admin/videos/{id}/subtitles/{lang}/(validate|publish|rollback|imports)
    // GET  /admin/videos/{id}/subtitles/{lang}/revisions
    const actionMatch = path.match(/^\/admin\/videos\/([^/]+)\/subtitles\/([^/]+)\/(validate|publish|rollback|revisions|imports)$/);
    if (actionMatch?.[1] && actionMatch[2] && actionMatch[3]) {
      const videoId = requireUuid(actionMatch[1]);
      const lang = decodeSegment(actionMatch[2]);
      const action = actionMatch[3];
      if (method === "POST" && action === "validate") {
        context.send(200, await validateSubtitleTrack(db, videoId, lang));
        return true;
      }
      if (method === "POST" && action === "publish") {
        context.send(200, await publishSubtitleTrack(db, account.id, videoId, lang, await readAdminJson(req)));
        return true;
      }
      if (method === "POST" && action === "rollback") {
        context.send(200, await rollbackSubtitleTrack(db, account.id, videoId, lang, await readAdminJson(req)));
        return true;
      }
      if (method === "GET" && action === "revisions") {
        context.send(200, await listSubtitleRevisions(db, videoId, lang));
        return true;
      }
      if (method === "POST" && action === "imports") {
        context.send(201, await startSubtitleImport(db, account.id, videoId, lang, await readAdminJson(req)));
        return true;
      }
      return false;
    }

    // GET /admin/videos/{id}/subtitles/{lang}/revisions/{version}
    const revMatch = path.match(/^\/admin\/videos\/([^/]+)\/subtitles\/([^/]+)\/revisions\/([^/]+)$/);
    if (method === "GET" && revMatch?.[1] && revMatch[2] && revMatch[3]) {
      const videoId = requireUuid(revMatch[1]);
      const lang = decodeSegment(revMatch[2]);
      const verRaw = decodeSegment(revMatch[3]);
      if (!/^[1-9]\d*$/.test(verRaw)) {
        context.fail(404, "not_found", "Revision not found");
        return true;
      }
      const offset = optIntParam(url.searchParams, "offset", 0, 100000);
      const limit = optIntParam(url.searchParams, "limit", 1, 500);
      context.send(200, await getSubtitleRevision(db, videoId, lang, Number(verRaw), { offset, limit }));
      return true;
    }

    // PUT /admin/videos/{id}/subtitles/{lang}/imports/{sessionId}/chunks/{chunkIndex}
    const chunkMatch = path.match(/^\/admin\/videos\/([^/]+)\/subtitles\/([^/]+)\/imports\/([^/]+)\/chunks\/([^/]+)$/);
    if (method === "PUT" && chunkMatch?.[1] && chunkMatch[2] && chunkMatch[3] && chunkMatch[4]) {
      const videoId = requireUuid(chunkMatch[1]);
      const lang = decodeSegment(chunkMatch[2]);
      const sessionId = requireUuid(chunkMatch[3]);
      const idxRaw = decodeSegment(chunkMatch[4]);
      if (!/^\d+$/.test(idxRaw)) {
        context.fail(422, "invalid_chunk_index", "chunkIndex must be a non-negative integer", "chunkIndex");
        return true;
      }
      context.send(200, await putSubtitleImportChunk(db, account.id, videoId, lang, sessionId, Number(idxRaw), await readAdminJson(req)));
      return true;
    }

    // POST /admin/videos/{id}/subtitles/{lang}/imports/{sessionId}/commit
    const commitMatch = path.match(/^\/admin\/videos\/([^/]+)\/subtitles\/([^/]+)\/imports\/([^/]+)\/commit$/);
    if (method === "POST" && commitMatch?.[1] && commitMatch[2] && commitMatch[3]) {
      const videoId = requireUuid(commitMatch[1]);
      const lang = decodeSegment(commitMatch[2]);
      const sessionId = requireUuid(commitMatch[3]);
      context.send(200, await commitSubtitleImport(db, account.id, videoId, lang, sessionId, await readOptionalJson(req)));
      return true;
    }

    // DELETE /admin/videos/{id}/subtitles/{lang}/imports/{sessionId}
    const abortMatch = path.match(/^\/admin\/videos\/([^/]+)\/subtitles\/([^/]+)\/imports\/([^/]+)$/);
    if (method === "DELETE" && abortMatch?.[1] && abortMatch[2] && abortMatch[3]) {
      const videoId = requireUuid(abortMatch[1]);
      const lang = decodeSegment(abortMatch[2]);
      const sessionId = requireUuid(abortMatch[3]);
      await abortSubtitleImport(db, account.id, videoId, lang, sessionId);
      context.empty(204);
      return true;
    }

    return false;
  } catch (error) {
    if (error instanceof AdminInputError) {
      context.fail(error.status, error.code, error.message, error.field);
      return true;
    }
    throw error;
  }
};
