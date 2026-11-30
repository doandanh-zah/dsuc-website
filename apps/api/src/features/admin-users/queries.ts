import type { Account } from "../../accounts.ts";
import type { RouteDatabase } from "../../routes/types.ts";
import { accountColumns, toAdminUser } from "./audit.ts";
import {
  cursorScope,
  cursorTime,
  decodeCursor,
  encodeCursor,
  invalid,
  pageLimit,
  queryFields,
  uuidPattern,
} from "./common.ts";
import { roleRequest, roleRequestSelect } from "./membership.ts";

export async function listUsers(db: RouteDatabase, params: URLSearchParams) {
  queryFields(params, [
    "q",
    "role",
    "admin",
    "status",
    "department",
    "sort",
    "cursor",
    "limit",
  ]);
  const q = params.get("q") ?? "",
    role = params.get("role"),
    admin = params.get("admin"),
    status = params.get("status"),
    department = params.get("department"),
    sort = params.get("sort") ?? "created_desc";
  if (q.length > 200) invalid("q", "invalid_query", 400);
  if (role !== null && !["community", "member", "mentor"].includes(role))
    invalid("role", "invalid_query", 400);
  if (admin !== null && !["true", "false"].includes(admin))
    invalid("admin", "invalid_query", 400);
  if (status !== null && !["active", "locked"].includes(status))
    invalid("status", "invalid_query", 400);
  if (department !== null && department.length > 1000)
    invalid("department", "invalid_query", 400);
  if (!["created_desc", "last_seen_desc"].includes(sort))
    invalid("sort", "invalid_query", 400);
  const limit = pageLimit(params),
    scope = cursorScope([
      "users",
      q.toLowerCase(),
      role,
      admin,
      status,
      department,
      sort,
    ]),
    cursor = decodeCursor(params.get("cursor"), scope);
  const where = `($1::text='' OR strpos(lower(coalesce(display_name,'')),lower($1))>0 OR strpos(lower(coalesce(email,'')),lower($1))>0 OR strpos(lower(coalesce(handle,'')),lower($1))>0)
    AND ($2::text IS NULL OR role=$2) AND ($3::boolean IS NULL OR (role='member' AND (coalesce(position IN ('president','vice_president','corelead','media_lead'),false) OR EXISTS (SELECT 1 FROM departments d WHERE d.lead_user_id=users.id)))=$3)
    AND ($4::text IS NULL OR status=$4) AND ($5::text IS NULL OR department=$5)`;
  const values = [
    q,
    role,
    admin === null ? null : admin === "true",
    status,
    department,
  ];
  const sortExpr =
    sort === "last_seen_desc"
      ? "coalesce(last_seen_at, '1970-01-01T00:00:00Z'::timestamptz)"
      : "created_at";
  const orderSql =
    sort === "last_seen_desc"
      ? "ORDER BY last_seen_at DESC NULLS LAST, id DESC"
      : "ORDER BY created_at DESC, id DESC";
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
      await c.query<Account & { cursor_at: string; featured: boolean }>(
        `SELECT ${accountColumns},EXISTS(SELECT 1 FROM featured_members f WHERE f.user_id=users.id) AS featured,
        ${cursorTime(sortExpr)} AS cursor_at FROM users WHERE ${where}
      AND ($6::timestamptz IS NULL OR (${sortExpr},id)<($6,$7::uuid)) ${orderSql} LIMIT $8`,
        [...values, cursor?.at ?? null, cursor?.id ?? null, limit + 1],
      )
    ).rows;
    await c.query("COMMIT");
    const items = rows.slice(0, limit),
      last = items.at(-1);
    return {
      items: items.map((row) => toAdminUser(row, row.featured)),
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
function parseIsoTimestamp(raw: string | null, field: string): string | null {
  if (raw === null) return null;
  if (
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(
      raw,
    ) ||
    !Number.isFinite(Date.parse(raw))
  )
    invalid(field, "invalid_query", 400);
  const date = raw.slice(0, 10);
  if (
    date.startsWith("0000-") ||
    new Date(date + "T00:00:00Z").toISOString().slice(0, 10) !== date
  )
    invalid(field, "invalid_query", 400);
  return raw;
}

export async function listAudit(db: RouteDatabase, params: URLSearchParams) {
  queryFields(params, [
    "cursor",
    "limit",
    "via_agent",
    "actor_user_id",
    "table_name",
    "action",
    "since",
    "until",
  ]);
  const rawViaAgent = params.get("via_agent");
  let viaAgent: boolean | null = null;
  if (rawViaAgent !== null) {
    if (rawViaAgent === "1" || rawViaAgent === "true") viaAgent = true;
    else if (rawViaAgent === "0" || rawViaAgent === "false") viaAgent = false;
    else invalid("via_agent", "invalid_query", 400);
  }
  const actorUserId = params.get("actor_user_id");
  if (actorUserId !== null && !uuidPattern.test(actorUserId))
    invalid("actor_user_id", "invalid_query", 400);
  const tableName = params.get("table_name");
  if (tableName !== null && (!tableName || tableName.length > 100))
    invalid("table_name", "invalid_query", 400);
  const action = params.get("action");
  if (action !== null && (!action || action.length > 100))
    invalid("action", "invalid_query", 400);
  const since = parseIsoTimestamp(params.get("since"), "since");
  const until = parseIsoTimestamp(params.get("until"), "until");

  const limit = pageLimit(params),
    scope = cursorScope([
      "audit_log",
      viaAgent,
      actorUserId?.toLowerCase() ?? null,
      tableName,
      action,
      since,
      until,
    ]),
    cursor = decodeCursor(params.get("cursor"), scope);
  const rows = (
    await db.query(
      `SELECT a.id::text,a.actor_user_id::text,a.action,a.table_name,a.record_id,a.before,a.after,a.created_at,
    c.id::text AS via_client_id,c.client_name AS via_client_name,
    ${cursorTime("a.created_at")} AS cursor_at FROM audit_log a LEFT JOIN oauth_clients c ON c.id=a.via_client_id
    WHERE ($1::boolean IS NULL OR (a.via_client_id IS NOT NULL)=$1)
      AND ($2::uuid IS NULL OR a.actor_user_id=$2)
      AND ($3::text IS NULL OR a.table_name=$3)
      AND ($4::text IS NULL OR a.action=$4)
      AND ($5::timestamptz IS NULL OR a.created_at >= $5)
      AND ($6::timestamptz IS NULL OR a.created_at <= $6)
      AND ($7::timestamptz IS NULL OR (a.created_at,a.id)<($7,$8::uuid))
    ORDER BY a.created_at DESC,a.id DESC LIMIT $9`,
      [
        viaAgent,
        actorUserId,
        tableName,
        action,
        since,
        until,
        cursor?.at ?? null,
        cursor?.id ?? null,
        limit + 1,
      ],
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
