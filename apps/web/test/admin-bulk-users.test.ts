import { describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/errors";
import { adminUsersApi, type AdminUser } from "@/lib/admin/users";
import type { ApiFetch } from "@/lib/api/client";
import {
  buildBulkUserPlan, canRunBulkUserPlan, executeBulkUserPlan, retryBulkUserResult,
  type BulkUserResult,
} from "@/lib/admin/bulk-users";
import type { Department } from "@/lib/admin/departments";

const user = (id: string, patch: Partial<AdminUser> = {}): AdminUser => ({
  id, privy_did: `did:privy:${id}`, display_name: `Thành viên ${id}`, handle: `member_${id}`,
  email: null, avatar_url: null, role: "member", position: null, department: "Media",
  status: "active", lock_reason: null, featured: false, member_number: 10,
  created_at: "2026-11-27T00:00:00Z", last_seen_at: null, ...patch,
});
const departments: Department[] = [
  { key: "Media", name: "Media", lead_user_id: "lead", lead: null, member_count: 4 },
  { key: "Tech", name: "Kỹ thuật", lead_user_id: null, lead: null, member_count: 2 },
];
const context = { meId: "me", departments };
const options = { sessionKey: "session-1", getSessionKey: () => "session-1" };
const transport = () => ({ update: vi.fn(), lock: vi.fn(), unlock: vi.fn() });

describe("bulk user preview", () => {
  it("requires a nonempty page-size selection with unique IDs", () => {
    expect(canRunBulkUserPlan(buildBulkUserPlan([], { kind: "lock", reason: "Lý do" }, context))).toBe(false);
    expect(buildBulkUserPlan([user("a"), user("a")], { kind: "lock", reason: "Lý do" }, context).errors).toHaveLength(1);
    const plan = buildBulkUserPlan(Array.from({ length: 21 }, (_, index) => user(String(index))), { kind: "lock", reason: "Lý do" }, context);
    expect(canRunBulkUserPlan(plan)).toBe(false);
  });

  it("preserves positions when requested role stays member, and clears them on demotion", () => {
    const rows = [user("me", { position: "president" }), user("lead", { position: "corelead" }), user("c", { role: "community" })];
    const member = buildBulkUserPlan(rows, { kind: "role", role: "member", note: " duyệt " }, context);
    expect(member.items.map((item) => item.state)).toEqual(["skipped", "skipped", "ready"]);
    expect(member.items[2].operation).toEqual({ kind: "update", patch: { role: "member", note: "duyệt" } });
    const mentor = buildBulkUserPlan(rows, { kind: "role", role: "mentor" }, context);
    expect(mentor.items[0]).toMatchObject({ state: "skipped", message: expect.stringContaining("tự đổi") });
    expect(mentor.items[1]).toMatchObject({ operation: { kind: "update", patch: { role: "mentor", position: null, note: null } }, warnings: ["hạ role", "gỡ quyền admin"] });
  });

  it("allows explicit admin grants with warnings, and skips position-only changes for non-members", () => {
    const plan = buildBulkUserPlan([user("a"), user("b", { role: "community" })], { kind: "role", position: "vice_president" }, context);
    expect(plan.items[0]).toMatchObject({ state: "ready", operation: { patch: { position: "vice_president", note: null } }, warnings: ["cấp quyền admin"] });
    expect(plan.items[1]).toMatchObject({ state: "skipped", message: expect.stringContaining("Chỉ Member") });
    expect(canRunBulkUserPlan(buildBulkUserPlan([user("a")], { kind: "role", role: "mentor", position: "president" }, context))).toBe(false);
  });

  it("refuses multiple Media leads and rejects targets outside Media", () => {
    const many = buildBulkUserPlan([user("a"), user("b")], { kind: "role", position: "media_lead" }, context);
    expect(many.errors[0]).toContain("chỉ có một");
    expect(canRunBulkUserPlan(many)).toBe(false);
    const one = buildBulkUserPlan([user("a"), user("b", { department: "Tech" })], { kind: "role", position: "media_lead" }, context);
    expect(one.items[1].state).toBe("invalid");
    expect(canRunBulkUserPlan(one)).toBe(false);
    expect(canRunBulkUserPlan(buildBulkUserPlan([user("a")], { kind: "role", position: "media_lead" }, context))).toBe(true);
  });

  it("sends department-only patches, warns on lead removal, and validates the server list", () => {
    const plan = buildBulkUserPlan([user("lead", { position: "media_lead" }), user("a", { department: "Tech" })], { kind: "department", department: "Tech" }, context);
    expect(plan.items[0]).toMatchObject({ operation: { patch: { department: "Tech", note: null } }, warnings: [expect.stringContaining("Media lead")] });
    expect(plan.items[1].state).toBe("skipped");
    expect(canRunBulkUserPlan(buildBulkUserPlan([user("a")], { kind: "department", department: "missing" }, context))).toBe(false);
    expect(buildBulkUserPlan([user("a")], { kind: "department", department: null }, context).items[0].operation).toEqual({ kind: "update", patch: { department: null, note: null } });
  });

  it("skips ineligible additions and permits removing a featured locked Community user", () => {
    const rows = [user("a"), user("b", { featured: true }), user("c", { role: "community" }), user("d", { handle: null }), user("e", { member_number: null }), user("f", { featured: undefined })];
    const plan = buildBulkUserPlan(rows, { kind: "featured", featured: true }, context);
    expect(plan.items.map((item) => item.state)).toEqual(["ready", "skipped", "skipped", "skipped", "skipped", "skipped"]);
    expect(plan.items[0].operation).toEqual({ kind: "update", patch: { featured: true } });
    const removal = buildBulkUserPlan([user("me", { status: "locked", role: "community", featured: true, handle: null })], { kind: "featured", featured: false }, context);
    expect(removal.items[0].operation).toEqual({ kind: "update", patch: { featured: false } });
  });

  it("requires individual canonical handles, detects duplicates/swaps and preserves unchanged users", () => {
    const rows = [user("a"), user("b")];
    const plan = buildBulkUserPlan(rows, { kind: "handle", handles: { a: " New_A ", b: "member_b" } }, context);
    expect(plan.items[0].operation).toEqual({ kind: "update", patch: { handle: "new_a" } });
    expect(plan.items[1].state).toBe("skipped");
    for (const handles of [{ a: "ab", b: "valid_b" }, { a: "same", b: "Same" }, { a: "member_b", b: "member_a" }, { a: "valid_a" }]) {
      expect(canRunBulkUserPlan(buildBulkUserPlan(rows, { kind: "handle", handles }, context))).toBe(false);
    }
  });

  it("validates audit text, refuses self-lock, and skips already-correct lock states", () => {
    const rows = [user("me"), user("a"), user("b", { status: "locked" })];
    const plan = buildBulkUserPlan(rows, { kind: "lock", reason: " kiểm tra " }, context);
    expect(plan.items.map((item) => item.state)).toEqual(["skipped", "ready", "skipped"]);
    expect(plan.items[1].operation).toEqual({ kind: "lock", reason: "kiểm tra" });
    expect(canRunBulkUserPlan(buildBulkUserPlan(rows, { kind: "lock", reason: " " }, context))).toBe(false);
    const unlock = buildBulkUserPlan(rows, { kind: "unlock", note: " xác minh " }, context);
    expect(unlock.items[2].operation).toEqual({ kind: "unlock", note: "xác minh" });
    expect(canRunBulkUserPlan(buildBulkUserPlan(rows, { kind: "unlock", note: "x".repeat(1001) }, context))).toBe(false);
  });
});

describe("bulk execution", () => {
  const rows = [user("a"), user("b"), user("c")];
  const plan = () => buildBulkUserPlan(rows, { kind: "featured", featured: true }, context);

  it("runs sequentially, reports progress, and retries only failures", async () => {
    const api = transport();
    let release!: (value: AdminUser) => void;
    api.update.mockImplementationOnce(() => new Promise<AdminUser>((resolve) => { release = resolve; }))
      .mockRejectedValueOnce(new ApiError(422, "featured_ineligible", "Không đủ điều kiện."))
      .mockResolvedValueOnce(user("c", { featured: true }));
    const snapshots: BulkUserResult[] = [];
    const running = executeBulkUserPlan(plan(), api, { ...options, onChange: (result) => snapshots.push(result) });
    expect(api.update).toHaveBeenCalledTimes(1);
    expect(snapshots.at(-1)?.items.map((item) => item.status)).toEqual(["running", "queued", "queued"]);
    release(user("a", { featured: true }));
    const result = await running;
    expect(result.items.map((item) => item.status)).toEqual(["success", "error", "success"]);
    expect(result.stopped).toBe(false);
    expect(api.update.mock.calls).toEqual([["a", { featured: true }], ["b", { featured: true }], ["c", { featured: true }]]);
    api.update.mockResolvedValueOnce(user("b", { featured: true }));
    const retried = await retryBulkUserResult(result, api, options);
    expect(api.update.mock.calls.at(-1)?.[0]).toBe("b");
    expect(api.update).toHaveBeenCalledTimes(4);
    expect(retried.items.every((item) => item.status === "success")).toBe(true);
    expect(result.items[1].status).toBe("error");
  });

  it("prevents concurrent execution of the same plan", async () => {
    const api = transport();
    let release!: (value: AdminUser) => void;
    api.update.mockImplementation(() => new Promise<AdminUser>((resolve) => { release = resolve; }));
    const single = buildBulkUserPlan([rows[0]], { kind: "featured", featured: true }, context);
    const running = executeBulkUserPlan(single, api, options);
    await expect(executeBulkUserPlan(single, api, options)).rejects.toThrow("đang được thực hiện");
    release(user("a", { featured: true }));
    await running;
    expect(api.update).toHaveBeenCalledTimes(1);
  });

  it.each([
    new ApiError(401, "session_expired", "Đăng nhập lại."),
    new ApiError(403, "forbidden", "Không đủ quyền."),
    new ApiError(403, "account_locked", "Tài khoản bị khoá."),
    new ApiError(429, "rate_limited", "Thử lại sau."),
  ])("stops the remaining queue after a global failure %s", async (error) => {
    const api = transport();
    api.update.mockRejectedValueOnce(error);
    const result = await executeBulkUserPlan(plan(), api, options);
    expect(result.stopped).toBe(true);
    expect(result.items.map((item) => item.status)).toEqual(["error", "queued", "queued"]);
    expect(api.update).toHaveBeenCalledTimes(1);
  });

  it("continues after individual self/last-admin guard errors", async () => {
    const api = transport();
    api.update.mockRejectedValueOnce(new ApiError(403, "self_change", "Không tự sửa quyền."))
      .mockRejectedValueOnce(new ApiError(409, "last_admin", "Admin cuối cùng."))
      .mockResolvedValueOnce(user("c", { featured: true }));
    const result = await executeBulkUserPlan(plan(), api, options);
    expect(result.stopped).toBe(false);
    expect(result.items.map((item) => item.status)).toEqual(["error", "error", "success"]);
  });

  it("does not publish a response from an account switched while the request was in flight", async () => {
    let session = "session-1";
    const api = transport();
    api.update.mockImplementationOnce(async () => { session = "session-2"; return user("a", { featured: true }); });
    const result = await executeBulkUserPlan(plan(), api, { ...options, getSessionKey: () => session });
    expect(result.stopped).toBe(true);
    expect(result.items[0].status).toBe("unconfirmed");
    expect(result.items[0].result).toBeUndefined();
    expect(api.update).toHaveBeenCalledTimes(1);
    await expect(retryBulkUserResult(result, api, { sessionKey: session, getSessionKey: () => session })).rejects.toThrow("đã thay đổi");
  });

  it("sends no requests if the session has changed before execution", async () => {
    const api = transport();
    const result = await executeBulkUserPlan(plan(), api, { ...options, getSessionKey: () => null });
    expect(result.stopped).toBe(true);
    expect(api.update).not.toHaveBeenCalled();
    expect(result.items.every((item) => item.status === "queued")).toBe(true);
  });

  it("keeps a rejected in-flight request unconfirmed when the session changed", async () => {
    let session = "session-1";
    const api = transport();
    api.update.mockImplementationOnce(async () => { session = "session-2"; throw new Error("Network interrupted"); });
    const result = await executeBulkUserPlan(plan(), api, { ...options, getSessionKey: () => session });
    expect(result.stopped).toBe(true);
    expect(result.items[0].status).toBe("unconfirmed");
    expect(result.items[0].result).toBeUndefined();
    await expect(retryBulkUserResult(result, api, { sessionKey: session, getSessionKey: () => session })).rejects.toThrow("đã thay đổi");
    expect(api.update).toHaveBeenCalledTimes(1);
  });

  it("does not retry a malformed successful write response returned by the real transport", async () => {
    const writes: string[] = [];
    const fetcher: ApiFetch = async <T,>(path: string): Promise<T> => {
      writes.push(path);
      return { bad: true } as T;
    };
    const api = adminUsersApi(fetcher);
    const single = buildBulkUserPlan([rows[0]], { kind: "featured", featured: true }, context);
    const result = await executeBulkUserPlan(single, api, options);
    expect(result.items[0].status).toBe("unconfirmed");
    expect(result.items[0].error).toContain("Tải lại danh sách");
    await retryBulkUserResult(result, api, options);
    expect(writes).toEqual(["/admin/users/a"]);
  });

  it.each([
    { patch: { department: null }, missing: "department" },
    { patch: { position: null }, missing: "position" },
    { patch: { featured: true }, missing: "status" },
  ])("requires raw requested mutation fields before applying parser defaults: %s", async ({ patch, missing }) => {
    const partial: Record<string, unknown> = { ...user("a", { featured: true }), department: null, position: null };
    delete partial[missing];
    const api = adminUsersApi((async () => partial) as ApiFetch);
    await expect(api.update("a", patch)).rejects.toMatchObject({ code: "invalid_response" });
  });

  it("requires raw unlock status instead of the list parser's active default", async () => {
    const partial: Record<string, unknown> = { ...user("a") };
    delete partial.status;
    const api = adminUsersApi((async () => partial) as ApiFetch);
    await expect(api.unlock("a", null)).rejects.toMatchObject({ code: "invalid_response" });
    await expect(api.lock("a", "xác minh")).rejects.toMatchObject({ code: "invalid_response" });
  });

  it.each([
    { patch: { department: null }, malformed: { department: 12 } },
    { patch: { position: null }, malformed: { position: "not_a_position" } },
  ])("does not confirm malformed values normalized to null: %s", async ({ patch, malformed }) => {
    const api = adminUsersApi((async () => ({ ...user("a"), ...malformed })) as ApiFetch);
    await expect(api.update("a", patch)).rejects.toMatchObject({ code: "invalid_response" });
  });

  it("marks mismatched responses unconfirmed and never retries them blindly", async () => {
    const api = transport();
    api.update.mockResolvedValueOnce(user("different", { featured: true }))
      .mockResolvedValueOnce(user("b", { featured: false }))
      .mockResolvedValueOnce(user("c", { featured: true }));
    const result = await executeBulkUserPlan(plan(), api, options);
    expect(result.items.map((item) => item.status)).toEqual(["unconfirmed", "unconfirmed", "success"]);
    await retryBulkUserResult(result, api, options);
    expect(api.update).toHaveBeenCalledTimes(3);
  });

  it.each([
    new ApiError(0, "timeout", "Hết thời gian."),
    new ApiError(0, "network_error", "Mất kết nối."),
    new ApiError(200, "invalid_json", "JSON không hợp lệ."),
    new ApiError(0, "session_changed", "Phiên đăng nhập thay đổi."),
    new ApiError(502, "bad_gateway", "Gateway error."),
    new ApiError(503, "service_unavailable", "Máy chủ tạm gián đoạn."),
    new ApiError(504, "gateway_timeout", "Gateway timeout."),
    new Error("Unknown transport failure"),
  ])("does not repeat a write with an unknown outcome: %s", async (error) => {
    let committed = 0;
    const api = transport();
    api.update.mockImplementationOnce(async () => { committed += 1; throw error; });
    const single = buildBulkUserPlan([rows[0]], { kind: "featured", featured: true }, context);
    const result = await executeBulkUserPlan(single, api, options);
    expect(result.items[0].status).toBe("unconfirmed");
    await retryBulkUserResult(result, api, options);
    expect(committed).toBe(1); expect(api.update).toHaveBeenCalledTimes(1);
  });

  it("sends exact lock/unlock calls and validates returned account status", async () => {
    const api = transport();
    api.lock.mockResolvedValueOnce(user("a", { status: "locked" }));
    const locking = buildBulkUserPlan([rows[0]], { kind: "lock", reason: " xác minh " }, context);
    expect((await executeBulkUserPlan(locking, api, options)).items[0].status).toBe("success");
    expect(api.lock).toHaveBeenCalledWith("a", "xác minh");
    const unlocking = buildBulkUserPlan([user("a", { status: "locked" })], { kind: "unlock" }, context);
    api.unlock.mockResolvedValueOnce(user("a", { status: "locked" }));
    expect((await executeBulkUserPlan(unlocking, api, options)).items[0].status).toBe("unconfirmed");
    expect(api.unlock).toHaveBeenCalledWith("a", null);
    expect(api.update).not.toHaveBeenCalled();
  });

  it("rejects invalid plans without sending requests", async () => {
    const api = transport();
    const invalid = buildBulkUserPlan(rows, { kind: "handle", handles: {} }, context);
    await expect(executeBulkUserPlan(invalid, api, options)).rejects.toThrow("Kiểm tra lại");
    expect(api.update).not.toHaveBeenCalled();
  });
});
