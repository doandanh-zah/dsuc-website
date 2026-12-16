import type { IncomingMessage } from "node:http";
import type { RouteHandler } from "./types.ts";
import { AdminInputError, readAdminJson } from "../features/admin-users/common.ts";
import {
  canAccessMeet,
  isValidSlug,
  MeetInputError,
  parseAddMeetInvites,
  parseCreateMeetRoom,
  parseFinalizeMeetRoom,
  parsePutAvailability,
  parseUpdateMeetRoom,
} from "../features/meet/validation.ts";
import {
  addMeetRoomInvites,
  createMeetRoom,
  deleteMeetRoom,
  finalizeMeetRoom,
  getMeetRoomBySlug,
  getMeetRoomIcs,
  listMeetRooms,
  putMeetAvailability,
  updateMeetRoom,
} from "../features/meet/service.ts";

async function readOptionalJson(req: IncomingMessage): Promise<unknown> {
  const len = req.headers["content-length"];
  const ct = req.headers["content-type"];
  if (!ct && (!len || len === "0")) return undefined;
  return readAdminJson(req);
}

function decodeSlug(raw: string): string {
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    throw new MeetInputError(400, "invalid_request", "Invalid path segment");
  }
  if (!isValidSlug(decoded)) {
    throw new MeetInputError(404, "not_found", "Meeting room not found");
  }
  return decoded;
}

export const handleMeetPublic: RouteHandler = async (context) => {
  if (context.method !== "GET") return false;
  const match = context.path.match(/^\/meet\/rooms\/([^/]+)\/calendar\.ics$/);
  if (!match?.[1]) return false;

  try {
    const slug = decodeSlug(match[1]);
    const ics = await getMeetRoomIcs(context.db, slug);
    if (context.res.destroyed || context.res.writableEnded) return true;
    const bytes = Buffer.from(ics.content, "utf8");
    context.res.writeHead(200, {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${ics.filename}"`,
      "Content-Length": String(bytes.length),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });
    context.res.end(bytes);
    return true;
  } catch (err) {
    if (err instanceof MeetInputError) {
      context.fail(err.status, err.code, err.message, err.field);
      return true;
    }
    throw err;
  }
};

export const handleMeet: RouteHandler = async (context) => {
  if (!/^\/meet(?:\/|$)/.test(context.path)) return false;
  if (!context.account) throw new Error("Authenticated context required");
  if (!canAccessMeet(context.account)) {
    context.fail(
      403,
      "members_only",
      "Tính năng Hẹn lịch họp chỉ dành cho Member và Mentor đang hoạt động.",
    );
    return true;
  }

  const { method, path, account, db, req } = context;

  try {
    // GET /meet/rooms
    if (method === "GET" && path === "/meet/rooms") {
      context.send(200, await listMeetRooms(db, account));
      return true;
    }

    // POST /meet/rooms
    if (method === "POST" && path === "/meet/rooms") {
      const input = parseCreateMeetRoom(await readAdminJson(req));
      context.send(201, await createMeetRoom(db, account, input));
      return true;
    }

    // GET, PATCH, DELETE /meet/rooms/:slug
    const roomMatch = path.match(/^\/meet\/rooms\/([^/]+)$/);
    if (roomMatch?.[1]) {
      const slug = decodeSlug(roomMatch[1]);
      if (method === "GET") {
        context.send(200, await getMeetRoomBySlug(db, account, slug));
        return true;
      }
      if (method === "PATCH") {
        const input = parseUpdateMeetRoom(await readAdminJson(req));
        context.send(200, await updateMeetRoom(db, account, slug, input));
        return true;
      }
      if (method === "DELETE") {
        await deleteMeetRoom(db, account, slug);
        context.empty(204);
        return true;
      }
    }

    // POST /meet/rooms/:slug/invites
    const invitesMatch = path.match(/^\/meet\/rooms\/([^/]+)\/invites$/);
    if (method === "POST" && invitesMatch?.[1]) {
      const slug = decodeSlug(invitesMatch[1]);
      const input = parseAddMeetInvites(await readAdminJson(req));
      context.send(200, await addMeetRoomInvites(db, account, slug, input));
      return true;
    }

    // PUT /meet/rooms/:slug/availability
    const availMatch = path.match(/^\/meet\/rooms\/([^/]+)\/availability$/);
    if (method === "PUT" && availMatch?.[1]) {
      const slug = decodeSlug(availMatch[1]);
      const rawBody = await readAdminJson(req);
      context.send(
        200,
        await putMeetAvailability(db, account, slug, (room) =>
          parsePutAvailability(rawBody, room),
        ),
      );
      return true;
    }

    // POST /meet/rooms/:slug/finalize
    const finalizeMatch = path.match(/^\/meet\/rooms\/([^/]+)\/finalize$/);
    if (method === "POST" && finalizeMatch?.[1]) {
      const slug = decodeSlug(finalizeMatch[1]);
      const input = parseFinalizeMeetRoom(await readOptionalJson(req));
      context.send(200, await finalizeMeetRoom(db, account, slug, input));
      return true;
    }

    return false;
  } catch (err) {
    if (err instanceof MeetInputError || err instanceof AdminInputError) {
      context.fail(err.status, err.code, err.message, err.field);
      return true;
    }
    throw err;
  }
};
