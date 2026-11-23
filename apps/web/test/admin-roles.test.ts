import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { relativeTime } from "@/lib/admin/format";
import {
  initialApproveForm,
  parseRoleRequest,
  parseRoleRequestPage,
  roleRequestsApi,
  ROLE_REQUEST_PATHS,
  toApproveInput,
  validateApprove,
  validateRejectNote,
  type RoleRequest,
} from "@/lib/admin/role-requests";
import type { ApiFetch } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import { MOCK_ME_STORAGE_KEY, mockFetch, type MockIdentity } from "@/lib/api/mock";
import { auditDiff } from "@/lib/admin/audit";
import { MOCK_ROLE_REQUESTS_STORAGE_KEY, readMockAdminUsers, readMockAudit } from "@/lib/api/mock-admin";

const raw = (over: Record<string, unknown> = {}) => ({
  id: "rr-1",
  user: { id: "u-1", display_name: "Lê Hoàng Phúc", email: "phuc@example.com", role: "community" },
  from_role: "community",
  requested_role: "member",
  department: "Technical",
  message: "Muốn vào team build.",
  status: "pending",
  created_at: "2026-11-18T08:00:00.000Z",
  decision: null,
  ...over,
});

describe("role request contract", () => {
  it("builds the paths", () => {
    expect(ROLE_REQUEST_PATHS.list("pending")).toBe("/admin/role-requests?status=pending");
    expect(ROLE_REQUEST_PATHS.list("approved", "20")).toBe("/admin/role-requests?status=approved&cursor=20");
    expect(ROLE_REQUEST_PATHS.approve("a/b")).toBe("/admin/role-requests/a%2Fb/approve");
    expect(ROLE_REQUEST_PATHS.reject("x")).toBe("/admin/role-requests/x/reject");
  });

  it("parses a request and drops malformed ones", () => {
    expect(parseRoleRequest(raw())).toMatchObject({ id: "rr-1", user: { role: "community", handle: null }, requested_role: "member" });
    expect(parseRoleRequest(raw({ requested_role: "community" }))).toBeNull();
    expect(parseRoleRequest(raw({ status: "maybe" }))).toBeNull();
    expect(parseRoleRequest(raw({ created_at: "not a date" }))).toBeNull();
    expect(parseRoleRequest(raw({ user: { display_name: "no id", role: "community" } }))).toBeNull();
    const page = parseRoleRequestPage({ items: [raw(), { id: 5 }, null], next_cursor: "", counts: { pending: 2, approved: -1 } });
    expect(page.items).toHaveLength(1);
    expect(page.next_cursor).toBeNull();
    expect(page.counts).toEqual({ pending: 2, approved: 0, rejected: 0 });
    expect(parseRoleRequestPage("oops")).toEqual({ items: [], next_cursor: null, counts: null });
  });

  it("keeps the decision only when decided, and an unknown position is dropped", () => {
    const decided = parseRoleRequest(
      raw({ status: "approved", decision: { by: { id: "a" }, at: "2026-11-18T09:00:00Z", role: "member", position: "king", note: "ok" } }),
    );
    expect(decided?.decision).toMatchObject({ role: "member", position: null, note: "ok" });
    expect(parseRoleRequest(raw({ decision: { at: "2026-11-18T09:00:00Z" } }))?.decision).toBeNull();
  });
});

describe("approve form", () => {
  const request = parseRoleRequest(raw()) as RoleRequest;

  it("starts from what the user asked for, without a position", () => {
    expect(initialApproveForm(request, [{ key: "Technical" }])).toEqual({ role: "member", department: "Technical", position: "", note: "" });
    const odd = parseRoleRequest(raw({ department: "Marketing" })) as RoleRequest;
    expect(initialApproveForm(odd).department).toBe("");
  });

  it("allows a position for members only, and media_lead is a valid one", () => {
    expect(validateApprove({ role: "member", department: "Media", position: "media_lead", note: "" }, [{ key: "Media" }])).toEqual({});
    expect(validateApprove({ role: "mentor", department: "", position: "corelead", note: "" }).position).toBeTruthy();
    expect(validateApprove({ role: "member", department: "", position: "king", note: "" }).position).toBeTruthy();
    expect(validateApprove({ role: "member", department: "Nowhere", position: "", note: "" }).department).toBeTruthy();
    expect(validateApprove({ role: "member", department: "", position: "", note: "x".repeat(501) }).note).toBeTruthy();
  });

  it("uses only explicitly loaded keys, including opaque department IDs", () => {
    expect(initialApproveForm(request).department).toBe("");
    expect(validateApprove({ role: "member", department: "Technical", position: "", note: "" }).department).toBeTruthy();
    const opaque = parseRoleRequest(raw({ department: "lab/2026" })) as RoleRequest;
    expect(initialApproveForm(opaque, [{ key: "lab/2026" }]).department).toBe("lab/2026");
    expect(validateApprove({ role: "member", department: "lab/2026", position: "", note: "" }, [{ key: "lab/2026" }])).toEqual({});
  });

  it("cleans the input: empty becomes null, mentors lose any position", () => {
    expect(toApproveInput({ role: "member", department: "", position: "", note: "  " })).toEqual({ role: "member", department: null, position: null, note: null });
    expect(toApproveInput({ role: "mentor", department: "Media", position: "president", note: " ok " })).toEqual({
      role: "mentor",
      department: "Media",
      position: null,
      note: "ok",
    });
    expect(validateRejectNote("x".repeat(500))).toBeUndefined();
    expect(validateRejectNote("x".repeat(501))).toBeTruthy();
  });
});

describe("relativeTime", () => {
  const now = new Date("2026-11-18T12:00:00Z");
  it("reads like the design", () => {
    expect(relativeTime("2026-11-18T11:59:40Z", now)).toBe("Vừa xong");
    expect(relativeTime("2026-11-18T11:15:00Z", now)).toBe("45 phút trước");
    expect(relativeTime("2026-11-18T10:00:00Z", now)).toBe("2 giờ trước");
    expect(relativeTime("2026-11-17T10:00:00Z", now)).toBe("Hôm qua");
    expect(relativeTime("2026-11-15T10:00:00Z", now)).toBe("3 ngày trước");
    expect(relativeTime("2026-10-01T10:00:00Z", now)).toBe("01/10/2026");
  });
});

describe("mock /admin/role-requests", () => {
  const admin: MockIdentity = { did: "did:privy:admin" };
  let store: Map<string, string>;
  const as: (identity: MockIdentity | null) => ApiFetch = (identity) => (path, init) => mockFetch(path, init, identity) as never;

  beforeEach(() => {
    store = new Map([[MOCK_ME_STORAGE_KEY, JSON.stringify({ role: "member", position: "president", display_name: "Admin Test" })]]);
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("refuses guests (401), non-admins and media_lead (403)", async () => {
    await expect(roleRequestsApi(as(null)).list("pending")).rejects.toMatchObject({ status: 401 });
    store.set(MOCK_ME_STORAGE_KEY, JSON.stringify({ role: "member", position: "media_lead" }));
    await expect(roleRequestsApi(as(admin)).list("pending")).rejects.toMatchObject({ status: 403 });
    store.set(MOCK_ME_STORAGE_KEY, JSON.stringify({ role: "mentor", position: "president" }));
    await expect(roleRequestsApi(as(admin)).list("pending")).rejects.toMatchObject({ status: 403 });
  });

  it("lists by status with counts", async () => {
    const page = await roleRequestsApi(as(admin)).list("pending");
    expect(page.items.map((r) => r.user.display_name)).toEqual(["Lê Hoàng Phúc", "Huỳnh Tấn Lộc", "Bùi Ngọc Mai"]);
    expect(page.counts).toEqual({ pending: 3, approved: 1, rejected: 1 });
    const approved = await roleRequestsApi(as(admin)).list("approved");
    expect(approved.items[0].decision?.by?.display_name).toBe("Trần Minh Khoa");
  });

  it("approves: updates the user, writes one audit row, and cannot decide twice", async () => {
    const api = roleRequestsApi(as(admin));
    const done = await api.approve("rr-1", { role: "member", department: "Technical", position: "corelead", note: "Đủ điều kiện." });
    expect(done).toMatchObject({ status: "approved", decision: { role: "member", position: "corelead", note: "Đủ điều kiện." } });
    expect(done.user.role).toBe("member");
    expect(readMockAdminUsers().find((u) => u.id === "u-phuc")).toMatchObject({ role: "member", department: "Technical", position: "corelead" });

    const [row] = readMockAudit();
    // Shape of `AdminAudit` in contracts/openapi.yaml; the note travels inside `after`.
    expect(Object.keys(row).sort()).toEqual(["action", "actor_user_id", "after", "before", "created_at", "id", "record_id", "table_name", "via_agent"]);
    expect(row).toMatchObject({ actor_user_id: "mock-user", action: "approve", table_name: "role_requests", record_id: "rr-1" });
    expect(auditDiff(row.before, row.after)).toEqual([
      { field: "status", before: "pending", after: "approved" },
      { field: "role", before: "community", after: "member" },
      { field: "position", before: null, after: "corelead" },
      { field: "department", before: null, after: "Technical" },
      { field: "note", before: null, after: "Đủ điều kiện." },
    ]);

    await expect(api.reject("rr-1", { note: null })).rejects.toMatchObject({ status: 409, code: "already_decided" });
    expect((await api.list("pending")).counts?.pending).toBe(2);
  });

  it("rejects with a note in the audit log; a mentor cannot get a position", async () => {
    const api = roleRequestsApi(as(admin));
    await expect(api.approve("rr-2", { role: "mentor", department: null, position: "president", note: null })).rejects.toMatchObject({
      code: "position_requires_member",
    });
    const done = await api.reject("rr-2", { note: "Chưa đủ thông tin." });
    expect(done.status).toBe("rejected");
    expect(readMockAudit()[0]).toMatchObject({ action: "reject", table_name: "role_requests", after: { status: "rejected", note: "Chưa đủ thông tin." } });
    expect(readMockAdminUsers().find((u) => u.id === "u-loc")?.role).toBe("community");
  });

  it("refuses a request for the caller's own account", async () => {
    store.set(
      MOCK_ROLE_REQUESTS_STORAGE_KEY,
      JSON.stringify([{ id: "own", user_id: "mock-user", from_role: "member", requested_role: "mentor", department: null, message: null, status: "pending", created_at: "2026-11-18T08:00:00Z", decision: null }]),
    );
    const error = await roleRequestsApi(as(admin)).approve("own", { role: "mentor", department: null, position: null, note: null }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 403, code: "self_review" });
  });
});
