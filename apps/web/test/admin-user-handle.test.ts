import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { adminUsersApi } from "@/lib/admin/users";
import { handleSaveError, validateAdminHandle } from "@/lib/admin/user-handle";
import { ApiError } from "@/lib/api/errors";
import type { ApiFetch } from "@/lib/api/client";
import { mockFetch, MOCK_ME_STORAGE_KEY } from "@/lib/api/mock";
import { readMockAdminUsers, readMockAudit } from "@/lib/api/mock-admin";

const row = { id: "user", privy_did: null, display_name: "Thành viên thử", email: "member@example.test", avatar_url: null, handle: "member_new", role: "member", position: null, department: null, member_number: 7, status: "active", featured: false, created_at: "2026-11-01T00:00:00Z" };

it("sends only the canonical handle and reads the returned Admin metadata", async () => {
  const fetcher = vi.fn().mockResolvedValue(row);
  const result = await adminUsersApi(fetcher as ApiFetch).update("user", { handle: "member_new" });
  expect(fetcher).toHaveBeenCalledWith("/admin/users/user", { method: "PATCH", body: '{"handle":"member_new"}' });
  expect(result).toMatchObject({ handle: "member_new", member_number: 7, featured: false });
});

it("validates canonical handles and maps field failures separately from retryable errors", () => {
  for (const value of ["", "ab", "UPPER", "space here", "a".repeat(21)]) expect(validateAdminHandle(value)).toBeDefined();
  for (const value of ["abc", "member_123", "a".repeat(20)]) expect(validateAdminHandle(value)).toBeUndefined();
  expect(handleSaveError(new ApiError(409, "handle_taken", "Conflict", "handle"))).toEqual({ field: "Handle này đã có người dùng." });
  expect(handleSaveError(new ApiError(422, "invalid_handle", "Invalid", "handle")).field).toContain("3–20");
  expect(handleSaveError(new Error("Offline"))).toEqual({ form: "Không lưu được handle. Vui lòng thử lại." });
});

describe("Admin handle mock writes", () => {
  const identity = { did: "did:privy:handle-admin" };
  let store: Map<string, string>;
  const api = () => adminUsersApi(((path, init) => mockFetch(path, init, identity)) as ApiFetch);
  beforeEach(() => {
    store = new Map([[MOCK_ME_STORAGE_KEY, JSON.stringify({ role: "member", position: "president", handle: "admin_handle", member_number: 1 })]]);
    vi.stubGlobal("localStorage", { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value), removeItem: (key: string) => store.delete(key) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("edits its own handle while retaining self guards and curated membership", async () => {
    await api().update("mock-user", { featured: true });
    const updated = await api().update("mock-user", { handle: "admin_updated" });
    expect(updated).toMatchObject({ handle: "admin_updated", role: "member", position: "president", member_number: 1, featured: true });
    expect(await mockFetch("/me", undefined, identity)).toMatchObject({ handle: "admin_updated" });
    expect((await api().list({ q: "admin_updated", filter: "all" })).items).toHaveLength(1);
    await expect(api().update("mock-user", { handle: "another_handle", role: "community" })).rejects.toMatchObject({ code: "self_change" });
    expect(await mockFetch("/me", undefined, identity)).toMatchObject({ handle: "admin_updated", role: "member" });
  });

  it("keeps updated learner profile and curated homepage handles in step", async () => {
    const before = readMockAdminUsers().find(user => user.id === "u-khanh")!;
    await api().update(before.id, { featured: true });
    const updated = await api().update(before.id, { handle: "khanh_updated" });
    expect(updated).toMatchObject({ handle: "khanh_updated", featured: true, role: before.role, member_number: before.member_number });
    expect(await mockFetch("/members/khanh_updated", undefined, identity)).toMatchObject({ handle: "khanh_updated" });
    await expect(mockFetch(`/members/${before.handle}`, undefined, identity)).rejects.toMatchObject({ code: "not_found" });
    expect(await mockFetch("/members/featured", undefined, identity)).toEqual([expect.objectContaining({ id: before.id, handle: "khanh_updated" })]);
    expect(readMockAudit()[0]).toMatchObject({ table_name: "users", before: expect.objectContaining({ handle: before.handle }), after: expect.objectContaining({ handle: "khanh_updated" }) });
  });

  it("validates combined handle/featured requests before changing either field", async () => {
    const before = readMockAdminUsers().find(user => user.id === "u-khanh")!;
    for (const handle of [null, "Bad Handle", "ab"]) {
      await expect(api().update(before.id, { handle, featured: true } as never)).rejects.toMatchObject({ status: 422, code: "invalid_handle", field: "handle" });
    }
    await expect(api().update(before.id, { handle: "admin_handle", featured: true })).rejects.toMatchObject({ status: 409, code: "handle_taken", field: "handle" });
    expect(readMockAdminUsers().find(user => user.id === before.id)?.handle).toBe(before.handle);
    expect(readMockAudit()).toHaveLength(0);
    const updated = await api().update(before.id, { handle: "khanh_featured", featured: true });
    expect(updated).toMatchObject({ handle: "khanh_featured", featured: true });
    const count = readMockAudit().length;
    await api().update(before.id, { handle: "khanh_featured", featured: true });
    expect(readMockAudit()).toHaveLength(count);
  });

  it("does not select a profile when only its handle changes, and rejects non-admin writes", async () => {
    expect(await api().update("u-extra-1", { handle: "new_member" })).toMatchObject({ handle: "new_member", featured: false });
    store.set(MOCK_ME_STORAGE_KEY, JSON.stringify({ role: "community", handle: "visitor" }));
    await expect(api().update("u-extra-1", { handle: "not_allowed" })).rejects.toMatchObject({ status: 403 });
  });
});
