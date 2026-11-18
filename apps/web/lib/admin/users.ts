// Admin · "Người dùng & ban": TENTATIVE contract (docs/DECISIONS.md, 2026-11-18). Paths, types,
// runtime checks and form rules live here.
//
//   GET   /admin/users?q=&filter=all|community|member|mentor|admin&offset=&limit=
//         -> { items: AdminUser[], total: number }   (newest first; `q` matches name, email, handle;
//            "admin" = role member with position president / vice_president / corelead)
//   PATCH /admin/users/:id   body: UserPatch  -> AdminUser
//
// Server rules (the frontend only mirrors them as UX):
// - 401 / 403 as every /admin/* endpoint;
// - position only with role "member" (400 `position_requires_member`); moving a member to another
//   role clears the position;
// - an admin cannot change their own role or position (403 `self_change`), so nobody locks
//   themselves out; the last admin cannot lose admin rights (409 `last_admin`);
// - every PATCH writes one audit row `user.update` with the changed fields and the note.

import type { ApiFetch } from "@/lib/api/client";
import type { Role } from "@/lib/api/types";
import { isAdmin } from "@/lib/auth/roles";
import { DEPARTMENTS } from "@/lib/profile/departments";
import { isRecord, parseList, parsePerson, role, text, timestamp, type AdminPerson } from "./parse";
import { isPosition, type Position } from "./positions";
import { MAX_NOTE_LENGTH } from "./role-requests";

export const USER_FILTERS = [
  { value: "all", label: "Tất cả" },
  { value: "community", label: "Community" },
  { value: "member", label: "Member" },
  { value: "mentor", label: "Mentor" },
  { value: "admin", label: "Admin" },
] as const;

export type UserFilter = (typeof USER_FILTERS)[number]["value"];

export const USERS_PAGE_SIZE = 20;

export type UserQuery = { q: string; filter: UserFilter; offset: number; limit?: number };

export const ADMIN_USER_PATHS = {
  list: ({ q, filter, offset, limit = USERS_PAGE_SIZE }: UserQuery) => {
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (filter !== "all") params.set("filter", filter);
    if (offset > 0) params.set("offset", String(offset));
    params.set("limit", String(limit));
    return `/admin/users?${params}`;
  },
  user: (userId: string) => `/admin/users/${encodeURIComponent(userId)}`,
} as const;

export type AdminUser = AdminPerson & {
  role: Role;
  position: Position | null;
  department: string | null;
  created_at: string;
};

export type AdminUserPage = { items: AdminUser[]; total: number };

export type UserPatch = {
  role?: Role;
  position?: Position | null;
  department?: string | null;
  /** Saved in the audit log. */
  note?: string | null;
};

/* ---------- runtime checks ---------- */

export function parseAdminUser(v: unknown): AdminUser | null {
  const person = parsePerson(v);
  if (!person || !isRecord(v)) return null;
  const r = role(v.role);
  const created = timestamp(v.created_at);
  if (!r || !created) return null;
  return {
    ...person,
    role: r,
    position: r === "member" && isPosition(v.position) ? v.position : null,
    department: text(v.department),
    created_at: created,
  };
}

export function parseAdminUserPage(v: unknown): AdminUserPage {
  if (!isRecord(v)) return { items: [], total: 0 };
  const items = parseList(v.items, parseAdminUser);
  const total = typeof v.total === "number" && Number.isFinite(v.total) ? Math.max(items.length, Math.floor(v.total)) : items.length;
  return { items, total };
}

/* ---------- client ---------- */

export function adminUsersApi(fetcher: ApiFetch) {
  return {
    list: async (query: UserQuery) => parseAdminUserPage(await fetcher(ADMIN_USER_PATHS.list(query))),
    update: async (userId: string, patch: UserPatch) => {
      const row = parseAdminUser(await fetcher(ADMIN_USER_PATHS.user(userId), { method: "PATCH", body: JSON.stringify(patch) }));
      if (!row) throw new Error("Phản hồi từ máy chủ không hợp lệ.");
      return row;
    },
  };
}

/* ---------- helpers ---------- */

const ROLE_RANK: Record<Role, number> = { community: 0, mentor: 1, member: 2 };

/** "1–6 trên 48" (or "0 trên 0"). */
export function rangeText(offset: number, shown: number, total: number): string {
  if (total === 0 || shown === 0) return `0 trên ${total}`;
  return `${offset + 1}–${offset + shown} trên ${total}`;
}

export function joinedText(iso: string): string {
  const d = new Date(iso);
  const parts = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Ho_Chi_Minh" }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("day")}.${get("month")}.${get("year")}`;
}

/* ---------- role / position form ---------- */

export type RoleForm = { role: Role; position: string; note: string };

export function initialRoleForm(user: AdminUser): RoleForm {
  return { role: user.role, position: user.position ?? "", note: "" };
}

export type RoleFormErrors = Partial<Record<keyof RoleForm, string>>;

export function validateRoleForm(form: RoleForm): RoleFormErrors {
  const errors: RoleFormErrors = {};
  if (form.position && !isPosition(form.position)) errors.position = "Chọn một position trong danh sách.";
  if (form.position && form.role !== "member") errors.position = "Chỉ member mới có position.";
  if ([...form.note.trim()].length > MAX_NOTE_LENGTH) errors.note = `Ghi chú tối đa ${MAX_NOTE_LENGTH} ký tự.`;
  return errors;
}

/** Only the fields that changed; position is cleared when the role is no longer member. */
export function roleFormPatch(user: AdminUser, form: RoleForm): UserPatch {
  const patch: UserPatch = {};
  const position = form.role === "member" && isPosition(form.position) ? form.position : null;
  if (form.role !== user.role) patch.role = form.role;
  if (position !== user.position) patch.position = position;
  if (Object.keys(patch).length > 0) patch.note = form.note.trim() || null;
  return patch;
}

/** What makes a change risky enough to confirm, in words; empty when it is not. */
export function riskyChanges(user: AdminUser, patch: UserPatch): string[] {
  const reasons: string[] = [];
  const nextRole = patch.role ?? user.role;
  const nextPosition = "position" in patch ? (patch.position ?? null) : user.position;
  if (ROLE_RANK[nextRole] < ROLE_RANK[user.role]) reasons.push("hạ role");
  const wasAdmin = isAdmin(user);
  const willBeAdmin = isAdmin({ role: nextRole, position: nextPosition });
  if (wasAdmin && !willBeAdmin) reasons.push("gỡ quyền admin");
  if (!wasAdmin && willBeAdmin) reasons.push("cấp quyền admin");
  return reasons;
}

/** True when the patch would take admin rights away from `meId` (frontend refuses it; server too). */
export function removesOwnAdmin(user: AdminUser, meId: string | null | undefined, patch: UserPatch): boolean {
  if (!meId || user.id !== meId) return false;
  const nextRole = patch.role ?? user.role;
  const nextPosition = "position" in patch ? (patch.position ?? null) : user.position;
  return isAdmin(user) && !isAdmin({ role: nextRole, position: nextPosition });
}

/* ---------- department form ---------- */

export type DepartmentForm = { department: string; note: string };

export function validateDepartmentForm(form: DepartmentForm): Partial<Record<keyof DepartmentForm, string>> {
  const errors: Partial<Record<keyof DepartmentForm, string>> = {};
  if (form.department && !DEPARTMENTS.some((d) => d.value === form.department)) errors.department = "Chọn một ban trong danh sách.";
  if ([...form.note.trim()].length > MAX_NOTE_LENGTH) errors.note = `Ghi chú tối đa ${MAX_NOTE_LENGTH} ký tự.`;
  return errors;
}

export function departmentPatch(user: AdminUser, form: DepartmentForm): UserPatch {
  const department = form.department || null;
  return department === user.department ? {} : { department, note: form.note.trim() || null };
}
