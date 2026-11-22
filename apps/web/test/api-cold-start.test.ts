// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  COLD_BUDGET_MS, COLD_IDLE_MS, WAKING_NOTICE_MS,
  createApiFetch, createApiWarmth, resetWakeApiForTests, wakeApi, type ApiAuth, type ApiWarmth,
} from "@/lib/api/client";
import { API_WAKING_MESSAGE, useApiWaking } from "@/lib/api/use-api-waking";
import { mockMe } from "@/lib/api/mock";

const baseUrl = "https://api.example.test";
const TIMEOUT = 15_000;

/** A fetch that never answers until aborted (a sleeping server still booting). */
function hang(_url: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  return new Promise((_, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
  });
}
const ok = (body: unknown = { ok: true }) => Response.json(body);

function client(fetcher: typeof fetch, warmth: ApiWarmth = createApiWarmth()) {
  const auth: ApiAuth = { getAccessToken: async () => "tok", onSessionExpired: vi.fn() };
  return { api: createApiFetch({ baseUrl, getAuth: () => auth, fetch: fetcher, timeoutMs: TIMEOUT, warmth }), warmth, auth };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("API cold start", () => {
  it("retries the first GET after a timeout and then uses the normal timeout", async () => {
    const fetcher = vi.fn<typeof fetch>(hang).mockImplementationOnce(hang).mockImplementationOnce(hang);
    const me = mockMe({ did: "did:privy:test" });
    fetcher.mockImplementationOnce(async () => ok(me));
    const { api } = client(fetcher);
    const first = api("/me");
    await vi.advanceTimersByTimeAsync(TIMEOUT * 2 + 3_000);
    await expect(first).resolves.toEqual(me);
    expect(fetcher).toHaveBeenCalledTimes(3);

    // Warm now: a later timeout fails after one attempt.
    fetcher.mockReset().mockImplementation(hang);
    const second = expect(api("/members")).rejects.toMatchObject({ code: "timeout" });
    await vi.advanceTimersByTimeAsync(TIMEOUT + 1);
    await second;
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("retries POST /auth/session on 502/503/504 and network errors", async () => {
    const session = { user: mockMe({ did: "did:privy:test" }), isAdmin: false };
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("", { status: 502 }))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(new Response("", { status: 503 }))
      .mockResolvedValueOnce(ok(session));
    const { api } = client(fetcher);
    const pending = api("/auth/session", { method: "POST" });
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(pending).resolves.toEqual(session);
    expect(fetcher).toHaveBeenCalledTimes(4);
    expect(fetcher.mock.calls.every(([, init]) => init?.method === "POST")).toBe(true);
  });

  it.each(["POST", "PATCH", "DELETE", "PUT"])("never repeats a %s write while cold", async (method) => {
    const fetcher = vi.fn<typeof fetch>(hang);
    const { api } = client(fetcher);
    const pending = expect(api("/admin/departments/x", { method, body: "{}" })).rejects.toMatchObject({ code: "timeout" });
    await vi.advanceTimersByTimeAsync(COLD_BUDGET_MS + 10_000);
    await pending;
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("gives up within about 75 s with the usual timeout error", async () => {
    const fetcher = vi.fn<typeof fetch>(hang);
    const { api } = client(fetcher);
    let settled = false;
    const pending = api("/me").finally(() => { settled = true; });
    const result = expect(pending).rejects.toMatchObject({ code: "timeout", message: "Máy chủ phản hồi quá lâu. Vui lòng thử lại." });
    await vi.advanceTimersByTimeAsync(COLD_BUDGET_MS - 1);
    expect(fetcher.mock.calls.length).toBeGreaterThan(1);
    await vi.advanceTimersByTimeAsync(2);
    expect(settled).toBe(true);
    await result;
  });

  it("keeps 401/403/409/422 behaviour: no cold retry", async () => {
    for (const status of [403, 409, 422]) {
      const fetcher = vi.fn<typeof fetch>(async () => Response.json({ error: { code: "x" } }, { status }));
      const { api } = client(fetcher);
      await expect(api("/me")).rejects.toMatchObject({ status });
      expect(fetcher).toHaveBeenCalledTimes(1);
    }
    const fetcher = vi.fn<typeof fetch>(async () => Response.json({}, { status: 401 }));
    const { api, auth } = client(fetcher);
    await expect(api("/me")).rejects.toMatchObject({ status: 401, code: "session_expired" });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(auth.onSessionExpired).toHaveBeenCalledOnce();
  });

  it("stops retrying when the caller aborts", async () => {
    const fetcher = vi.fn<typeof fetch>(hang);
    const { api } = client(fetcher);
    const controller = new AbortController();
    const pending = expect(api("/me", { signal: controller.signal })).rejects.toMatchObject({ name: "AbortError" });
    await vi.advanceTimersByTimeAsync(TIMEOUT + 500);
    controller.abort();
    await pending;
    await vi.advanceTimersByTimeAsync(COLD_BUDGET_MS);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("is cold again after 10 minutes without an answer", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => ok());
    const { api, warmth } = client(fetcher);
    await api("/health");
    expect(warmth.isCold()).toBe(false);
    vi.advanceTimersByTime(COLD_IDLE_MS);
    expect(warmth.isCold()).toBe(true);
  });

  it("reports waking only after 5 s and clears it once the request settles", async () => {
    let answer!: () => void;
    const fetcher = vi.fn<typeof fetch>(() => new Promise((resolve) => { answer = () => resolve(ok()); }));
    const { api, warmth } = client(fetcher);
    const changes = vi.fn();
    warmth.subscribe(changes);
    const pending = api("/health");
    await vi.advanceTimersByTimeAsync(WAKING_NOTICE_MS - 1);
    expect(warmth.waking()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(warmth.waking()).toBe(true);
    answer();
    await pending;
    expect(warmth.waking()).toBe(false);
    expect(changes).toHaveBeenCalledTimes(2);
  });

  it("shows the waking message through useApiWaking after 5 s", async () => {
    Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
    const fetcher = vi.fn<typeof fetch>(hang);
    const { api, warmth } = client(fetcher);
    function Probe() { return createElement("p", null, useApiWaking(warmth) ? API_WAKING_MESSAGE : "Đang tải…"); }
    const host = document.createElement("div");
    const root = createRoot(host);
    await act(async () => root.render(createElement(Probe)));
    const pending = api("/me").catch(() => {});
    await act(async () => { await vi.advanceTimersByTimeAsync(4_999); });
    expect(host.textContent).toBe("Đang tải…");
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(host.textContent).toBe(API_WAKING_MESSAGE);
    await act(async () => { await vi.advanceTimersByTimeAsync(COLD_BUDGET_MS); });
    await pending;
    expect(host.textContent).toBe("Đang tải…");
    await act(async () => root.unmount());
  });
});

describe("wakeApi", () => {
  beforeEach(() => resetWakeApiForTests());

  it("sends one GET /health per page load and marks the API awake", async () => {
    const warmth = createApiWarmth();
    const fetcher = vi.fn<typeof fetch>(async () => ok());
    wakeApi({ baseUrl, mock: false, warmth, fetch: fetcher });
    wakeApi({ baseUrl, mock: false, warmth, fetch: fetcher });
    await vi.advanceTimersByTimeAsync(0);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(fetcher.mock.calls[0][0]).toBe(`${baseUrl}/health`);
    expect(fetcher.mock.calls[0][1]?.method).toBeUndefined();
    expect(warmth.isCold()).toBe(false);
    expect((await fetcher.mock.results[0].value as Response).bodyUsed).toBe(true);
    await vi.advanceTimersByTimeAsync(COLD_IDLE_MS * 3);
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("does nothing in mock mode or without an API URL, and ignores failures", async () => {
    const fetcher = vi.fn<typeof fetch>(async () => { throw new TypeError("offline"); });
    const warmth = createApiWarmth();
    wakeApi({ baseUrl, mock: true, warmth, fetch: fetcher });
    wakeApi({ baseUrl: "", mock: false, warmth, fetch: fetcher });
    expect(fetcher).not.toHaveBeenCalled();
    wakeApi({ baseUrl, mock: false, warmth, fetch: fetcher });
    await vi.advanceTimersByTimeAsync(0);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(warmth.isCold()).toBe(true);
  });
});
