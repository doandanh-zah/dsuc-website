import type { Account } from "../../accounts.ts";

export const SOCIAL_APPROVER_POSITIONS = new Set(["president", "vice_president", "media_lead"]);

export function isSocialApprover(account: Pick<Account, "role" | "position" | "status">): boolean {
  return account.status === "active"
    && account.role === "member"
    && SOCIAL_APPROVER_POSITIONS.has(account.position ?? "");
}

export function isMediaDepartment(department: string | null | undefined): boolean {
  return typeof department === "string" && department.trim().toLowerCase() === "media";
}

export function canAccessSocial(account: Pick<Account, "role" | "position" | "department" | "status">): boolean {
  if (account.status !== "active" || account.role !== "member") return false;
  if (isSocialApprover(account)) return true;
  if (account.position === "corelead") return true;
  return isMediaDepartment(account.department);
}

const ROLE_LABELS: Record<string, string> = {
  president: "Chủ nhiệm",
  vice_president: "Phó Chủ nhiệm",
  media_lead: "Trưởng ban Media",
  corelead: "Core lead",
};

export function socialRoleLabel(account: Pick<Account, "role" | "position" | "department">): string {
  const mapped = account.role === "member" && account.position ? ROLE_LABELS[account.position] : undefined;
  if (mapped) return mapped;
  if (account.role === "member" && isMediaDepartment(account.department)) {
    return "Member · Media";
  }
  if (account.role === "mentor") return "Mentor";
  if (account.role === "member") return "Member";
  return "Community";
}

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0];
  const last = parts[parts.length - 1];
  if (!first) return "DS";
  if (parts.length === 1) return first.slice(0, 2).toUpperCase();
  return `${first[0] ?? ""}${last?.[0] ?? ""}`.toUpperCase();
}

export interface SocialPersonRef {
  id: string;
  name: string;
  initials: string;
  role_label?: string;
}

export function toPersonRef(account: Pick<Account, "id" | "display_name" | "handle" | "email" | "role" | "position" | "department">): SocialPersonRef {
  const name = account.display_name?.trim()
    || account.handle?.trim()
    || account.email?.split("@")[0]?.trim()
    || "Thành viên DSUC";
  return {
    id: account.id,
    name,
    initials: initialsOf(name),
    role_label: socialRoleLabel(account),
  };
}

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const VN_WEEKDAYS = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];

function vnDateParts(date: Date) {
  const shifted = new Date(date.getTime() + VN_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    weekday: shifted.getUTCDay(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
}

export function formatShortStamp(input: Date | string): string {
  const date = input instanceof Date ? input : new Date(input);
  const p = vnDateParts(date);
  const dd = String(p.day).padStart(2, "0");
  const mm = String(p.month).padStart(2, "0");
  const hh = String(p.hour).padStart(2, "0");
  const mi = String(p.minute).padStart(2, "0");
  return `${dd}/${mm} · ${hh}:${mi}`;
}

export function formatDateOnly(input: Date | string): string {
  const date = input instanceof Date ? input : new Date(input);
  const p = vnDateParts(date);
  return `${String(p.day).padStart(2, "0")}/${String(p.month).padStart(2, "0")}/${p.year}`;
}

export function todayVnIso(now = new Date()): string {
  const p = vnDateParts(now);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

export function nowVnTime(now = new Date()): string {
  const p = vnDateParts(now);
  return `${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
}

export function todayVnLabel(now = new Date()): string {
  const p = vnDateParts(now);
  const dd = String(p.day).padStart(2, "0");
  const mm = String(p.month).padStart(2, "0");
  return `${VN_WEEKDAYS[p.weekday]}, ${dd}/${mm}/${p.year}`;
}

export function parseMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}
