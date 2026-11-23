import { toMe, type Account } from "../../accounts.ts";
import type { RouteDatabase } from "../../routes/types.ts";
import { accountColumns } from "./audit.ts";
import {
  cursorScope,
  cursorTime,
  decodeCursor,
  encodeCursor,
  invalid,
  pageLimit,
  queryFields,
} from "./common.ts";
import { roleRequest, roleRequestSelect } from "./membership.ts";

export async function listUsers(db: RouteDatabase, params: URLSearchParams) {
  queryFields(params, [
    "q",
    "role",
    "admin",
    "status",
    "department",
    "cursor",
    "limit",
  ]);
  const q = params.get("q") ?? "",
    role = params.get("role"),
    admin = params.get("admin"),
    status = params.get("status"),
    department = params.get("department");
  if (q.length > 200) invalid("q", "invalid_query", 400);
  if (role !== null && !["community", "member", "mentor"].includes(role))
    invalid("role", "invalid_query", 400);
  if (admin !== null && !["true", "false"].includes(admin))
    invalid("admin", "invalid_query", 400);
  if (status !== null && !["active", "locked"].includes(status))
    invalid("status", "invalid_query", 400);
  if (department !== null && department.length > 1000)
    invalid("department", "invalid_query", 400);
  const limit = pageLimit(params),
    scope = cursorScope([
      "users",
      q.toLowerCase(),
      role,
      admin,
      status,
      department,
    ]),
    cursor = decodeCursor(params.get("cursor"), scope);
  const where = `($1::text='' OR strpos(lower(coalesce(display_name,'')),lower($1))>0 OR strpos(lower(coalesce(email,'')),lower($1))>0 OR strpos(lower(coalesce(handle,'')),lower($1))>0)
    AND ($2::text IS NULL OR role=$2) AND ($3::boolean IS NULL OR (role='member' AND coalesce(position IN ('president','vice_president','corelead'),false))=$3)
    AND ($4::text IS NULL OR status=$4) AND ($5::text IS NULL OR department=$5)`;
  const values = [
    q,
    role,
    admin === null ? null : admin === "true",
    status,
    department,
  ];
  const c = await db.connect();
  try {
    await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const total = (
      await c.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM users WHERE ${where}`,
        values,
      )
    ).rows[0]!.n;
    const rows = (
      await c.query<Account & { cursor_at: string }>(
        `SELECT ${accountColumns},${cursorTime("created_at")} AS cursor_at FROM users WHERE ${where}
      AND ($6::timestamptz IS NULL OR (created_at,id)<($6,$7::uuid)) ORDER BY created_at DESC,id DESC LIMIT $8`,
        [...values, cursor?.at ?? null, cursor?.id ?? null, limit + 1],
      )
    ).rows;
    await c.query("COMMIT");
    const items = rows.slice(0, limit),
      last = items.at(-1);
    return {
      items: items.map(toMe),
      next_cursor:
        rows.length > limit && last ? encodeCursor(scope, last) : null,
      total,
    };
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
export async function listRoleRequests(
  db: RouteDatabase,
  params: URLSearchParams,
) {
  queryFields(params, ["status", "cursor"]);
  const status = params.get("status");
  if (status !== null && !["pending", "approved", "rejected"].includes(status))
    invalid("status", "invalid_query", 400);
  const scope = cursorScope(["role_requests", status]),
    cursor = decodeCursor(params.get("cursor"), scope),
    limit = 20,
    c = await db.connect();
  try {
    await c.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const counts = { pending: 0, approved: 0, rejected: 0 };
    for (const row of (
      await c.query<{ status: keyof typeof counts; n: number }>(
        "SELECT status,count(*)::int AS n FROM role_requests GROUP BY status",
      )
    ).rows)
      counts[row.status] = row.n;
    const rows = (
      await c.query(
        roleRequestSelect.replace(
          "SELECT r.*",
          `SELECT ${cursorTime("r.created_at")} AS cursor_at,r.*`,
        ) +
          `
      WHERE ($1::text IS NULL OR r.status=$1) AND ($2::timestamptz IS NULL OR (r.created_at,r.id)<($2,$3::uuid))
      ORDER BY r.created_at DESC,r.id DESC LIMIT $4`,
        [status, cursor?.at ?? null, cursor?.id ?? null, limit + 1],
      )
    ).rows;
    await c.query("COMMIT");
    const items = rows.slice(0, limit),
      last = items.at(-1);
    return {
      items: items.map(roleRequest),
      next_cursor:
        rows.length > limit && last
          ? encodeCursor(scope, { id: last.id, cursor_at: last.cursor_at })
          : null,
      counts,
    };
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
}
export async function listAudit(db: RouteDatabase, params: URLSearchParams) {
  queryFields(params, ["cursor", "limit"]);
  const limit = pageLimit(params),
    scope = cursorScope("audit_log"),
    cursor = decodeCursor(params.get("cursor"), scope);
  const rows = (
    await db.query(
      `SELECT a.id::text,a.actor_user_id::text,a.action,a.table_name,a.record_id,a.before,a.after,a.created_at,
    c.id::text AS via_client_id,c.client_name AS via_client_name,
    ${cursorTime("a.created_at")} AS cursor_at FROM audit_log a LEFT JOIN oauth_clients c ON c.id=a.via_client_id
    WHERE ($1::timestamptz IS NULL OR (a.created_at,a.id)<($1,$2::uuid)) ORDER BY a.created_at DESC,a.id DESC LIMIT $3`,
      [cursor?.at ?? null, cursor?.id ?? null, limit + 1],
    )
  ).rows;
  const items = rows.slice(0, limit),
    last = items.at(-1);
  return {
    items: items.map(
      ({
        cursor_at: _at,
        created_at,
        via_client_id,
        via_client_name,
        ...row
      }) => ({
        ...row,
        created_at: new Date(created_at).toISOString(),
        via_agent: via_client_id
          ? { client_id: via_client_id, client_name: via_client_name }
          : null,
      }),
    ),
    next_cursor:
      rows.length > limit && last
        ? encodeCursor(scope, { id: last.id, cursor_at: last.cursor_at })
        : null,
  };
}
