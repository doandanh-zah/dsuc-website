import type { Me } from "@/lib/api/types";

/**
 * Positions allowed to approve Social plans/posts, reschedule scheduled posts,
 * edit Agent configuration / emergency pause, and connect/disconnect channels.
 * Matches Figma 98:2254 ("Social · Ghi chú phân quyền") and DECISIONS.md.
 * UX only: Backend enforces these rules on every /social/* endpoint.
 */
export const SOCIAL_APPROVER_POSITIONS = ["president", "vice_president", "media_lead"] as const;

export type SocialApproverPosition = (typeof SOCIAL_APPROVER_POSITIONS)[number];

export type SocialRoleInfo = {
  role: Me["role"];
  position?: Me["position"];
  department?: Me["department"];
} | null | undefined;

export function isSocialApprover(me: SocialRoleInfo): boolean {
  if (!me || me.role !== "member" || !me.position) return false;
  return (SOCIAL_APPROVER_POSITIONS as readonly string[]).includes(me.position);
}

export function isMediaDepartment(department: string | null | undefined): boolean {
  return typeof department === "string" && department.trim().toLowerCase() === "media";
}

export function canAccessSocial(me: SocialRoleInfo): boolean {
  if (!me || me.role !== "member") return false;
  if (isSocialApprover(me)) return true;
  if (me.position === "corelead") return true;
  return isMediaDepartment(me.department);
}

export type SocialAccessLevel = "approver" | "contributor" | "none";

export function socialAccessLevel(me: SocialRoleInfo): SocialAccessLevel {
  if (isSocialApprover(me)) return "approver";
  if (canAccessSocial(me)) return "contributor";
  return "none";
}

export const SOCIAL_ROLE_SUMMARY: Record<string, string> = {
  president: "Chủ nhiệm · Quyền duyệt",
  vice_president: "Phó chủ nhiệm · Quyền duyệt",
  media_lead: "Trưởng ban Media · Quyền duyệt",
  corelead: "Core lead · Xem & nộp nội dung",
};

export function socialRoleBadgeText(me: SocialRoleInfo): string {
  if (!me) return "Khách";
  if (me.role === "member" && me.position && SOCIAL_ROLE_SUMMARY[me.position]) {
    return SOCIAL_ROLE_SUMMARY[me.position];
  }
  if (me.role === "member" && isMediaDepartment(me.department)) {
    return "Thành viên ban Media";
  }
  if (me.role === "mentor") return "Mentor";
  if (me.role === "member") return "Member";
  return "Community";
}
