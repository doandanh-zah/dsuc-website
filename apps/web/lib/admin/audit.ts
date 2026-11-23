// Audit rows, as the Backend contract defines them (contracts/openapi.yaml `AdminAudit`):
//   { id, actor_user_id, action, table_name, record_id, before, after, created_at, via_agent }
// `via_agent` (#169, `AdminAuditAgent`) labels a write an agent made over MCP: `{ client_id,
// client_name }`; `actor_user_id` is then the admin who granted it. Missing or malformed = null,
// so rows from an API without the field yet parse unchanged.
// `before` / `after` are snapshots of the changed record (null on create / delete); the screen
// diffs them in the browser. Every admin write adds one row in the same transaction.
//
// Actions used by the screens (the server may add others): create, update, delete, approve,
// reject, lock, unlock, publish, unpublish. Tables: the allowlisted ones plus users,
// role_requests, departments, tracks (record "order" for a reorder). Write rows with this shape
// only (mock: `writeAudit` in lib/api/mock-admin.ts); read them with parseAudit + auditDiff.
// A note or reason typed by the admin travels inside `after` (`note`, `lock_reason`).

import { isRecord, text, timestamp } from "./parse";

export type AdminAudit = {
  id: string;
  /** Null identifies a system action; the field is still required. */
  actor_user_id: string | null;
  action: string;
  table_name: string;
  record_id: string;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  created_at: string;
  /** Null = the actor did it directly. */
  via_agent: AuditAgent | null;
};

export type AuditAgent = { client_id: string; client_name: string };

/** One changed field, values as text (null = empty). */
export type AuditChange = { field: string; before: string | null; after: string | null };

export const AUDIT_ACTIONS: Record<string, string> = {
  create: "Thêm",
  update: "Sửa",
  delete: "Xoá",
  approve: "Duyệt",
  reject: "Từ chối",
  lock: "Khoá",
  unlock: "Mở khoá",
  publish: "Xuất bản",
  unpublish: "Ẩn",
  award: "Trao huy hiệu",
  revoke: "Thu hồi huy hiệu",
};

/** Agent grants (#169): created when an admin approves an agent, revoked from Admin · Kết nối agent. */
export const AGENT_GRANT_TABLE = "oauth_grants";

function snapshot(v: unknown): Record<string, unknown> | null {
  return isRecord(v) ? v : null;
}

function parseAgent(v: unknown): AuditAgent | null {
  if (!isRecord(v)) return null;
  const client = typeof v.client_id === "number" ? String(v.client_id) : text(v.client_id);
  const name = text(v.client_name);
  return client && name ? { client_id: client, client_name: name } : null;
}

export function parseAudit(v: unknown): AdminAudit | null {
  if (!isRecord(v)) return null;
  const id = text(v.id);
  const actor = text(v.actor_user_id);
  const action = text(v.action);
  const table = text(v.table_name);
  const record = typeof v.record_id === "number" ? String(v.record_id) : text(v.record_id);
  const at = timestamp(v.created_at);
  if (!id || (!actor && v.actor_user_id !== null) || !action || !table || !record || !at) return null;
  return { id, actor_user_id: actor, action, table_name: table, record_id: record, before: snapshot(v.before), after: snapshot(v.after), created_at: at, via_agent: parseAgent(v.via_agent) };
}

function show(v: unknown): string | null {
  if (v === undefined || v === null || v === "") return null;
  return typeof v === "string" ? v : JSON.stringify(v);
}

/** Keys that never count as a change (bookkeeping columns). */
const IGNORED = new Set(["id", "updated_at", "created_at"]);

/** Fields whose value differs between the two snapshots, in first-seen order. */
export function auditDiff(before: Record<string, unknown> | null, after: Record<string, unknown> | null): AuditChange[] {
  const keys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])].filter((k) => !IGNORED.has(k));
  return keys.map((field) => ({ field, before: show(before?.[field]), after: show(after?.[field]) })).filter((c) => c.before !== c.after);
}
