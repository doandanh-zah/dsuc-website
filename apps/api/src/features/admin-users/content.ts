import type { RouteDatabase } from "../../routes/types.ts";
import {
  AdminInputError,
  bool,
  integer,
  object,
  text,
  webUrl,
  missing,
} from "./common.ts";
import { withAdminTransaction, writeAudit } from "./audit.ts";

export type ContentTable = "site_stats" | "partners";
export const contentColumns = {
  site_stats: "id::text,value,label_vi,label_en,sort_order,visible",
  partners: "id::text,name,logo_url,url,sort_order,visible",
};
export const contentFields = {
  site_stats: ["value", "label_vi", "label_en", "sort_order", "visible"],
  partners: ["name", "logo_url", "url", "sort_order", "visible"],
};
export function validateContent(
  table: ContentTable,
  input: unknown,
  create = false,
) {
  const fields = contentFields[table];
  const body = object(input, fields, create ? fields : []);
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(body)) {
    if (key === "visible") result[key] = bool(value, key);
    else if (key === "sort_order") result[key] = integer(value, key);
    else if (key === "logo_url" || key === "url")
      result[key] = webUrl(value, key);
    else
      result[key] = text(
        value,
        key,
        key === "value" ? 12 : key === "name" ? 200 : 500,
        false,
        key !== "label_en",
      );
  }
  return result;
}
export async function listContent(db: RouteDatabase, table: ContentTable) {
  return (
    await db.query(
      `SELECT ${contentColumns[table]} FROM ${table} ORDER BY sort_order,id`,
    )
  ).rows;
}
export async function mutateContent(
  db: RouteDatabase,
  actorId: string,
  table: ContentTable,
  operation: "create" | "update" | "delete",
  id: string | null,
  input?: unknown,
) {
  const values =
    operation === "delete"
      ? {}
      : validateContent(table, input, operation === "create");
  return withAdminTransaction(db, actorId, async (client) => {
    // Acquire the content lock before row locks. All entry points share this order.
    const lock = await client.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_xact_lock(hashtextextended($1,0)) AS locked",
      [`dsuc:content:${table}`],
    );
    if (!lock.rows[0]!.locked)
      throw new AdminInputError(
        409,
        "reorder_conflict",
        "Content changed concurrently",
      );
    const before = id
      ? ((
          await client.query(
            `SELECT ${contentColumns[table]} FROM ${table} WHERE id=$1 FOR UPDATE`,
            [id],
          )
        ).rows[0] ?? null)
      : null;
    if (id && !before) missing();
    let after: Record<string, unknown> | null;
    try {
      if (operation === "delete") {
        await client.query(`DELETE FROM ${table} WHERE id=$1`, [id]);
        after = null;
      } else {
        const entries = Object.entries(values),
          params = entries.map(([, value]) => value);
        if (operation === "create")
          after = (
            await client.query(
              `INSERT INTO ${table}(${entries.map(([key]) => key).join(",")}) VALUES(${entries.map((_, i) => `$${i + 1}`).join(",")}) RETURNING ${contentColumns[table]}`,
              params,
            )
          ).rows[0]!;
        else if (!entries.length) after = before;
        else
          after = (
            await client.query(
              `UPDATE ${table} SET ${entries.map(([key], i) => `${key}=$${i + 2}`).join(",")},updated_at=now() WHERE id=$1 RETURNING ${contentColumns[table]}`,
              [id, ...params],
            )
          ).rows[0]!;
      }
    } catch (error) {
      if (
        table === "site_stats" &&
        (error as { code?: string; message?: string }).code === "23514" &&
        (error as Error).message === "max_visible_stats"
      )
        throw new AdminInputError(
          409,
          "max_visible_stats",
          "At most six statistics may be visible",
        );
      throw error;
    }
    if (operation !== "update" || Object.keys(values).length)
      await writeAudit(client, {
        actorId,
        action: operation,
        table,
        recordId: id ?? String(after!.id),
        before,
        after,
      });
    return after;
  });
}
