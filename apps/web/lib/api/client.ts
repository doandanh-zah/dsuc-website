import { API_MOCK, API_URL } from "@/lib/env";
import { checkLearnerResponse, checkLearnerRequest } from "./learner-contract";
import { ApiError, apiErrorMessage } from "./errors";
import type { MockIdentity } from "./mock";

export { ApiError };

/** Supplied by the auth session (Privy). Kept out of this module so it has no React/Privy dependency. */
export type ApiAuth = {
  getAccessToken: () => Promise<string | null>;
  /** Called when a request is still 401 after a fresh token: the session is over. */
  onSessionExpired: () => void | Promise<void>;
  /** Current user as known by Privy; used only by mock mode. */
  identity?: () => MockIdentity | null;
};

export type ApiClientOptions = {
  baseUrl: string;
  mock?: boolean;
  getAuth: () => ApiAuth | null;
  fetch?: typeof fetch;
  timeoutMs?: number;
  /** Shared cold-start state; defaults to a private one. The app instance uses `apiWarmth`. */
  warmth?: ApiWarmth;
};

/**
 * The hosted API sleeps when idle and its first request after that takes about 45 s.
 * The first read of a page (or the first after a long pause) may therefore wait longer than
 * the normal timeout, retrying with backoff. Writes are never repeated automatically.
 */
export const COLD_IDLE_MS = 10 * 60_000;
export const COLD_BUDGET_MS = 75_000;
export const WAKING_NOTICE_MS = 5_000;
const COLD_RETRY_STATUSES = new Set([502, 503, 504]);

export type ApiWarmth = {
  /** True until the API has answered, or again after COLD_IDLE_MS without an answer. */
  isCold: () => boolean;
  markAwake: () => void;
  /** True while a request has been waiting for a cold API for at least WAKING_NOTICE_MS. */
  waking: () => boolean;
  subscribe: (listener: () => void) => () => void;
  /** Counts a request waiting for the API; call the returned function once it is done. */
  beginWait: () => () => void;
};

export function createApiWarmth(): ApiWarmth {
  let lastAnswerAt: number | null = null;
  let waiting = 0;
  const listeners = new Set<() => void>();
  const notify = () => { for (const l of listeners) l(); };
  return {
    isCold: () => lastAnswerAt === null || Date.now() - lastAnswerAt >= COLD_IDLE_MS,
    markAwake: () => { lastAnswerAt = Date.now(); },
    waking: () => waiting > 0,
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    beginWait() {
      let done = false;
      waiting += 1;
      if (waiting === 1) notify();
      return () => {
        if (done) return;
        done = true;
        waiting -= 1;
        if (waiting === 0) notify();
      };
    },
  };
}

function isColdFailure(error: unknown): boolean {
  return error instanceof ApiError
    && (error.code === "timeout" || error.code === "network_error" || COLD_RETRY_STATUSES.has(error.status));
}

function wait(ms: number, signal?: AbortSignal | null): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const onAbort = () => { clearTimeout(timer); reject(signal?.reason); };
    const timer = setTimeout(() => { signal?.removeEventListener("abort", onAbort); resolve(); }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export type ApiFetch = <T = unknown>(path: string, init?: RequestInit) => Promise<T>;

export function createApiFetch(options: ApiClientOptions): ApiFetch {
  const doFetch = options.fetch ?? ((input, init) => fetch(input, init));
  const refreshes = new WeakMap<ApiAuth, Promise<string | null>>();
  const expirations = new WeakMap<ApiAuth, Promise<void>>();
  const warmth = options.warmth ?? createApiWarmth();
  const timeoutMs = options.timeoutMs ?? 15_000;

  function expire(auth: ApiAuth) {
    let pending = expirations.get(auth);
    if (!pending) {
      pending = Promise.resolve().then(() => {
        if (options.getAuth() === auth) return auth.onSessionExpired();
      });
      expirations.set(auth, pending);
    }
    return pending;
  }

  function freshToken(auth: ApiAuth) {
    let pending = refreshes.get(auth);
    if (!pending) {
      pending = Promise.resolve().then(auth.getAccessToken).catch(() => null);
      refreshes.set(auth, pending);
      void pending.finally(() => refreshes.delete(auth));
    }
    return pending;
  }

  return async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
    const auth = options.getAuth();
    if (options.mock) {
      // Keep fixture code out of builds configured for the real API. Tests and local
      // development can still select a mock client explicitly.
      if (process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_API_MOCK === "1") {
        const { mockFetch } = await import("./mock");
        return mockFetch(path, init, auth?.identity?.() ?? null) as Promise<T>;
      }
      throw new ApiError(0, "mock_disabled", "Dữ liệu mẫu không được bật trong bản phát hành này.");
    }
    checkLearnerRequest(path, init);
    const method = (init?.method ?? "GET").toUpperCase();
    // POST /auth/session only creates or returns the caller's own session, so repeating it is safe.
    const idempotent = method === "GET" || method === "HEAD" || (method === "POST" && path === "/auth/session");
    if (!idempotent || !warmth.isCold()) return attempt<T>(auth, path, init, timeoutMs);

    const deadline = Date.now() + COLD_BUDGET_MS;
    let endWait = () => {};
    const notice = setTimeout(() => { endWait = warmth.beginWait(); }, WAKING_NOTICE_MS);
    try {
      for (let n = 0; ; n++) {
        try {
          return await attempt<T>(auth, path, init, Math.min(timeoutMs, deadline - Date.now()));
        } catch (error) {
          if (!isColdFailure(error) || init?.signal?.aborted) throw error;
          const delay = Math.min(1_000 * 2 ** n, 8_000);
          if (deadline - Date.now() - delay < 1_000) throw error;
          await wait(delay, init?.signal);
        }
      }
    } finally {
      clearTimeout(notice);
      endWait();
    }
  };

  async function attempt<T>(auth: ApiAuth | null, path: string, init: RequestInit | undefined, attemptTimeoutMs: number): Promise<T> {
    const url = joinUrl(options.baseUrl, path);
    const timeout = new AbortController();
    const signal = init?.signal ? AbortSignal.any([init.signal, timeout.signal]) : timeout.signal;
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; timeout.abort(); }, attemptTimeoutMs);
    let onAbort: () => void = () => {};
    const aborted = new Promise<never>((_, reject) => {
      onAbort = () => reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
      if (signal.aborted) onAbort();
      else signal.addEventListener("abort", onAbort, { once: true });
    });
    function checkSession() {
      signal.throwIfAborted();
      if (auth && options.getAuth() !== auth) {
        throw new ApiError(0, "session_changed", "Tài khoản đã thay đổi. Vui lòng thử lại.");
      }
    }
    async function send(token: string | null) {
      checkSession();
      const headers = new Headers(init?.headers);
      headers.set("Accept", "application/json");
      headers.delete("Authorization");
      if (token) headers.set("Authorization", `Bearer ${token}`);
      if (typeof init?.body === "string" && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
      const res = await doFetch(url, { ...init, cache: "no-store", headers, signal });
      if (!COLD_RETRY_STATUSES.has(res.status)) warmth.markAwake();
      return res;
    }
    async function run(): Promise<T> {
      let res = await send(auth ? await auth.getAccessToken() : null);
      checkSession();
      if (res.status === 401 && auth) {
        const fresh = await freshToken(auth);
        signal.throwIfAborted();
        if (fresh) res = await send(fresh);
        checkSession();
        if (res.status === 401) {
          await expire(auth);
          throw await toApiError(res, "session_expired");
        }
      }
      if (!res.ok) throw await toApiError(res);
      if (res.status === 204) return undefined as T;
      const text = await res.text();
      checkSession();
      let value: unknown;
      try { value = text ? JSON.parse(text) : undefined; }
      catch { throw new ApiError(res.status, "invalid_json", "Phản hồi từ máy chủ không hợp lệ."); }
      checkLearnerResponse(path, init?.method ?? "GET", res.status, value);
      return value as T;
    }
    try {
      return await Promise.race([run(), aborted]);
    } catch (error) {
      if (timedOut) throw new ApiError(0, "timeout", "Máy chủ phản hồi quá lâu. Vui lòng thử lại.");
      if (signal.aborted) throw signal.reason;
      if (error instanceof ApiError) throw error;
      throw new ApiError(0, "network_error", "Không thể kết nối máy chủ. Kiểm tra kết nối rồi thử lại.");
    } finally {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
    }
  }
}

function joinUrl(base: string, path: string): string {
  try {
    const origin = new URL(base);
    if (!["http:", "https:"].includes(origin.protocol) || !path.startsWith("/") || path.startsWith("//")) throw new Error();
    const url = new URL(`${base.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`);
    if (url.origin !== origin.origin) throw new Error();
    return url.href;
  } catch {
    throw new ApiError(0, "invalid_api_url", "Địa chỉ máy chủ chưa được cấu hình hợp lệ.");
  }
}

async function toApiError(res: Response, fallbackCode?: string): Promise<ApiError> {
  let code = fallbackCode ?? defaultCode(res.status);
  let field: string | null | undefined;
  try {
    const body: unknown = await res.json();
    if (isRecord(body) && isRecord(body.error)) {
      if (typeof body.error.code === "string" && !fallbackCode) code = body.error.code;
      if (typeof body.error.field === "string" || body.error.field === null) field = body.error.field;
    }
  } catch { /* Non-JSON responses use the status message below. */ }
  return new ApiError(res.status, code, apiErrorMessage(res.status, code), field);
}

function defaultCode(status: number): string {
  switch (status) {
    case 400:
      return "bad_request";
    case 401:
      return "unauthorized";
    case 403:
      return "forbidden";
    case 404:
      return "not_found";
    case 409:
      return "conflict";
    case 422:
      return "validation_error";
    case 429:
      return "rate_limited";
    default:
      return status >= 500 ? "server_error" : "http_error";
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

// App-wide instance. The auth session registers itself via setApiAuth().
let currentAuth: ApiAuth | null = null;

export function setApiAuth(auth: ApiAuth | null) {
  currentAuth = auth;
}

/** The signed-in user's access token, for requests that do not go through apiFetch (file upload). */
export async function currentAccessToken(): Promise<string | null> {
  return currentAuth ? currentAuth.getAccessToken() : null;
}

let activeTokenRefresh: Promise<string | null> | null = null;

/** Refreshes the current access token (deduped) for requests outside apiFetch (e.g. subtitles). */
export async function refreshAccessToken(): Promise<string | null> {
  if (!currentAuth) return null;
  if (!activeTokenRefresh) {
    const auth = currentAuth;
    activeTokenRefresh = Promise.resolve()
      .then(() => auth.getAccessToken())
      .catch(() => null)
      .finally(() => {
        activeTokenRefresh = null;
      });
  }
  return activeTokenRefresh;
}

/** Notifies the registered auth provider that a request remained 401 after token refresh. */
export async function notifySessionExpired(): Promise<void> {
  if (currentAuth) {
    await currentAuth.onSessionExpired();
  }
}

/** Cold-start state of the app-wide client; read by useApiWaking(). */
export const apiWarmth = createApiWarmth();

export const apiFetch: ApiFetch = createApiFetch({
  baseUrl: API_URL,
  mock: API_MOCK,
  getAuth: () => currentAuth,
  warmth: apiWarmth,
});

let wakeSent = false;

/**
 * Sends one GET /health when the page loads so a sleeping API starts booting before the
 * visitor needs it. Fire and forget: no retry, no interval, never in mock mode.
 */
export function wakeApi(
  config: { baseUrl: string; mock: boolean; warmth: ApiWarmth; fetch?: typeof fetch } = { baseUrl: API_URL, mock: API_MOCK, warmth: apiWarmth },
) {
  if (wakeSent || config.mock || !config.baseUrl) return;
  wakeSent = true;
  let url: string;
  try { url = joinUrl(config.baseUrl, "/health"); } catch { return; }
  const doFetch = config.fetch ?? ((input, init) => fetch(input, init));
  doFetch(url, { cache: "no-store", credentials: "omit" })
    // Drain the body: an unread response stays open in the browser and keeps the page from idling.
    .then(async (res) => { await res.text(); if (res.ok) config.warmth.markAwake(); })
    .catch(() => { /* The ping only starts the server; failures are handled by real requests. */ });
}

/** Tests only: allow wakeApi() to run again. */
export function resetWakeApiForTests() {
  wakeSent = false;
}
