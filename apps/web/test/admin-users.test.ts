import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ADMIN_USER_PATHS,
  adminUsersApi,
  departmentPatch,
  parseAdminUser,
  parseAdminUserPage,
  rangeText,
  removesOwnAdmin,
  riskyChanges,
  roleFormPatch,
  validateRoleForm,
  type AdminUser,
} from "@/lib/admin/users";
import type { ApiFetch } from "@/lib/api/client";
import { MOCK_ME_STORAGE_KEY, mockFetch, type MockIdentity } from "@/lib/api/mock";
import { departmentsApi, validateDepartmentName, DEFAULT_DEPARTMENTS } from "@/lib/admin/departments";
import { readMockAdminUsers, readMockAudit, readMockDepartments } from "@/lib/api/mock-admin";

const user = (over: Partial<AdminUser> = {}): AdminUser => ({
  id: "u-1",
  display_name: "Võ Gia Bảo",
  handle: "giabao",
  email: null,
  avatar_url: null,
  role: "member",
  status: "active",
  lock_reason: null,
  position: null,
  department: "Business",
  created_at: "2026-03-03T00:00:00Z",
  ...over,
});

describe("admin users contract", () => {
  it("builds the list path with only the filters that are set", () => {
    expect(ADMIN_USER_PATHS.list({ q: "", filter: "all", offset: 0 })).toBe("/admin/users?limit=20");
    expect(ADMIN_USER_PATHS.list({ q: " bảo ", filter: "admin", offset: 40 })).toBe(
      `/admin/users?q=${encodeURIComponent("bảo").replace(/%20/g, "+")}&filter=admin&offset=40&limit=20`,
    );
    expect(ADMIN_USER_PATHS.user("a/b")).toBe("/admin/users/a%2Fb");
  });

  it("parses users: drops bad rows, a position on a non-member is ignored", () => {
    expect(parseAdminUser({ id: "x", role: "mentor", position: "president", created_at: "2026-01-01T00:00:00Z" })?.position).toBeNull();
    expect(parseAdminUser({ id: "x", role: "king", created_at: "2026-01-01T00:00:00Z" })).toBeNull();
    expect(parseAdminUser({ id: "x", role: "member" })).toBeNull();
    const page = parseAdminUserPage({ items: [{ id: "a", role: "member", created_at: "2026-01-01T00:00:00Z" }, 3], total: 48 });
    expect(page).toMatchObject({ total: 48 });
    expect(page.items).toHaveLength(1);
    expect(parseAdminUserPage(null)).toEqual({ items: [], total: 0 });
  });

  it("formats the range like the design", () => {
    expect(rangeText(0, 6, 48)).toBe("1–6 trên 48");
    expect(rangeText(20, 7, 27)).toBe("21–27 trên 27");
    expect(rangeText(0, 0, 0)).toBe("0 trên 0");
  });
});

describe("role / position form", () => {
  it("sends only what changed, and clears the position when leaving member", () => {
    const lead = user({ position: "corelead" });
    expect(roleFormPatch(lead, { role: "member", position: "corelead", note: "" })).toEqual({});
    expect(roleFormPatch(lead, { role: "mentor", position: "corelead", note: " ok " })).toEqual({ role: "mentor", position: null, note: "ok" });
    expect(roleFormPatch(user(), { role: "member", position: "media_lead", note: "" })).toEqual({ position: "media_lead", note: null });
    expect(validateRoleForm({ role: "community", position: "president", note: "" }).position).toBeTruthy();
    expect(validateRoleForm({ role: "member", position: "media_lead", note: "" }, "Business").position).toBeTruthy();
    expect(validateRoleForm({ role: "member", position: "media_lead", note: "" }, "Media")).toEqual({});
  });

  it("flags lowering a role and admin rights (given or taken); media_lead is not admin", () => {
    expect(riskyChanges(user(), { role: "community" })).toEqual(["hạ role"]);
    expect(riskyChanges(user({ position: "president" }), { position: null })).toEqual(["gỡ quyền admin"]);
    expect(riskyChanges(user(), { position: "vice_president" })).toEqual(["cấp quyền admin"]);
    expect(riskyChanges(user(), { position: "media_lead" })).toEqual([]);
    expect(riskyChanges(user({ role: "community" }), { role: "mentor" })).toEqual([]);
  });

  it("refuses to take admin rights from yourself", () => {
    const me = user({ id: "me", position: "president" });
    expect(removesOwnAdmin(me, "me", { position: "corelead" })).toBe(false);
    expect(removesOwnAdmin(me, "me", { position: null })).toBe(true);
    expect(removesOwnAdmin(me, "someone-else", { position: null })).toBe(false);
  });

  it("department patch is empty when nothing changed", () => {
    expect(departmentPatch(user(), { department: "Business", note: "" })).toEqual({});
    expect(departmentPatch(user(), { department: "", note: "rời ban" })).toEqual({ department: null, note: "rời ban" });
  });
});

describe("mock /admin/users", () => {
  const admin: MockIdentity = { did: "did:privy:admin" };
  let store: Map<string, string>;
  const api = () => adminUsersApi(((path, init) => mockFetch(path, init, admin)) as ApiFetch);

  beforeEach(() => {
    store = new Map([[MOCK_ME_STORAGE_KEY, JSON.stringify({ role: "member", position: "president", display_name: "Admin Test" })]]);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("searches without accents, filters admins, pages with offset", async () => {
    expect((await api().list({ q: "bao", filter: "all", offset: 0 })).items.map((u) => u.display_name)).toContain("Võ Gia Bảo");
    const admins = await api().list({ q: "", filter: "admin", offset: 0 });
    expect(admins.items.every((u) => u.role === "member" && ["president", "vice_president", "corelead"].includes(u.position ?? ""))).toBe(true);
    expect(admins.items.some((u) => u.position === "media_lead")).toBe(false);
    const first = await api().list({ q: "", filter: "all", offset: 0 });
    const second = await api().list({ q: "", filter: "all", offset: 20 });
    expect(first.items).toHaveLength(20);
    expect(second.items.length).toBe(first.total - 20);
  });

  it("updates a user and writes one audit row with the changes", async () => {
    const updated = await api().update("u-linh", { position: "corelead", note: "Lên core." });
    expect(updated).toMatchObject({ role: "member", position: "corelead" });
    expect(readMockAudit()[0]).toMatchObject({
      action: "user.update",
      target: { id: "u-linh" },
      note: "Lên core.",
      changes: [{ field: "Position", before: null, after: "Core lead" }],
    });
    const demoted = await api().update("u-linh", { role: "mentor" });
    expect(demoted.position).toBeNull();
    expect(readMockAudit()[0].changes).toEqual([
      { field: "Role", before: "Member", after: "Mentor" },
      { field: "Position", before: "Core lead", after: null },
    ]);
  });

  it("refuses self changes, positions for non-members and unknown departments", async () => {
    await expect(api().update("mock-user", { position: null })).rejects.toMatchObject({ status: 403, code: "self_change" });
    await expect(api().update("u-son", { position: "president" })).rejects.toMatchObject({ code: "position_requires_member" });
    await expect(api().update("u-son", { department: "Marketing" })).rejects.toMatchObject({ code: "invalid_department" });
  });
});

describe("departments", () => {
  it("validates names: required, ≤ 40, unique ignoring case", () => {
    expect(validateDepartmentName(" ", DEFAULT_DEPARTMENTS, null)).toBeTruthy();
    expect(validateDepartmentName("x".repeat(41), DEFAULT_DEPARTMENTS, null)).toBeTruthy();
    expect(validateDepartmentName("media", DEFAULT_DEPARTMENTS, null)).toBeTruthy();
    expect(validateDepartmentName("Media", DEFAULT_DEPARTMENTS, "Media")).toBeUndefined();
    expect(validateDepartmentName("Design", DEFAULT_DEPARTMENTS, null)).toBeUndefined();
  });
});

describe("mock departments, Media lead sync and locking", () => {
  const admin: MockIdentity = { did: "did:privy:admin" };
  let store: Map<string, string>;
  const fetcher = ((path, init) => mockFetch(path, init, admin)) as ApiFetch;
  const users = adminUsersApi(fetcher);
  const depts = departmentsApi(fetcher);
  const find = (id: string) => readMockAdminUsers().find((u) => u.id === id);
  const mediaLead = () => readMockDepartments().find((d) => d.key === "Media")?.lead_user_id;

  beforeEach(() => {
    store = new Map([[MOCK_ME_STORAGE_KEY, JSON.stringify({ role: "member", position: "president" })]]);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("lists departments with head counts and leads", async () => {
    const list = await depts.list();
    expect(list.map((d) => d.key)).toEqual(["Technical", "Business", "Media", "Other"]);
    const media = list.find((d) => d.key === "Media");
    expect(media).toMatchObject({ lead_user_id: "u-qanh", lead: { display_name: "Đặng Quỳnh Anh" } });
    expect(media?.member_count).toBe(2);
  });

  it("creates, renames, refuses to delete a department with people, deletes an empty one", async () => {
    const design = await depts.create("Design");
    expect(design).toMatchObject({ key: "design", name: "Design", member_count: 0 });
    await expect(depts.create("design")).rejects.toMatchObject({ code: "department_exists" });
    expect((await depts.update("design", { name: "Thiết kế" })).name).toBe("Thiết kế");
    await expect(depts.remove("Business")).rejects.toMatchObject({ status: 409, code: "department_not_empty" });
    await depts.remove("design");
    expect(readMockDepartments().some((d) => d.key === "design")).toBe(false);
    expect(readMockAudit().map((a) => a.action)).toEqual(["department.delete", "department.update", "department.create"]);
  });

  it("Media lead ⇔ media_lead, both ways", async () => {
    // Setting the lead moves the position.
    await depts.update("Media", { lead_user_id: "u-quan" });
    expect(find("u-quan")?.position).toBe("media_lead");
    expect(find("u-qanh")?.position).toBeNull();
    // Giving the position moves the lead.
    await users.update("u-qanh", { position: "media_lead" });
    expect(mediaLead()).toBe("u-qanh");
    expect(find("u-quan")?.position).toBeNull();
    // Taking the position away, or leaving the department, clears the lead.
    await users.update("u-qanh", { department: "Business" });
    expect(mediaLead()).toBeNull();
    expect(find("u-qanh")?.position).toBeNull();
  });

  it("a lead must be a member of the department; an admin cannot be the Media lead", async () => {
    await expect(depts.update("Media", { lead_user_id: "u-linh" })).rejects.toMatchObject({ code: "lead_not_in_department" });
    await users.update("u-ha", { department: "Media" });
    await expect(depts.update("Media", { lead_user_id: "u-ha" })).rejects.toMatchObject({ code: "lead_has_admin_position" });
    await expect(users.update("u-linh", { position: "media_lead" })).rejects.toMatchObject({ code: "media_lead_requires_media" });
    // Other departments only need membership.
    await depts.update("Technical", { lead_user_id: "u-linh" });
    await users.update("u-linh", { role: "mentor" });
    expect(readMockDepartments().find((d) => d.key === "Technical")?.lead_user_id).toBeNull();
  });

  it("locks with a reason and unlocks; refuses self and missing reason; filter shows locked", async () => {
    await expect(users.lock("u-tri", "")).rejects.toMatchObject({ code: "reason_required" });
    await expect(users.lock("mock-user", "x")).rejects.toMatchObject({ status: 403, code: "self_lock" });
    const locked = await users.lock("u-tri", "Spam.");
    expect(locked).toMatchObject({ status: "locked", lock_reason: "Spam.", role: "member" });
    expect((await users.list({ q: "", filter: "locked", offset: 0 })).items.map((u) => u.id)).toEqual(["u-tri"]);
    expect(readMockAudit()[0]).toMatchObject({ action: "user.lock", note: "Spam." });
    const unlocked = await users.unlock("u-tri", null);
    expect(unlocked).toMatchObject({ status: "active", lock_reason: null });
    expect(readMockAudit()[0].action).toBe("user.unlock");
  });
});
