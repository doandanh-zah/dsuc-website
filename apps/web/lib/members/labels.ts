import type { Role } from "@/lib/api/types";
import { isAdmin } from "@/lib/auth/roles";
import type { Locale } from "@/lib/i18n/types";

export const ROLE_LABELS: Record<Role, string> = {
  community: "Community",
  member: "Member",
  mentor: "Mentor",
};

/** Badge text (English, as in Figma) and the localized title shown under a lead's name. */
export const POSITION_LABELS: Record<string, { badge: string; title: string; titleEn?: string }> = {
  president: { badge: "President", title: "Chủ nhiệm", titleEn: "President" },
  vice_president: { badge: "Vice president", title: "Phó chủ nhiệm", titleEn: "Vice President" },
  corelead: { badge: "Core lead", title: "Core lead", titleEn: "Core Lead" },
  media_lead: { badge: "Media lead", title: "Trưởng ban Media", titleEn: "Media Lead" },
};

export function positionLabel(position: string | null | undefined, locale: Locale = "vi"): { badge: string; title: string } | null {
  if (!position) return null;
  const entry = POSITION_LABELS[position];
  if (entry) return { badge: entry.badge, title: locale === "en" ? (entry.titleEn ?? entry.badge) : entry.title };
  const fallback = position.replace(/_/g, " ");
  return { badge: fallback, title: fallback };
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "Technical" → "Ban Technical" (VI) / "Technical Team" (EN). Resolves opaque keys via `departmentNames` and hides raw UUIDs. */
export function departmentLabel(
  department: string | null | undefined,
  locale: Locale = "vi",
  departmentNames?: Readonly<Record<string, string>>,
): string | null {
  const raw = department?.trim();
  if (!raw) return null;
  const mapped = (department != null ? departmentNames?.[department] : undefined) ?? departmentNames?.[raw];
  const resolved = (mapped ?? raw).trim();
  if (!resolved || UUID_PATTERN.test(resolved)) return null;
  if (locale === "en") {
    const clean = resolved.replace(/^ban\s+/i, "");
    return /team$/i.test(clean) ? clean : `${clean} Team`;
  }
  return /^ban\s/i.test(resolved) ? resolved : `Ban ${resolved}`;
}

/** Card colour (Figma MemberCard "Kind"): lead = member holding an admin position. */
export type MemberKind = "lead" | "member" | "mentor" | "community";

export function memberKind(person: { role: Role; position?: string | null }): MemberKind {
  if (isAdmin(person)) return "lead";
  return person.role;
}

/** Removes Vietnamese diacritics: "Ánh Đức" → "Anh Duc". */
function plain(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D");
}

/** Up to two plain initials from the last two words: "Nguyễn Ánh Dương" → "AD", "anhduong" → "AN". */
export function initials(name: string | null | undefined): string {
  const words = plain(name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  const [a, b] = words.slice(-2);
  return (a[0] + b[0]).toUpperCase();
}

/** Name to greet or show: display name, then handle, then `fallback`. */
export function displayName(
  person: { display_name?: string | null; handle?: string | null } | null | undefined,
  fallback: string,
): string {
  return person?.display_name?.trim() || person?.handle?.trim() || fallback;
}

/** Short given name for the home hero greeting: last word of display name, then handle, then `fallback`. */
export function shortGreetingName(
  person: { display_name?: string | null; handle?: string | null } | null | undefined,
  fallback: string,
): string {
  const full = person?.display_name?.trim();
  if (full) {
    const words = full.split(/\s+/);
    return words[words.length - 1] ?? full;
  }
  return person?.handle?.trim() || fallback;
}
