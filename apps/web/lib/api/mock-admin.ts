// Mock backend for the admin screens (role requests, users, audit log), kept in localStorage.
// Every write adds an audit row, as the real backend must.
//
//   localStorage.removeItem("dsuc.mockRoleRequests")   // back to the seeded requests
//   localStorage.removeItem("dsuc.mockAdminUsers")
//   localStorage.removeItem("dsuc.mockAuditLog")

import type { AuditChange, AuditEntry } from "@/lib/admin/audit";
import type { AdminPerson } from "@/lib/admin/parse";
import { POSITIONS } from "@/lib/admin/positions";
import { ROLE_REQUEST_STATUSES, type RoleRequestStatus } from "@/lib/admin/role-requests";
import { isAdmin } from "@/lib/auth/roles";
import { fold } from "@/lib/members/directory";
import { ROLE_LABELS } from "@/lib/members/labels";
import { DEPARTMENTS } from "@/lib/profile/departments";
import { ApiError } from "./errors";
import type { Me, Role } from "./types";

export const MOCK_ROLE_REQUESTS_STORAGE_KEY = "dsuc.mockRoleRequests";
export const MOCK_ADMIN_USERS_STORAGE_KEY = "dsuc.mockAdminUsers";
export const MOCK_AUDIT_STORAGE_KEY = "dsuc.mockAuditLog";

/** A user row as the admin mock stores it. */
export type MockAdminUser = AdminPerson & {
  role: Role;
  department: string | null;
  position: string | null;
  created_at: string;
};

type MockRoleRequest = {
  id: string;
  user_id: string;
  from_role: Role;
  requested_role: "member" | "mentor";
  department: string | null;
  message: string | null;
  status: RoleRequestStatus;
  created_at: string;
  decision: {
    by: AdminPerson | null;
    at: string;
    role: Role | null;
    department: string | null;
    position: string | null;
    note: string | null;
  } | null;
};

const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

const KHOA: AdminPerson = { id: "u-khoa", display_name: "Trần Minh Khoa", handle: "minhkhoa", email: null, avatar_url: null };

function seedUsers(): MockAdminUser[] {
  const u = (
    uid: string,
    display_name: string,
    handle: string | null,
    email: string | null,
    role: Role,
    department: string | null,
    position: string | null,
    days: number,
  ): MockAdminUser => ({ id: uid, display_name, handle, email, avatar_url: null, role, department, position, created_at: ago(days * 24) });
  return [
    u("u-khoa", "Trần Minh Khoa", "minhkhoa", "khoa.tran@dut.udn.vn", "member", "Technical", "president", 400),
    u("u-ha", "Nguyễn Thu Hà", "thuha", "ha.nguyen@dut.udn.vn", "member", "Business", "vice_president", 380),
    u("u-duong", "Nguyễn Ánh Dương", "anhduong", "duong.nguyen@gmail.com", "member", "Technical", "corelead", 300),
    u("u-quan", "Phạm Minh Quân", "minhquan", "quan.pham@gmail.com", "member", "Media", "media_lead", 250),
    u("u-linh", "Võ Khánh Linh", "khanhlinh", "linh.vo@dut.udn.vn", "member", "Technical", null, 120),
    u("u-son", "Đặng Hoài Sơn", "hoaison", "son.dang@gmail.com", "mentor", null, null, 200),
    u("u-phuc", "Lê Hoàng Phúc", null, "phuc.le@dut.udn.vn", "community", null, null, 2),
    u("u-loc", "Huỳnh Tấn Lộc", "tanloc", null, "community", null, null, 3),
    u("u-mai", "Bùi Ngọc Mai", null, "mai.bui@gmail.com", "community", null, null, 5),
    u("u-tri", "Lương Minh Trí", "minhtri", "tri.luong@gmail.com", "member", "Business", null, 10),
    u("u-vy", "Trịnh Tường Vy", null, "vy.trinh@gmail.com", "community", null, null, 9),
    u("u-bao", "Võ Gia Bảo", "giabao", "bao.vo@gmail.com", "member", "Business", null, 260),
    u("u-qanh", "Đặng Quỳnh Anh", "quynhanh", "anh.dang@gmail.com", "member", "Media", null, 255),
    u("u-nam", "Trương Văn Nam", null, "nam.truong@gmail.com", "community", null, null, 1),
    ...[
      "Hồ Minh Tâm", "Lý Thanh Hương", "Phan Đức Huy", "Mai Phương Thảo", "Cao Bá Long", "Đỗ Ngọc Hân",
      "Tạ Quốc Việt", "Kiều Bảo Ngọc", "Lâm Gia Huy", "Vũ Hải Yến", "Dương Minh Nhật", "Châu Kim Ngân",
    ].map((name, i) =>
      u(`u-extra-${i + 1}`, name, null, `user${i + 1}@example.com`, i % 4 === 0 ? "member" : "community", i % 4 === 0 ? "Technical" : null, null, 20 + i * 7),
    ),
  ];
}

function seedRequests(): MockRoleRequest[] {
  return [
    { id: "rr-1", user_id: "u-phuc", from_role: "community", requested_role: "member", department: "Technical", message: "Đã tham gia 3 workshop, muốn vào team build ví nhóm.", status: "pending", created_at: ago(2), decision: null },
    { id: "rr-2", user_id: "u-loc", from_role: "community", requested_role: "mentor", department: null, message: "PM 4 năm, muốn mentor lộ trình Product.", status: "pending", created_at: ago(26), decision: null },
    { id: "rr-3", user_id: "u-mai", from_role: "community", requested_role: "member", department: "Media", message: "Chụp ảnh sự kiện cho CLB từ tháng 9.", status: "pending", created_at: ago(74), decision: null },
    {
      id: "rr-4", user_id: "u-tri", from_role: "community", requested_role: "member", department: "Business", message: "Muốn hỗ trợ tìm nhà tài trợ cho hackathon.", status: "approved", created_at: ago(240),
      decision: { by: KHOA, at: ago(230), role: "member", department: "Business", position: null, note: "Phỏng vấn đạt." },
    },
    {
      id: "rr-5", user_id: "u-vy", from_role: "community", requested_role: "mentor", department: null, message: "Muốn làm mentor.", status: "rejected", created_at: ago(200),
      decision: { by: KHOA, at: ago(190), role: null, department: null, position: null, note: "Chưa đủ kinh nghiệm, mời tham gia với vai trò member trước." },
    },
  ];
}

function read<T>(key: string, seed: () => T[]): T[] {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (raw == null) return seed();
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : seed();
  } catch {
    return seed();
  }
}

function write(key: string, rows: unknown[]): void {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(rows));
  } catch {
    // Storage full or blocked: the change lasts until the next read only.
  }
}

export const readMockAdminUsers = () => read<MockAdminUser>(MOCK_ADMIN_USERS_STORAGE_KEY, seedUsers);
export const writeMockAdminUsers = (rows: MockAdminUser[]) => write(MOCK_ADMIN_USERS_STORAGE_KEY, rows);
export const readMockAudit = () => read<AuditEntry>(MOCK_AUDIT_STORAGE_KEY, () => []);

function mockId(prefix: string): string {
  return `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`}`;
}

/** The signed-in admin as an audit actor. */
export function actorOf(me: Me): AdminPerson {
  return { id: me.id, display_name: me.display_name ?? null, handle: me.handle ?? null, email: me.email ?? null, avatar_url: me.avatar_url ?? null };
}

export function personLabel(p: AdminPerson): string {
  return p.display_name ?? (p.handle ? `@${p.handle}` : null) ?? p.email ?? p.id;
}

/** Appends one audit row (newest first). */
export function writeAudit(entry: Omit<AuditEntry, "id" | "at">): AuditEntry {
  const row: AuditEntry = { ...entry, id: mockId("audit"), at: new Date().toISOString() };
  write(MOCK_AUDIT_STORAGE_KEY, [row, ...readMockAudit()]);
  return row;
}

const roleText = (r: Role | null | undefined) => (r ? ROLE_LABELS[r] : null);
const deptText = (d: string | null | undefined) => (d ? (DEPARTMENTS.find((x) => x.value === d)?.label ?? d) : null);
const posText = (p: string | null | undefined) => (p ? (POSITIONS.find((x) => x.value === p)?.label ?? p) : null);

/** Changed fields between two user rows, as audit changes. */
export function userChanges(before: MockAdminUser, after: MockAdminUser): AuditChange[] {
  const fields: [string, (u: MockAdminUser) => string | null][] = [
    ["Role", (u) => roleText(u.role)],
    ["Ban", (u) => deptText(u.department)],
    ["Position", (u) => posText(u.position)],
  ];
  return fields
    .map(([field, get]) => ({ field, before: get(before), after: get(after) }))
    .filter((c) => c.before !== c.after);
}

function body(init: RequestInit | undefined): Record<string, unknown> {
  try {
    const parsed: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : {};
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch {
    // fall through
  }
  throw new ApiError(400, "bad_request", "Body không hợp lệ (mock).");
}

const noteOf = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

function serialize(request: MockRoleRequest, users: MockAdminUser[]) {
  const user = users.find((u) => u.id === request.user_id);
  const { user_id, ...rest } = request;
  return {
    ...rest,
    user: user ? { id: user.id, display_name: user.display_name, handle: user.handle, email: user.email, avatar_url: user.avatar_url, role: user.role } : { id: user_id, role: "community" },
  };
}

/** /admin/role-requests…; `undefined` when the path is not one of these. */
function roleRequests(method: string, pathname: string, params: URLSearchParams, init: RequestInit | undefined, me: Me): unknown {
  const requests = read<MockRoleRequest>(MOCK_ROLE_REQUESTS_STORAGE_KEY, seedRequests);
  const users = readMockAdminUsers();

  if (pathname === "/admin/role-requests" && method === "GET") {
    const st = (ROLE_REQUEST_STATUSES as readonly string[]).includes(params.get("status") ?? "") ? params.get("status") : "pending";
    const counts = Object.fromEntries(ROLE_REQUEST_STATUSES.map((s) => [s, requests.filter((r) => r.status === s).length]));
    const rows = requests
      .filter((r) => r.status === st)
      .sort((a, b) => (st === "pending" ? b.created_at.localeCompare(a.created_at) : (b.decision?.at ?? "").localeCompare(a.decision?.at ?? "")));
    const offset = Math.max(0, Number(params.get("cursor")) || 0);
    const limit = 20;
    const page = rows.slice(offset, offset + limit).map((r) => serialize(r, users));
    return { items: page, next_cursor: offset + limit < rows.length ? String(offset + limit) : null, counts };
  }

  const match = /^\/admin\/role-requests\/([^/]+)\/(approve|reject)$/.exec(pathname);
  if (!match || method !== "POST") return undefined;
  const index = requests.findIndex((r) => r.id === decodeURIComponent(match[1]));
  if (index === -1) throw new ApiError(404, "not_found", "Không tìm thấy yêu cầu (mock).");
  const request = requests[index];
  if (request.status !== "pending") throw new ApiError(409, "already_decided", "Yêu cầu này đã được xử lý.");
  if (request.user_id === me.id) throw new ApiError(403, "self_review", "Không thể tự duyệt yêu cầu của chính mình.");
  const input = body(init);
  const actor = actorOf(me);
  const note = noteOf(input.note);
  const userIndex = users.findIndex((u) => u.id === request.user_id);
  const before = users[userIndex];
  const target = { type: "user", id: request.user_id, label: before ? personLabel(before) : request.user_id };

  let next: MockRoleRequest;
  if (match[2] === "approve") {
    const newRole = input.role;
    if (newRole !== "member" && newRole !== "mentor") throw new ApiError(400, "invalid_role", "Role không hợp lệ.");
    const position = typeof input.position === "string" && input.position ? input.position : null;
    if (position && !POSITIONS.some((p) => p.value === position)) throw new ApiError(400, "invalid_position", "Position không hợp lệ.");
    if (position && newRole !== "member") throw new ApiError(400, "position_requires_member", "Chỉ member mới có position.");
    const department = typeof input.department === "string" && input.department ? input.department : null;
    next = { ...request, status: "approved", decision: { by: actor, at: new Date().toISOString(), role: newRole, department, position, note } };
    let changes: AuditChange[] = [];
    if (before) {
      const after: MockAdminUser = { ...before, role: newRole, department, position };
      changes = userChanges(before, after);
      writeMockAdminUsers(users.map((u, i) => (i === userIndex ? after : u)));
    }
    writeAudit({ actor, action: "role_request.approve", target, note, changes });
  } else {
    next = { ...request, status: "rejected", decision: { by: actor, at: new Date().toISOString(), role: null, department: null, position: null, note } };
    writeAudit({ actor, action: "role_request.reject", target, note, changes: [] });
  }
  write(MOCK_ROLE_REQUESTS_STORAGE_KEY, requests.map((r, i) => (i === index ? next : r)));
  return serialize(next, readMockAdminUsers());
}

/** The signed-in admin as a user row (not stored: their role comes from dsuc.mockMe). */
function selfRow(me: Me): MockAdminUser {
  return {
    ...actorOf(me),
    display_name: me.display_name ?? "Bạn (tài khoản mock)",
    role: me.role,
    department: me.department ?? null,
    position: me.position ?? null,
    created_at: me.created_at,
  };
}

/** /admin/users…; `undefined` when the path is not one of these. */
function adminUsers(method: string, pathname: string, params: URLSearchParams, init: RequestInit | undefined, me: Me): unknown {
  const stored = readMockAdminUsers();
  const all = [selfRow(me), ...stored.filter((u) => u.id !== me.id)];

  if (pathname === "/admin/users" && method === "GET") {
    const q = fold(params.get("q") ?? "").trim();
    const filter = params.get("filter") ?? "all";
    const rows = all
      .filter((u) => {
        if (filter === "admin" && !isAdmin(u)) return false;
        if ((filter === "community" || filter === "member" || filter === "mentor") && u.role !== filter) return false;
        if (!q) return true;
        return fold([u.display_name, u.email, u.handle].filter(Boolean).join(" ")).includes(q);
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const offset = Math.max(0, Number(params.get("offset")) || 0);
    const limit = Math.min(100, Math.max(1, Number(params.get("limit")) || 20));
    return { items: rows.slice(offset, offset + limit), total: rows.length };
  }

  const match = /^\/admin\/users\/([^/]+)$/.exec(pathname);
  if (!match || method !== "PATCH") return undefined;
  const userId = decodeURIComponent(match[1]);
  if (userId === me.id) throw new ApiError(403, "self_change", "Không thể tự đổi role hoặc quyền của chính mình.");
  const index = stored.findIndex((u) => u.id === userId);
  if (index === -1) throw new ApiError(404, "not_found", "Không tìm thấy người dùng (mock).");
  const before = stored[index];
  const input = body(init);
  const after: MockAdminUser = { ...before };

  if ("role" in input) {
    if (input.role !== "community" && input.role !== "member" && input.role !== "mentor") throw new ApiError(400, "invalid_role", "Role không hợp lệ.");
    after.role = input.role;
    if (after.role !== "member") after.position = null;
  }
  if ("position" in input) {
    const position = typeof input.position === "string" && input.position ? input.position : null;
    if (position && !POSITIONS.some((p) => p.value === position)) throw new ApiError(400, "invalid_position", "Position không hợp lệ.");
    if (position && after.role !== "member") throw new ApiError(400, "position_requires_member", "Chỉ member mới có position.");
    after.position = position;
  }
  if ("department" in input) {
    const department = typeof input.department === "string" && input.department ? input.department : null;
    if (department && !DEPARTMENTS.some((d) => d.value === department)) throw new ApiError(400, "invalid_department", "Ban không hợp lệ.");
    after.department = department;
  }
  if (isAdmin(before) && !isAdmin(after) && all.filter((u) => isAdmin(u)).length <= 1) {
    throw new ApiError(409, "last_admin", "Không thể gỡ quyền của admin cuối cùng.");
  }

  const changes = userChanges(before, after);
  if (changes.length > 0) {
    writeMockAdminUsers(stored.map((u, i) => (i === index ? after : u)));
    writeAudit({ actor: actorOf(me), action: "user.update", target: { type: "user", id: before.id, label: personLabel(before) }, note: noteOf(input.note), changes });
  }
  return after;
}

/**
 * Admin endpoints of this file. The caller has already checked that `me` is an admin.
 * Returns `undefined` for paths it does not handle.
 */
export function mockAdminFetch(method: string, pathname: string, params: URLSearchParams, init: RequestInit | undefined, me: Me): unknown {
  if (pathname === "/admin/role-requests" || pathname.startsWith("/admin/role-requests/")) {
    return roleRequests(method, pathname, params, init, me);
  }
  if (pathname === "/admin/users" || pathname.startsWith("/admin/users/")) {
    return adminUsers(method, pathname, params, init, me);
  }
  return undefined;
}
