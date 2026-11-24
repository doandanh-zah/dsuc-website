import { socialInternalPath } from "@/lib/social-url";
import type { SocialChannelKey, SocialStatusKey } from "./types";

export type SocialNavIcon = "eye" | "file" | "calendar" | "pencil" | "upload" | "check-circle" | "sparkle" | "globe";

export type SocialNavItem = {
  href: string;
  label: string;
  group: "work" | "ops";
  icon: SocialNavIcon;
  approverOnlyNav?: boolean;
};

export const SOCIAL_NAV: SocialNavItem[] = [
  { href: "/social", label: "Tổng quan", group: "work", icon: "eye" },
  { href: "/social/plans", label: "Kế hoạch", group: "work", icon: "file" },
  { href: "/social/calendar", label: "Lịch đăng", group: "work", icon: "calendar" },
  { href: "/social/posts", label: "Bài đăng", group: "work", icon: "pencil" },
  { href: "/social/submit", label: "Nộp nội dung", group: "work", icon: "upload" },
  { href: "/social/approvals", label: "Duyệt", group: "ops", icon: "check-circle", approverOnlyNav: true },
  { href: "/social/agents", label: "Agents", group: "ops", icon: "sparkle" },
  { href: "/social/channels", label: "Kết nối kênh", group: "ops", icon: "globe" },
];

export function currentSocialItem(pathname: string): SocialNavItem | undefined {
  const internal = socialInternalPath(pathname);
  if (internal === "/social" || internal === "/social/") {
    return SOCIAL_NAV[0];
  }
  return SOCIAL_NAV.find((item) => item.href !== "/social" && (internal === item.href || internal.startsWith(`${item.href}/`)));
}

export const SOCIAL_CHANNEL_ORDER: SocialChannelKey[] = [
  "facebook",
  "x",
  "instagram",
  "tiktok",
  "linkedin",
  "threads",
];

export type ChannelMeta = {
  key: SocialChannelKey;
  label: string;
  fullLabel: string;
  color: string;
  charLimit: number;
};

/** Exact channel primitive colors from Figma page 70:2 (Social/Channel 70:90). */
export const SOCIAL_CHANNELS_META: Record<SocialChannelKey, ChannelMeta> = {
  facebook: { key: "facebook", label: "Facebook", fullLabel: "Facebook Fanpage", color: "#3d55ff", charLimit: 2200 },
  x: { key: "x", label: "X", fullLabel: "X", color: "#e9ecfa", charLimit: 280 },
  instagram: { key: "instagram", label: "Instagram", fullLabel: "Instagram", color: "#cdb4ff", charLimit: 2200 },
  tiktok: { key: "tiktok", label: "TikTok", fullLabel: "TikTok", color: "#14f1d9", charLimit: 2200 },
  linkedin: { key: "linkedin", label: "LinkedIn", fullLabel: "LinkedIn", color: "#424fc9", charLimit: 3000 },
  threads: { key: "threads", label: "Threads", fullLabel: "Threads", color: "#ffb547", charLimit: 500 },
};

export type StatusTone = "neutral" | "warning" | "success" | "danger" | "info";

/** Exact status labels and semantic tones from Figma Social/Status (70:59). */
export const SOCIAL_STATUS_META: Record<SocialStatusKey, { label: string; shortLabel?: string; tone: StatusTone }> = {
  draft: { label: "Nháp", shortLabel: "NHÁP", tone: "neutral" },
  pending_review: { label: "Chờ duyệt", shortLabel: "CHỜ", tone: "warning" },
  approved: { label: "Đã duyệt", tone: "success" },
  changes_requested: { label: "Cần sửa", shortLabel: "SỬA", tone: "danger" },
  scheduled: { label: "Đã lên lịch", tone: "info" },
  publishing: { label: "Đang đăng", tone: "info" },
  published: { label: "Đã đăng", shortLabel: "XONG", tone: "success" },
  failed: { label: "Lỗi", shortLabel: "LỖI", tone: "danger" },
  received: { label: "Đã nhận", tone: "neutral" },
  processing: { label: "Agent đang xử lí", tone: "info" },
  used: { label: "Đã dùng", tone: "success" },
  running: { label: "Đang chạy", tone: "success" },
  paused: { label: "Tạm dừng", tone: "warning" },
  connected: { label: "Đã kết nối", tone: "success" },
  expiring: { label: "Sắp hết hạn", tone: "warning" },
  disconnected: { label: "Mất kết nối", tone: "danger" },
  not_connected: { label: "Chưa kết nối", tone: "neutral" },
};

export const LLM_MODEL_OPTIONS = [
  { value: "gpt-4.1", label: "LLM API · GPT-4.1" },
  { value: "gemini-2.5-pro", label: "LLM API · Gemini 2.5 Pro" },
  { value: "llama-4-scout", label: "LLM API · Llama 4 Scout" },
] as const;

export const TONE_OPTIONS = [
  { value: 'Thân thiện, trẻ, xưng "DSUC"', label: 'Thân thiện, trẻ, xưng "DSUC"' },
  { value: "Chuyên nghiệp, súc tích", label: "Chuyên nghiệp, súc tích" },
  { value: "Kỹ thuật, rõ ràng cho developer", label: "Kỹ thuật, rõ ràng cho developer" },
] as const;

export const LANGUAGE_OPTIONS = [
  { value: "Tiếng Việt · LinkedIn thêm tiếng Anh", label: "Tiếng Việt · LinkedIn thêm tiếng Anh" },
  { value: "Tiếng Việt", label: "Tiếng Việt" },
  { value: "Song ngữ Việt – Anh", label: "Song ngữ Việt – Anh" },
] as const;

export const WEEKDAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] as const;
