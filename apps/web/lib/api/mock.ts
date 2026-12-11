// Mock backend for NEXT_PUBLIC_API_MOCK=1, so the frontend runs before apps/api exists.
//
// Override the fake /me from the browser console, e.g. to try the admin guard:
//   localStorage.setItem("dsuc.mockMe", JSON.stringify({ role: "member", position: "president" }))
//   localStorage.removeItem("dsuc.mockMe")   // back to the default community user
// then reload the page.
//
// The landing's optional sections read GET /public/stats and GET /public/partners.
// Both return [] by default (sections hidden). To preview them:
//   localStorage.setItem("dsuc.mockStats", JSON.stringify([
//     { id: "1", value: "120+", label_vi: "Thành viên", label_en: "Members", sort_order: 1, visible: true }]))
//   localStorage.setItem("dsuc.mockPartners", JSON.stringify([
//     { id: "1", name: "Superteam", logo_url: "/dsuc-mark.png", url: "https://superteam.fun", sort_order: 1, visible: true }]))
//
// Admin · "Nội dung trang chủ" (/admin/site_stats, /admin/partners) reads and writes the same two
// keys, so what an admin edits in mock mode shows up on the landing after a reload.
//
// Agent access (consent page, Admin · Kết nối agent): see ./mock-agent-access.ts for the request
// ids and the localStorage switches that show every state.

import { checkLearnerRequest } from "./learner-contract";
import { isAdmin } from "@/lib/auth/roles";
import { ADMIN_CONTENT_PATHS } from "./admin-content";
import { ApiError } from "./errors";
import { HOME_PATHS } from "./home";
import { MOCK_MEMBERS, MOCK_MEMBERS_STORAGE_KEY } from "./mock-members";
import { fold } from "@/lib/members/directory";
import { mockAdminFetch, mockResolveNft, readCuratedMockFeaturedMembers } from "./mock-admin";
import { mockAgentConnectionsFetch, mockOAuthFetch, mockOAuthMetadataFetch } from "./mock-agent-access";
import { mockAdminCoursesFetch } from "./mock-admin-courses";
import { mockAdminEmailsFetch } from "./mock-admin-emails";
import { mockExerciseApprovalsFetch } from "./mock-admin-exercise-approvals";
import { mockAdminSubtitlesFetch } from "./mock-admin-subtitles";
import {
  mockAcademyFetch,
  mockCourseSummaries,
  mockEarnedCertificates,
  mockLearningFromAcademy,
  mockMyCertificates,
  withViewer,
} from "./mock-academy";
import { mockSampleCertificate } from "./mock-certificates";
import { mockBadgeAwardsFetch } from "./mock-badge-awards";
import { mockBadgesAdminFetch, mockMemberBadges, mockMyBadges } from "./mock-badges";
import { mockMeetFetch } from "./mock-meet";
import { mockPlaygroundFetch } from "./mock-playground";
import {
  MOCK_BADGES,
  MOCK_BADGES_STORAGE_KEY,
  MOCK_COURSES_STORAGE_KEY,
  MOCK_FEATURED,
  MOCK_FEATURED_STORAGE_KEY,
  MOCK_LEARNING_STORAGE_KEY,
} from "./mock-home";
import type { Me } from "./types";

export const MOCK_ME_STORAGE_KEY = "dsuc.mockMe";
export const MOCK_STATS_STORAGE_KEY = "dsuc.mockStats";
export const MOCK_PARTNERS_STORAGE_KEY = "dsuc.mockPartners";
/** The signed-in user's projects (/me/projects); also shown on their public profile. */
export const MOCK_PROJECTS_STORAGE_KEY = "dsuc.mockProjects";

export type MockIdentity = {
  did: string;
  email?: string | null;
  solanaAddress?: string | null;
};

function writeMockOverrides(overrides: Partial<Me>): void {
  try {
    globalThis.localStorage?.setItem(MOCK_ME_STORAGE_KEY, JSON.stringify(overrides));
  } catch {
    // Storage full or blocked: the change is lost on reload.
  }
}

/** Fields PATCH /me may change (the rest, e.g. role, stays with the board). */
const EDITABLE_ME_FIELDS = [
  "avatar_url",
  "nft_avatar_url",
  "nft_mint",
  "display_name",
  "handle",
  "department",
  "title",
  "bio",
  "skills",
  "socials",
  "show_wallet",
] as const satisfies readonly (keyof Me)[];

/** Handles that "belong to someone else" in mock mode, to try the 409 path. */
export const MOCK_TAKEN_HANDLES = ["admin", "dsuc", "minhkhoa", "thuha"];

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

/** Rows stored under `key` in localStorage, or [] when missing, broken or not an array. */
export function readMockList(key: string): unknown[] {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/** The list stored under `key`, or `fallback` when the key is missing or not a JSON array. */
function readMockListOr(key: string, fallback: unknown[]): unknown[] {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (raw == null) return fallback;
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function hasMockKey(key: string): boolean {
  try {
    return globalThis.localStorage?.getItem(key) != null;
  } catch {
    return false;
  }
}

function writeMockList(key: string, rows: unknown[]): void {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(rows));
  } catch {
    // Storage full or blocked: the change lasts until the next read only.
  }
}

type MockRow = Record<string, unknown> & { id: string };

function mockId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `mock-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function parseBody(init: RequestInit | undefined): Record<string, unknown> {
  try {
    const parsed: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch {
    // fall through
  }
  throw new ApiError(400, "bad_request", "Body không hợp lệ (mock).");
}

/** CRUD over one localStorage list. `rest` is the path after the collection: "" or "/<id>". */
function mockCollection(key: string, method: string, rest: string, init: RequestInit | undefined): unknown {
  const rows = readMockList(key).filter(
    (row): row is MockRow => typeof row === "object" && row !== null && "id" in row,
  );
  const id = rest ? decodeURIComponent(rest.slice(1)) : null;

  if (id === null) {
    if (method === "GET") return rows;
    if (method === "POST") {
      const defaults = key === MOCK_PROJECTS_STORAGE_KEY ? { result: null, description: null, image_url: null, repo_url: null, demo_url: null, sort_order: 0 } : {};
      const created: MockRow = { ...defaults, ...parseBody(init), id: mockId() };
      writeMockList(key, [...rows, created]);
      return created;
    }
  } else {
    const index = rows.findIndex((row) => String(row.id) === id);
    if (index === -1) throw new ApiError(404, "not_found", "Không tìm thấy dòng này (mock).");
    if (method === "PATCH") {
      const updated: MockRow = { ...rows[index], ...parseBody(init), id: rows[index].id };
      writeMockList(key, rows.map((row, i) => (i === index ? updated : row)));
      return updated;
    }
    if (method === "DELETE") {
      writeMockList(key, rows.filter((_, i) => i !== index));
      return undefined;
    }
  }
  throw new ApiError(405, "method_not_allowed", `Mock không hỗ trợ ${method} ở đây.`);
}

const ADMIN_COLLECTIONS: [string, string][] = [
  [ADMIN_CONTENT_PATHS.stats, MOCK_STATS_STORAGE_KEY],
  [ADMIN_CONTENT_PATHS.partners, MOCK_PARTNERS_STORAGE_KEY],
];

export function mockMe(identity: MockIdentity | null, overrides: Partial<Me> = readMockOverrides()): Me {
  return {
    id: "mock-user",
    privy_did: identity?.did ?? "did:privy:mock",
    email: identity?.email ?? null,
    handle: null,
    display_name: null,
    avatar_url: null,
    nft_avatar_url: null,
    nft_mint: null,
    bio: null,
    skills: [],
    socials: null,
    show_wallet: false,
    solana_address: identity?.solanaAddress ?? null,
    role: "community",
    position: null,
    department: null,
    title: null,
    member_number: null,
    created_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

async function mockFetchRaw(
  path: string,
  init: RequestInit | undefined,
  identity: MockIdentity | null,
): Promise<unknown> {
  const method = (init?.method ?? "GET").toUpperCase();
  const pathname = path.split("?")[0].replace(/\/+$/, "") || "/";

  if (method === "POST" && pathname === "/auth/session") {
    if (!identity) throw new ApiError(401, "unauthorized", "Chưa đăng nhập (mock).");
    const user = mockMe(identity);
    return { user, isAdmin: isAdmin(user) };
  }

  if (method === "GET" && pathname === "/me") {
    if (!identity) throw new ApiError(401, "unauthorized", "Chưa đăng nhập (mock).");
    return mockMe(identity);
  }

  // Profile edits persist in localStorage (same key as the role overrides), so a reload keeps them.
  if (method === "PATCH" && pathname === "/me") {
    if (!identity) throw new ApiError(401, "unauthorized", "Chưa đăng nhập (mock).");
    const body = parseBody(init);
    const current = readMockOverrides();
    if (typeof body.handle === "string" && body.handle !== current.handle && MOCK_TAKEN_HANDLES.includes(body.handle)) {
      throw new ApiError(409, "handle_taken", "Handle này đã có người dùng.");
    }
    const next: Partial<Me> = { ...current };
    for (const key of EDITABLE_ME_FIELDS) {
      if (key in body) (next as Record<string, unknown>)[key] = body[key];
    }
    if ("nft_avatar_url" in body && body.nft_avatar_url === null) {
      next.nft_mint = null;
    }
    writeMockOverrides(next);
    return mockMe(identity, next);
  }

  if (method === "POST" && pathname === "/me/nft/resolve") {
    if (!identity) throw new ApiError(401, "unauthorized", "Chưa đăng nhập (mock).");
    return mockResolveNft(init);
  }

  if (method === "GET" && pathname === "/me/badges") {
    if (!identity) throw new ApiError(401, "unauthorized", "Chưa đăng nhập (mock).");
    // Same store as Admin · Huy hiệu (./mock-badges.ts), unless the older fixed list is set.
    return hasMockKey(MOCK_BADGES_STORAGE_KEY) ? readMockListOr(MOCK_BADGES_STORAGE_KEY, MOCK_BADGES) : mockMyBadges();
  }

  // Public homepage content: no identity needed.
  if (method === "GET" && pathname === "/departments") {
    const { DEPARTMENTS } = await import("@/lib/profile/departments");
    const fallback = DEPARTMENTS.map((d) => ({ key: d.value, name: d.label, lead_user_id: null, lead: null, member_count: 0 }));
    return readMockListOr("dsuc.mockDepartments", fallback).map((raw) => {
      const d = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
      const lead = d.lead && typeof d.lead === "object" ? d.lead as Record<string, unknown> : null;
      return {
        key: d.key, name: d.name, lead_user_id: d.lead_user_id ?? null, member_count: d.member_count,
        lead: lead ? { id: lead.id, display_name: lead.display_name ?? null, handle: lead.handle ?? null, avatar_url: lead.avatar_url ?? null, email: null } : null,
      };
    });
  }

  if (method === "GET" && pathname === "/public/stats") return readMockList(MOCK_STATS_STORAGE_KEY);
  if (method === "GET" && pathname === "/public/partners") return readMockList(MOCK_PARTNERS_STORAGE_KEY);

  if (method === "GET" && pathname === "/me/certificates") {
    if (!identity) throw new ApiError(401, "unauthorized", "Chưa đăng nhập (mock).");
    return withViewer(mockMe(identity).role, () => mockMyCertificates());
  }

  // Public certificate check (tentative contract in lib/academy/certificate.ts): no identity needed.
  // Samples from ./mock-certificates.ts, plus the certificates earned in this browser's Academy progress.
  const certMatch = /^\/certificates\/([^/]+)$/.exec(pathname);
  if (method === "GET" && certMatch) {
    const code = decodeURIComponent(certMatch[1]);
    const me = mockMe(identity);
    const holder = me.display_name ?? me.handle ?? "Thành viên DSUC";
    const cert = mockSampleCertificate(code) ?? mockEarnedCertificates(holder).find((c) => c.id === code);
    if (!cert) throw new ApiError(404, "not_found", "Không có chứng chỉ với mã này (mock).");
    return cert;
  }

  // Signed-in home page (tentative contract in ./home.ts).
  // Learning and the course list follow the Academy progress (./mock-academy.ts) unless overridden.
  const homeLists: [string, string, () => unknown[]][] = [
    [HOME_PATHS.featuredMembers, MOCK_FEATURED_STORAGE_KEY, () => readCuratedMockFeaturedMembers(mockMe(identity)) ?? MOCK_FEATURED],
    [HOME_PATHS.myLearning, MOCK_LEARNING_STORAGE_KEY, () => mockLearningFromAcademy()],
    ["/courses", MOCK_COURSES_STORAGE_KEY, () => mockCourseSummaries()],
  ];
  for (const [listPath, key, fallback] of homeLists) {
    if (method !== "GET" || pathname !== listPath) continue;
    if (!identity) throw new ApiError(401, "unauthorized", "Chưa đăng nhập (mock).");
    const rows = hasMockKey(key) ? readMockList(key) : withViewer(mockMe(identity).role, fallback);
    const limit = Number(new URLSearchParams(path.split("?")[1] ?? "").get("limit"));
    return Number.isInteger(limit) && limit > 0 ? rows.slice(0, limit) : rows;
  }

  // Academy: catalog and progress (tentative contract in lib/academy/*).
  if (/^\/(tracks|courses|lessons|tests)(\/|$)/.test(pathname)) {
    if (!identity) throw new ApiError(401, "unauthorized", "Chưa đăng nhập (mock).");
    const result = await mockAcademyFetch(method, pathname, new URLSearchParams(path.split("?")[1] ?? ""), init, mockMe(identity).role);
    if (result !== undefined) return result;
  }

  // Playground exercises (tentative contract in lib/playground/exercise.ts).
  if (pathname.startsWith("/exercises/")) {
    if (!identity) throw new ApiError(401, "unauthorized", "Chưa đăng nhập (mock).");
    const result = mockPlaygroundFetch(method, pathname, init);
    if (result !== undefined) return result;
  }

  // The user's own projects: CRUD over localStorage, like the admin lists.
  if (pathname === "/me/projects" || pathname.startsWith("/me/projects/")) {
    if (!identity) throw new ApiError(401, "unauthorized", "Chưa đăng nhập (mock).");
    return mockCollection(MOCK_PROJECTS_STORAGE_KEY, method, pathname.slice("/me/projects".length), init);
  }

  // DSUC Meet availability scheduler (/meet/rooms*).
  if (pathname === "/meet/rooms" || pathname.startsWith("/meet/rooms/")) {
    if (!identity) throw new ApiError(401, "unauthorized", "Chưa đăng nhập (mock).");
    const result = mockMeetFetch(method, pathname, init, mockMe(identity));
    if (result !== undefined) return result;
  }

  // Member directory: members and mentors only; cursor is an offset in mock mode.
  if (method === "GET" && (pathname === "/members" || pathname.startsWith("/members/"))) {
    if (!identity) throw new ApiError(401, "unauthorized", "Chưa đăng nhập (mock).");
    const rows = readMockListOr(MOCK_MEMBERS_STORAGE_KEY, MOCK_MEMBERS).filter(
      (r): r is Record<string, unknown> =>
        typeof r === "object" && r !== null && (r as { role?: unknown }).role !== "community",
    );
    if (pathname !== "/members") {
      const handle = decodeURIComponent(pathname.slice("/members/".length));
      const row = rows.find((r) => r.handle === handle);
      if (!row) throw new ApiError(404, "not_found", "Không tìm thấy member (mock).");
      // Badges awarded in Admin · Huy hiệu show up here for people the admin mock knows.
      const awarded = mockMemberBadges(handle, identity ? mockMe(identity) : null);
      const found = { ...(awarded ? { ...row, badges: awarded } : row), solana_address: row.show_wallet === true ? row.solana_address : null };
      // The signed-in user's own page shows the projects they manage in /profile/edit.
      if (handle === readMockOverrides().handle && hasMockKey(MOCK_PROJECTS_STORAGE_KEY)) {
        return { ...found, projects: readMockList(MOCK_PROJECTS_STORAGE_KEY) };
      }
      return found;
    }
    const params = new URLSearchParams(path.split("?")[1] ?? "");
    const q = fold(params.get("q") ?? "").trim();
    const role = params.get("role");
    const dept = params.get("dept");
    const matches = rows.filter((r) => {
      if (role && r.role !== role) return false;
      if (dept && r.department !== dept) return false;
      if (!q) return true;
      const hay = [r.display_name, r.handle, ...(Array.isArray(r.skills) ? r.skills : [])].map((v) => fold(String(v ?? ""))).join(" ");
      return hay.includes(q);
    });
    const offset = Math.max(0, Number(params.get("cursor")) || 0);
    const limit = Math.min(50, Math.max(1, Number(params.get("limit")) || 12));
    const items = matches.slice(offset, offset + limit).map((r) => ({
      id: r.id, handle: r.handle, display_name: r.display_name, avatar_url: r.avatar_url,
      role: r.role, position: r.position, department: r.department, member_number: r.member_number,
      socials: r.socials, skills: r.skills,
    }));
    const next = offset + limit < matches.length ? String(offset + limit) : null;
    return { items, next_cursor: next, total: matches.length };
  }

  // Agent consent page (contract #169, lib/admin/agent-access.ts): the server decides admin rights.
  const metadata = mockOAuthMetadataFetch(method, pathname);
  if (metadata !== undefined) return metadata;
  if (pathname.startsWith("/oauth/")) {
    if (!identity) throw new ApiError(401, "unauthorized", "Chưa đăng nhập (mock).");
    const result = mockOAuthFetch(method, pathname, mockMe(identity));
    if (result !== undefined) return result;
  }

  // Admin screens (role requests, users, audit log, courses): tentative contracts in lib/admin/*.
  if (pathname.startsWith("/admin/")) {
    if (!identity) throw new ApiError(401, "unauthorized", "Chưa đăng nhập (mock).");
    const me = mockMe(identity);
    if (!isAdmin(me)) throw new ApiError(403, "forbidden", "Cần quyền admin (mock).");
    const params = new URLSearchParams(path.split("?")[1] ?? "");
    if (pathname === "/admin/agent-connections" || pathname.startsWith("/admin/agent-connections/")) {
      return mockAgentConnectionsFetch(method, pathname, me);
    }
    if (pathname === "/admin/exercise-approvals" || pathname.startsWith("/admin/exercise-approvals/")) {
      const approvals = mockExerciseApprovalsFetch(method, pathname, init, me);
      if (approvals === undefined) throw new ApiError(405, "method_not_allowed", "Không hỗ trợ (mock).");
      return approvals;
    }
    if (pathname === "/admin/videos" || pathname.startsWith("/admin/videos/")) {
      return mockAdminSubtitlesFetch(method, pathname, params, init, me);
    }
    if (pathname === "/admin/emails" || pathname.startsWith("/admin/emails/")) {
      const emails = mockAdminEmailsFetch(method, pathname, params, init, me);
      if (emails === undefined) throw new ApiError(405, "method_not_allowed", "Không hỗ trợ (mock).");
      return emails;
    }
    const awards = mockBadgeAwardsFetch(method, pathname, params, init, me);
    if (awards !== undefined || pathname.startsWith("/admin/badge-awards")) return awards;
    const badges = mockBadgesAdminFetch(method, pathname, init, me);
    if (badges !== undefined || pathname.startsWith("/admin/badges")) return badges;
    // Lesson content, questions, test policies and exercises live with the course catalog (./mock-admin-courses.ts), not the generic tables.
    if (/^\/admin\/tables\/(lessons|questions|tests|exercises)(\/|$)/.test(pathname)) {
      return mockAdminCoursesFetch(method, pathname, params, init, me);
    }
    let result = mockAdminFetch(method, pathname, params, init, me);
    if (result === undefined) result = mockAdminCoursesFetch(method, pathname, params, init, me);
    if (result !== undefined) return result;
  }

  // Admin homepage content: same access rule the backend applies to /admin/*.
  for (const [base, key] of ADMIN_COLLECTIONS) {
    if (pathname !== base && !pathname.startsWith(`${base}/`)) continue;
    if (!identity) throw new ApiError(401, "unauthorized", "Chưa đăng nhập (mock).");
    if (!isAdmin(mockMe(identity))) throw new ApiError(403, "forbidden", "Cần quyền admin (mock).");
    return mockCollection(key, method, pathname.slice(base.length), init);
  }

  throw new ApiError(404, "mock_not_implemented", `Mock chưa hỗ trợ ${method} ${pathname}.`);
}

/** Mock assets use the current origin while keeping absolute URI fields on the wire. */
export async function mockFetch(path: string, init: RequestInit | undefined, identity: MockIdentity | null): Promise<unknown> {
  checkLearnerRequest(path, init);
  const value = await mockFetchRaw(path, init, identity);
  if (path.startsWith("/admin/")) return value;
  return absoluteAssets(value);
}

function absoluteAssets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(absoluteAssets);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, child]) => [key,
    (key.endsWith("_url") || key === "url") && typeof child === "string" && child.startsWith("/") && !child.startsWith("//")
      ? new URL(child, globalThis.location?.origin ?? "https://dsuc.website").href
      : absoluteAssets(child),
  ]));
}
