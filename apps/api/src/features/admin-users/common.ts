import { createHash } from "node:crypto";
import type { IncomingMessage } from "node:http";

export class AdminInputError extends Error {
  readonly status: number;
  readonly code: string;
  readonly field?: string;
  constructor(status: number, code: string, message: string, field?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.field = field;
  }
}
export function invalid(
  field: string,
  code = "invalid_field",
  status = 422,
): never {
  throw new AdminInputError(status, code, "Invalid field", field);
}
export function missing(): never {
  throw new AdminInputError(404, "not_found", "Resource not found");
}
export const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function uuid(value: unknown, field: string): string {
  if (typeof value !== "string" || !uuidPattern.test(value)) invalid(field);
  return value;
}
export function validUnicode(value: string): boolean {
  if (value.includes("\0")) return false;
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    if (c >= 0xd800 && c <= 0xdbff) {
      const n = value.charCodeAt(++i);
      if (!(n >= 0xdc00 && n <= 0xdfff)) return false;
    } else if (c >= 0xdc00 && c <= 0xdfff) return false;
  }
  return true;
}
export function object(
  input: unknown,
  allowed: readonly string[],
  required: readonly string[] = [],
): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new AdminInputError(400, "invalid_request", "Expected a JSON object");
  const row = input as Record<string, unknown>;
  for (const key of Object.keys(row))
    if (!allowed.includes(key)) invalid(key, "unknown_field");
  for (const key of required) if (!Object.hasOwn(row, key)) invalid(key);
  return row;
}
export function text(
  value: unknown,
  field: string,
  max: number,
  nullable = false,
  required = false,
): string | null {
  if (value === null && nullable) return null;
  if (typeof value !== "string" || !validUnicode(value)) invalid(field);
  const s = value.trim();
  if ([...s].length > max || (required && !s)) invalid(field);
  return s;
}
export function opaque(
  value: unknown,
  field: string,
  nullable = true,
): string | null {
  if (value === null && nullable) return null;
  if (
    typeof value !== "string" ||
    !value ||
    value.length > 1000 ||
    !validUnicode(value)
  )
    invalid(field);
  return value;
}
export function bool(value: unknown, field: string): boolean {
  if (typeof value !== "boolean") invalid(field);
  return value;
}
export function integer(
  value: unknown,
  field: string,
  min = 1,
  max = 2147483647,
): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  )
    invalid(field);
  return value;
}
export function webUrl(value: unknown, field: string): string {
  if (
    typeof value !== "string" ||
    !validUnicode(value) ||
    value.length > 2048 ||
    !/^(?!.*\.svg(?:[?#]|$))https?:\/\//i.test(value)
  )
    invalid(field);
  try {
    const u = new URL(value);
    if (
      !["http:", "https:"].includes(u.protocol) ||
      !u.hostname ||
      u.username ||
      u.password ||
      /\.svg$/i.test(decodeURIComponent(u.pathname))
    )
      invalid(field);
  } catch {
    invalid(field);
  }
  return value;
}
export async function readAdminJson(req: IncomingMessage): Promise<unknown> {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] ?? ""))
    throw new AdminInputError(
      400,
      "invalid_request",
      "Expected application/json",
    );
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const timer = setTimeout(() => fail(), 5000);
    timer.unref();
    const cleanup = () => {
      clearTimeout(timer);
      req.off("data", data);
      req.off("end", end);
      req.off("error", fail);
      req.off("aborted", fail);
    };
    const fail = () => {
      cleanup();
      req.resume();
      reject(
        new AdminInputError(400, "invalid_request", "Invalid request body"),
      );
    };
    const data = (chunk: Buffer) => {
      size += chunk.length;
      if (size > 262144) {
        fail();
        return;
      }
      chunks.push(chunk);
    };
    const end = () => {
      cleanup();
      try {
        const value: unknown = JSON.parse(
          Buffer.concat(chunks).toString("utf8"),
        );
        let nodes = 0;
        const scan = (v: unknown, path: string, depth: number) => {
          if (++nodes > 10000 || depth > 16) invalid(path || "body");
          if (typeof v === "string" && !validUnicode(v))
            invalid(path || "body");
          if (v && typeof v === "object")
            for (const [k, item] of Object.entries(v)) {
              if (!validUnicode(k)) invalid(path || "body");
              scan(item, path ? `${path}.${k}` : k, depth + 1);
            }
        };
        scan(value, "", 0);
        resolve(value);
      } catch (e) {
        reject(
          e instanceof AdminInputError
            ? e
            : new AdminInputError(400, "invalid_request", "Invalid JSON"),
        );
      }
    };
    req.on("data", data);
    req.on("end", end);
    req.on("error", fail);
    req.on("aborted", fail);
  });
}
export function queryFields(
  params: URLSearchParams,
  allowed: readonly string[],
  allowFilters = false,
) {
  for (const key of params.keys())
    if (
      (!allowed.includes(key) &&
        !(allowFilters && /^filter\[[a-z_]+\]$/.test(key))) ||
      params.getAll(key).length !== 1 ||
      !validUnicode(params.get(key)!)
    )
      invalid(key, "invalid_query", 400);
}
export function pageLimit(params: URLSearchParams, defaultValue = 20): number {
  const s = params.get("limit");
  if (s === null) return defaultValue;
  if (!/^[1-9]\d{0,2}$/.test(s) || Number(s) > 100)
    invalid("limit", "invalid_query", 400);
  return Number(s);
}
export function cursorScope(scope: unknown): string {
  return createHash("sha256").update(JSON.stringify(scope)).digest("base64url");
}
export type PageCursor = { v: 1; scope: string; at: string; id: string };
export function decodeCursor(
  raw: string | null,
  scope: string,
  uuidId = true,
): PageCursor | null {
  if (raw === null) return null;
  try {
    if (raw.length > 8192 || !/^[A-Za-z0-9_-]+$/.test(raw)) throw Error();
    const b = Buffer.from(raw, "base64url");
    if (b.toString("base64url") !== raw) throw Error();
    const c = JSON.parse(b.toString("utf8")) as PageCursor;
    if (
      !c ||
      typeof c !== "object" ||
      Object.keys(c).sort().join(",") !== "at,id,scope,v" ||
      c.v !== 1 ||
      c.scope !== scope ||
      typeof c.id !== "string" ||
      !c.id ||
      c.id.length > 1000 ||
      !validUnicode(c.id) ||
      (uuidId && !uuidPattern.test(c.id)) ||
      typeof c.at !== "string" ||
      !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(c.at) ||
      !Number.isFinite(Date.parse(c.at)) ||
      c.at.startsWith("0000-") ||
      new Date(c.at).toISOString().slice(0, 19) !== c.at.slice(0, 19)
    )
      throw Error();
    return c;
  } catch {
    invalid("cursor", "invalid_query", 400);
  }
}
export function encodeCursor(
  scope: string,
  row: { id: string; cursor_at: string },
): string {
  return Buffer.from(
    JSON.stringify({ v: 1, scope, at: row.cursor_at, id: row.id }),
  ).toString("base64url");
}
export const cursorTime = (column: string) =>
  `to_char(${column} AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
