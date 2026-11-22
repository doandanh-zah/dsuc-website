import { afterEach, describe, expect, it, vi } from "vitest";
import { createApiFetch, createApiWarmth, type ApiAuth } from "@/lib/api/client";
import { apiErrorMessage } from "@/lib/api/errors";
import { testAuthEnabled } from "@/lib/auth/test-config";
import { profileErrorField } from "@/lib/profile/profile";
import { mockMe } from "@/lib/api/mock";

afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });
const baseUrl = "https://api.example.test";
/** An API that has already answered: one attempt per request (cold start is tested in api-cold-start.test.ts). */
const warm = () => { const w = createApiWarmth(); w.markAwake(); return w; };
const ok = () => Response.json(mockMe({ did: "did:privy:test" }));

describe("real API boundaries", () => {
  it("fails closed if a real production build is asked to use mock data", async () => {
    vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("NEXT_PUBLIC_API_MOCK", "0");
    const fetcher = vi.fn<typeof fetch>();
    const api = createApiFetch({ baseUrl, mock: true, getAuth: () => null, fetch: fetcher });
    await expect(api("/me")).rejects.toMatchObject({ code: "mock_disabled" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("uses uncached HTTP and never consults seeded localStorage after a network failure", async () => {
    const getItem = vi.fn(() => JSON.stringify({ role: "member", position: "president" }));
    vi.stubGlobal("localStorage", { getItem });
    try {
      const fetcher = vi.fn<typeof fetch>(async () => { throw new TypeError("offline"); });
      const api = createApiFetch({ baseUrl, getAuth: () => null, fetch: fetcher, warmth: warm() });
      await expect(api("/me", { cache: "force-cache" })).rejects.toMatchObject({ code: "network_error" });
      expect(fetcher.mock.calls[0][1]?.cache).toBe("no-store");
      expect(getItem).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); }
  });

  it("does not send an old request when the account switches during token acquisition", async () => {
    let finish!: (token: string) => void;
    const auth: ApiAuth = { getAccessToken: () => new Promise((resolve) => { finish = resolve; }), onSessionExpired: vi.fn() };
    let current: ApiAuth | null = auth;
    const fetcher = vi.fn<typeof fetch>();
    const api = createApiFetch({ baseUrl, getAuth: () => current, fetch: fetcher });
    const pending = expect(api("/me")).rejects.toMatchObject({ code: "session_changed" });
    current = null; finish("old-token"); await pending;
    expect(fetcher).not.toHaveBeenCalled();
    expect(auth.onSessionExpired).not.toHaveBeenCalled();
  });

  it("discards an old 401 after an account switch without refreshing or expiring the new session", async () => {
    let finish!: (response: Response) => void;
    const auth: ApiAuth = { getAccessToken: vi.fn(async () => "old-token"), onSessionExpired: vi.fn() };
    let current: ApiAuth | null = auth;
    const api = createApiFetch({ baseUrl, getAuth: () => current, fetch: () => new Promise((resolve) => { finish = resolve; }) });
    const pending = expect(api("/me")).rejects.toMatchObject({ code: "session_changed" });
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
    current = null; finish(Response.json({}, { status: 401 })); await pending;
    expect(auth.getAccessToken).toHaveBeenCalledOnce();
    expect(auth.onSessionExpired).not.toHaveBeenCalled();
  });

  it("times out even when token acquisition never resolves", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn<typeof fetch>();
    const api = createApiFetch({ baseUrl, timeoutMs: 50, warmth: warm(), getAuth: () => ({ getAccessToken: () => new Promise(() => {}), onSessionExpired: () => {} }), fetch: fetcher });
    const pending = expect(api("/me")).rejects.toMatchObject({ code: "timeout", status: 0 });
    await vi.advanceTimersByTimeAsync(51);
    await pending;
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("times out while reading a stalled response body and aborts the fetch signal", async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const fetcher = vi.fn<typeof fetch>(async (_url, init) => {
      signal = init?.signal as AbortSignal;
      return new Response(new ReadableStream({ start() {} }));
    });
    const api = createApiFetch({ baseUrl, timeoutMs: 50, warmth: warm(), getAuth: () => null, fetch: fetcher });
    const pending = expect(api("/me")).rejects.toMatchObject({ code: "timeout" });
    await vi.advanceTimersByTimeAsync(51);
    await pending;
    expect(signal?.aborted).toBe(true);
  });

  it("preserves caller cancellation and translates network errors", async () => {
    const controller = new AbortController();
    controller.abort();
    const api = createApiFetch({ baseUrl, getAuth: () => null, fetch: vi.fn() });
    await expect(api("/me", { signal: controller.signal })).rejects.toMatchObject({ name: "AbortError" });
    const offline = createApiFetch({ baseUrl, warmth: warm(), getAuth: () => null, fetch: async () => { throw new TypeError("Failed to fetch"); } });
    await expect(offline("/me")).rejects.toMatchObject({ code: "network_error", message: "Không thể kết nối máy chủ. Kiểm tra kết nối rồi thử lại." });
  });

  it("never sends a bearer token to a caller-supplied absolute URL", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const api = createApiFetch({ baseUrl, getAuth: () => ({ getAccessToken: async () => "private-token", onSessionExpired: () => {} }), fetch: fetcher });
    await expect(api("https://other.example.test/me")).rejects.toMatchObject({ code: "invalid_api_url" });
    await expect(api("//other.example.test/me")).rejects.toMatchObject({ code: "invalid_api_url" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("shares one refresh across concurrent 401 requests", async () => {
    const getAccessToken = vi.fn().mockResolvedValueOnce("stale").mockResolvedValueOnce("stale").mockResolvedValue("fresh");
    const auth: ApiAuth = { getAccessToken, onSessionExpired: vi.fn() };
    const fetcher = vi.fn<typeof fetch>(async (_url, init) => new Headers(init?.headers).get("Authorization") === "Bearer fresh" ? ok() : Response.json({}, { status: 401 }));
    const api = createApiFetch({ baseUrl, getAuth: () => auth, fetch: fetcher });
    await Promise.all([api("/me"), api("/me")]);
    expect(getAccessToken).toHaveBeenCalledTimes(3);
    expect(auth.onSessionExpired).not.toHaveBeenCalled();
  });

  it("logs out after a failed refresh and rejects malformed successful bodies", async () => {
    const auth: ApiAuth = { getAccessToken: vi.fn().mockResolvedValueOnce("stale").mockRejectedValueOnce(new Error("refresh failed")), onSessionExpired: vi.fn() };
    const api = createApiFetch({ baseUrl, getAuth: () => auth, fetch: async () => Response.json({}, { status: 401 }) });
    await expect(api("/me")).rejects.toMatchObject({ code: "session_expired" });
    expect(auth.onSessionExpired).toHaveBeenCalledOnce();
    const empty = createApiFetch({ baseUrl, getAuth: () => null, fetch: async () => new Response("") });
    await expect(empty("/me")).rejects.toMatchObject({ code: "invalid_response" });
  });

  it("maps only recognised field codes and keeps other conflicts at form level", () => {
    expect(profileErrorField("handle_taken")).toBe("handle");
    expect(profileErrorField("invalid_handle")).toBe("handle");
    expect(profileErrorField("stale_revision")).toBeNull();
    expect(apiErrorMessage(422, "unknown_validation")).toContain("ô nhập");
    expect(apiErrorMessage(403, "account_locked")).toContain("bị khoá");
  });
});

describe("test login guard", () => {
  it("is opt-in, development-only, real HTTP mode and loopback-only", () => {
    expect(testAuthEnabled("development", "1", false, "http://127.0.0.1:3410")).toBe(true);
    expect(testAuthEnabled("production", "1", false, "http://127.0.0.1:3410")).toBe(false);
    expect(testAuthEnabled("development", "1", false, "https://api.dsuc.website")).toBe(false);
    expect(testAuthEnabled("development", "1", false, "http://localhost.evil.test")).toBe(false);
    expect(testAuthEnabled("development", "1", true, "http://localhost:3410")).toBe(false);
    expect(testAuthEnabled("development", undefined, false, "http://localhost:3410")).toBe(false);
  });
});
