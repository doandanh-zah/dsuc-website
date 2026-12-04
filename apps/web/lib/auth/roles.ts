import type { Me } from "@/lib/api/types";

/** Positions that make a member an admin. UX only: the backend enforces this on every /admin/* call. */
export const ADMIN_POSITIONS = ["president", "vice_president", "corelead"] as const;

export type AdminPosition = (typeof ADMIN_POSITIONS)[number];

type RoleInfo = { role: Me["role"]; position?: Me["position"] } | null | undefined;

export function isAdmin(me: RoleInfo): boolean {
  if (!me || me.role !== "member" || !me.position) return false;
  return (ADMIN_POSITIONS as readonly string[]).includes(me.position);
}

export function isMemberOrMentor(me: RoleInfo): boolean {
  return me?.role === "member" || me?.role === "mentor";
}

export function canAccessMeet(
  me: { role: Me["role"]; status?: Me["status"] } | null | undefined,
): boolean {
  if (!me) return false;
  if (me.status && me.status !== "active") return false;
  return me.role === "member" || me.role === "mentor";
}
