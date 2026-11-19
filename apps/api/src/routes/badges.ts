import { isAdmin } from "../accounts.ts";
import type { RouteHandler } from "./types.ts";
import {
  AdminInputError,
  readAdminJson,
  uuidPattern,
} from "../features/admin-users/common.ts";
import {
  awardBadge,
  deleteBadge,
  history,
  holders,
  listBadges,
  myBadges,
  readBadge,
  revokeAward,
  saveBadge,
} from "../features/admin-badges/service.ts";
export const handleBadges: RouteHandler = async (ctx) => {
  const own = ctx.path === "/me/badges" && ctx.method === "GET";
  const one = /^\/admin\/badges\/([^/]+)(?:\/(holders|awards))?$/.exec(
    ctx.path,
  );
  const revoke = /^\/admin\/badge-awards\/([^/]+)\/revoke$/.exec(ctx.path);
  const collection =
    ctx.path === "/admin/badges" && ["GET", "POST"].includes(ctx.method);
  const events = ctx.path === "/admin/badge-awards" && ctx.method === "GET";
  const match =
    one &&
    ((!one[2] && ["GET", "PATCH", "DELETE"].includes(ctx.method)) ||
      (one[2] === "holders" && ctx.method === "GET") ||
      (one[2] === "awards" && ctx.method === "POST"));
  if (
    !own &&
    !collection &&
    !events &&
    !match &&
    !(revoke && ctx.method === "POST")
  )
    return false;
  if (!ctx.account) {
    ctx.fail(401, "unauthorized", "Authentication required");
    return true;
  }
  if (!own && (!isAdmin(ctx.account) || ctx.account.status !== "active")) {
    ctx.fail(403, "forbidden", "Admin access required");
    return true;
  }
  try {
    const id = (raw: string) => {
      const value = decodeURIComponent(raw);
      if (!uuidPattern.test(value))
        throw new AdminInputError(404, "not_found", "Resource not found");
      return value;
    };
    if (own) {
      if ([...ctx.url.searchParams].length)
        throw new AdminInputError(
          400,
          "invalid_query",
          "No badge query parameters are accepted",
        );
      ctx.send(200, await myBadges(ctx.db, ctx.account.id));
    } else if (collection)
      ctx.send(
        ctx.method === "POST" ? 201 : 200,
        ctx.method === "GET"
          ? await listBadges(ctx.db)
          : await saveBadge(
              ctx.db,
              ctx.account.id,
              null,
              await readAdminJson(ctx.req),
            ),
      );
    else if (events) ctx.send(200, await history(ctx.db, ctx.url.searchParams));
    else if (revoke)
      ctx.send(
        200,
        await revokeAward(
          ctx.db,
          ctx.account.id,
          id(revoke[1]!),
          await readAdminJson(ctx.req),
        ),
      );
    else if (one) {
      const badgeId = id(one[1]!);
      if (one[2] === "holders") ctx.send(200, await holders(ctx.db, badgeId));
      else if (one[2] === "awards")
        ctx.send(
          200,
          await awardBadge(
            ctx.db,
            ctx.account.id,
            badgeId,
            await readAdminJson(ctx.req),
          ),
        );
      else if (ctx.method === "GET")
        ctx.send(200, await readBadge(ctx.db, badgeId));
      else if (ctx.method === "PATCH")
        ctx.send(
          200,
          await saveBadge(
            ctx.db,
            ctx.account.id,
            badgeId,
            await readAdminJson(ctx.req),
          ),
        );
      else {
        if (
          Number(ctx.req.headers["content-length"] ?? 0) > 0 ||
          ctx.req.headers["transfer-encoding"] !== undefined
        )
          throw new AdminInputError(
            400,
            "invalid_request",
            "DELETE does not accept a body",
          );
        await deleteBadge(ctx.db, ctx.account.id, badgeId);
        ctx.empty(204);
      }
    }
  } catch (e) {
    if (!(e instanceof AdminInputError)) throw e;
    if (e.status === 400) {
      ctx.res.setHeader("Connection", "close");
      ctx.req.resume();
    }
    ctx.fail(e.status, e.code, e.message, e.field);
  }
  return true;
};
