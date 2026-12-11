// Mock backend for the admin screens (role requests, users, audit log), kept in localStorage.
// Every write adds an audit row, as the real backend must.
//
//   localStorage.removeItem("dsuc.mockRoleRequests")   // back to the seeded requests
//   localStorage.removeItem("dsuc.mockAdminUsers")
//   localStorage.removeItem("dsuc.mockAuditLog")
//   localStorage.removeItem("dsuc.mockDepartments")

import { auditDiff, type AdminAudit, type AuditAgent } from "@/lib/admin/audit";
import type { AdminPerson } from "@/lib/admin/parse";
import { MEDIA_DEPARTMENT_KEY } from "@/lib/admin/departments";
import { POSITIONS } from "@/lib/admin/positions";
import { ROLE_REQUEST_STATUSES, type RoleRequestStatus } from "@/lib/admin/role-requests";
import { isAdmin } from "@/lib/auth/roles";
import { fold } from "@/lib/members/directory";
import { DEPARTMENTS } from "@/lib/profile/departments";
import { ApiError } from "./errors";
import { mockAdminTables } from "./mock-admin-tables";
import { mockFeaturedEligibilityReason, readCuratedMockMembers, readMockFeaturedIds, setMockFeaturedId } from "./mock-admin-featured";
import type { Me, Role } from "./types";
import { mockHandleTaken, syncMockHandle } from "./mock-admin-handles";

export const MOCK_ROLE_REQUESTS_STORAGE_KEY = "dsuc.mockRoleRequests";
export const MOCK_ADMIN_USERS_STORAGE_KEY = "dsuc.mockAdminUsers";
export const MOCK_AUDIT_STORAGE_KEY = "dsuc.mockAuditLog";
export const MOCK_DEPARTMENTS_STORAGE_KEY = "dsuc.mockDepartments";

/** A user row as the admin mock stores it. */
export type MockAdminUser = AdminPerson & {
  privy_did?: string | null;
  role: Role;
  department: string | null;
  position: string | null;
  member_number?: number | null;
  title?: string | null;
  bio?: string | null;
  nft_avatar_url?: string | null;
  nft_mint?: string | null;
  created_at: string;
  last_seen_at?: string | null;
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
    privy_did: string | null = `did:privy:mock-${uid}`,
    lastSeenHours: number | null = privy_did ? days * 12 : null,
  ): MockAdminUser => ({
    id: uid,
    privy_did,
    display_name,
    handle,
    email,
    avatar_url: null,
    role,
    department,
    position,
    created_at: ago(days * 24),
    last_seen_at: lastSeenHours === null ? null : ago(lastSeenHours),
  });
  return [
    { ...u("u-khanh", "Nguyễn Gia Khánh", "giakhanh", "khanh.nguyen@dut.udn.vn", "member", "Technical", null, 0.5, null, null), member_number: 42, title: "Solana Builder" },
    u("u-khoa", "Trần Minh Khoa", "minhkhoa", "khoa.tran@dut.udn.vn", "member", "Technical", "president", 400, undefined, 2 / 60),
    u("u-ha", "Nguyễn Thu Hà", "thuha", "ha.nguyen@dut.udn.vn", "member", "Business", "vice_president", 380, undefined, 0.5),
    u("u-duong", "Nguyễn Ánh Dương", "anhduong", "duong.nguyen@gmail.com", "member", "Technical", "corelead", 300, undefined, 3),
    u("u-quan", "Phạm Minh Quân", "minhquan", "quan.pham@gmail.com", "member", "Media", null, 250, undefined, 26),
    u("u-linh", "Võ Khánh Linh", "khanhlinh", "linh.vo@dut.udn.vn", "member", "Technical", null, 120, undefined, 45 * 24),
    u("u-son", "Đặng Hoài Sơn", "hoaison", "son.dang@gmail.com", "mentor", null, null, 200, undefined, 12),
    u("u-phuc", "Lê Hoàng Phúc", null, "phuc.le@dut.udn.vn", "community", null, null, 2, undefined, 1),
    u("u-loc", "Huỳnh Tấn Lộc", "tanloc", null, "community", null, null, 3, undefined, 18),
    u("u-mai", "Bùi Ngọc Mai", null, "mai.bui@gmail.com", "community", null, null, 5, undefined, 72),
    u("u-tri", "Lương Minh Trí", "minhtri", "tri.luong@gmail.com", "member", "Business", null, 10, undefined, 5),
    u("u-vy", "Trịnh Tường Vy", null, "vy.trinh@gmail.com", "community", null, null, 9, undefined, null),
    u("u-bao", "Võ Gia Bảo", "giabao", "bao.vo@gmail.com", "member", "Business", null, 260, undefined, 8),
    u("u-qanh", "Đặng Quỳnh Anh", "quynhanh", "anh.dang@gmail.com", "member", "Media", "media_lead", 255, undefined, 4),
    u("u-nam", "Trương Văn Nam", null, "nam.truong@gmail.com", "community", null, null, 1, undefined, 6),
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
export const readMockAudit = () => read<AdminAudit>(MOCK_AUDIT_STORAGE_KEY, () => []);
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

/** Appends one audit row in the contract's `AdminAudit` shape (newest first). */
export type AuditEntry = Omit<AdminAudit, "id" | "created_at" | "via_agent"> & { via_agent?: AuditAgent | null };

export function writeAudit(entry: AuditEntry): AdminAudit {
  const row: AdminAudit = { ...entry, via_agent: entry.via_agent ?? null, id: mockId("audit"), created_at: new Date().toISOString() };
  write(MOCK_AUDIT_STORAGE_KEY, [row, ...readMockAudit()]);
  return row;
}

/** The fields of a user an admin can change, as audit snapshots carry them. */
function userSnapshot(u: MockAdminUser): Record<string, unknown> {
  return { role: u.role, position: u.position, department: u.department };
}

/** A note travels inside `after` (the contract has no note column). */
const withNote = (snap: Record<string, unknown>, note: string | null) => (note ? { ...snap, note } : snap);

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
  const pendingSnap = { status: "pending", user_id: request.user_id, ...(before ? userSnapshot(before) : {}) };

  let next: MockRoleRequest;
  if (match[2] === "approve") {
    const newRole = input.role;
    if (newRole !== "member" && newRole !== "mentor") throw new ApiError(400, "invalid_role", "Role không hợp lệ.");
    const position = typeof input.position === "string" && input.position ? input.position : null;
    if (position && !POSITIONS.some((p) => p.value === position)) throw new ApiError(400, "invalid_position", "Position không hợp lệ.");
    if (position && newRole !== "member") throw new ApiError(400, "position_requires_member", "Chỉ member mới có position.");
    const department = typeof input.department === "string" && input.department ? input.department : null;
    next = { ...request, status: "approved", decision: { by: actor, at: new Date().toISOString(), role: newRole, department, position, note } };
    const after = before ? commitUser({ ...before, role: newRole, department, position })[0] : null;
    writeAudit({
      actor_user_id: me.id,
      action: "approve",
      table_name: "role_requests",
      record_id: request.id,
      before: pendingSnap,
      after: withNote({ status: "approved", user_id: request.user_id, ...(after ? userSnapshot(after) : { role: newRole, department, position }) }, note),
    });
  } else {
    next = { ...request, status: "rejected", decision: { by: actor, at: new Date().toISOString(), role: null, department: null, position: null, note } };
    writeAudit({
      actor_user_id: me.id,
      action: "reject",
      table_name: "role_requests",
      record_id: request.id,
      before: pendingSnap,
      after: withNote({ ...pendingSnap, status: "rejected" }, note),
    });
  }
  write(MOCK_ROLE_REQUESTS_STORAGE_KEY, requests.map((r, i) => (i === index ? next : r)));
  return serialize(next, readMockAdminUsers());
}

/** The signed-in admin as a user row (not stored: their role comes from dsuc.mockMe). */
function selfRow(me: Me): MockAdminUser {
  return {
    ...actorOf(me),
    privy_did: me.privy_did ?? "did:privy:mock-self",
    display_name: me.display_name ?? "Bạn (tài khoản mock)",
    role: me.role,
    department: me.department ?? null,
    position: me.position ?? null,
    member_number: me.member_number,
    nft_avatar_url: me.nft_avatar_url ?? null,
    nft_mint: me.nft_mint ?? null,
    created_at: me.created_at,
    last_seen_at: new Date().toISOString(),
  };
}

function adminUserResult(user: MockAdminUser) {
  return {
    ...user,
    status: user.status ?? "active",
    member_number: user.member_number ?? null,
    nft_avatar_url: user.nft_avatar_url ?? null,
    nft_mint: user.nft_mint ?? null,
    last_seen_at: user.last_seen_at ?? null,
    featured: readMockFeaturedIds()?.includes(user.id) ?? false,
  };
}

export function readCuratedMockFeaturedMembers(me: Me) {
  return readCuratedMockMembers([selfRow(me), ...readMockAdminUsers().filter((user) => user.id !== me.id)]);
}

function changeFeatured(user: MockAdminUser, featured: boolean, note: string | null, actorId: string) {
  if (featured && mockFeaturedEligibilityReason(user)) throw new ApiError(422, "featured_ineligible", "Người dùng chưa đủ điều kiện nổi bật.", "featured");
  const change = setMockFeaturedId(user.id, featured);
  if (change.changed) {
    const snapshot = { user_id: user.id, sort_order: change.sortOrder };
    writeAudit({
      actor_user_id: actorId,
      action: featured ? "create" : "delete",
      table_name: "featured_members",
      record_id: user.id,
      before: featured ? null : snapshot,
      after: featured ? withNote(snapshot, note) : note ? { note } : null,
    });
  }
  return adminUserResult(user);
}

/** /admin/users…; `undefined` when the path is not one of these. */
function adminUsers(method: string, pathname: string, params: URLSearchParams, init: RequestInit | undefined, me: Me): unknown {
  const stored = readMockAdminUsers();
  const all = [selfRow(me), ...stored.filter((u) => u.id !== me.id)];

  if (pathname === "/admin/users" && method === "GET") {
    const q = fold(params.get("q") ?? "").trim();
    const role = params.get("role");
    const sort = params.get("sort");
    const rows = all
      .filter((u) => {
        if (params.get("admin") === "true" && !isAdmin(u)) return false;
        if (params.get("status") === "locked" && u.status !== "locked") return false;
        if (role && u.role !== role) return false;
        if (params.get("department") && u.department !== params.get("department")) return false;
        if (!q) return true;
        return fold([u.display_name, u.email, u.handle].filter(Boolean).join(" ")).includes(q);
      })
      .sort((a, b) => {
        if (sort === "last_seen_desc") {
          const aSeen = a.last_seen_at ? Date.parse(a.last_seen_at) : Number.NaN;
          const bSeen = b.last_seen_at ? Date.parse(b.last_seen_at) : Number.NaN;
          const aValid = !Number.isNaN(aSeen);
          const bValid = !Number.isNaN(bSeen);
          if (aValid && bValid && bSeen !== aSeen) return bSeen - aSeen;
          if (aValid !== bValid) return aValid ? -1 : 1;
        }
        return b.created_at.localeCompare(a.created_at) || b.id.localeCompare(a.id);
      });
    // Cursor = offset as text, like the other mock lists. Shape as in contracts/openapi.yaml.
    const offset = Math.max(0, Number(params.get("cursor")) || 0);
    const limit = Math.min(100, Math.max(1, Number(params.get("limit")) || 20));
    return { items: rows.slice(offset, offset + limit).map(adminUserResult), next_cursor: offset + limit < rows.length ? String(offset + limit) : null };
  }

  if (pathname === "/admin/users" && method === "POST") {
    const input = body(init);
    const emailRaw = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
    if (!emailRaw || emailRaw.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw)) {
      throw new ApiError(400, "invalid_email", "Email không hợp lệ.");
    }
    if (all.some((u) => u.email?.toLowerCase() === emailRaw)) {
      throw new ApiError(409, "email_taken", "Email này đã tồn tại trong hệ thống.");
    }

    const displayName = typeof input.display_name === "string" && input.display_name.trim() ? input.display_name.trim() : null;
    const handle = typeof input.handle === "string" && input.handle.trim() ? input.handle.trim() : null;
    if (handle && !/^[a-z0-9_]{3,20}$/.test(handle)) {
      throw new ApiError(400, "invalid_handle", "Handle không hợp lệ.");
    }
    if (handle && all.some((u) => u.handle?.toLowerCase() === handle.toLowerCase())) {
      throw new ApiError(409, "handle_taken", "Handle này đã có người dùng.");
    }

    const roleRaw = input.role === undefined ? "member" : input.role;
    if (roleRaw !== "community" && roleRaw !== "member" && roleRaw !== "mentor") {
      throw new ApiError(400, "invalid_role", "Role không hợp lệ.");
    }

    const position = typeof input.position === "string" && input.position ? input.position : null;
    if (position && !POSITIONS.some((p) => p.value === position)) {
      throw new ApiError(400, "invalid_position", "Position không hợp lệ.");
    }
    if (position && roleRaw !== "member") {
      throw new ApiError(400, "position_requires_member", "Chỉ member mới có position.");
    }

    const department = typeof input.department === "string" && input.department ? input.department : null;
    if (department && !readMockDepartments().some((d) => d.key === department)) {
      throw new ApiError(400, "invalid_department", "Ban không hợp lệ.");
    }
    if (position === "media_lead" && (roleRaw !== "member" || department !== MEDIA_DEPARTMENT_KEY)) {
      throw new ApiError(400, "media_lead_requires_media", "Media lead là trưởng ban Media: người này cần thuộc ban Media.");
    }

    let memberNumber: number | null = null;
    if (input.member_number !== undefined && input.member_number !== null) {
      if (typeof input.member_number !== "number" || !Number.isInteger(input.member_number) || input.member_number < 1) {
        throw new ApiError(400, "invalid_member_number", "Số thành viên phải là số nguyên dương.");
      }
      if (all.some((u) => u.member_number === input.member_number)) {
        throw new ApiError(409, "member_number_taken", "Số thành viên này đã được gán.");
      }
      memberNumber = input.member_number;
    }

    const title = typeof input.title === "string" && input.title.trim() ? input.title.trim() : null;
    const bio = typeof input.bio === "string" && input.bio.trim() ? input.bio.trim() : null;
    const created: MockAdminUser = {
      id: mockId("u"),
      privy_did: null,
      email: emailRaw,
      display_name: displayName,
      handle,
      avatar_url: null,
      role: roleRaw,
      position,
      department,
      member_number: memberNumber,
      title,
      bio,
      status: "active",
      lock_reason: null,
      created_at: new Date().toISOString(),
      last_seen_at: null,
    };
    writeMockAdminUsers([created, ...stored]);
    if (created.position === "media_lead") {
      commitUser(created);
    }
    writeAudit({
      actor_user_id: me.id,
      action: "create",
      table_name: "users",
      record_id: created.id,
      before: null,
      after: withNote(
        {
          email: created.email,
          display_name: created.display_name,
          handle: created.handle,
          role: created.role,
          position: created.position,
          department: created.department,
          member_number: created.member_number,
        },
        noteOf(input.note),
      ),
    });
    return adminUserResult(created);
  }

  const lockMatch = /^\/admin\/users\/([^/]+)\/(lock|unlock)$/.exec(pathname);
  if (lockMatch && method === "POST") return lockUser(decodeURIComponent(lockMatch[1]), lockMatch[2] as "lock" | "unlock", init, me);

  const match = /^\/admin\/users\/([^/]+)$/.exec(pathname);
  if (!match || method !== "PATCH") return undefined;
  const userId = decodeURIComponent(match[1]);
  const input = body(init);
  if ("featured" in input && typeof input.featured !== "boolean") throw new ApiError(422, "invalid_field", "Lựa chọn nổi bật không hợp lệ.", "featured");
  const membershipFields = ["role", "position", "department", "member_number"];
  const profileFields = ["handle", "avatar_url", "nft_avatar_url", "nft_mint"];
  if ("featured" in input && !profileFields.some((key) => key in input) && !membershipFields.some((key) => key in input)) {
    const target = all.find((user) => user.id === userId);
    if (!target) throw new ApiError(404, "not_found", "Không tìm thấy người dùng (mock).");
    return changeFeatured(target, input.featured as boolean, noteOf(input.note), me.id);
  }
  if (userId === me.id && membershipFields.some((key) => key in input)) throw new ApiError(403, "self_change", "Không thể tự đổi role hoặc quyền của chính mình.");
  const before = all.find((u) => u.id === userId);
  if (!before) throw new ApiError(404, "not_found", "Không tìm thấy người dùng (mock).");
  const after: MockAdminUser = { ...before };

  if ("handle" in input) {
    if (typeof input.handle !== "string" || !/^[a-z0-9_]{3,20}$/.test(input.handle)) throw new ApiError(422, "invalid_handle", "Handle không hợp lệ.", "handle");
    if (mockHandleTaken(input.handle, before, all)) throw new ApiError(409, "handle_taken", "Handle này đã có người dùng.", "handle");
    after.handle = input.handle;
  }

  if ("avatar_url" in input) {
    if (input.avatar_url !== null && (typeof input.avatar_url !== "string" || !input.avatar_url.startsWith("https://"))) {
      throw new ApiError(422, "invalid_avatar_url", "URL avatar phải là đường dẫn HTTPS.", "avatar_url");
    }
    after.avatar_url = input.avatar_url;
  }

  if ("nft_avatar_url" in input) {
    if (input.nft_avatar_url !== null && (typeof input.nft_avatar_url !== "string" || !input.nft_avatar_url.startsWith("https://"))) {
      throw new ApiError(422, "invalid_nft_avatar_url", "URL avatar NFT phải là đường dẫn HTTPS.", "nft_avatar_url");
    }
    after.nft_avatar_url = input.nft_avatar_url;
    if (input.nft_avatar_url === null && !("nft_mint" in input)) {
      after.nft_mint = null;
    }
  }

  if ("nft_mint" in input) {
    if (input.nft_mint !== null && (typeof input.nft_mint !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(input.nft_mint))) {
      throw new ApiError(422, "invalid_nft_mint", "Địa chỉ mint Solana không hợp lệ.", "nft_mint");
    }
    after.nft_mint = input.nft_mint;
  }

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
  if (input.featured === true && mockFeaturedEligibilityReason(after)) throw new ApiError(422, "featured_ineligible", "Người dùng chưa đủ điều kiện nổi bật.", "featured");

  const snapshot = (user: MockAdminUser) => ({
    ...userSnapshot(user),
    handle: user.handle,
    avatar_url: user.avatar_url,
    nft_avatar_url: user.nft_avatar_url ?? null,
    nft_mint: user.nft_mint ?? null,
  });
  if (auditDiff(snapshot(before), snapshot(after)).length === 0) return typeof input.featured === "boolean" ? changeFeatured(before, input.featured, noteOf(input.note), me.id) : adminUserResult(before);
  const saved = userId === me.id ? after : commitUser(after)[0];
  syncMockHandle(before, saved, userId === me.id);
  if (userId === me.id && (before.avatar_url !== saved.avatar_url || before.nft_avatar_url !== saved.nft_avatar_url || before.nft_mint !== saved.nft_mint)) {
    try {
      const raw = JSON.parse(globalThis.localStorage?.getItem("dsuc.mockMe") ?? "{}");
      const current = typeof raw === "object" && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
      globalThis.localStorage?.setItem(
        "dsuc.mockMe",
        JSON.stringify({ ...current, avatar_url: saved.avatar_url, nft_avatar_url: saved.nft_avatar_url ?? null, nft_mint: saved.nft_mint ?? null }),
      );
    } catch {
      // ignore storage errors in mock mode
    }
  }
  writeAudit({
    actor_user_id: me.id,
    action: "update",
    table_name: "users",
    record_id: before.id,
    before: snapshot(before),
    after: withNote(snapshot(saved), noteOf(input.note)),
  });
  return typeof input.featured === "boolean" ? changeFeatured(saved, input.featured, noteOf(input.note), me.id) : adminUserResult(saved);
}

function lockUser(userId: string, action: "lock" | "unlock", init: RequestInit | undefined, me: Me): ReturnType<typeof adminUserResult> {
  const all = [selfRow(me), ...readMockAdminUsers().filter((u) => u.id !== me.id)];
  if (userId === me.id) throw new ApiError(403, "self_lock", "Không thể tự khoá tài khoản của chính mình.");
  const before = readMockAdminUsers().find((u) => u.id === userId);
  if (!before) throw new ApiError(404, "not_found", "Không tìm thấy người dùng (mock).");
  const input = body(init);
  if (action === "lock") {
    const reason = noteOf(input.reason);
    if (!reason) throw new ApiError(400, "reason_required", "Cần lý do khoá.");
    if (before.status === "locked") return adminUserResult(before);
    if (isActiveAdmin(before) && all.filter(isActiveAdmin).length <= 1) throw new ApiError(409, "last_admin", "Không thể khoá admin cuối cùng.");
    const [saved] = commitUser({ ...before, status: "locked", lock_reason: reason });
    writeAudit({ actor_user_id: me.id, action: "lock", table_name: "users", record_id: before.id, before: { status: "active" }, after: { status: "locked", lock_reason: reason } });
    return adminUserResult(saved);
  }
  if (before.status !== "locked") return adminUserResult(before);
  const [saved] = commitUser({ ...before, status: "active", lock_reason: null });
  writeAudit({
    actor_user_id: me.id,
    action: "unlock",
    table_name: "users",
    record_id: before.id,
    before: { status: "locked", lock_reason: before.lock_reason ?? null },
    after: withNote({ status: "active" }, noteOf(input.note)),
  });
  return adminUserResult(saved);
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

  if (pathname === "/admin/departments") {
    if (method === "GET") return departments.map(withCounts);
    if (method === "POST") {
      const name = nameError(body(init).name, null);
      let key = slug(name);
      for (let i = 2; departments.some((d) => d.key === key); i++) key = `${slug(name)}-${i}`;
      const created: MockDepartment = { key, name, lead_user_id: null };
      writeMockDepartments([...departments, created]);
      writeAudit({ actor_user_id: me.id, action: "create", table_name: "departments", record_id: key, before: null, after: { ...created } });
      return withCounts(created);
    }
    return undefined;
  }

  const key = decodeURIComponent(pathname.slice("/admin/departments/".length));
  const index = departments.findIndex((d) => d.key === key);
  if (index === -1) throw new ApiError(404, "not_found", "Không tìm thấy ban (mock).");
  const dept = departments[index];

  if (method === "DELETE") {
    if (users.some((u) => u.department === key)) throw new ApiError(409, "department_not_empty", "Ban còn người, chuyển họ sang ban khác trước.");
    writeMockDepartments(departments.filter((_, i) => i !== index));
    writeAudit({ actor_user_id: me.id, action: "delete", table_name: "departments", record_id: key, before: { ...dept }, after: null });
    return null;
  }
  if (method !== "PATCH") return undefined;

  const input = body(init);
  const beforeSnap = { name: dept.name, lead_user_id: dept.lead_user_id };
  const changes: string[] = [];
  if ("name" in input) {
    const name = nameError(input.name, key);
    if (name !== dept.name) changes.push("name");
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
    if ((previous?.id ?? null) !== leadId) changes.push("lead_user_id");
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
  if (changes.length > 0) {
    writeAudit({
      actor_user_id: me.id,
      action: "update",
      table_name: "departments",
      record_id: key,
      before: beforeSnap,
      after: { name: dept.name, lead_user_id: dept.lead_user_id },
    });
  }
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
 * Sample audit rows shown by `GET /admin/audit-log` under the rows the mock has written (they are
 * not stored, so `readMockAudit` stays exactly what the screens wrote). Shapes follow
 * `AdminAudit`; the last one is a system action (`actor_user_id: null`).
 */
function seedAudit(): AdminAudit[] {
  const row = (n: number, hours: number, entry: AuditEntry): AdminAudit => ({ ...entry, via_agent: entry.via_agent ?? null, id: `audit-seed-${n}`, created_at: ago(hours) });
  // Rows 1 and 2 were made by an agent over MCP (Figma 161:7411): actor = the admin who granted it.
  const via_agent = { client_id: "client-1", client_name: "Agent soạn bài" };
  return [
    row(1, 3, { via_agent, actor_user_id: "u-khoa", action: "approve", table_name: "role_requests", record_id: "rr-0", before: { status: "pending", user_id: "u-phuc", role: "community", position: null, department: null }, after: { status: "approved", user_id: "u-phuc", role: "member", position: null, department: "Technical" } }),
    row(2, 4, { via_agent, actor_user_id: "u-duong", action: "update", table_name: "courses", record_id: "c-rust-anchor", before: { slug: "rust-anchor", title: "Rust & Anchor cho người mới", published: false, updated_at: "2026-11-12T08:00:00Z" }, after: { slug: "rust-anchor", title: "Rust & Anchor cho người mới", published: true, updated_at: "2026-11-17T10:05:12Z" } }),
    row(3, 17, { actor_user_id: "u-duong", action: "create", table_name: "homepage_stats", record_id: "4", before: null, after: { id: 4, value: "8", label: "Giải hackathon", sort_order: 4, visible: true } }),
    row(4, 20, { actor_user_id: "u-khoa", action: "delete", table_name: "partners", record_id: "p-sample", before: { name: "Đối tác mẫu", logo_url: "https://i.ibb.co/sample/logo.png", visible: false }, after: null }),
    row(5, 44, { actor_user_id: "u-khoa", action: "update", table_name: "users", record_id: "u-son", before: { role: "mentor", position: null, department: null }, after: { role: "mentor", position: null, department: null, note: "<b>Không render HTML</b> — mentor không có position" } }),
    row(6, 60, { actor_user_id: "u-ha", action: "lock", table_name: "users", record_id: "u-nam", before: { status: "active" }, after: { status: "locked", lock_reason: "Spam link lừa đảo trong nhóm." } }),
    row(7, 30 * 24, { actor_user_id: null, action: "update", table_name: "users", record_id: "u-khoa", before: { role: "community", position: null }, after: { role: "member", position: "president", source: "bootstrap" } }),
  ];
}

/** GET /admin/audit-log?cursor=&limit=&via_agent=&actor_user_id=&table_name=&action=&since=&until= (contracts/openapi.yaml `AdminAuditPage`), newest first. */
function auditLog(params: URLSearchParams) {
  const rawViaAgent = params.get("via_agent");
  let viaAgent: boolean | null = null;
  if (rawViaAgent !== null) {
    if (rawViaAgent === "1" || rawViaAgent === "true") viaAgent = true;
    else if (rawViaAgent === "0" || rawViaAgent === "false") viaAgent = false;
    else throw new ApiError(400, "invalid_query", "Tham số via_agent không hợp lệ.");
  }

  const actorUserId = params.get("actor_user_id");
  const tableName = params.get("table_name");
  if (tableName !== null && (!tableName || tableName.length > 100)) {
    throw new ApiError(400, "invalid_query", "Tham số table_name không hợp lệ.");
  }
  const action = params.get("action");
  if (action !== null && (!action || action.length > 100)) {
    throw new ApiError(400, "invalid_query", "Tham số action không hợp lệ.");
  }

  const parseBound = (raw: string | null, field: string): number | null => {
    if (raw === null) return null;
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(raw)) {
      throw new ApiError(400, "invalid_query", `Tham số ${field} không hợp lệ.`);
    }
    const ms = Date.parse(raw);
    if (!Number.isFinite(ms)) throw new ApiError(400, "invalid_query", `Tham số ${field} không hợp lệ.`);
    return ms;
  };
  const sinceMs = parseBound(params.get("since"), "since");
  const untilMs = parseBound(params.get("until"), "until");

  const rows = [...readMockAudit(), ...seedAudit()]
    .filter((r) => {
      if (viaAgent !== null && (r.via_agent !== null) !== viaAgent) return false;
      if (actorUserId !== null && (r.actor_user_id === null || r.actor_user_id.toLowerCase() !== actorUserId.toLowerCase())) return false;
      if (tableName !== null && r.table_name !== tableName) return false;
      if (action !== null && r.action !== action) return false;
      const at = Date.parse(r.created_at);
      if (sinceMs !== null && at < sinceMs) return false;
      if (untilMs !== null && at > untilMs) return false;
      return true;
    })
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  const offset = Math.max(0, Number(params.get("cursor")) || 0);
  const limit = Math.min(100, Math.max(1, Number(params.get("limit")) || 20));
  return { items: rows.slice(offset, offset + limit), next_cursor: offset + limit < rows.length ? String(offset + limit) : null };
}

/**
 * Admin endpoints of this file. The caller has already checked that `me` is an admin.
 * Returns `undefined` for paths it does not handle.
 */
export function mockResolveNft(init: RequestInit | undefined) {
  const input = body(init);
  const raw = typeof input.input === "string" ? input.input.trim() : "";
  const mintPattern = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
  let mint: string | null = mintPattern.test(raw) ? raw : null;
  if (!mint && raw) {
    try {
      const url = new URL(raw);
      const match = /\/(?:token|item|item-details|address)\/([1-9A-HJ-NP-Za-km-z]{32,44})(?:[/?#]|$)/.exec(url.pathname);
      if (match) mint = match[1];
    } catch {
      // not a URL
    }
  }
  if (!mint) {
    throw new ApiError(422, "invalid_nft_input", "Không tách được địa chỉ mint Solana hợp lệ.");
  }
  return {
    mint,
    name: `DSUC Genesis #${mint.slice(0, 4)}`,
    image_url: `https://images.example.test/nft-${mint.slice(0, 6)}.png`,
    collection: "DSUC Genesis",
  };
}

export function mockAdminFetch(method: string, pathname: string, params: URLSearchParams, init: RequestInit | undefined, me: Me): unknown {
  if (pathname === "/admin/nft/resolve" && method === "POST") return mockResolveNft(init);
  if (pathname === "/admin/audit-log" && method === "GET") return auditLog(params);
  if (pathname === "/admin/role-requests" || pathname.startsWith("/admin/role-requests/")) {
    return roleRequests(method, pathname, params, init, me);
  }
  if (pathname === "/admin/schema" || pathname.startsWith("/admin/tables/")) {
    return mockAdminTables(method, pathname, params, init, ({ table, rowId, before, after }) => {
      writeAudit({
        actor_user_id: me.id,
        action: before === null ? "create" : after === null ? "delete" : "update",
        table_name: table,
        record_id: rowId,
        before,
        after,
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
