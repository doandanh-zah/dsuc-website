// TEMPORARY contract for GET /me/badges (docs/DECISIONS.md, 2026-11-17): every badge of the club,
// earned or not, so the profile can show "3 / 12". Malformed rows are dropped.

export type BadgeIcon = "award" | "sparkle" | "users" | "code" | "star";

export type Badge = {
  id: string;
  name: string;
  /** Short line under the name when earned (event, note). */
  description: string | null;
  icon_url: string | null;
  icon: BadgeIcon;
  earned_at: string | null;
};

const ICONS: readonly BadgeIcon[] = ["award", "sparkle", "users", "code", "star"];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

export function parseBadges(rows: unknown): Badge[] {
  if (!Array.isArray(rows)) return [];
  const badges: Badge[] = [];
  for (const v of rows) {
    if (!isRecord(v)) continue;
    const id = typeof v.id === "number" ? String(v.id) : text(v.id);
    const name = text(v.name);
    if (!id || !name) continue;
    const earned = text(v.earned_at);
    badges.push({
      id,
      name,
      description: text(v.description),
      icon_url: text(v.icon_url),
      icon: ICONS.find((i) => i === v.icon) ?? "award",
      earned_at: earned && !Number.isNaN(Date.parse(earned)) ? earned : null,
    });
  }
  // Earned first (newest first), then the rest in API order.
  const earned = badges.filter((b) => b.earned_at).sort((a, b) => (b.earned_at ?? "").localeCompare(a.earned_at ?? ""));
  return [...earned, ...badges.filter((b) => !b.earned_at)];
}

/** "2026-10-12T…" → "12.10.2026" (Vietnam time). */
export function formatBadgeDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Ho_Chi_Minh" })
    .format(d)
    .replace(/\//g, ".");
}
