// Mock backend for NEXT_PUBLIC_API_MOCK=1, so the frontend runs before apps/api exists.
//
// Override the fake /me from the browser console, e.g. to try the admin guard:
//   localStorage.setItem("dsuc.mockMe", JSON.stringify({ role: "member", position: "president" }))
//   localStorage.removeItem("dsuc.mockMe")   // back to the default community user
// then reload the page.

import { ApiError } from "./errors";
import type { Me } from "./types";

export const MOCK_ME_STORAGE_KEY = "dsuc.mockMe";

export type MockIdentity = {
  did: string;
  email?: string | null;
  solanaAddress?: string | null;
};

export function readMockOverrides(): Partial<Me> {
  try {
    const raw = globalThis.localStorage?.getItem(MOCK_ME_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === "object" && parsed !== null ? (parsed as Partial<Me>) : {};
  } catch {
    return {};
  }
}

export function mockMe(identity: MockIdentity | null, overrides: Partial<Me> = readMockOverrides()): Me {
  return {
    id: "mock-user",
    privy_did: identity?.did ?? "did:privy:mock",
    email: identity?.email ?? null,
    handle: null,
    display_name: null,
    avatar_url: null,
    socials: null,
    solana_address: identity?.solanaAddress ?? null,
    role: "community",
    position: null,
    department: null,
    created_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

export async function mockFetch(
  path: string,
  init: RequestInit | undefined,
  identity: MockIdentity | null,
): Promise<unknown> {
  const method = (init?.method ?? "GET").toUpperCase();
  const pathname = path.split("?")[0].replace(/\/+$/, "") || "/";

  if (method === "GET" && pathname === "/me") {
    if (!identity) throw new ApiError(401, "unauthorized", "Chưa đăng nhập (mock).");
    return mockMe(identity);
  }

  throw new ApiError(404, "mock_not_implemented", `Mock chưa hỗ trợ ${method} ${pathname}.`);
}
