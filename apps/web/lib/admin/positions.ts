import { ADMIN_POSITIONS } from "@/lib/auth/roles";

/**
 * Positions an admin may give a member. Only the first three make someone an admin of the site
 * (lib/auth/roles.ts); `media_lead` approves posts on social.dsuc.website only (DECISIONS 2026-11-17).
 */
export const POSITIONS = [
  { value: "president", label: "President" },
  { value: "vice_president", label: "Vice president" },
  { value: "corelead", label: "Core lead" },
  { value: "media_lead", label: "Media lead" },
] as const;

export type Position = (typeof POSITIONS)[number]["value"];

/** Select options, "Không có" first (value ""). */
export const POSITION_OPTIONS = [{ value: "", label: "Không có" }, ...POSITIONS] as const;

export const POSITION_HELPER = `Chỉ ${ADMIN_POSITIONS.join(" / ")} có quyền admin.`;

export function isPosition(v: unknown): v is Position {
  return POSITIONS.some((p) => p.value === v);
}
