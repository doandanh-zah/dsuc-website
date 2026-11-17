export type AdminNavItem = {
  href: string;
  label: string;
  icon: "shield" | "users" | "file" | "book" | "sparkle";
  /** False while the screen is only a "Sắp có" placeholder. */
  ready: boolean;
};

export const ADMIN_NAV: AdminNavItem[] = [
  { href: "/admin/roles", label: "Duyệt role", icon: "shield", ready: false },
  { href: "/admin/users", label: "Người dùng & ban", icon: "users", ready: false },
  { href: "/admin/data", label: "Dữ liệu (CRUD)", icon: "file", ready: false },
  { href: "/admin/courses", label: "Khoá học", icon: "book", ready: false },
  { href: "/admin/content", label: "Nội dung trang chủ", icon: "sparkle", ready: true },
  { href: "/admin/audit", label: "Audit log", icon: "file", ready: false },
];

export const POSITION_LABELS: Record<string, string> = {
  president: "Chủ nhiệm",
  vice_president: "Phó chủ nhiệm",
  corelead: "Core lead",
};

/** Two initials for the avatar: first letters of the last and first word ("Trần Minh Khoa" -> "KT"). */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = [...words[0]][0] ?? "";
  if (words.length === 1) return first.toUpperCase();
  const last = [...words[words.length - 1]][0] ?? "";
  return (last + first).toUpperCase();
}
