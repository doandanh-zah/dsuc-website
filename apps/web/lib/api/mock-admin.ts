// Mock backend for the admin screens (role requests, users, audit log), kept in localStorage.
// Every write adds an audit row, as the real backend must.
//
//   localStorage.removeItem("dsuc.mockRoleRequests")   // back to the seeded requests
//   localStorage.removeItem("dsuc.mockAdminUsers")
//   localStorage.removeItem("dsuc.mockAuditLog")
//   localStorage.removeItem("dsuc.mockDepartments")

import type { AuditChange, AuditEntry } from "@/lib/admin/audit";
import type { AdminPerson } from "@/lib/admin/parse";
import { MEDIA_DEPARTMENT_KEY } from "@/lib/admin/departments";
import { POSITIONS } from "@/lib/admin/positions";
import { ROLE_REQUEST_STATUSES, type RoleRequestStatus } from "@/lib/admin/role-requests";
import { isAdmin } from "@/lib/auth/roles";
import { fold } from "@/lib/members/directory";
import { ROLE_LABELS } from "@/lib/members/labels";
import { DEPARTMENTS } from "@/lib/profile/departments";
import { ApiError } from "./errors";
import { mockAdminTables } from "./mock-admin-tables";
import type { Me, Role } from "./types";

export const MOCK_ROLE_REQUESTS_STORAGE_KEY = "dsuc.mockRoleRequests";
export const MOCK_ADMIN_USERS_STORAGE_KEY = "dsuc.mockAdminUsers";
export const MOCK_AUDIT_STORAGE_KEY = "dsuc.mockAuditLog";
export const MOCK_DEPARTMENTS_STORAGE_KEY = "dsuc.mockDepartments";

/** A user row as the admin mock stores it. */
export type MockAdminUser = AdminPerson & {
  role: Role;
  department: string | null;
  position: string | null;
  created_at: string;
  status?: "active" | "locked";
  lock_reason?: string | null;
};

type MockDepartment = { key: string; name: string; lead_user_id: string | null };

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
    u("u-quan", "Phạm Minh Quân", "minhquan", "quan.pham@gmail.com", "member", "Media", null, 250),
    u("u-linh", "Võ Khánh Linh", "khanhlinh", "linh.vo@dut.udn.vn", "member", "Technical", null, 120),
    u("u-son", "Đặng Hoài Sơn", "hoaison", "son.dang@gmail.com", "mentor", null, null, 200),
    u("u-phuc", "Lê Hoàng Phúc", null, "phuc.le@dut.udn.vn", "community", null, null, 2),
    u("u-loc", "Huỳnh Tấn Lộc", "tanloc", null, "community", null, null, 3),
    u("u-mai", "Bùi Ngọc Mai", null, "mai.bui@gmail.com", "community", null, null, 5),
    u("u-tri", "Lương Minh Trí", "minhtri", "tri.luong@gmail.com", "member", "Business", null, 10),
    u("u-vy", "Trịnh Tường Vy", null, "vy.trinh@gmail.com", "community", null, null, 9),
    u("u-bao", "Võ Gia Bảo", "giabao", "bao.vo@gmail.com", "member", "Business", null, 260),
    u("u-qanh", "Đặng Quỳnh Anh", "quynhanh", "anh.dang@gmail.com", "member", "Media", "media_lead", 255),
    u("u-nam", "Trương Văn Nam", null, "nam.truong@gmail.com", "community", null, null, 1),
    ...[
      "Hồ Minh Tâm", "Lý Thanh Hương", "Phan Đức Huy", "Mai Phương Thảo", "Cao Bá Long", "Đỗ Ngọc Hân",
      "Tạ Quốc Việt", "Kiều Bảo Ngọc", "Lâm Gia Huy", "Vũ Hải Yến", "Dương Minh Nhật", "Châu Kim Ngân",
    ].map((name, i) =>
      u(`u-extra-${i + 1}`, name, null, `user${i + 1}@example.com`, i % 4 === 0 ? "member" : "community", i % 4 === 0 ? "Technical" : null, null, 20 + i * 7),
    ),
  ];
}

function seedDepartments(): MockDepartment[] {
  const leads: Record<string, string> = { Technical: "u-duong", Business: "u-bao", [MEDIA_DEPARTMENT_KEY]: "u-qanh" };
  return DEPARTMENTS.map((d) => ({ key: d.value, name: d.label, lead_user_id: leads[d.value] ?? null }));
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
export const readMockDepartments = () => read<MockDepartment>(MOCK_DEPARTMENTS_STORAGE_KEY, seedDepartments);
const writeMockDepartments = (rows: MockDepartment[]) => write(MOCK_DEPARTMENTS_STORAGE_KEY, rows);

const isActiveAdmin = (u: MockAdminUser) => isAdmin(u) && u.status !== "locked";

/**
 * Saves `after` for one user and keeps department leads in step (lib/admin/departments.ts):
 * a lead must be a member of their department, and the Media lead ⇔ position media_lead.
 * Returns the stored rows of every user that changed (the target first).
 */
function commitUser(after: MockAdminUser): MockAdminUser[] {
  const users = readMockAdminUsers();
  const departments = readMockDepartments();
  const changed = new Map<string, MockAdminUser>([[after.id, after]]);
  const target = after;

  if (target.position === "media_lead") {
    if (target.role !== "member" || target.department !== MEDIA_DEPARTMENT_KEY) {
      throw new ApiError(400, "media_lead_requires_media", "Media lead là trưởng ban Media: người này cần thuộc ban Media.");
    }
  }
  for (const d of departments) {
    const stillLeads = target.role === "member" && target.department === d.key;
    if (d.lead_user_id === target.id && (!stillLeads || (d.key === MEDIA_DEPARTMENT_KEY && target.position !== "media_lead"))) {
      d.lead_user_id = null;
      if (d.key === MEDIA_DEPARTMENT_KEY && target.position === "media_lead") target.position = null;
    }
    if (d.key === MEDIA_DEPARTMENT_KEY && target.position === "media_lead" && d.lead_user_id !== target.id) {
      const previous = users.find((u) => u.id === d.lead_user_id);
      if (previous && previous.position === "media_lead") changed.set(previous.id, { ...previous, position: null });
      d.lead_user_id = target.id;
    }
  }
  writeMockAdminUsers(users.map((u) => changed.get(u.id) ?? u));
  writeMockDepartments(departments);
  return [...changed.values()];
}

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
  const before = users.find((u) => u.id === request.user_id);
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
      const [after] = commitUser({ ...before, role: newRole, department, position });
      changes = userChanges(before, after);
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
        if (filter === "locked" && u.status !== "locked") return false;
        if (params.get("department") && u.department !== params.get("department")) return false;
        if ((filter === "community" || filter === "member" || filter === "mentor") && u.role !== filter) return false;
        if (!q) return true;
        return fold([u.display_name, u.email, u.handle].filter(Boolean).join(" ")).includes(q);
      })
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const offset = Math.max(0, Number(params.get("offset")) || 0);
    const limit = Math.min(100, Math.max(1, Number(params.get("limit")) || 20));
    return { items: rows.slice(offset, offset + limit), total: rows.length };
  }

  const lockMatch = /^\/admin\/users\/([^/]+)\/(lock|unlock)$/.exec(pathname);
  if (lockMatch && method === "POST") return lockUser(decodeURIComponent(lockMatch[1]), lockMatch[2] as "lock" | "unlock", init, me);

  const match = /^\/admin\/users\/([^/]+)$/.exec(pathname);
  if (!match || method !== "PATCH") return undefined;
  const userId = decodeURIComponent(match[1]);
  if (userId === me.id) throw new ApiError(403, "self_change", "Không thể tự đổi role hoặc quyền của chính mình.");
  const before = stored.find((u) => u.id === userId);
  if (!before) throw new ApiError(404, "not_found", "Không tìm thấy người dùng (mock).");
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
    if (department && !readMockDepartments().some((d) => d.key === department)) throw new ApiError(400, "invalid_department", "Ban không hợp lệ.");
    after.department = department;
    // Leaving Media ends being its lead, and with it position media_lead.
    if (department !== MEDIA_DEPARTMENT_KEY && after.position === "media_lead" && !("position" in input)) after.position = null;
  }
  if (isAdmin(before) && !isAdmin(after) && all.filter(isActiveAdmin).length <= 1) {
    throw new ApiError(409, "last_admin", "Không thể gỡ quyền của admin cuối cùng.");
  }

  if (userChanges(before, after).length === 0) return before;
  const [saved] = commitUser(after);
  writeAudit({ actor: actorOf(me), action: "user.update", target: { type: "user", id: before.id, label: personLabel(before) }, note: noteOf(input.note), changes: userChanges(before, saved) });
  return saved;
}

function lockUser(userId: string, action: "lock" | "unlock", init: RequestInit | undefined, me: Me): MockAdminUser {
  const all = [selfRow(me), ...readMockAdminUsers().filter((u) => u.id !== me.id)];
  if (userId === me.id) throw new ApiError(403, "self_lock", "Không thể tự khoá tài khoản của chính mình.");
  const before = readMockAdminUsers().find((u) => u.id === userId);
  if (!before) throw new ApiError(404, "not_found", "Không tìm thấy người dùng (mock).");
  const input = body(init);
  const target = { type: "user", id: before.id, label: personLabel(before) };
  if (action === "lock") {
    const reason = noteOf(input.reason);
    if (!reason) throw new ApiError(400, "reason_required", "Cần lý do khoá.");
    if (before.status === "locked") return before;
    if (isActiveAdmin(before) && all.filter(isActiveAdmin).length <= 1) throw new ApiError(409, "last_admin", "Không thể khoá admin cuối cùng.");
    const [saved] = commitUser({ ...before, status: "locked", lock_reason: reason });
    writeAudit({ actor: actorOf(me), action: "user.lock", target, note: reason, changes: [{ field: "Trạng thái", before: "Hoạt động", after: "Đã khoá" }] });
    return saved;
  }
  if (before.status !== "locked") return before;
  const [saved] = commitUser({ ...before, status: "active", lock_reason: null });
  writeAudit({ actor: actorOf(me), action: "user.unlock", target, note: noteOf(input.note), changes: [{ field: "Trạng thái", before: "Đã khoá", after: "Hoạt động" }] });
  return saved;
}

function slug(name: string): string {
  return fold(name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "ban";
}

/** /admin/departments…; `undefined` when the path is not one of these. */
function adminDepartments(method: string, pathname: string, init: RequestInit | undefined, me: Me): unknown {
  const departments = readMockDepartments();
  const users = readMockAdminUsers();
  const withCounts = (d: MockDepartment) => departmentView(d, users);
  const nameError = (name: unknown, exceptKey: string | null): string => {
    const n = typeof name === "string" ? name.trim() : "";
    if (!n || [...n].length > 40) throw new ApiError(400, "invalid_name", "Tên ban 1–40 ký tự.");
    if (departments.some((d) => d.key !== exceptKey && d.name.toLocaleLowerCase("vi") === n.toLocaleLowerCase("vi"))) {
      throw new ApiError(409, "department_exists", "Đã có ban tên này.");
    }
    return n;
  };
  const actor = actorOf(me);

  if (pathname === "/admin/departments") {
    if (method === "GET") return departments.map(withCounts);
    if (method === "POST") {
      const name = nameError(body(init).name, null);
      let key = slug(name);
      for (let i = 2; departments.some((d) => d.key === key); i++) key = `${slug(name)}-${i}`;
      const created: MockDepartment = { key, name, lead_user_id: null };
      writeMockDepartments([...departments, created]);
      writeAudit({ actor, action: "department.create", target: { type: "department", id: key, label: name }, note: null, changes: [{ field: "Tên", before: null, after: name }] });
      return withCounts(created);
    }
    return undefined;
  }

  const key = decodeURIComponent(pathname.slice("/admin/departments/".length));
  const index = departments.findIndex((d) => d.key === key);
  if (index === -1) throw new ApiError(404, "not_found", "Không tìm thấy ban (mock).");
  const dept = departments[index];
  const target = { type: "department", id: dept.key, label: dept.name };

  if (method === "DELETE") {
    if (users.some((u) => u.department === key)) throw new ApiError(409, "department_not_empty", "Ban còn người, chuyển họ sang ban khác trước.");
    writeMockDepartments(departments.filter((_, i) => i !== index));
    writeAudit({ actor, action: "department.delete", target, note: null, changes: [{ field: "Tên", before: dept.name, after: null }] });
    return null;
  }
  if (method !== "PATCH") return undefined;

  const input = body(init);
  const changes: AuditChange[] = [];
  if ("name" in input) {
    const name = nameError(input.name, key);
    if (name !== dept.name) changes.push({ field: "Tên", before: dept.name, after: name });
    dept.name = name;
  }
  if ("lead_user_id" in input) {
    const leadId = typeof input.lead_user_id === "string" && input.lead_user_id ? input.lead_user_id : null;
    const lead = leadId ? users.find((u) => u.id === leadId) : null;
    if (leadId && (!lead || lead.role !== "member" || lead.department !== key)) {
      throw new ApiError(400, "lead_not_in_department", "Trưởng ban phải là member của ban này.");
    }
    if (lead && key === MEDIA_DEPARTMENT_KEY && isAdmin(lead)) {
      throw new ApiError(409, "lead_has_admin_position", "Người giữ position admin không thể là trưởng ban Media (position media_lead).");
    }
    const previous = users.find((u) => u.id === dept.lead_user_id);
    if ((previous?.id ?? null) !== leadId) {
      changes.push({ field: "Trưởng ban", before: previous ? personLabel(previous) : null, after: lead ? personLabel(lead) : null });
    }
    dept.lead_user_id = leadId;
    writeMockDepartments(departments);
    // Media: the lead holds media_lead, and only them.
    if (key === MEDIA_DEPARTMENT_KEY) {
      if (previous && previous.id !== leadId && previous.position === "media_lead") commitUser({ ...previous, position: null });
      if (lead && lead.position !== "media_lead") commitUser({ ...lead, position: "media_lead" });
    }
  }
  const saved = readMockDepartments().map((d) => (d.key === key ? { ...d, name: dept.name } : d));
  writeMockDepartments(saved);
  if (changes.length > 0) writeAudit({ actor, action: "department.update", target: { ...target, label: dept.name }, note: null, changes });
  return departmentView(saved.find((d) => d.key === key) ?? dept, readMockAdminUsers());
}

function departmentView(d: MockDepartment, users: MockAdminUser[]) {
  const lead = users.find((u) => u.id === d.lead_user_id);
  return {
    ...d,
    lead: lead ? { id: lead.id, display_name: lead.display_name, handle: lead.handle, email: lead.email, avatar_url: lead.avatar_url } : null,
    member_count: users.filter((u) => u.department === d.key).length,
  };
}

/**
 * Admin endpoints of this file. The caller has already checked that `me` is an admin.
 * Returns `undefined` for paths it does not handle.
 */
export function mockAdminFetch(method: string, pathname: string, params: URLSearchParams, init: RequestInit | undefined, me: Me): unknown {
  if (pathname === "/admin/role-requests" || pathname.startsWith("/admin/role-requests/")) {
    return roleRequests(method, pathname, params, init, me);
  }
  if (pathname === "/admin/schema" || pathname.startsWith("/admin/tables/")) {
    return mockAdminTables(method, pathname, params, init, ({ table, rowId, before, after }) => {
      const label = String((after ?? before)?.title ?? (after ?? before)?.name ?? (after ?? before)?.value ?? rowId);
      const keys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})])].filter((k) => k !== "id" && k !== "updated_at");
      const show = (v: unknown) => (v === undefined || v === null || v === "" ? null : typeof v === "string" ? v : JSON.stringify(v));
      writeAudit({
        actor: actorOf(me),
        action: `${table}.${before === null ? "create" : after === null ? "delete" : "update"}`,
        target: { type: table, id: rowId, label },
        note: null,
        changes: keys.map((k) => ({ field: k, before: show(before?.[k]), after: show(after?.[k]) })).filter((c) => c.before !== c.after),
      });
    });
  }
  if (pathname === "/admin/departments" || pathname.startsWith("/admin/departments/")) {
    return adminDepartments(method, pathname, init, me);
  }
  if (pathname === "/admin/users" || pathname.startsWith("/admin/users/")) {
    return adminUsers(method, pathname, params, init, me);
  }
  return undefined;
}
