import { isAdmin } from "../accounts.ts";
import { notifyCoursePublished } from "../features/admin-emails/service.ts";
import type { RouteHandler } from "./types.ts";
import {
  AdminInputError,
  bool,
  object,
  opaque,
  queryFields,
  readAdminJson,
} from "../features/admin-users/common.ts";
import {
  createCourse,
  deleteCourse,
  getCourse,
  listCourses,
  listTracks,
  mutateTrack,
  publishCourse,
  reorderTracks,
  saveCourse,
  unpublishCourse,
} from "../features/admin-courses/store.ts";
import {
  approveExercise,
  listExerciseApprovals,
  revokeExerciseApproval,
} from "../features/playground/approvals.ts";

export const handleAdminCourses: RouteHandler = async (ctx) => {
  const track = /^\/admin\/tracks\/([^/]+)$/.exec(ctx.path);
  const course = /^\/admin\/courses\/([^/]+)(?:\/(publish|unpublish))?$/.exec(
    ctx.path,
  );
  const approval = /^\/admin\/exercise-approvals\/([^/]+)$/.exec(ctx.path);
  const approvals =
    (ctx.path === "/admin/exercise-approvals" &&
      ["GET", "POST"].includes(ctx.method)) ||
    (!!approval && ctx.method === "DELETE");
  const owned =
    approvals ||
    (ctx.path === "/admin/tracks" && ["GET", "POST"].includes(ctx.method)) ||
    (ctx.path === "/admin/tracks/order" && ctx.method === "PUT") ||
    (track &&
      ctx.path !== "/admin/tracks/order" &&
      ["PATCH", "DELETE"].includes(ctx.method)) ||
    (ctx.path === "/admin/courses" && ["GET", "POST"].includes(ctx.method)) ||
    (course &&
      ((!course[2] && ["GET", "PATCH", "DELETE"].includes(ctx.method)) ||
        (course[2] && ctx.method === "POST")));
  if (!owned) return false;
  if (
    !ctx.account ||
    ctx.account.status !== "active" ||
    !isAdmin(ctx.account)
  ) {
    ctx.fail(403, "forbidden", "Admin access required");
    return true;
  }
  try {
    const actor = ctx.account.id;
    if (ctx.path !== "/admin/courses" || ctx.method !== "GET")
      queryFields(ctx.url.searchParams, []);
    const isPublish = Boolean(course?.[2] === "publish");
    const hasBody = Boolean(
      ctx.req.headers["transfer-encoding"] ||
        Number(ctx.req.headers["content-length"] ?? 0) > 0,
    );
    if (
      ["DELETE", "POST"].includes(ctx.method) &&
      (ctx.method === "DELETE" || (course?.[2] && !isPublish)) &&
      hasBody
    )
      throw new AdminInputError(
        400,
        "invalid_request",
        "This operation does not accept a body",
      );
    if (ctx.path === "/admin/exercise-approvals") {
      if (ctx.method === "GET")
        ctx.send(200, await listExerciseApprovals(ctx.db, actor));
      else {
        const result = await approveExercise(
          ctx.db,
          actor,
          await readAdminJson(ctx.req),
        );
        ctx.send(result.created ? 201 : 200, result.approval);
      }
    } else if (approval) {
      ctx.send(
        200,
        await revokeExerciseApproval(
          ctx.db,
          actor,
          decodeURIComponent(approval[1]!),
        ),
      );
    } else if (ctx.path === "/admin/tracks/order")
      ctx.send(
        200,
        await reorderTracks(ctx.db, actor, await readAdminJson(ctx.req)),
      );
    else if (ctx.path === "/admin/tracks") {
      if (ctx.method === "GET") ctx.send(200, await listTracks(ctx.db, actor));
      else
        ctx.send(
          201,
          await mutateTrack(
            ctx.db,
            actor,
            "create",
            null,
            await readAdminJson(ctx.req),
          ),
        );
    } else if (track) {
      const key = opaque(decodeURIComponent(track[1]!), "key", false)!;
      if (ctx.method === "DELETE") {
        await mutateTrack(ctx.db, actor, "delete", key, null);
        ctx.empty(204);
      } else
        ctx.send(
          200,
          await mutateTrack(
            ctx.db,
            actor,
            "update",
            key,
            await readAdminJson(ctx.req),
          ),
        );
    } else if (ctx.path === "/admin/courses") {
      if (ctx.method === "GET")
        ctx.send(200, await listCourses(ctx.db, actor, ctx.url.searchParams));
      else
        ctx.send(
          201,
          await createCourse(ctx.db, actor, await readAdminJson(ctx.req)),
        );
    } else if (course) {
      const id = decodeURIComponent(course[1]!);
      if (course[2]) {
        if (course[2] === "publish") {
          let notifyLearners = false;
          if (hasBody) {
            const raw = await readAdminJson(ctx.req);
            const parsed = object(raw, ["notify_learners"]);
            if (Object.hasOwn(parsed, "notify_learners")) {
              notifyLearners = bool(parsed.notify_learners, "notify_learners");
            }
          }
          const published = await publishCourse(ctx.db, actor, id);
          if (notifyLearners && published.published) {
            const emailNotification = await notifyCoursePublished(ctx.db, actor, {
              id: published.id,
              slug: published.published.slug,
              title: published.published.title,
              description: published.published.description,
              members_only: published.published.members_only,
            });
            ctx.send(200, { ...published, email_notification: emailNotification });
          } else {
            ctx.send(200, published);
          }
        } else {
          ctx.send(200, await unpublishCourse(ctx.db, actor, id));
        }
      }
      else if (ctx.method === "GET")
        ctx.send(200, await getCourse(ctx.db, actor, id));
      else if (ctx.method === "PATCH")
        ctx.send(
          200,
          await saveCourse(ctx.db, actor, id, await readAdminJson(ctx.req)),
        );
      else {
        await deleteCourse(ctx.db, actor, id);
        ctx.empty(204);
      }
    }
    return true;
  } catch (e) {
    if (e instanceof AdminInputError) {
      ctx.fail(e.status, e.code, e.message, e.field);
      return true;
    }
    if (e instanceof URIError) {
      ctx.fail(400, "invalid_request", "Invalid path encoding");
      return true;
    }
    throw e;
  }
};
