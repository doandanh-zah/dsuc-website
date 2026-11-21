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
};

export type ApiFetch = <T = unknown>(path: string, init?: RequestInit) => Promise<T>;

export function createApiFetch(options: ApiClientOptions): ApiFetch {
  const doFetch = options.fetch ?? ((input, init) => fetch(input, init));
  const refreshes = new WeakMap<ApiAuth, Promise<string | null>>();
  const expirations = new WeakMap<ApiAuth, Promise<void>>();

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
    const url = joinUrl(options.baseUrl, path);
    const timeout = new AbortController();
    const signal = init?.signal ? AbortSignal.any([init.signal, timeout.signal]) : timeout.signal;
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; timeout.abort(); }, options.timeoutMs ?? 15_000);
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
      return doFetch(url, { ...init, cache: "no-store", headers, signal });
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
  };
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

export const apiFetch: ApiFetch = createApiFetch({
  baseUrl: API_URL,
  mock: API_MOCK,
  getAuth: () => currentAuth,
});
