import { isAdmin } from "../accounts.ts";
import { AdminInputError, readAdminJson } from "../features/admin-users/common.ts";
import {
  listEmailBroadcasts,
  previewEmailAudience,
  sendManualEmailBroadcast,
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
    return false;
  } catch (e) {
    if (e instanceof AdminInputError) {
      ctx.fail(e.status, e.code, e.message, e.field);
      return true;
    }
    throw e;
  }
};
