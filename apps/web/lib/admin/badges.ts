// Admin · "Huy hiệu": TENTATIVE contract (Backend has not published one yet; docs/DECISIONS.md,
// 2026-11-18). Paths, types, runtime checks and the form rules live here, so adopting the real
// contract is a one-file change.
//
//   GET    /admin/badges            -> { items: AdminBadge[] }   every badge, hidden ones included
//   GET    /admin/badges/:id        -> AdminBadge                 404 when missing
//   POST   /admin/badges            body: BadgeInput              -> AdminBadge (201)
//   PATCH  /admin/badges/:id        body: Partial<BadgeInput>     -> AdminBadge
//   DELETE /admin/badges/:id        -> 204; 409 `badge_has_holders` when someone holds it (hide it instead)
//
// Server rules (the frontend only mirrors them as UX):
// - every /admin/* endpoint: 401 when signed out, 403 unless role = member AND position is
//   president / vice_president / corelead;
// - the server evaluates the conditions of an automatic badge (all of them, AND) and awards it
//   when they hold; with `award_existing` it also awards everyone who already met them;
// - a hidden badge is not awarded any more (automatically or by hand); holders keep it;
// - `notify` is stored only: sending the notification is the backend's job;
// - `public` = false keeps the badge off the member's public profile (still on their own Profile);
// - every write adds an audit row (`badge.create`, `badge.update`, `badge.delete`).

import type { ApiFetch } from "@/lib/api/client";
import type { Role } from "@/lib/api/types";
import type { BadgeIcon } from "@/lib/profile/badges";
import { id, isRecord, parseList, role, text, timestamp } from "./parse";

export const BADGE_PATHS = {
  list: "/admin/badges",
  one: (badgeId: string) => `/admin/badges/${encodeURIComponent(badgeId)}`,
} as const;

/** Colour of the round icon (Figma swatches: blue, purple, gold, teal, graphite). */
export const BADGE_TONES = ["blue", "purple", "gold", "teal", "graphite"] as const;
export type BadgeTone = (typeof BADGE_TONES)[number];

export const BADGE_TONE_LABELS: Record<BadgeTone, string> = {
  blue: "Xanh dương",
  purple: "Tím",
  gold: "Vàng",
  teal: "Xanh ngọc",
  graphite: "Xám",
};

export const BADGE_ICONS: readonly BadgeIcon[] = ["award", "sparkle", "users", "code", "star"];

export type BadgeMode = "auto" | "manual";

export const CONDITION_TYPES = ["course_completed", "final_test_score", "lessons_completed", "member_days", "has_role"] as const;
export type ConditionType = (typeof CONDITION_TYPES)[number];

export const CONDITION_LABELS: Record<ConditionType, string> = {
  course_completed: "hoàn thành khoá học",
  final_test_score: "đạt bài test cuối khoá ≥",
  lessons_completed: "hoàn thành số bài",
  member_days: "tham gia được số ngày",
  has_role: "có role",
};

/** One condition of an automatic badge. Every condition must hold (AND). */
export type BadgeCondition =
  | { type: "course_completed"; course: string }
  | { type: "final_test_score"; course: string; min_percent: number }
  | { type: "lessons_completed"; count: number }
  | { type: "member_days"; days: number }
  | { type: "has_role"; role: Exclude<Role, "community"> };

export type AdminBadge = {
  id: string;
  name: string;
  /** Shown under the name on the profile. */
  description: string | null;
  /** Uploaded image (PNG/JPG/WebP via /api/upload); null = built-in `icon` on the `tone` colour. */
  icon_url: string | null;
  icon: BadgeIcon;
  tone: BadgeTone;
  mode: BadgeMode;
  /** Automatic badges only; empty for manual ones. */
  conditions: BadgeCondition[];
  /** Automatic: also award everyone who already met the conditions. */
  award_existing: boolean;
  /** Manual: note pre-filled in the award drawer. */
  default_note: string | null;
  /** Shown on the member's public profile. */
  public: boolean;
  /** Notify the user when awarded (stored only; the backend sends it). */
  notify: boolean;
  /** Not awarded any more; holders keep it. */
  hidden: boolean;
  holders_count: number;
  last_awarded_at: string | null;
  /** Automatic + award_existing: how many people meet the conditions today (server estimate). */
  eligible_count: number | null;
  created_at: string | null;
  updated_at: string | null;
};

export type BadgeInput = {
  name: string;
  description: string | null;
  icon_url: string | null;
  icon: BadgeIcon;
  tone: BadgeTone;
  mode: BadgeMode;
  conditions: BadgeCondition[];
  award_existing: boolean;
  default_note: string | null;
  public: boolean;
  notify: boolean;
  hidden: boolean;
};

export const BADGE_LIMITS = { name: 40, description: 160, note: 160, conditions: 5, count: 10_000, days: 3_650 } as const;

const isTone = (v: unknown): v is BadgeTone => BADGE_TONES.includes(v as BadgeTone);
const isIcon = (v: unknown): v is BadgeIcon => BADGE_ICONS.includes(v as BadgeIcon);
const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);

function int(v: unknown, min: number, max: number): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

/** Only http(s) image URLs are kept (an uploaded icon is always https). */
function imageUrl(v: unknown): string | null {
  const s = text(v);
  if (!s) return null;
  try {
    const u = new URL(s);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

export function parseCondition(v: unknown): BadgeCondition | null {
  if (!isRecord(v)) return null;
  switch (v.type) {
    case "course_completed": {
      const course = text(v.course);
      return course ? { type: v.type, course } : null;
    }
    case "final_test_score": {
      const course = text(v.course);
      const min = int(v.min_percent, 1, 100);
      return course && min !== null ? { type: v.type, course, min_percent: min } : null;
    }
    case "lessons_completed": {
      const count = int(v.count, 1, BADGE_LIMITS.count);
      return count !== null ? { type: v.type, count } : null;
    }
    case "member_days": {
      const days = int(v.days, 1, BADGE_LIMITS.days);
      return days !== null ? { type: v.type, days } : null;
    }
    case "has_role": {
      const r = role(v.role);
      return r && r !== "community" ? { type: v.type, role: r } : null;
    }
    default:
      return null;
  }
}

export function parseAdminBadge(v: unknown): AdminBadge | null {
  if (!isRecord(v)) return null;
  const bid = id(v.id);
  const name = text(v.name);
  if (!bid || !name) return null;
  const mode: BadgeMode = v.mode === "auto" ? "auto" : "manual";
  const holders = int(v.holders_count, 0, Number.MAX_SAFE_INTEGER) ?? 0;
  return {
    id: bid,
    name,
    description: text(v.description),
    icon_url: imageUrl(v.icon_url),
    icon: isIcon(v.icon) ? v.icon : "award",
    tone: isTone(v.tone) ? v.tone : "blue",
    mode,
    conditions: mode === "auto" ? parseList(v.conditions, parseCondition) : [],
    award_existing: bool(v.award_existing, false),
    default_note: text(v.default_note),
    public: bool(v.public, true),
    notify: bool(v.notify, true),
    hidden: bool(v.hidden, false),
    holders_count: holders,
    last_awarded_at: timestamp(v.last_awarded_at),
    eligible_count: v.eligible_count == null ? null : int(v.eligible_count, 0, Number.MAX_SAFE_INTEGER),
    created_at: timestamp(v.created_at),
    updated_at: timestamp(v.updated_at),
  };
}

export function parseBadgeList(v: unknown): AdminBadge[] {
  return parseList(isRecord(v) ? v.items : v, parseAdminBadge);
}

// ---- List filters -------------------------------------------------------------------------

export const BADGE_FILTERS = ["all", "auto", "manual", "hidden"] as const;
export type BadgeFilter = (typeof BADGE_FILTERS)[number];

export const BADGE_FILTER_LABELS: Record<BadgeFilter, string> = {
  all: "Tất cả",
  auto: "Tự động",
  manual: "Thủ công",
  hidden: "Đang ẩn",
};

/** Lower-cased, accents removed ("Huy hiệu" -> "huy hieu"), for the search box. */
export function foldText(s: string): string {
  return s.normalize("NFD").replace(/\p{Diacritic}/gu, "").replace(/đ/g, "d").replace(/Đ/g, "d").toLowerCase();
}

/** "Tất cả" and the two modes count visible badges only; hidden ones sit under "Đang ẩn". */
export function matchesFilter(b: AdminBadge, filter: BadgeFilter): boolean {
  if (filter === "hidden") return b.hidden;
  if (b.hidden) return false;
  return filter === "all" || b.mode === filter;
}

export function filterBadges(badges: AdminBadge[], filter: BadgeFilter, q: string): AdminBadge[] {
  const needle = foldText(q.trim());
  return badges.filter(
    (b) => matchesFilter(b, filter) && (!needle || foldText(`${b.name} ${b.description ?? ""}`).includes(needle)),
  );
}

export function badgeCounts(badges: AdminBadge[]): Record<BadgeFilter, number> {
  return Object.fromEntries(BADGE_FILTERS.map((f) => [f, badges.filter((b) => matchesFilter(b, f)).length])) as Record<BadgeFilter, number>;
}

// ---- Form ---------------------------------------------------------------------------------

/** What the form edits: numbers stay strings until saved, so a half-typed value is not lost. */
export type ConditionDraft = { type: ConditionType; course: string; value: string; role: "member" | "mentor" };

export type BadgeDraft = {
  name: string;
  description: string;
  icon_url: string | null;
  icon: BadgeIcon;
  tone: BadgeTone;
  mode: BadgeMode;
  conditions: ConditionDraft[];
  award_existing: boolean;
  default_note: string;
  public: boolean;
  notify: boolean;
  hidden: boolean;
};

export function emptyCondition(type: ConditionType = "course_completed", course = ""): ConditionDraft {
  const value = type === "final_test_score" ? "80" : type === "lessons_completed" ? "10" : type === "member_days" ? "30" : "";
  return { type, course, value, role: "member" };
}

export function emptyDraft(mode: BadgeMode): BadgeDraft {
  return {
    name: "",
    description: "",
    icon_url: null,
    icon: mode === "auto" ? "award" : "sparkle",
    tone: mode === "auto" ? "blue" : "gold",
    mode,
    conditions: mode === "auto" ? [emptyCondition()] : [],
    award_existing: true,
    default_note: "",
    public: true,
    notify: true,
    hidden: false,
  };
}

export function draftFromBadge(b: AdminBadge): BadgeDraft {
  return {
    name: b.name,
    description: b.description ?? "",
    icon_url: b.icon_url,
    icon: b.icon,
    tone: b.tone,
    mode: b.mode,
    conditions: b.conditions.map((c) => {
      const d = emptyCondition(c.type);
      if (c.type === "course_completed") return { ...d, course: c.course };
      if (c.type === "final_test_score") return { ...d, course: c.course, value: String(c.min_percent) };
      if (c.type === "lessons_completed") return { ...d, value: String(c.count) };
      if (c.type === "member_days") return { ...d, value: String(c.days) };
      return { ...d, role: c.role };
    }),
    award_existing: b.award_existing,
    default_note: b.default_note ?? "",
    public: b.public,
    notify: b.notify,
    hidden: b.hidden,
  };
}

export type BadgeErrors = {
  name?: string;
  description?: string;
  default_note?: string;
  conditions?: string;
  /** Per-condition message, same index as the draft. */
  condition?: (string | undefined)[];
};

function conditionError(c: ConditionDraft): string | undefined {
  const n = c.value.trim() === "" ? NaN : Number(c.value);
  switch (c.type) {
    case "course_completed":
      return c.course ? undefined : "Chọn khoá học.";
    case "final_test_score":
      if (!c.course) return "Chọn khoá học.";
      return Number.isInteger(n) && n >= 1 && n <= 100 ? undefined : "Điểm từ 1 đến 100%.";
    case "lessons_completed":
      return Number.isInteger(n) && n >= 1 && n <= BADGE_LIMITS.count ? undefined : `Số bài từ 1 đến ${BADGE_LIMITS.count}.`;
    case "member_days":
      return Number.isInteger(n) && n >= 1 && n <= BADGE_LIMITS.days ? undefined : `Số ngày từ 1 đến ${BADGE_LIMITS.days}.`;
    case "has_role":
      return undefined;
  }
}

const conditionKey = (c: ConditionDraft) =>
  c.type === "course_completed" || c.type === "final_test_score" ? `${c.type}:${c.course}` : c.type === "has_role" ? `${c.type}:${c.role}` : c.type;

export function validateBadge(d: BadgeDraft): BadgeErrors {
  const errors: BadgeErrors = {};
  const name = d.name.trim();
  if (!name) errors.name = "Nhập tên huy hiệu.";
  else if ([...name].length > BADGE_LIMITS.name) errors.name = `Tên tối đa ${BADGE_LIMITS.name} ký tự.`;
  if ([...d.description.trim()].length > BADGE_LIMITS.description) errors.description = `Mô tả tối đa ${BADGE_LIMITS.description} ký tự.`;
  if (d.mode === "manual" && [...d.default_note.trim()].length > BADGE_LIMITS.note) {
    errors.default_note = `Ghi chú tối đa ${BADGE_LIMITS.note} ký tự.`;
  }
  if (d.mode === "auto") {
    if (d.conditions.length === 0) errors.conditions = "Huy hiệu tự động cần ít nhất một điều kiện.";
    else if (d.conditions.length > BADGE_LIMITS.conditions) errors.conditions = `Tối đa ${BADGE_LIMITS.conditions} điều kiện.`;
    const per = d.conditions.map(conditionError);
    if (per.some(Boolean)) errors.condition = per;
    const keys = d.conditions.map(conditionKey);
    if (!errors.conditions && new Set(keys).size !== keys.length) errors.conditions = "Có hai điều kiện trùng nhau.";
  }
  return errors;
}

export const hasErrors = (e: BadgeErrors) => Boolean(e.name || e.description || e.default_note || e.conditions || e.condition);

export function toCondition(c: ConditionDraft): BadgeCondition {
  switch (c.type) {
    case "course_completed":
      return { type: c.type, course: c.course };
    case "final_test_score":
      return { type: c.type, course: c.course, min_percent: Number(c.value) };
    case "lessons_completed":
      return { type: c.type, count: Number(c.value) };
    case "member_days":
      return { type: c.type, days: Number(c.value) };
    case "has_role":
      return { type: c.type, role: c.role };
  }
}

/** The request body for a valid draft. */
export function toBadgeInput(d: BadgeDraft): BadgeInput {
  const auto = d.mode === "auto";
  return {
    name: d.name.trim(),
    description: d.description.trim() || null,
    icon_url: d.icon_url,
    icon: d.icon,
    tone: d.tone,
    mode: d.mode,
    conditions: auto ? d.conditions.map(toCondition) : [],
    award_existing: auto && d.award_existing,
    default_note: auto ? null : d.default_note.trim() || null,
    public: d.public,
    notify: d.notify,
    hidden: d.hidden,
  };
}

/** One condition in words, for the list card and the audit log. `courseTitle` maps a slug to a title. */
export function describeCondition(c: BadgeCondition, courseTitle: (slug: string) => string = (s) => s): string {
  switch (c.type) {
    case "course_completed":
      return `Hoàn thành khoá ${courseTitle(c.course)}`;
    case "final_test_score":
      return `Đạt test cuối khoá ${courseTitle(c.course)} ≥ ${c.min_percent}%`;
    case "lessons_completed":
      return `Hoàn thành ${c.count} bài`;
    case "member_days":
      return `Tham gia được ${c.days} ngày`;
    case "has_role":
      return `Có role ${c.role === "member" ? "Member" : "Mentor"}`;
  }
}

// ---- API ----------------------------------------------------------------------------------

export function badgesApi(fetcher: ApiFetch) {
  return {
    list: async () => parseBadgeList(await fetcher<unknown>(BADGE_PATHS.list)),
    get: async (badgeId: string) => {
      const b = parseAdminBadge(await fetcher<unknown>(BADGE_PATHS.one(badgeId)));
      if (!b) throw new Error("Phản hồi không hợp lệ.");
      return b;
    },
    create: async (input: BadgeInput) => {
      const b = parseAdminBadge(await fetcher<unknown>(BADGE_PATHS.list, { method: "POST", body: JSON.stringify(input) }));
      if (!b) throw new Error("Phản hồi không hợp lệ.");
      return b;
    },
    update: async (badgeId: string, input: Partial<BadgeInput>) => {
      const b = parseAdminBadge(await fetcher<unknown>(BADGE_PATHS.one(badgeId), { method: "PATCH", body: JSON.stringify(input) }));
      if (!b) throw new Error("Phản hồi không hợp lệ.");
      return b;
    },
    remove: (badgeId: string) => fetcher<void>(BADGE_PATHS.one(badgeId), { method: "DELETE" }),
  };
}

/** Icon rule checked in the browser before upload: square (±2 px) and at least 256 px. */
export const ICON_MIN_PX = 256;
export function iconSizeError(width: number, height: number): string | null {
  if (!width || !height) return "Không đọc được kích thước ảnh.";
  if (Math.abs(width - height) > 2) return "Icon cần là ảnh vuông.";
  if (width < ICON_MIN_PX) return `Icon cần tối thiểu ${ICON_MIN_PX}×${ICON_MIN_PX} px.`;
  return null;
}
