import type { Role } from "@/lib/api/types";
import { isAdmin } from "@/lib/auth/roles";

export const ROLE_LABELS: Record<Role, string> = {
  community: "Community",
  member: "Member",
  mentor: "Mentor",
};

/** Badge text (English, as in Figma) and the Vietnamese title shown under a lead's name. */
export const POSITION_LABELS: Record<string, { badge: string; title: string }> = {
  president: { badge: "President", title: "Chủ nhiệm" },
  vice_president: { badge: "Vice president", title: "Phó chủ nhiệm" },
  corelead: { badge: "Core lead", title: "Core lead" },
  media_lead: { badge: "Media lead", title: "Trưởng ban Media" },
};

export function positionLabel(position: string | null | undefined): { badge: string; title: string } | null {
  if (!position) return null;
  return POSITION_LABELS[position] ?? { badge: position.replace(/_/g, " "), title: position.replace(/_/g, " ") };
}

/** "Technical" → "Ban Technical"; a value that already says "Ban …" is kept. */
export function departmentLabel(department: string | null | undefined): string | null {
  const d = department?.trim();
  if (!d) return null;
  return /^ban\s/i.test(d) ? d : `Ban ${d}`;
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
