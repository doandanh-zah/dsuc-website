import { API_MOCK, API_URL } from "@/lib/env";
import { checkLearnerResponse, checkLearnerRequest } from "./learner-contract";
import { ApiError } from "./errors";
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
};

export type ApiFetch = <T = unknown>(path: string, init?: RequestInit) => Promise<T>;

export function createApiFetch(options: ApiClientOptions): ApiFetch {
  const doFetch = options.fetch ?? ((input, init) => fetch(input, init));

  async function send(path: string, init: RequestInit | undefined, token: string | null) {
    const headers = new Headers(init?.headers);
    if (!headers.has("Accept")) headers.set("Accept", "application/json");
    if (init?.body != null && typeof init.body === "string" && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    if (token) headers.set("Authorization", `Bearer ${token}`);
    return doFetch(joinUrl(options.baseUrl, path), { ...init, headers });
  }

  return async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
    const auth = options.getAuth();

    if (options.mock) {
      const identity = auth?.identity?.() ?? null;
      // Imported on demand: the mock data (and the libraries it uses) stays out of the page bundle.
      const { mockFetch } = await import("./mock");
      return mockFetch(path, init, identity) as Promise<T>;
    }

    checkLearnerRequest(path, init);
    let res = await send(path, init, auth ? await auth.getAccessToken() : null);

    if (res.status === 401 && auth) {
      // Privy refreshes an expired token on demand: ask once more, then give up.
      const fresh = await auth.getAccessToken();
      if (fresh) res = await send(path, init, fresh);
      if (res.status === 401) {
        await auth.onSessionExpired();
        throw await toApiError(res, "session_expired");
      }
    }

    if (!res.ok) throw await toApiError(res);
    if (res.status === 204) return undefined as T;

    const text = await res.text();
    if (!text) return undefined as T;
    try {
      const value: unknown = JSON.parse(text);
      checkLearnerResponse(path, init?.method ?? "GET", res.status, value);
      return value as T;
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(res.status, "invalid_json", "Phản hồi từ máy chủ không hợp lệ.");
    }
  };
}

function joinUrl(base: string, path: string): string {
  if (/^https?:\/\//.test(path)) return path;
  return `${base.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}

async function toApiError(res: Response, fallbackCode?: string): Promise<ApiError> {
  let code = fallbackCode ?? defaultCode(res.status);
  let message = res.statusText || `HTTP ${res.status}`;
  try {
    const body: unknown = await res.json();
    // Tentative error shape until the contract lands: { error: { code, message } } or { code, message }.
    const err = isRecord(body) && isRecord(body.error) ? body.error : body;
    if (isRecord(err)) {
      if (typeof err.code === "string" && !fallbackCode) code = err.code;
      if (typeof err.message === "string") message = err.message;
    }
  } catch {
    // Non-JSON error body: keep defaults.
  }
  return new ApiError(res.status, code, message);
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
    default:
      return status >= 500 ? "server_error" : "http_error";
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null;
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
