import { featuredEligibilityReason } from "@/lib/admin/featured-members";
import type { FeaturedMember } from "./home";
import type { MockAdminUser } from "./mock-admin";
import { MOCK_FEATURED_STORAGE_KEY } from "./mock-home";

export const MOCK_CURATED_MEMBERS_STORAGE_KEY = "dsuc.mockCuratedMemberIds";

export function readMockFeaturedIds(): string[] | null {
  try {
    const raw = globalThis.localStorage?.getItem(MOCK_CURATED_MEMBERS_STORAGE_KEY);
    if (raw == null) return null;
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? [...new Set(parsed.filter((id): id is string => typeof id === "string"))] : [];
  } catch {
    return [];
  }
}

export function mockFeaturedEligibilityReason(user: MockAdminUser): string | undefined {
  return featuredEligibilityReason({ ...user, status: user.status ?? "active" });
}

export function setMockFeaturedId(id: string, featured: boolean): { changed: boolean; sortOrder: number } {
  const ids = readMockFeaturedIds() ?? [];
  const index = ids.indexOf(id);
  const changed = featured ? index === -1 : index !== -1;
  const next = featured ? index === -1 ? [...ids, id] : ids : ids.filter((existing) => existing !== id);
  if (!globalThis.localStorage) throw new Error("Không lưu được lựa chọn nổi bật trong trình duyệt.");
  globalThis.localStorage.setItem(MOCK_CURATED_MEMBERS_STORAGE_KEY, JSON.stringify(next));
  globalThis.localStorage.removeItem?.(MOCK_FEATURED_STORAGE_KEY);
  return { changed, sortOrder: featured ? next.indexOf(id) + 1 : index + 1 };
}

/** Before Admin curation, the existing homepage fixture/override remains authoritative. */
export function readCuratedMockMembers(users: MockAdminUser[]): FeaturedMember[] | null {
  const ids = readMockFeaturedIds();
  if (ids === null) return null;
  return ids.flatMap((id) => {
    const user = users.find((row) => row.id === id);
    if (!user || mockFeaturedEligibilityReason(user)) return [];
    return [{
      id: user.id,
      handle: user.handle!,
      display_name: user.display_name,
      avatar_url: user.avatar_url,
      nft_avatar_url: user.nft_avatar_url ?? null,
      nft_mint: user.nft_mint ?? null,
      role: user.role === "mentor" ? "mentor" as const : "member" as const,
      position: user.role === "member" ? user.position : null,
      department: user.department,
      member_number: user.member_number!,
      socials: null,
    }];
  });
}
