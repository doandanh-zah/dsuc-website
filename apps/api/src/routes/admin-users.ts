import { isAdmin } from "../accounts.ts";
import type { RouteHandler } from "./types.ts";
import {
  AdminInputError,
  invalid,
  opaque,
  readAdminJson,
  uuidPattern,
} from "../features/admin-users/common.ts";
import {
  createDepartment,
  createUser,
  decideRoleRequest,
  deleteDepartment,
  listDepartments,
  patchDepartment,
  patchUser,
  setLocked,
} from "../features/admin-users/membership.ts";
import {
  listAudit,
  listRoleRequests,
  listUsers,
} from "../features/admin-users/queries.ts";
import {
  listContent,
  mutateContent,
  type ContentTable,
} from "../features/admin-users/content.ts";
import {
  adminSchema,
  listTable,
  mutateTable,
} from "../features/admin-users/tables.ts";
import { resolveSolanaNft } from "../features/admin-users/nft.ts";

export const handleAdminUsers: RouteHandler = async (ctx) => {
  const user = /^\/admin\/users\/([^/]+)(?:\/(lock|unlock))?$/.exec(ctx.path);
  const decision = /^\/admin\/role-requests\/([^/]+)\/(approve|reject)$/.exec(
    ctx.path,
  );
  const department = /^\/admin\/departments\/([^/]+)$/.exec(ctx.path);
  const content = /^\/admin\/(site_stats|partners)(?:\/([^/]+))?$/.exec(
    ctx.path,
  );
  const table = /^\/admin\/tables\/([^/]+)(?:\/([^/]+))?$/.exec(ctx.path);
  const owned =
    (ctx.path === "/admin/users" && ["GET", "POST"].includes(ctx.method)) ||
    (user &&
      ((!user[2] && ctx.method === "PATCH") ||
        (user[2] && ctx.method === "POST"))) ||
    (ctx.path === "/admin/role-requests" && ctx.method === "GET") ||
    (decision && ctx.method === "POST") ||
    (ctx.path === "/admin/departments" &&
      ["GET", "POST"].includes(ctx.method)) ||
    (department && ["PATCH", "DELETE"].includes(ctx.method)) ||
    (ctx.path === "/admin/audit-log" && ctx.method === "GET") ||
    (ctx.path === "/admin/schema" && ctx.method === "GET") ||
    (ctx.path === "/admin/nft/resolve" && ctx.method === "POST") ||
    (content &&
      ((!content[2] && ["GET", "POST"].includes(ctx.method)) ||
        (content[2] && ["PATCH", "DELETE"].includes(ctx.method)))) ||
    (table &&
      ((!table[2] && ["GET", "POST"].includes(ctx.method)) ||
        (table[2] && ["PATCH", "DELETE"].includes(ctx.method))));
  if (!owned) return false;
  if (
    !ctx.account ||
    ctx.account.status !== "active" ||
    !isAdmin(ctx.account)
  ) {
    ctx.fail(403, "forbidden", "Admin access required");
    return true;
  }
  const actorId = ctx.account.id;
  try {
    const requireId = (raw: string) => {
      const id = decodeURIComponent(raw);
      if (!uuidPattern.test(id))
        throw new AdminInputError(404, "not_found", "Resource not found");
      return id;
    };
    if (
      ctx.method === "DELETE" &&
      reqHasBody(
        ctx.req.headers["content-length"],
        ctx.req.headers["transfer-encoding"],
      )
    )
      throw new AdminInputError(
        400,
        "invalid_request",
        "DELETE does not accept a body",
      );
    if (ctx.path === "/admin/users")
      ctx.send(
        ctx.method === "GET" ? 200 : 201,
        ctx.method === "GET"
          ? await listUsers(ctx.db, ctx.url.searchParams)
          : await createUser(ctx.db, actorId, await readAdminJson(ctx.req)),
      );
    else if (user) {
      const id = requireId(user[1]!);
      ctx.send(
        200,
        user[2]
          ? await setLocked(
              ctx.db,
              actorId,
              id,
              user[2] === "lock",
              await readAdminJson(ctx.req),
            )
          : await patchUser(ctx.db, actorId, id, await readAdminJson(ctx.req)),
      );
    } else if (ctx.path === "/admin/role-requests")
      ctx.send(200, await listRoleRequests(ctx.db, ctx.url.searchParams));
    else if (ctx.path === "/admin/nft/resolve")
      ctx.send(200, await resolveSolanaNft(await readAdminJson(ctx.req)));
    else if (decision)
      ctx.send(
        200,
        await decideRoleRequest(
          ctx.db,
          actorId,
          requireId(decision[1]!),
          decision[2] === "approve",
          await readAdminJson(ctx.req),
        ),
      );
    else if (ctx.path === "/admin/departments")
      ctx.send(
        ctx.method === "GET" ? 200 : 201,
        ctx.method === "GET"
          ? await listDepartments(ctx.db)
          : await createDepartment(
              ctx.db,
              actorId,
              await readAdminJson(ctx.req),
            ),
      );
    else if (department) {
      const key = opaque(decodeURIComponent(department[1]!), "key", false)!;
      if (ctx.method === "DELETE") {
        await deleteDepartment(ctx.db, actorId, key);
        ctx.empty(204);
      } else
        ctx.send(
          200,
          await patchDepartment(
            ctx.db,
            actorId,
            key,
            await readAdminJson(ctx.req),
          ),
        );
    } else if (ctx.path === "/admin/audit-log")
      ctx.send(200, await listAudit(ctx.db, ctx.url.searchParams));
    else if (ctx.path === "/admin/schema")
      ctx.send(200, await adminSchema(ctx.db));
    else if (content) {
      const name = content[1] as ContentTable,
        id = content[2] ? requireId(content[2]) : null;
      if (ctx.method === "GET") ctx.send(200, await listContent(ctx.db, name));
      else {
        const op =
          ctx.method === "POST"
            ? "create"
            : ctx.method === "PATCH"
              ? "update"
              : "delete";
        const result = await mutateContent(
          ctx.db,
          actorId,
          name,
          op,
          id,
          op === "delete" ? undefined : await readAdminJson(ctx.req),
        );
        if (op === "delete") ctx.empty(204);
        else ctx.send(op === "create" ? 201 : 200, result);
      }
    } else if (table) {
      const name = decodeURIComponent(table[1]!);
      const id = table[2] ? decodeURIComponent(table[2]) : null;
      if (id !== null) {
        if (name === "tracks") opaque(id, "id", false);
        else if (!uuidPattern.test(id))
          throw new AdminInputError(404, "not_found", "Resource not found");
      }
      if (ctx.method === "GET")
        ctx.send(200, await listTable(ctx.db, name, ctx.url.searchParams));
      else {
        const op =
          ctx.method === "POST"
            ? "create"
            : ctx.method === "PATCH"
              ? "update"
              : "delete";
        const result = await mutateTable(
          ctx.db,
          actorId,
          name,
          op,
          id,
          op === "delete" ? undefined : await readAdminJson(ctx.req),
        );
        if (op === "delete") ctx.empty(204);
        else ctx.send(op === "create" ? 201 : 200, result);
      }
    } else invalid("path");
  } catch (error) {
    if (!(error instanceof AdminInputError)) throw error;
    if (error.status === 400) {
      ctx.res.setHeader("Connection", "close");
      ctx.req.resume();
    }
    ctx.fail(error.status, error.code, error.message, error.field);
  }
  return true;
};
function reqHasBody(length: string | undefined, transfer: string | undefined) {
  return Number(length ?? 0) > 0 || transfer !== undefined;
}
