import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { featuredActionDisabledReason, featuredEligibilityReason, featuredSaveError } from "@/lib/admin/featured-members";
import { adminUsersApi, parseAdminUser, type AdminUser } from "@/lib/admin/users";
import { ApiError } from "@/lib/api/errors";
import type { ApiFetch } from "@/lib/api/client";
import { mockFetch, MOCK_ME_STORAGE_KEY } from "@/lib/api/mock";
import { readMockAudit, readMockAdminUsers } from "@/lib/api/mock-admin";
import { MOCK_CURATED_MEMBERS_STORAGE_KEY } from "@/lib/api/mock-admin-featured";
import { MOCK_FEATURED_STORAGE_KEY } from "@/lib/api/mock-home";

const rawUser = {
  id: "u-test", privy_did: "did:privy:test", handle: "member_test", display_name: "Thành viên thử",
  role: "member", position: null, department: null, status: "active", member_number: 7,
  featured: false, created_at: "2026-11-01T00:00:00Z",
};

function user(overrides: Record<string, unknown> = {}): AdminUser {
  return parseAdminUser({ ...rawUser, ...overrides })!;
}

describe("featured member metadata and eligibility", () => {
  it("preserves curated state and membership number, including zero", () => {
    expect(user({ featured: true, member_number: 0 })).toMatchObject({ featured: true, member_number: 0 });
    expect(featuredActionDisabledReason(user({ member_number: 0 }))).toBeUndefined();
    expect(featuredActionDisabledReason(user({ role: "mentor", privy_did: null }))).toBeUndefined();
  });

  it.each([undefined, null, "false", 1])("keeps unknown featured metadata unavailable: %s", (featured) => {
    const parsed = user({ featured });
    expect(parsed.featured).toBeUndefined();
    expect(featuredActionDisabledReason(parsed)).toContain("Chưa tải được trạng thái");
  });

  it("does not guess eligibility from unknown account status or membership number", () => {
    expect(featuredActionDisabledReason(user({ status: undefined }))).toContain("Chưa tải được trạng thái");
    for (const member_number of [undefined, null, -1, 1.5, "7"]) {
      expect(featuredActionDisabledReason(user({ member_number }))).toContain("số thành viên");
    }
  });

  it.each([
    [{ status: "locked" }, "hoạt động"],
    [{ role: "community" }, "Member và Mentor"],
    [{ handle: null }, "handle"],
    [{ handle: "Invalid Handle" }, "handle"],
  ])("explains why an unselected profile is ineligible", (override, reason) => {
    expect(featuredActionDisabledReason(user(override))).toContain(reason);
  });

  it("allows removing a curated user even after eligibility is lost", () => {
    const selected = user({ featured: true, status: "locked", role: "community", handle: null, member_number: null });
    expect(featuredEligibilityReason(selected)).toBeDefined();
    expect(featuredActionDisabledReason(selected)).toBeUndefined();
  });

  it("uses the exact boolean-only Admin patch and keeps the returned selection", async () => {
    const fetcher = vi.fn().mockResolvedValue({ ...rawUser, featured: true });
    const api = adminUsersApi(fetcher as ApiFetch);
    expect((await api.update("u-test", { featured: true })).featured).toBe(true);
    expect(fetcher).toHaveBeenCalledWith("/admin/users/u-test", { method: "PATCH", body: '{"featured":true}' });
  });

  it("translates the server's eligibility error without reporting success", () => {
    expect(featuredSaveError(new ApiError(422, "featured_ineligible", "English message", "featured"))).toContain("không còn đủ điều kiện");
    expect(featuredSaveError(new Error("Mất kết nối"))).toBe("Mất kết nối");
  });
});

describe("mock curated homepage membership", () => {
  const admin = { did: "did:privy:featured-admin" };
  let store: Map<string, string>;
  const api = () => adminUsersApi(((path, init) => mockFetch(path, init, admin)) as ApiFetch);
  const homepage = () => mockFetch("/members/featured", undefined, admin) as Promise<Array<{ id: string }>>;

  beforeEach(() => {
    store = new Map([[MOCK_ME_STORAGE_KEY, JSON.stringify({ role: "member", position: "president", handle: "admin_test", member_number: 5 })]]);
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("preserves existing homepage fixtures and manual overrides before Admin curation", async () => {
    expect(await homepage()).toHaveLength(12);
    store.set(MOCK_FEATURED_STORAGE_KEY, "[]");
    expect(await homepage()).toEqual([]);
  });

  it("shares selection across Admin reload and HOME without changing membership", async () => {
    store.set(MOCK_FEATURED_STORAGE_KEY, "[]");
    const before = readMockAdminUsers().find((row) => row.id === "u-khanh");
    expect((await api().update("u-khanh", { featured: true })).featured).toBe(true);
    expect((await api().list({ q: "giakhanh", filter: "all" })).items[0].featured).toBe(true);
    expect((await homepage()).map((row) => row.id)).toEqual(["u-khanh"]);
    expect(readMockAdminUsers().find((row) => row.id === "u-khanh")).toMatchObject({
      role: before!.role, position: before!.position, department: before!.department,
      handle: before!.handle, member_number: before!.member_number,
    });
    expect(readMockAudit()[0]).toMatchObject({ action: "create", table_name: "featured_members", record_id: "u-khanh" });
  });

  it("keeps repeated writes idempotent and appends only after an actual removal", async () => {
    await api().update("u-khanh", { featured: true });
    await api().update("mock-user", { featured: true });
    await api().update("u-khanh", { featured: true });
    expect(readMockAudit()).toHaveLength(2);
    expect(JSON.parse(store.get(MOCK_CURATED_MEMBERS_STORAGE_KEY)!)).toEqual(["u-khanh", "mock-user"]);
    await api().update("u-khanh", { featured: false });
    await api().update("u-khanh", { featured: false });
    expect(readMockAudit()).toHaveLength(3);
    await api().update("u-khanh", { featured: true });
    expect((await homepage()).map((row) => row.id)).toEqual(["mock-user", "u-khanh"]);
  });

  it("permits self featured-only writes while preserving self membership protections", async () => {
    const selected = await api().update("mock-user", { featured: true });
    expect(selected).toMatchObject({ role: "member", position: "president", featured: true });
    await expect(api().update("mock-user", { role: "community" })).rejects.toMatchObject({ status: 403, code: "self_change" });
    await expect(api().update("mock-user", { role: "community", featured: false })).rejects.toMatchObject({ status: 403, code: "self_change" });
    expect((await api().update("mock-user", { featured: false })).featured).toBe(false);
  });

  it("rejects ineligible adds with the contracted error and no selection/audit change", async () => {
    await expect(api().update("u-phuc", { featured: true })).rejects.toMatchObject({ status: 422, code: "featured_ineligible", field: "featured" });
    expect(store.has(MOCK_CURATED_MEMBERS_STORAGE_KEY)).toBe(false);
    expect(readMockAudit()).toEqual([]);
  });

  it("retains curated state when a selected profile is locked, but hides it from HOME", async () => {
    await api().update("u-khanh", { featured: true });
    expect((await api().lock("u-khanh", "Tạm khoá thử")).featured).toBe(true);
    expect((await api().list({ q: "giakhanh", filter: "all" })).items[0]).toMatchObject({ status: "locked", featured: true });
    expect(await homepage()).toEqual([]);
    expect((await api().update("u-khanh", { featured: false })).featured).toBe(false);
  });

  it("does not grant non-admin accounts access to curation", async () => {
    store.set(MOCK_ME_STORAGE_KEY, JSON.stringify({ role: "member", position: null }));
    await expect(api().update("u-khanh", { featured: true })).rejects.toMatchObject({ status: 403 });
    expect(store.has(MOCK_CURATED_MEMBERS_STORAGE_KEY)).toBe(false);
  });
});
