import { isAdmin } from "../accounts.ts";
import { AdminInputError, readAdminJson } from "../features/admin-users/common.ts";
import {
  cancelEmailBroadcast,
  getEmailBroadcastDetail,
  getEmailHealth,
  listEmailBroadcasts,
  previewEmailAudience,
  retryEmailBroadcast,
  sendManualEmailBroadcast,
  updateScheduledEmailBroadcast,
} from "../features/admin-emails/service.ts";
import type { RouteHandler } from "./types.ts";

export const handleAdminEmails: RouteHandler = async (ctx) => {
  if (!/^\/admin\/emails(?:\/|$)/.test(ctx.path)) return false;
  if (!ctx.account || ctx.account.status !== "active" || !isAdmin(ctx.account)) {
    ctx.fail(403, "forbidden", "Admin access required");
    return true;
  }

  try {
    if (ctx.method === "GET" && ctx.path === "/admin/emails") {
      ctx.send(200, await listEmailBroadcasts(ctx.db, ctx.url.searchParams));
      return true;
    }
    if (ctx.method === "GET" && ctx.path === "/admin/emails/health") {
      ctx.send(200, await getEmailHealth(ctx.db));
      return true;
    }
    if (ctx.method === "POST" && ctx.path === "/admin/emails/preview") {
      ctx.send(
        200,
        await previewEmailAudience(
          ctx.db,
          ctx.account.id,
          await readAdminJson(ctx.req),
        ),
      );
      return true;
    }
    if (ctx.method === "POST" && ctx.path === "/admin/emails/send") {
      ctx.send(
        200,
        await sendManualEmailBroadcast(
          ctx.db,
          ctx.account,
          await readAdminJson(ctx.req),
        ),
      );
      return true;
    }
    const detail = /^\/admin\/emails\/([^/]+)$/.exec(ctx.path);
    if (detail && ctx.method === "GET") {
      ctx.send(200, await getEmailBroadcastDetail(ctx.db, decodeURIComponent(detail[1]!)));
      return true;
    }
    if (detail && ctx.method === "PATCH") {
      ctx.send(
        200,
        await updateScheduledEmailBroadcast(
          ctx.db,
          ctx.account.id,
          decodeURIComponent(detail[1]!),
          await readAdminJson(ctx.req),
        ),
      );
      return true;
    }
    const action = /^\/admin\/emails\/([^/]+)\/(cancel|retry)$/.exec(ctx.path);
    if (action && ctx.method === "POST") {
      const id = decodeURIComponent(action[1]!);
      if (action[2] === "cancel") {
        ctx.send(200, await cancelEmailBroadcast(ctx.db, ctx.account.id, id));
      } else {
        ctx.send(200, await retryEmailBroadcast(ctx.db, ctx.account.id, id));
      }
      return true;
    }
    return false;
  } catch (e) {
    if (e instanceof AdminInputError) {
      ctx.fail(e.status, e.code, e.message, e.field);
      return true;
    }
    throw e;
  }
};
