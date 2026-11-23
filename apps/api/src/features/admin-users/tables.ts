import type { RouteDatabase } from "../../routes/types.ts";
import {
  AdminInputError,
  cursorScope,
  cursorTime,
  decodeCursor,
  encodeCursor,
  invalid,
  pageLimit,
  queryFields,
} from "./common.ts";
import { mutateContent, contentFields } from "./content.ts";
import {
  tableAdapter,
  type AdminField,
  type AdminTableName,
} from "./table-adapters.ts";

type Spec = {
  pk: "id" | "key";
  time: "created_at" | "updated_at";
  fields: readonly AdminField[];
};
const field = (
  name: string,
  type = "text",
  required = false,
  options?: string[],
): AdminField => ({
  name,
  type,
  required,
  editable: false,
  ...(options ? { options } : {}),
});
const base = [field("id", "uuid"), field("created_at", "datetime")],
  updated = field("updated_at", "datetime");
export const specs: Record<AdminTableName, Spec> = {
  site_stats: {
    pk: "id",
    time: "updated_at",
    fields: [
      ...base,
      field("value", "text", true),
      field("label_vi", "text", true),
      field("label_en", "text", true),
      field("sort_order", "number", true),
      field("visible", "bool", true),
      updated,
    ],
  },
  partners: {
    pk: "id",
    time: "updated_at",
    fields: [
      ...base,
      field("name", "text", true),
      field("logo_url", "text", true),
      field("url", "text", true),
      field("sort_order", "number", true),
      field("visible", "bool", true),
      updated,
    ],
  },
  badges: {
    pk: "id",
    time: "updated_at",
    fields: [
      ...base,
      field("name", "text", true),
      field("description"),
      field("icon_url"),
      field("icon", "enum", true, [
        "award",
        "sparkle",
        "users",
        "code",
        "star",
      ]),
      field("tone", "enum", true, [
        "blue",
        "purple",
        "gold",
        "teal",
        "graphite",
      ]),
      field("mode", "enum", true, ["auto", "manual"]),
      field("conditions", "json"),
      field("award_existing", "bool"),
      field("default_note"),
      field("public", "bool"),
      field("notify", "bool"),
      field("hidden", "bool"),
      updated,
    ],
  },
  user_badges: {
    pk: "id",
    time: "created_at",
    fields: [
      field("id", "uuid"),
      field("badge_id", "uuid", true),
      field("user_id", "uuid", true),
      field("awarded_at", "datetime"),
      field("awarded_by", "uuid"),
      field("note"),
      field("revoked_at", "datetime"),
      field("revoked_by", "uuid"),
      field("revoke_reason"),
    ],
  },
  tracks: {
    pk: "key",
    time: "updated_at",
    fields: [
      field("id"),
      field("key", "text", true),
      field("title", "text", true),
      field("description"),
      field("sort_order", "number"),
      field("created_at", "datetime"),
      updated,
    ],
  },
  courses: {
    pk: "id",
    time: "updated_at",
    fields: [
      ...base,
      field("slug", "text", true),
      field("track_key"),
      field("status", "enum", true, ["draft", "published", "hidden"]),
      field("draft", "json"),
      field("published", "json"),
      field("published_at", "datetime"),
      updated,
    ],
  },
  chapters: {
    pk: "id",
    time: "created_at",
    fields: [
      ...base,
      field("course_id", "uuid", true),
      field("title", "text", true),
      field("sort_order", "number", true),
      field("visible", "bool"),
    ],
  },
  lessons: {
    pk: "id",
    time: "created_at",
    fields: [
      ...base,
      field("course_id", "uuid", true),
      field("chapter_id", "uuid", true),
      field("title", "text", true),
      field("kind", "enum", true, [
        "video",
        "reading",
        "slide",
        "quiz",
        "test",
      ]),
      field("content", "json"),
      field("sort_order", "number", true),
      field("visible", "bool"),
    ],
  },
  questions: {
    pk: "id",
    time: "created_at",
    fields: [
      ...base,
      field("lesson_id", "uuid"),
      field("prompt", "text", true),
      field("kind", "enum", true, ["choice", "multi_choice", "text", "code"]),
      field("options", "json"),
      field("correct_answer", "json"),
      field("explanation"),
      field("sort_order", "number"),
      field("shuffle_options", "bool"),
    ],
  },
  tests: {
    pk: "id",
    time: "created_at",
    fields: [
      ...base,
      field("course_id", "uuid", true),
      field("chapter_id", "uuid"),
      field("title", "text", true),
      field("time_limit_minutes", "number"),
      field("pass_percent", "number"),
      field("max_attempts", "number"),
      field("cooldown_minutes", "number"),
      field("is_final", "bool"),
      field("shuffle_questions", "bool"),
      field("questions_per_attempt", "number"),
      field("attempt_count", "number"),
      field("questions_snapshot", "json"),
    ],
  },
  exercises: {
    pk: "id",
    time: "created_at",
    fields: [
      ...base,
      field("lesson_id", "uuid"),
      field("title", "text", true),
      field("cluster", "enum", true, ["devnet"]),
      field("program_id"),
      field("public_config", "json"),
      field("official_tests", "json"),
      field("solution_files", "json"),
    ],
  },
};
function safeName(name: string): AdminTableName {
  if (!Object.hasOwn(specs, name))
    throw new AdminInputError(
      404,
      "table_not_allowed",
      "Table is not available",
    );
  return name as AdminTableName;
}
function tableTime(name: AdminTableName) {
  return name === "user_badges" ? "awarded_at" : specs[name].time;
}
function sqlColumn(name: AdminTableName, key: string) {
  // Explicit domain projection expressions; never interpolate a client field.
  if (name === "courses") {
    const projected: Record<string, string> = {
      title: "(draft->>'title')",
      description: "(draft->>'description')",
      cover_url: "(draft->>'cover_url')",
      certificate: "(draft->>'certificate')",
      sequential: "(draft->>'sequential')",
      members_only: "(draft->>'members_only')",
      chapters: "(draft->>'chapters')",
      base_updated_at: `to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`,
    };
    if (Object.hasOwn(projected, key)) return projected[key]!;
  }
  if (name === "tests" && key === "attempt_count")
    return "(SELECT count(*)::int FROM test_attempts a WHERE a.test_id=tests.id)";
  return name === "tracks" && key === "id" ? "key" : key;
}
function fields(name: AdminTableName) {
  const adapter = tableAdapter(name);
  if (adapter) return adapter.fields;
  return specs[name].fields.map((f) => ({
    ...f,
    editable:
      (name === "site_stats" || name === "partners") &&
      contentFields[name].includes(f.name),
  }));
}
export async function adminSchema(db: RouteDatabase) {
  const tables = [];
  for (const name of Object.keys(specs) as AdminTableName[]) {
    const row_count = (
      await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM ${name}`)
    ).rows[0]!.n;
    tables.push({ name, fields: fields(name), row_count });
  }
  return { tables };
}
export async function listTable(
  db: RouteDatabase,
  table: string,
  params: URLSearchParams,
) {
  const name = safeName(table),
    spec = specs[name],
    time = tableTime(name),
    pk = spec.pk;
  queryFields(params, ["q", "cursor", "limit"], true);
  const q = params.get("q") ?? "";
  if (q.length > 200) invalid("q", "invalid_query", 400);
  const values: unknown[] = [q],
    where: string[] = [];
  const queryableFields =
    name === "courses"
      ? [
          ...spec.fields,
          ...fields(name).filter(
            (f) => !spec.fields.some((raw) => raw.name === f.name),
          ),
        ]
      : spec.fields;
  const searchable = queryableFields.filter((f) =>
    ["text", "uuid", "enum"].includes(f.type),
  );
  where.push(
    `($1::text='' OR ${searchable.map((f) => `strpos(lower(coalesce(${sqlColumn(name, f.name)}::text,'')),lower($1))>0`).join(" OR ")})`,
  );
  const filters: Record<string, string> = {};
  for (const [key, value] of params) {
    const m = /^filter\[([a-z_]+)\]$/.exec(key);
    if (!m) continue;
    const fieldName = m[1]!;
    if (
      !queryableFields.some((f) => f.name === fieldName) ||
      value.length > 2000
    )
      invalid(key, "invalid_query", 400);
    filters[fieldName] = value;
    values.push(value);
    where.push(`${sqlColumn(name, fieldName)}::text=$${values.length}`);
  }
  const scope = cursorScope([
      name,
      q.toLowerCase(),
      Object.entries(filters).sort(([a], [b]) => a.localeCompare(b)),
    ]),
    cursor = decodeCursor(params.get("cursor"), scope, pk !== "key"),
    limit = pageLimit(params);
  const client = await db.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const total = (
      await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM ${name} WHERE ${where.join(" AND ")}`,
        values,
      )
    ).rows[0]!.n;
    const n = values.length;
    const columns = spec.fields
      .map((f) =>
        name === "tracks" && f.name === "id"
          ? "key AS id"
          : name === "tests" && f.name === "attempt_count"
            ? `${sqlColumn(name, f.name)} AS attempt_count`
            : f.name,
      )
      .join(",");
    const rows = (
      await client.query(
        `SELECT ${columns},${cursorTime(time)} AS cursor_at FROM ${name} WHERE ${where.join(" AND ")}
      AND ($${n + 1}::timestamptz IS NULL OR (${time},${pk})<($${n + 1},$${n + 2}::${pk === "id" ? "uuid" : "text"})) ORDER BY ${time} DESC,${pk} DESC LIMIT $${n + 3}`,
        [...values, cursor?.at ?? null, cursor?.id ?? null, limit + 1],
      )
    ).rows;
    await client.query("COMMIT");
    const items = rows.slice(0, limit),
      last = items.at(-1);
    return {
      items: items.map(
        ({ cursor_at: _at, ...row }) =>
          tableAdapter(name)?.projectRow?.(row) ?? row,
      ),
      next_cursor:
        rows.length > limit && last
          ? encodeCursor(scope, { id: last.id, cursor_at: last.cursor_at })
          : null,
      total,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
export async function mutateTable(
  db: RouteDatabase,
  actorId: string,
  table: string,
  operation: "create" | "update" | "delete",
  id: string | null,
  input?: unknown,
) {
  const name = safeName(table);
  if (name === "site_stats" || name === "partners")
    return mutateContent(db, actorId, name, operation, id, input);
  const adapter = tableAdapter(name);
  if (!adapter)
    throw new AdminInputError(
      409,
      "table_read_only",
      "Use the dedicated domain workflow until its validated table adapter is available",
    );
  return adapter.mutate({ db, actorId, operation, id, input });
}
