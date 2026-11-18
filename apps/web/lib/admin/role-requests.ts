// Admin · "Duyệt role": TENTATIVE contract (Backend has not published one yet; docs/DECISIONS.md,
// 2026-11-18). Paths, types, runtime checks and the form rules live here, so adopting the real
// contract is a one-file change.
//
//   GET  /admin/role-requests?status=pending|approved|rejected&cursor=
//        -> { items: RoleRequest[], next_cursor: string | null, counts: { pending, approved, rejected } }
//        newest first; `counts` ignores the status filter (the sidebar badge and tabs read it).
//   POST /admin/role-requests/:id/approve   body: ApproveInput  -> RoleRequest (status "approved")
//   POST /admin/role-requests/:id/reject    body: RejectInput   -> RoleRequest (status "rejected")
//        409 `already_decided` when someone else decided it first.
//
// Server rules (the frontend only mirrors them as UX):
// - every /admin/* endpoint: 401 when signed out, 403 unless role = member AND position is
//   president / vice_president / corelead;
// - approve sets the user's role, department and position in one step and writes one audit row
//   (`role_request.approve`, with the note and the before/after values); reject writes
//   `role_request.reject` with the note;
// - position is only for role = member (400 `position_requires_member` otherwise);
// - a request for the caller's own account is refused (403 `self_review`).

import type { ApiFetch } from "@/lib/api/client";
import type { Role } from "@/lib/api/types";
import { DEPARTMENTS } from "@/lib/profile/departments";
import { id, isRecord, parseList, parsePerson, role, text, timestamp, type AdminPerson } from "./parse";
import { isPosition, type Position } from "./positions";

export const ROLE_REQUEST_STATUSES = ["pending", "approved", "rejected"] as const;
export type RoleRequestStatus = (typeof ROLE_REQUEST_STATUSES)[number];

/** Roles a request can ask for (nobody asks to become community). */
export type RequestedRole = Exclude<Role, "community">;

export const ROLE_REQUEST_PATHS = {
  list: (status: RoleRequestStatus, cursor?: string | null) => {
    const q = new URLSearchParams({ status });
    if (cursor) q.set("cursor", cursor);
    return `/admin/role-requests?${q}`;
  },
  approve: (requestId: string) => `/admin/role-requests/${encodeURIComponent(requestId)}/approve`,
  reject: (requestId: string) => `/admin/role-requests/${encodeURIComponent(requestId)}/reject`,
} as const;

export type RoleRequestDecision = {
  by: AdminPerson | null;
  at: string;
  /** Final values set on approval (null on rejection). */
  role: Role | null;
  department: string | null;
  position: Position | null;
  note: string | null;
};

export type RoleRequest = {
  id: string;
  user: AdminPerson & { role: Role };
  /** The user's role when they asked (the left badge). */
  from_role: Role;
  requested_role: RequestedRole;
  /** Department the user asked for, if any. */
  department: string | null;
  /** What the user wrote when asking. */
  message: string | null;
  status: RoleRequestStatus;
  created_at: string;
  decision: RoleRequestDecision | null;
};

export type RoleRequestCounts = Record<RoleRequestStatus, number>;

export type RoleRequestPage = {
  items: RoleRequest[];
  next_cursor: string | null;
  counts: RoleRequestCounts | null;
};

export type ApproveInput = {
  role: RequestedRole;
  department: string | null;
  /** null = no position. Only allowed with role "member". */
  position: Position | null;
  /** Saved in the audit log. */
  note: string | null;
};

export type RejectInput = { note: string | null };

/* ---------- runtime checks ---------- */

const status = (v: unknown): RoleRequestStatus | null =>
  ROLE_REQUEST_STATUSES.includes(v as RoleRequestStatus) ? (v as RoleRequestStatus) : null;

function parseDecision(v: unknown): RoleRequestDecision | null {
  if (!isRecord(v)) return null;
  const at = timestamp(v.at);
  if (!at) return null;
  return {
    by: parsePerson(v.by),
    at,
    role: role(v.role),
    department: text(v.department),
    position: isPosition(v.position) ? v.position : null,
    note: text(v.note),
  };
}

export function parseRoleRequest(v: unknown): RoleRequest | null {
  if (!isRecord(v)) return null;
  const rid = id(v.id);
  const person = parsePerson(v.user);
  const current = isRecord(v.user) ? role(v.user.role) : null;
  const requested = role(v.requested_role);
  const st = status(v.status);
  const created = timestamp(v.created_at);
  if (!rid || !person || !current || !requested || requested === "community" || !st || !created) return null;
  return {
    id: rid,
    user: { ...person, role: current },
    from_role: role(v.from_role) ?? current,
    requested_role: requested,
    department: text(v.department),
    message: text(v.message),
    status: st,
    created_at: created,
    decision: st === "pending" ? null : parseDecision(v.decision),
  };
}

function count(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

function parseCounts(v: unknown): RoleRequestCounts | null {
  if (!isRecord(v)) return null;
  return { pending: count(v.pending), approved: count(v.approved), rejected: count(v.rejected) };
}

export function parseRoleRequestPage(v: unknown): RoleRequestPage {
  if (!isRecord(v)) return { items: [], next_cursor: null, counts: null };
  return {
    items: parseList(v.items, parseRoleRequest),
    next_cursor: text(v.next_cursor),
    counts: parseCounts(v.counts),
  };
}

/* ---------- client ---------- */

/** Pass `apiFetch` from "@/lib/api/client" (a parameter so tests can pass the mock). */
export function roleRequestsApi(fetcher: ApiFetch) {
  const decided = async (path: string, body: unknown) => {
    const row = parseRoleRequest(await fetcher(path, { method: "POST", body: JSON.stringify(body) }));
    if (!row) throw new Error("Phản hồi từ máy chủ không hợp lệ.");
    return row;
  };
  return {
    list: async (st: RoleRequestStatus, cursor?: string | null) =>
      parseRoleRequestPage(await fetcher(ROLE_REQUEST_PATHS.list(st, cursor))),
    approve: (requestId: string, input: ApproveInput) => decided(ROLE_REQUEST_PATHS.approve(requestId), input),
    reject: (requestId: string, input: RejectInput) => decided(ROLE_REQUEST_PATHS.reject(requestId), input),
  };
}

/* ---------- form ---------- */

const DEFAULT_KEYS = DEPARTMENTS.map((d) => ({ key: d.value as string }));

export const MAX_NOTE_LENGTH = 500;

export type ApproveForm = { role: RequestedRole; department: string; position: string; note: string };

/** The drawer's starting values: what the user asked for, no position. */
export function initialApproveForm(request: RoleRequest, departments: readonly { key: string }[] = DEFAULT_KEYS): ApproveForm {
  const dept = departments.some((d) => d.key === request.department) ? (request.department ?? "") : "";
  return { role: request.requested_role, department: dept, position: "", note: "" };
}

export type ApproveErrors = Partial<Record<keyof ApproveForm, string>>;

export function validateApprove(form: ApproveForm, departments: readonly { key: string }[] = DEFAULT_KEYS): ApproveErrors {
  const errors: ApproveErrors = {};
  if (form.role !== "member" && form.role !== "mentor") errors.role = "Chọn Member hoặc Mentor.";
  if (form.department && !departments.some((d) => d.key === form.department)) errors.department = "Chọn một ban trong danh sách.";
  if (form.position && !isPosition(form.position)) errors.position = "Chọn một position trong danh sách.";
  else if (form.position && form.role !== "member") errors.position = "Chỉ member mới có position.";
  else if (form.position === "media_lead" && form.department !== "Media")
    errors.position = "Media lead là trưởng ban Media: chọn ban Media.";
  if ([...form.note.trim()].length > MAX_NOTE_LENGTH) errors.note = `Ghi chú tối đa ${MAX_NOTE_LENGTH} ký tự.`;
  return errors;
}

export function toApproveInput(form: ApproveForm): ApproveInput {
  return {
    role: form.role,
    department: form.department || null,
    position: form.role === "member" && isPosition(form.position) ? form.position : null,
    note: form.note.trim() || null,
  };
}

export function validateRejectNote(note: string): string | undefined {
  return [...note.trim()].length > MAX_NOTE_LENGTH ? `Lý do tối đa ${MAX_NOTE_LENGTH} ký tự.` : undefined;
}

/** "Duyệt lên Member" — the drawer's submit label. */
export function approveLabel(r: RequestedRole): string {
  return `Duyệt lên ${r === "member" ? "Member" : "Mentor"}`;
}

export function departmentText(d: string | null, departments: readonly { key: string; name: string }[] = []): string {
  return `Ban: ${departments.find((x) => x.key === d)?.name ?? DEPARTMENTS.find((x) => x.value === d)?.label ?? d ?? "—"}`;
}
