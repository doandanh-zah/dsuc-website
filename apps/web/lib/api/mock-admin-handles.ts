import { MOCK_FEATURED, MOCK_FEATURED_STORAGE_KEY } from "./mock-home";
import { MOCK_MEMBERS, MOCK_MEMBERS_STORAGE_KEY } from "./mock-members";
import { readMockFeaturedIds, mockFeaturedEligibilityReason } from "./mock-admin-featured";
import type { MockAdminUser } from "./mock-admin";

type Row = Record<string, unknown>;

function rows(key: string, fallback: readonly unknown[]): Row[] {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    const value: unknown = raw == null ? fallback : JSON.parse(raw);
    return Array.isArray(value) ? value.filter((row): row is Row => typeof row === "object" && row !== null) : [];
  } catch { return []; }
}

const matches = (row: Row, user: MockAdminUser) => row.id === user.id || Boolean(user.handle && row.handle === user.handle);

export function mockHandleTaken(handle: string, before: MockAdminUser, users: MockAdminUser[]): boolean {
  return users.some((row) => row.id !== before.id && row.handle === handle)
    || rows(MOCK_MEMBERS_STORAGE_KEY, MOCK_MEMBERS).some((row) => !matches(row, before) && row.handle === handle);
}

/** Keep the small Admin fixtures and learner fixtures joined after a handle edit. */
export function syncMockHandle(before: MockAdminUser, after: MockAdminUser, self: boolean): void {
  if (before.handle === after.handle) return;
  if (self) {
    let current: Row = {};
    try {
      const value: unknown = JSON.parse(globalThis.localStorage?.getItem("dsuc.mockMe") ?? "{}");
      if (typeof value === "object" && value !== null && !Array.isArray(value)) current = value as Row;
    } catch { /* Keep the new handle even if the old override was unreadable. */ }
    globalThis.localStorage?.setItem("dsuc.mockMe", JSON.stringify({ ...current, handle: after.handle }));
  }
  const directory = rows(MOCK_MEMBERS_STORAGE_KEY, MOCK_MEMBERS);
  const existing = directory.some((row) => matches(row, before));
  const next = directory.map((row) => matches(row, before) ? { ...row, handle: after.handle } : row);
  if (!existing && !mockFeaturedEligibilityReason(after)) {
    next.push({
      id: after.id, handle: after.handle, display_name: after.display_name, avatar_url: after.avatar_url,
      role: after.role, position: after.position, department: after.department, member_number: after.member_number,
      socials: null, skills: [], title: after.title ?? null, bio: after.bio ?? null,
      show_wallet: false, solana_address: null, projects: [], badges: [],
    });
  }
  globalThis.localStorage?.setItem(MOCK_MEMBERS_STORAGE_KEY, JSON.stringify(next));
  if (readMockFeaturedIds() === null) {
    const featured = rows(MOCK_FEATURED_STORAGE_KEY, MOCK_FEATURED);
    globalThis.localStorage?.setItem(MOCK_FEATURED_STORAGE_KEY, JSON.stringify(featured.map((row) => matches(row, before) ? { ...row, handle: after.handle } : row)));
  }
}
