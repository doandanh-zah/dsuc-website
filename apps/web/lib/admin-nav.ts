import { adminInternalPath } from "@/lib/admin-url";

export type AdminNavItem = {
  href: string;
  label: string;
  icon: "shield" | "users" | "file" | "book" | "code" | "video" | "award" | "sparkle" | "mail" | "zap";
  /** False while the screen is only a "Sắp có" placeholder. */
  ready: boolean;
};

export const ADMIN_NAV: AdminNavItem[] = [
  { href: "/admin/roles", label: "Duyệt role", icon: "shield", ready: true },
  { href: "/admin/users", label: "Người dùng & ban", icon: "users", ready: true },
  { href: "/admin/data", label: "Dữ liệu (CRUD)", icon: "file", ready: true },
  { href: "/admin/courses", label: "Khoá học", icon: "book", ready: true },
  { href: "/admin/exercise-approvals", label: "Duyệt bài code", icon: "code", ready: true },
  { href: "/admin/videos", label: "Video & Phụ đề", icon: "video", ready: true },
  { href: "/admin/badges", label: "Huy hiệu", icon: "award", ready: true },
  { href: "/admin/content", label: "Nội dung trang chủ", icon: "sparkle", ready: true },
  { href: "/admin/emails", label: "Gửi email", icon: "mail", ready: true },
  { href: "/admin/audit", label: "Audit log", icon: "file", ready: false },
  { href: "/admin/agents", label: "Kết nối agent", icon: "zap", ready: true },
];

/** Sidebar label of the agent screen, also named on the consent page ("Admin › Kết nối agent"). */
export const ADMIN_NAV_LABEL_AGENTS = "Kết nối agent";

export const POSITION_LABELS: Record<string, string> = {
  president: "Chủ nhiệm",
  vice_president: "Phó chủ nhiệm",
  corelead: "Core lead",
  media_lead: "Media lead",
};

/** The nav item for `pathname` (its own page or a page below it). */
export function currentAdminItem(pathname: string): AdminNavItem | undefined {
  const internal = adminInternalPath(pathname);
  return ADMIN_NAV.find((item) => internal === item.href || internal.startsWith(`${item.href}/`));
}

/** Two initials for the avatar: first letters of the last and first word ("Trần Minh Khoa" -> "KT"). */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = [...words[0]][0] ?? "";
  if (words.length === 1) return first.toUpperCase();
  const last = [...words[words.length - 1]][0] ?? "";
  return (last + first).toUpperCase();
}
