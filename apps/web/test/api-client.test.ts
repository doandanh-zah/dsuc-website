import { describe, expect, it, vi } from "vitest";
import { ApiError, createApiFetch, type ApiAuth } from "@/lib/api/client";

import { mockMe } from "@/lib/api/mock";
const validMe = mockMe({ did: "did:privy:test" });

const BASE = "https://api.example.test";

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function setup(responses: Response[], tokens: (string | null)[] = ["tok-1"]) {
  const fetchMock = vi.fn<typeof fetch>();
  for (const r of responses) fetchMock.mockResolvedValueOnce(r);
  const getAccessToken = vi.fn<ApiAuth["getAccessToken"]>();
  for (const t of tokens) getAccessToken.mockResolvedValueOnce(t);
  const onSessionExpired = vi.fn();
  const auth: ApiAuth = { getAccessToken, onSessionExpired };
  const apiFetch = createApiFetch({ baseUrl: BASE, getAuth: () => auth, fetch: fetchMock });
  const authHeader = (call: number) => new Headers(fetchMock.mock.calls[call][1]?.headers).get("Authorization");
  return { apiFetch, fetchMock, getAccessToken, onSessionExpired, authHeader };
}

describe("apiFetch", () => {
  it("sends the Privy access token as a Bearer header and parses JSON", async () => {
    const t = setup([json(200, validMe)]);
    await expect(t.apiFetch("/me")).resolves.toEqual(validMe);
    expect(t.fetchMock).toHaveBeenCalledTimes(1);
    expect(t.fetchMock.mock.calls[0][0]).toBe(`${BASE}/me`);
    expect(t.authHeader(0)).toBe("Bearer tok-1");
  });

  it("omits Authorization when there is no token", async () => {
    const t = setup([json(200, validMe)], [null]);
    await t.apiFetch("/me");
    expect(t.authHeader(0)).toBeNull();
  });

  it("on 401 retries once with a fresh token", async () => {
    const t = setup([json(401, {}), json(200, validMe)], ["stale", "fresh"]);
    await expect(t.apiFetch("/me")).resolves.toEqual(validMe);
    expect(t.fetchMock).toHaveBeenCalledTimes(2);
    expect(t.authHeader(1)).toBe("Bearer fresh");
    expect(t.onSessionExpired).not.toHaveBeenCalled();
  });

  it("on repeated 401 ends the session and throws session_expired", async () => {
    const t = setup([json(401, {}), json(401, { error: { code: "invalid_token", message: "expired" } })], ["a", "b"]);
    const err = await t.apiFetch("/me").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 401, code: "session_expired", message: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." });
    expect(t.fetchMock).toHaveBeenCalledTimes(2);
    expect(t.onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it("on 401 with no fresh token ends the session without a second request", async () => {
    const t = setup([json(401, {})], ["a", null]);
    await expect(t.apiFetch("/me")).rejects.toMatchObject({ status: 401 });
    expect(t.fetchMock).toHaveBeenCalledTimes(1);
    expect(t.onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it("throws a typed 403 without retrying or logging out", async () => {
    const t = setup([json(403, { error: { code: "not_admin", message: "Admins only" } })]);
    const err = await t.apiFetch("/admin/users").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 403, code: "not_admin", message: "Bạn không đủ quyền thực hiện thao tác này." });
    expect(t.fetchMock).toHaveBeenCalledTimes(1);
    expect(t.onSessionExpired).not.toHaveBeenCalled();
  });

  it("stops after a refreshed token receives account_locked", async () => {
    const t = setup([json(401, {}), json(403, { error: { code: "account_locked", message: "Locked" } })], ["stale", "fresh"]);
    await expect(t.apiFetch("/auth/session", { method: "POST" })).rejects.toMatchObject({ status: 403, code: "account_locked" });
    expect(t.fetchMock).toHaveBeenCalledTimes(2);
    expect(t.getAccessToken).toHaveBeenCalledTimes(2);
    expect(t.onSessionExpired).not.toHaveBeenCalled();
  });

  it("falls back to a default code for non-JSON errors", async () => {
    const t = setup([new Response("nope", { status: 403 })]);
    await expect(t.apiFetch("/x")).rejects.toMatchObject({ status: 403, code: "forbidden" });
  });

  it("returns undefined for 204", async () => {
    const t = setup([new Response(null, { status: 204 })]);
    await expect(t.apiFetch("/x", { method: "DELETE" })).resolves.toBeUndefined();
  });
});

describe("API error fields", () => {
  it.each(["handle", "socials.github", "", null, undefined])("preserves optional nullable field %j and localizes unknown prose", async (field) => {
    const t = setup([json(422, { error: { code: "unknown_validation", message: "Private server details", field } })]);
    await expect(t.apiFetch("/me", { method: "PATCH", body: "{}" })).rejects.toMatchObject({
      status: 422, code: "unknown_validation", field,
      message: "Dữ liệu chưa hợp lệ. Vui lòng kiểm tra lại các ô nhập.",
    });
  });

  it.each([123, true, {}, ["handle"]])("drops malformed runtime field %j", async (field) => {
    const t = setup([json(409, { error: { code: "handle_taken", message: "Private details", field } })]);
    await expect(t.apiFetch("/me", { method: "PATCH", body: "{}" })).rejects.toMatchObject({ field: undefined });
    expect(new ApiError(422, "invalid", "Lỗi", field as string).field).toBeUndefined();
  });

  it.each(["__proto__", "constructor", "toString"])("localizes inherited object key %s as an unknown code", async (code) => {
    const t = setup([json(422, { error: { code, message: "Private details" } })]);
    await expect(t.apiFetch("/me", { method: "PATCH", body: "{}" })).rejects.toMatchObject({
      code, message: "Dữ liệu chưa hợp lệ. Vui lòng kiểm tra lại các ô nhập.",
    });
  });

  it("keeps the three-argument constructor compatible", () => {
    expect(new ApiError(422, "invalid", "Lỗi")).toMatchObject({ status: 422, code: "invalid", message: "Lỗi", field: undefined });
  });

  it.each(["/auth/session", "/me"])("never refreshes or logs out for account_locked at %s", async (path) => {
    const t = setup([json(403, { error: { code: "account_locked", message: "Internal lock reason" } })]);
    await expect(t.apiFetch(path, path === "/auth/session" ? { method: "POST" } : undefined)).rejects.toMatchObject({
      status: 403, code: "account_locked", message: "Tài khoản đã bị khoá. Vui lòng liên hệ Ban điều hành.",
    });
    expect(t.fetchMock).toHaveBeenCalledOnce();
    expect(t.getAccessToken).toHaveBeenCalledOnce();
    expect(t.onSessionExpired).not.toHaveBeenCalled();
  });
});

describe("apiFetch mock mode", () => {
  it("serves GET /me from the Privy identity without calling fetch", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const auth: ApiAuth = {
      getAccessToken: async () => "tok",
      onSessionExpired: () => {},
      identity: () => ({ did: "did:privy:abc", solanaAddress: "So1anaAddr" }),
    };
    const apiFetch = createApiFetch({ baseUrl: BASE, mock: true, getAuth: () => auth, fetch: fetchMock });
    await expect(apiFetch("/me")).resolves.toMatchObject({
      privy_did: "did:privy:abc",
      solana_address: "So1anaAddr",
      role: "community",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
