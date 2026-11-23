// Admin · Audit log screen (/admin/audit): fetching `GET /admin/audit-log` and the pure logic the
// screen needs (filters, labels, summary line, before/after diff, CSV). Rows are `AdminAudit`
// as parsed by lib/admin/audit.ts; nothing here adds fields outside the contract.
//
// contracts/openapi.yaml only takes `cursor` and `limit`. The Figma filters (người làm, bảng,
// thời gian, loại) are applied in the browser on the pages already loaded; the parameters the
// server could take instead are listed under "Cần Backend" in docs/STATUS-fe.md.

import type { ApiFetch } from "@/lib/api/client";
import { AGENT_GRANT_TABLE, AUDIT_ACTIONS, parseAudit, type AdminAudit } from "./audit";
import { csvCell } from "./badge-awards";
import { formatDateTime } from "./format";
import { isRecord, parseList, personName, type AdminPerson } from "./parse";

export const AUDIT_PAGE_SIZE = 50;

export type AuditPage = { items: AdminAudit[]; next_cursor: string | null };

export function parseAuditPage(v: unknown): AuditPage {
  if (!isRecord(v)) return { items: [], next_cursor: null };
  const next = typeof v.next_cursor === "string" && v.next_cursor !== "" ? v.next_cursor : null;
  return { items: parseList(v.items, parseAudit), next_cursor: next };
}

export function auditPath(cursor: string | null, limit = AUDIT_PAGE_SIZE): string {
  const params = new URLSearchParams();
  if (cursor) params.set("cursor", cursor);
  params.set("limit", String(limit));
  return `/admin/audit-log?${params}`;
}

export function auditApi(fetcher: ApiFetch) {
  return { list: async (cursor: string | null) => parseAuditPage(await fetcher<unknown>(auditPath(cursor))) };
}

/** Every page until there is no next cursor, at most `limit` rows; a repeated cursor is an error. */
export async function collectAuditPages(load: (cursor: string | null) => Promise<AuditPage>, limit: number): Promise<AdminAudit[]> {
  const rows: AdminAudit[] = [];
  const visited = new Set<string | null>();
  let cursor: string | null = null;
  do {
    if (visited.has(cursor) || visited.size >= limit) throw new Error("Máy chủ lặp lại trang hoặc trả quá nhiều trang rỗng. Vui lòng thử lại.");
    visited.add(cursor);
    const page = await load(cursor);
    rows.push(...page.items.slice(0, limit - rows.length));
    cursor = page.next_cursor;
  } while (cursor !== null && rows.length < limit);
  return rows;
}

// ---- filters --------------------------------------------------------------------------------

/** Figma chips: Tất cả · Tạo · Sửa · Xoá · Duyệt role · Do agent (161:7411). Other actions show under "Tất cả" only. */
export const AUDIT_KINDS = [
  { value: "create", label: "Tạo" },
  { value: "update", label: "Sửa" },
  { value: "delete", label: "Xoá" },
  { value: "role", label: "Duyệt role" },
  { value: "agent", label: "Do agent" },
] as const;
export type AuditKind = (typeof AUDIT_KINDS)[number]["value"];

export const AUDIT_RANGES = [
  { value: "1", label: "24 giờ qua", days: 1 },
  { value: "7", label: "7 ngày qua", days: 7 },
  { value: "30", label: "30 ngày qua", days: 30 },
  { value: "all", label: "Mọi lúc", days: null },
] as const;
export type AuditRange = (typeof AUDIT_RANGES)[number]["value"];
export const DEFAULT_AUDIT_RANGE: AuditRange = "7";

/** Actor filter value for rows with `actor_user_id: null`. */
export const SYSTEM_ACTOR = "system";

export type AuditFilters = { actor: string | null; table: string | null; kind: AuditKind | null; range: AuditRange };

export function readAuditFilters(params: URLSearchParams): AuditFilters {
  return {
    actor: params.get("actor") || null,
    table: params.get("table") || null,
    kind: AUDIT_KINDS.find((k) => k.value === params.get("kind"))?.value ?? null,
    range: AUDIT_RANGES.find((r) => r.value === params.get("range"))?.value ?? DEFAULT_AUDIT_RANGE,
  };
}

/** Query string for the filters (defaults left out), without the leading "?". */
export function auditFilterQuery(f: AuditFilters): string {
  const q = new URLSearchParams();
  if (f.actor) q.set("actor", f.actor);
  if (f.table) q.set("table", f.table);
  if (f.kind) q.set("kind", f.kind);
  if (f.range !== DEFAULT_AUDIT_RANGE) q.set("range", f.range);
  return q.toString();
}

export function isFiltered(f: AuditFilters): boolean {
  return f.actor !== null || f.table !== null || f.kind !== null || f.range !== "all";
}

/** Rows older than this (ms since epoch) are filtered out; null = no limit. */
export function auditSince(range: AuditRange, now: number = Date.now()): number | null {
  const days = AUDIT_RANGES.find((r) => r.value === range)?.days ?? null;
  return days === null ? null : now - days * 86_400_000;
}

function matchesKind(row: AdminAudit, kind: AuditKind): boolean {
  if (kind === "role") return row.table_name === "role_requests";
  if (kind === "agent") return row.via_agent !== null;
  return row.action === kind;
}

export function filterAudit(rows: readonly AdminAudit[], f: AuditFilters, since: number | null): AdminAudit[] {
  return rows.filter((r) => {
    if (f.actor === SYSTEM_ACTOR ? r.actor_user_id !== null : f.actor !== null && r.actor_user_id !== f.actor) return false;
    if (f.table !== null && r.table_name !== f.table) return false;
    if (f.kind !== null && !matchesKind(r, f.kind)) return false;
    if (since !== null && Date.parse(r.created_at) < since) return false;
    return true;
  });
}

/** Distinct values, sorted, for the "Bảng" select (the current choice kept even if not loaded). */
export function tableOptions(rows: readonly AdminAudit[], selected: string | null): string[] {
  const set = new Set(rows.map((r) => r.table_name));
  if (selected) set.add(selected);
  return [...set].sort((a, b) => a.localeCompare(b));
}

/** Distinct actor ids of the loaded rows (system rows are the separate "Hệ thống" option). */
export function actorOptions(rows: readonly AdminAudit[], selected: string | null): string[] {
  const ids: string[] = [];
  for (const r of rows) if (r.actor_user_id && !ids.includes(r.actor_user_id)) ids.push(r.actor_user_id);
  if (selected && selected !== SYSTEM_ACTOR && !ids.includes(selected)) ids.push(selected);
  return ids;
}

// ---- labels ---------------------------------------------------------------------------------

export type People = ReadonlyMap<string, AdminPerson>;

/** Tag text: Figma labels for create / update / delete / role approval, else lib/admin/audit.ts. */
export function actionLabel(row: Pick<AdminAudit, "action" | "table_name">): string {
  if (row.table_name === "role_requests" && row.action === "approve") return "Duyệt role";
  if (row.table_name === AGENT_GRANT_TABLE && row.action === "create") return "Cấp quyền agent";
  if (row.table_name === AGENT_GRANT_TABLE && row.action === "revoke") return "Thu hồi agent";
  if (row.action === "create") return "Tạo";
  if (row.action === "update") return "Sửa";
  if (row.action === "delete") return "Xoá";
  return AUDIT_ACTIONS[row.action] ?? row.action;
}

export type ActionTone = "create" | "update" | "danger" | "approve" | "neutral";

export function actionTone(action: string): ActionTone {
  if (action === "create" || action === "publish" || action === "award" || action === "unlock") return "create";
  if (action === "update") return "update";
  if (action === "delete" || action === "reject" || action === "lock" || action === "revoke" || action === "unpublish") return "danger";
  if (action === "approve") return "approve";
  return "neutral";
}

/** Short form of an id we cannot name ("a1b2c3d4…"). */
export function shortId(value: string): string {
  return value.length > 10 ? `${value.slice(0, 8)}…` : value;
}

/** "Hệ thống" for system rows; the user's name when the admin user list knows them; else their id. */
export function actorName(actorId: string | null, people: People): string {
  if (actorId === null) return "Hệ thống";
  const p = people.get(actorId);
  return p ? personName(p, `Người dùng ${shortId(actorId)}`) : `Người dùng ${shortId(actorId)}`;
}

/** Cuts a text to `max` characters (by code point), adding "…". */
export function clip(value: string, max: number): string {
  const chars = [...value];
  return chars.length > max ? `${chars.slice(0, max - 1).join("")}…` : value;
}

const NAME_KEYS = ["slug", "display_name", "name", "title", "key", "handle"] as const;

/** "Lê Hoàng Phúc", "rust-anchor", "#4": what the changed record is, from its snapshot. */
export function recordLabel(row: AdminAudit, people: People): string {
  const snap = row.after ?? row.before ?? {};
  if (row.table_name === "users") {
    const p = people.get(row.record_id);
    if (p) return clip(personName(p, row.record_id), 40);
  }
  for (const k of NAME_KEYS) {
    const v = snap[k];
    if (typeof v === "string" && v.trim()) return clip(v.trim(), 40);
  }
  const userId = snap.user_id;
  if (typeof userId === "string" && people.has(userId)) return clip(personName(people.get(userId), userId), 40);
  return `#${clip(row.record_id, 24)}`;
}

/** A snapshot value as one line of text: strings as they are, the rest as JSON; null → "—". */
export function valueText(v: unknown): string {
  if (v === undefined || v === null || v === "") return "—";
  if (typeof v === "string") return v;
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return String(v);
  }
}

const SUMMARY_MAX = 120;
/** Bookkeeping columns: never part of the one-line summary (the diff still shows them). */
const QUIET = new Set(["id", "created_at", "updated_at"]);

/** The grey line of a row: "published: false → true", `value "8" · label "Giải hackathon"`, "đã xoá 1 dòng". */
export function auditSummary(row: AdminAudit): string {
  const before = row.before ?? {};
  const after = row.after ?? {};
  let parts: string[];
  if (row.table_name === "role_requests" && (row.action === "approve" || row.action === "reject")) {
    if (row.action === "reject") parts = ["từ chối yêu cầu"];
    else {
      parts = [`${valueText(before.role)} → ${valueText(after.role)}`];
      if (after.department) parts.push(`ban ${valueText(after.department)}`);
      if (after.position) parts.push(valueText(after.position));
    }
    if (typeof after.note === "string" && after.note.trim()) parts.push(`“${after.note.trim()}”`);
  } else if (row.after === null && row.before !== null) {
    parts = ["đã xoá 1 dòng"];
  } else if (row.before === null && row.after !== null) {
    parts = Object.keys(after)
      .filter((k) => !QUIET.has(k))
      .slice(0, 2)
      .map((k) => `${k} ${typeof after[k] === "string" ? `"${after[k] as string}"` : valueText(after[k])}`);
  } else {
    const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((k) => !QUIET.has(k));
    parts = keys.filter((k) => valueText(before[k]) !== valueText(after[k])).map((k) => `${k}: ${valueText(before[k])} → ${valueText(after[k])}`);
  }
  return clip(parts.length > 0 ? parts.join(" · ") : "không có thay đổi", SUMMARY_MAX);
}

/** "17.11 10:42" in Vietnam time (Figma); the full date stays in the `<time>` attribute. */
export function auditTime(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Ho_Chi_Minh",
  }).formatToParts(new Date(iso));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("day")}.${get("month")} ${get("hour")}:${get("minute")}`;
}

// ---- diff -----------------------------------------------------------------------------------

export type DiffLine = { sign: " " | "-" | "+"; key: string; value: string };

/** Longest value shown in a diff line; the full snapshot is in the CSV export. */
export const DIFF_VALUE_MAX = 240;
/** Lines shown before "Hiện tất cả". */
export const DIFF_PREVIEW_LINES = 12;

function json(v: unknown): string {
  try {
    return JSON.stringify(v) ?? "null";
  } catch {
    return String(v);
  }
}

/**
 * The before/after snapshots as diff lines, keys in first-seen order: an unchanged key is one
 * context line, a changed one a "-" line (old) and a "+" line (new). Create = only "+", delete =
 * only "-". Values are JSON text cut at DIFF_VALUE_MAX: the screen renders them as text only.
 */
export function auditDiffLines(before: Record<string, unknown> | null, after: Record<string, unknown> | null): DiffLine[] {
  const b = before ?? {};
  const a = after ?? {};
  const keys = [...new Set([...Object.keys(b), ...Object.keys(a)])];
  const lines: DiffLine[] = [];
  for (const key of keys) {
    const inB = before !== null && Object.prototype.hasOwnProperty.call(b, key);
    const inA = after !== null && Object.prototype.hasOwnProperty.call(a, key);
    const bv = clip(json(b[key]), DIFF_VALUE_MAX);
    const av = clip(json(a[key]), DIFF_VALUE_MAX);
    if (inB && inA && json(b[key]) === json(a[key])) {
      lines.push({ sign: " ", key, value: av });
      continue;
    }
    if (inB) lines.push({ sign: "-", key, value: bv });
    if (inA) lines.push({ sign: "+", key, value: av });
  }
  return lines;
}

// ---- CSV ------------------------------------------------------------------------------------

export const AUDIT_CSV_HEADER = ["Thời gian", "Người làm", "Agent", "Hành động", "Bảng", "Bản ghi", "Tóm tắt", "Trước", "Sau"];

/** UTF-8 BOM, CRLF, RFC 4180 cells with the formula-injection guard of `csvCell`. */
export function auditToCsv(rows: readonly AdminAudit[], people: People): string {
  const lines = [
    AUDIT_CSV_HEADER,
    ...rows.map((r) => [
      formatDateTime(r.created_at),
      actorName(r.actor_user_id, people),
      r.via_agent ? r.via_agent.client_name : "",
      actionLabel(r),
      r.table_name,
      r.record_id,
      auditSummary(r),
      r.before === null ? "" : json(r.before),
      r.after === null ? "" : json(r.after),
    ]),
  ];
  return `﻿${lines.map((cells) => cells.map(csvCell).join(",")).join("\r\n")}\r\n`;
}
