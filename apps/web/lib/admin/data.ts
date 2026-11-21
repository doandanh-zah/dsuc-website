// Admin · "Dữ liệu (CRUD)": generic editor for the allowlisted tables. Follows the Backend contract
// in contracts/openapi.yaml (docs/ENDPOINTS.md "Admin"):
//
//   GET    /admin/schema                 -> AdminSchema { tables: [{ name, fields: [{ name, type, required, editable }] }] }
//   GET    /admin/tables/{table}?cursor=&limit=   -> { items: AdminRecord[], next_cursor }
//   POST   /admin/tables/{table}         body: AdminRecord  -> 201 AdminRecord
//   PATCH  /admin/tables/{table}/{id}    body: partial AdminRecord -> AdminRecord
//   DELETE /admin/tables/{table}/{id}    -> 204
//
// Columns and form fields come from the schema. The contract does not (yet) carry what the Figma
// screen (74:1169) shows, so these are read only when present and asked of Backend in
// docs/STATUS-fe.md: per field `options` (enum values), `unique`, `label`; per table `row_count`;
// per page `total`; and the list query `q` and `filter[<field>]=<value>`. Until the server applies
// them, search and filter also run in the browser over the rows already loaded.
//
// The server validates every field per table (422 with { error: { code, message } }), keeps the
// homepage invariants (at most six visible stats…), refuses unknown tables (404) and audits each write.

import type { ApiFetch } from "@/lib/api/client";
import { isRecord, text } from "./parse";

export type FieldKind = "uuid" | "text" | "longtext" | "number" | "integer" | "enum" | "bool" | "datetime" | "json" | "url";

export type AdminField = {
  name: string;
  kind: FieldKind;
  /** The type as the server wrote it, shown under the column name. */
  type: string;
  required: boolean;
  editable: boolean;
  /** Allowed values of an enum (optional in the contract). */
  options: string[] | null;
  unique: boolean;
  label: string | null;
};

export type AdminTable = { name: string; fields: AdminField[]; row_count: number | null };

export type AdminRow = Record<string, unknown> & { id: string };

export type AdminPage = { items: AdminRow[]; next_cursor: string | null; total: number | null };

export const DATA_PATHS = {
  schema: "/admin/schema",
  list: (table: string, opts: { cursor?: string | null; limit?: number; q?: string; filter?: { field: string; value: string } | null } = {}) => {
    const params = new URLSearchParams();
    if (opts.cursor) params.set("cursor", opts.cursor);
    params.set("limit", String(opts.limit ?? DATA_PAGE_SIZE));
    if (opts.q?.trim()) params.set("q", opts.q.trim());
    if (opts.filter) params.set(`filter[${opts.filter.field}]`, opts.filter.value);
    return `/admin/tables/${encodeURIComponent(table)}?${params}`;
  },
  item: (table: string, rowId: string) => `/admin/tables/${encodeURIComponent(table)}/${encodeURIComponent(rowId)}`,
} as const;

export const DATA_PAGE_SIZE = 20;

/* ---------- schema ---------- */

const KIND_ALIASES: Record<string, FieldKind> = {
  uuid: "uuid",
  id: "uuid",
  string: "text",
  text: "text",
  varchar: "text",
  longtext: "longtext",
  markdown: "longtext",
  number: "number",
  float: "number",
  decimal: "number",
  integer: "integer",
  int: "integer",
  enum: "enum",
  bool: "bool",
  boolean: "bool",
  datetime: "datetime",
  timestamp: "datetime",
  "date-time": "datetime",
  date: "datetime",
  json: "json",
  jsonb: "json",
  object: "json",
  array: "json",
  url: "url",
  uri: "url",
};

export function fieldKind(type: string): FieldKind {
  return KIND_ALIASES[type.trim().toLowerCase()] ?? "text";
}

function parseField(v: unknown): AdminField | null {
  if (!isRecord(v)) return null;
  const name = text(v.name);
  const type = text(v.type);
  if (!name || !type) return null;
  const options = Array.isArray(v.options) ? v.options.filter((o): o is string => typeof o === "string" && o !== "") : null;
  return {
    name,
    type,
    kind: fieldKind(type),
    required: v.required === true,
    editable: v.editable !== false,
    options: options && options.length > 0 ? options : null,
    unique: v.unique === true,
    label: text(v.label),
  };
}

export function parseSchema(v: unknown): AdminTable[] {
  if (!isRecord(v) || !Array.isArray(v.tables)) return [];
  return v.tables.flatMap((t) => {
    if (!isRecord(t)) return [];
    const name = text(t.name);
    if (!name || !Array.isArray(t.fields)) return [];
    const fields = t.fields.map(parseField).filter((f): f is AdminField => f !== null && f.name !== "id");
    const count = typeof t.row_count === "number" && Number.isFinite(t.row_count) ? Math.max(0, Math.floor(t.row_count)) : null;
    return [{ name, fields, row_count: count }];
  });
}

/* ---------- rows ---------- */

export function parseRow(v: unknown): AdminRow | null {
  if (!isRecord(v)) return null;
  const rowId = typeof v.id === "number" ? String(v.id) : text(v.id);
  return rowId ? { ...v, id: rowId } : null;
}

export function parsePage(v: unknown): AdminPage {
  if (!isRecord(v)) return { items: [], next_cursor: null, total: null };
  const items = Array.isArray(v.items) ? v.items.map(parseRow).filter((r): r is AdminRow => r !== null) : [];
  const total = typeof v.total === "number" && Number.isFinite(v.total) ? Math.max(0, Math.floor(v.total)) : null;
  return { items, next_cursor: text(v.next_cursor), total };
}

export function dataApi(fetcher: ApiFetch) {
  const row = (v: unknown) => {
    const r = parseRow(v);
    if (!r) throw new Error("Phản hồi từ máy chủ không hợp lệ.");
    return r;
  };
  return {
    schema: async () => parseSchema(await fetcher(DATA_PATHS.schema)),
    list: async (table: string, opts: Parameters<typeof DATA_PATHS.list>[1] = {}) => parsePage(await fetcher(DATA_PATHS.list(table, opts))),
    create: async (table: string, record: Record<string, unknown>) =>
      row(await fetcher(`/admin/tables/${encodeURIComponent(table)}`, { method: "POST", body: JSON.stringify(record) })),
    update: async (table: string, rowId: string, patch: Record<string, unknown>) =>
      row(await fetcher(DATA_PATHS.item(table, rowId), { method: "PATCH", body: JSON.stringify(patch) })),
    remove: async (table: string, rowId: string) => {
      await fetcher(DATA_PATHS.item(table, rowId), { method: "DELETE" });
    },
  };
}

/* ---------- display ---------- */

/** "3f2a…91c0" for ids longer than 12 characters. */
export function shortId(value: string): string {
  return value.length > 12 ? `${value.slice(0, 4)}…${value.slice(-4)}` : value;
}

/**
 * Fields shown as table columns (Figma: title, track, level, published, updated_at): the first
 * `max` short editable fields, unique keys such as slug left to the form when space is short,
 * then `updated_at` when the table has it.
 */
export function listColumns(fields: readonly AdminField[], max = 4): AdminField[] {
  const short = fields.filter((f) => f.kind !== "json" && f.kind !== "longtext" && f.name !== "updated_at");
  const preferred = short.filter((f) => !f.unique || short.length <= max);
  const picked = (preferred.length >= Math.min(max, short.length) ? preferred : short).slice(0, max);
  const updated = fields.find((f) => f.name === "updated_at");
  return updated ? [...picked, updated] : picked;
}

/** The field used as the card title on mobile: the first text field, else none. */
export function titleField(fields: readonly AdminField[]): AdminField | null {
  return fields.find((f) => f.kind === "text") ?? null;
}

/** Fields that can drive the "Lọc" control. */
export function filterFields(fields: readonly AdminField[]): AdminField[] {
  return fields.filter((f) => f.kind === "bool" || f.kind === "enum");
}

/** Values offered for a filter: enum options, true/false, or the distinct values loaded so far. */
export function filterValues(field: AdminField, rows: readonly AdminRow[]): string[] {
  if (field.kind === "bool") return ["true", "false"];
  if (field.options) return field.options;
  return [...new Set(rows.map((r) => r[field.name]).filter((v): v is string => typeof v === "string" && v !== ""))].sort();
}

function plain(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
}

/** Browser-side search and filter over loaded rows (the server may already have applied them). */
export function matchRows(
  rows: readonly AdminRow[],
  fields: readonly AdminField[],
  q: string,
  filter: { field: string; value: string } | null,
): AdminRow[] {
  const needle = plain(q.trim());
  const searchable = fields.filter((f) => f.kind === "text" || f.kind === "enum" || f.kind === "url" || f.kind === "longtext");
  return rows.filter((r) => {
    if (filter && String(r[filter.field]) !== filter.value) return false;
    if (!needle) return true;
    return [r.id, ...searchable.map((f) => r[f.name])].some((v) => typeof v === "string" && plain(v).includes(needle));
  });
}

/* ---------- form ---------- */

/** Every field as the text the form edits; bools stay booleans. */
export type RowForm = Record<string, string | boolean>;

export function initialForm(fields: readonly AdminField[], row: AdminRow | null): RowForm {
  const form: RowForm = {};
  for (const f of fields) {
    const v = row?.[f.name];
    if (f.kind === "bool") form[f.name] = v === true;
    else if (f.kind === "json") form[f.name] = v === undefined || v === null ? "" : JSON.stringify(v);
    else form[f.name] = v === undefined || v === null ? "" : String(v);
  }
  return form;
}

export type FormErrors = Record<string, string>;

/**
 * Checks what the browser can: required, number, JSON syntax, enum values, http(s) URLs, and
 * `unique` against the rows already loaded (the server checks the whole table).
 */
export function validateForm(fields: readonly AdminField[], form: RowForm, rows: readonly AdminRow[], editingId: string | null): FormErrors {
  const errors: FormErrors = {};
  for (const f of fields) {
    if (!f.editable) continue;
    const raw = form[f.name];
    if (typeof raw === "boolean") continue;
    const value = raw.trim();
    if (!value) {
      if (f.required) errors[f.name] = `Nhập ${f.label ?? f.name}.`;
      continue;
    }
    if ((f.kind === "number" || f.kind === "integer") && !Number.isFinite(Number(value))) errors[f.name] = "Nhập một số.";
    else if (f.kind === "integer" && !Number.isInteger(Number(value))) errors[f.name] = "Nhập số nguyên.";
    else if (f.kind === "enum" && f.options && !f.options.includes(value)) errors[f.name] = "Chọn một giá trị trong danh sách.";
    else if (f.kind === "url" && !/^https?:\/\/[^\s]+$/i.test(value)) errors[f.name] = "Link phải bắt đầu bằng http:// hoặc https://.";
    else if (f.kind === "json") {
      try {
        JSON.parse(value);
      } catch {
        errors[f.name] = "JSON sai cú pháp.";
      }
    }
    if (!errors[f.name] && f.unique) {
      const clash = rows.find((r) => r.id !== editingId && String(r[f.name] ?? "") === value);
      if (clash) errors[f.name] = `${f.name} này đã tồn tại ở dòng ${shortId(clash.id)}.`;
    }
  }
  return errors;
}

function toValue(f: AdminField, raw: string | boolean): unknown {
  if (typeof raw === "boolean") return raw;
  const value = raw.trim();
  if (!value) return null;
  if (f.kind === "number" || f.kind === "integer") return Number(value);
  if (f.kind === "json") return JSON.parse(value) as unknown;
  return value;
}

/** POST editable fields; PATCH changed fields together with the original concurrency token. */
export function formRecord(fields: readonly AdminField[], form: RowForm, row: AdminRow | null): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    if (!f.editable) continue;
    // A baseline describes the loaded row, never an admin's edited form value.
    if (f.name === "base_updated_at") continue;
    const next = toValue(f, form[f.name]);
    if (!row) {
      if (next !== null) out[f.name] = next;
      continue;
    }
    const before = row[f.name] ?? null;
    if (JSON.stringify(before) !== JSON.stringify(next)) out[f.name] = next;
  }
  // Keep an untouched form clean. A real change must carry the timestamp from the
  // original row so a stale edit still receives the backend's 409 conflict.
  if (row && Object.keys(out).length > 0 && fields.some((f) => f.name === "base_updated_at")) {
    out.base_updated_at = row.base_updated_at ?? null;
  }
  return out;
}

export const KIND_LEGEND: { kind: string; text: string }[] = [
  { kind: "uuid", text: "mono, chỉ đọc" },
  { kind: "text", text: "ô nhập" },
  { kind: "enum", text: "select" },
  { kind: "bool", text: "toggle" },
  { kind: "datetime", text: "tương đối" },
  { kind: "json", text: "textarea mono" },
];
