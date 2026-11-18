// Mock backend for badges (Admin · "Huy hiệu", the Profile list and public profiles), kept in
// localStorage so what an admin changes shows up on profiles after a reload. Every admin write
// adds an audit row, as the real backend must.
//
//   localStorage.removeItem("dsuc.mockAdminBadges")   // back to the seeded badges
//   localStorage.removeItem("dsuc.mockBadgeAwards")   // back to the seeded awards
//
// The older `dsuc.mockBadges` key (a fixed GET /me/badges answer) still wins when it is set.
// Automatic conditions are not evaluated here (the server does that); seeded awards stand in.

import type { AdminPerson } from "@/lib/admin/parse";
import type { AuditChange } from "@/lib/admin/audit";
import { describeCondition, parseAdminBadge, parseCondition, type AdminBadge, type BadgeInput } from "@/lib/admin/badges";
import { ApiError } from "./errors";
import { actorOf, readMockAdminUsers, writeAudit } from "./mock-admin";
import type { Me } from "./types";

export const MOCK_ADMIN_BADGES_STORAGE_KEY = "dsuc.mockAdminBadges";
export const MOCK_BADGE_AWARDS_STORAGE_KEY = "dsuc.mockBadgeAwards";

/** The signed-in mock user's id (lib/api/mock.ts `mockMe`). */
const SELF_ID = "mock-user";

/** A badge as stored (holder counts are derived from the awards). */
export type MockBadge = Omit<AdminBadge, "holders_count" | "last_awarded_at" | "eligible_count">;

export type MockBadgeAward = {
  id: string;
  badge_id: string;
  user_id: string;
  awarded_at: string;
  /** null = awarded by the system (automatic badge). */
  by: AdminPerson | null;
  note: string | null;
  revoked: { at: string; by: AdminPerson; reason: string } | null;
};

const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const KHOA: AdminPerson = { id: "u-khoa", display_name: "Trần Minh Khoa", handle: "minhkhoa", email: null, avatar_url: null };

function seedBadges(): MockBadge[] {
  const b = (
    id: string,
    name: string,
    description: string,
    icon: MockBadge["icon"],
    tone: MockBadge["tone"],
    mode: MockBadge["mode"],
    conditions: MockBadge["conditions"],
    days: number,
    extra: Partial<MockBadge> = {},
  ): MockBadge => ({
    id,
    name,
    description,
    icon_url: null,
    icon,
    tone,
    mode,
    conditions,
    award_existing: mode === "auto",
    default_note: null,
    public: true,
    notify: true,
    hidden: false,
    created_at: ago(days * 24),
    updated_at: ago(days * 24),
    ...extra,
  });
  return [
    b("b-builder", "Builder đầu tiên", "Hoàn thành khoá Solana cơ bản", "award", "blue", "auto", [{ type: "course_completed", course: "solana-tu-con-so-0" }], 90),
    b("b-anchor", "Anchor Rookie", "Đạt bài test cuối khoá Rust & Anchor cho người mới.", "code", "purple", "auto", [
      { type: "course_completed", course: "rust-anchor-co-ban" },
      { type: "final_test_score", course: "rust-anchor-co-ban", min_percent: 80 },
    ], 60),
    b("b-finalist", "Hackathon Finalist", "Vào chung kết một hackathon", "sparkle", "gold", "manual", [], 80, { default_note: "Vào chung kết hackathon" }),
    b("b-mentor", "Mentor tích cực", "Hỗ trợ ≥ 10 học viên trong kỳ", "users", "teal", "manual", [], 70),
    b("b-first-day", "Ngày đầu tham gia", "Đăng nhập lần đầu", "star", "graphite", "auto", [{ type: "member_days", days: 1 }], 120),
    b("b-speaker", "Speaker", "Trình bày tại sự kiện DSUC", "sparkle", "gold", "manual", [], 20, { default_note: "Trình bày tại sự kiện" }),
  ];
}

function seedAwards(): MockBadgeAward[] {
  const a = (badge_id: string, user_id: string, hours: number, by: AdminPerson | null = null, note: string | null = null): MockBadgeAward => ({
    id: `aw-${badge_id}-${user_id}`,
    badge_id,
    user_id,
    awarded_at: ago(hours),
    by,
    note,
    revoked: null,
  });
  return [
    a("b-first-day", SELF_ID, 24 * 30),
    a("b-builder", SELF_ID, 24 * 12),
    a("b-finalist", SELF_ID, 24 * 5, KHOA, "Chung kết Road to Colosseum"),
    a("b-first-day", "u-khoa", 24 * 400),
    a("b-first-day", "u-ha", 24 * 380),
    a("b-first-day", "u-duong", 24 * 300),
    a("b-first-day", "u-linh", 24 * 120),
    a("b-builder", "u-khoa", 24 * 200),
    a("b-builder", "u-duong", 24 * 150),
    a("b-builder", "u-linh", 24 * 40),
    a("b-anchor", "u-duong", 2),
    a("b-anchor", "u-linh", 24 * 3),
    a("b-finalist", "u-duong", 24 * 60, KHOA, "Chung kết Road to Colosseum"),
    a("b-mentor", "u-son", 24 * 10, KHOA, "Hỗ trợ 12 học viên kỳ 1"),
  ];
}

function read<T>(key: string, seed: () => T[]): T[] {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (raw == null) return seed();
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : seed();
  } catch {
    return seed();
  }
}

function write(key: string, rows: unknown[]): void {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(rows));
  } catch {
    // Storage full or blocked: the change lasts until the next read only.
  }
}

export const readMockBadges = () => read<MockBadge>(MOCK_ADMIN_BADGES_STORAGE_KEY, seedBadges);
export const writeMockBadges = (rows: MockBadge[]) => write(MOCK_ADMIN_BADGES_STORAGE_KEY, rows);
export const readMockAwards = () => read<MockBadgeAward>(MOCK_BADGE_AWARDS_STORAGE_KEY, seedAwards);
export const writeMockAwards = (rows: MockBadgeAward[]) => write(MOCK_BADGE_AWARDS_STORAGE_KEY, rows);

const active = (awards: MockBadgeAward[]) => awards.filter((w) => !w.revoked);

export function serializeBadge(b: MockBadge, awards: MockBadgeAward[] = readMockAwards()): AdminBadge {
  const held = active(awards).filter((w) => w.badge_id === b.id);
  const last = held.reduce<string | null>((max, w) => (max === null || w.awarded_at > max ? w.awarded_at : max), null);
  return {
    ...b,
    holders_count: held.length,
    last_awarded_at: last,
    // Mock estimate: the people holding it are the ones who met the conditions.
    eligible_count: b.mode === "auto" ? held.length : null,
  };
}

// ---- Profile reads ------------------------------------------------------------------------

/** GET /me/badges: every badge people can still earn, plus hidden ones the user holds. */
export function mockMyBadges(userId: string = SELF_ID): unknown[] {
  const mine = new Map(active(readMockAwards()).filter((w) => w.user_id === userId).map((w) => [w.badge_id, w]));
  return readMockBadges()
    .filter((b) => !b.hidden || mine.has(b.id))
    .map((b) => {
      const award = mine.get(b.id);
      return {
        id: b.id,
        name: b.name,
        description: award?.note ?? b.description,
        icon: b.icon,
        icon_url: b.icon_url,
        tone: b.tone,
        earned_at: award?.awarded_at ?? null,
      };
    });
}

/**
 * Earned public badges of a member page, by handle: `undefined` when no admin user (or the
 * signed-in user) has that handle, so the directory keeps its own sample badges.
 */
export function mockMemberBadges(handle: string, me: Me | null): unknown[] | undefined {
  const user = me?.handle === handle ? { id: me.id } : readMockAdminUsers().find((u) => u.handle === handle);
  if (!user) return undefined;
  const badges = new Map(readMockBadges().map((b) => [b.id, b]));
  return active(readMockAwards())
    .filter((w) => w.user_id === user.id)
    .flatMap((w) => {
      const b = badges.get(w.badge_id);
      return b && b.public ? [{ id: b.id, name: b.name, description: b.description, icon: b.icon, icon_url: b.icon_url, tone: b.tone, earned_at: w.awarded_at }] : [];
    });
}

// ---- Admin --------------------------------------------------------------------------------

function body(init: RequestInit | undefined): Record<string, unknown> {
  try {
    const parsed: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : {};
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch {
    // fall through
  }
  throw new ApiError(400, "bad_request", "Body không hợp lệ (mock).");
}

function mockId(prefix: string): string {
  return `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`}`;
}

const EDITABLE = ["name", "description", "icon_url", "icon", "tone", "mode", "conditions", "award_existing", "default_note", "public", "notify", "hidden"] as const satisfies readonly (keyof BadgeInput)[];

/** Applies `input` over `base` and checks the result the way the server would. */
function applyInput(base: MockBadge, input: Record<string, unknown>): MockBadge {
  const merged: Record<string, unknown> = { ...base };
  for (const key of EDITABLE) if (key in input) merged[key] = input[key];
  const parsed = parseAdminBadge({ ...merged, holders_count: 0 });
  if (!parsed) throw new ApiError(400, "invalid_badge", "Tên huy hiệu không được trống.");
  if ([...parsed.name].length > 40) throw new ApiError(400, "invalid_badge", "Tên tối đa 40 ký tự.");
  if (parsed.description && [...parsed.description].length > 160) throw new ApiError(400, "invalid_badge", "Mô tả tối đa 160 ký tự.");
  if (parsed.mode === "auto") {
    const raw = Array.isArray(merged.conditions) ? merged.conditions : [];
    if (raw.length === 0 || raw.length > 5 || raw.some((c) => parseCondition(c) === null)) {
      throw new ApiError(400, "invalid_conditions", "Điều kiện không hợp lệ.");
    }
  }
  const { id, name, description, icon_url, icon, tone, mode, conditions, award_existing, default_note } = parsed;
  return {
    id, name, description, icon_url, icon, tone, mode, conditions, award_existing, default_note,
    public: parsed.public, notify: parsed.notify, hidden: parsed.hidden,
    created_at: base.created_at, updated_at: new Date().toISOString(),
  };
}

const yesNo = (v: boolean) => (v ? "Bật" : "Tắt");
const modeText = (m: MockBadge["mode"]) => (m === "auto" ? "Tự động" : "Thủ công");
const conditionsText = (b: MockBadge) => (b.mode === "auto" ? b.conditions.map((c) => describeCondition(c)).join(" và ") || null : null);

export function badgeChanges(before: MockBadge, after: MockBadge): AuditChange[] {
  const fields: [string, (b: MockBadge) => string | null][] = [
    ["Tên", (b) => b.name],
    ["Mô tả", (b) => b.description],
    ["Icon", (b) => b.icon_url ?? `${b.icon} · ${b.tone}`],
    ["Cách nhận", (b) => modeText(b.mode)],
    ["Điều kiện", conditionsText],
    ["Trao cho người đủ điều kiện trước đây", (b) => (b.mode === "auto" ? yesNo(b.award_existing) : null)],
    ["Ghi chú mặc định", (b) => b.default_note],
    ["Hiện trên trang công khai", (b) => yesNo(b.public)],
    ["Thông báo khi được trao", (b) => yesNo(b.notify)],
    ["Ẩn", (b) => yesNo(b.hidden)],
  ];
  return fields.map(([field, get]) => ({ field, before: get(before), after: get(after) })).filter((c) => c.before !== c.after);
}

/** /admin/badges…; `undefined` when the path is not one of these. The caller checked admin. */
export function mockBadgesAdminFetch(method: string, pathname: string, init: RequestInit | undefined, me: Me): unknown {
  if (pathname !== "/admin/badges" && !pathname.startsWith("/admin/badges/")) return undefined;
  const badges = readMockBadges();
  const awards = readMockAwards();
  const actor = actorOf(me);

  if (pathname === "/admin/badges") {
    if (method === "GET") {
      return { items: [...badges].sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? "")).map((b) => serializeBadge(b, awards)) };
    }
    if (method === "POST") {
      const now = new Date().toISOString();
      const blank: MockBadge = {
        id: mockId("b"), name: "", description: null, icon_url: null, icon: "award", tone: "blue", mode: "manual", conditions: [],
        award_existing: false, default_note: null, public: true, notify: true, hidden: false, created_at: now, updated_at: now,
      };
      const created = { ...applyInput(blank, body(init)), created_at: now };
      writeMockBadges([created, ...badges]);
      writeAudit({
        actor,
        action: "badge.create",
        target: { type: "badge", id: created.id, label: created.name },
        note: null,
        changes: [
          { field: "Cách nhận", before: null, after: modeText(created.mode) },
          ...(created.mode === "auto" ? [{ field: "Điều kiện", before: null, after: conditionsText(created) }] : []),
        ],
      });
      return serializeBadge(created, awards);
    }
  }

  const match = /^\/admin\/badges\/([^/]+)$/.exec(pathname);
  if (!match) return undefined;
  const index = badges.findIndex((b) => b.id === decodeURIComponent(match[1]));
  if (index === -1) throw new ApiError(404, "not_found", "Không tìm thấy huy hiệu.");
  const badge = badges[index];
  const target = { type: "badge", id: badge.id, label: badge.name };

  if (method === "GET") return serializeBadge(badge, awards);
  if (method === "PATCH") {
    const next = applyInput(badge, body(init));
    const changes = badgeChanges(badge, next);
    writeMockBadges(badges.map((b, i) => (i === index ? next : b)));
    if (changes.length > 0) writeAudit({ actor, action: "badge.update", target: { ...target, label: next.name }, note: null, changes });
    return serializeBadge(next, awards);
  }
  if (method === "DELETE") {
    if (active(awards).some((w) => w.badge_id === badge.id)) {
      throw new ApiError(409, "badge_has_holders", "Huy hiệu đã có người nhận: chỉ ẩn được, không xoá được.");
    }
    writeMockBadges(badges.filter((_, i) => i !== index));
    writeAudit({ actor, action: "badge.delete", target, note: null, changes: [] });
    return undefined;
  }
  throw new ApiError(405, "method_not_allowed", `Mock không hỗ trợ ${method} ở đây.`);
}
