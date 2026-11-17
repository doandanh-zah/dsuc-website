import type { CourseLevel } from "@/lib/api/home";

export const LEVEL_LABELS: Record<CourseLevel, string> = {
  beginner: "Cơ bản",
  intermediate: "Trung cấp",
  advanced: "Nâng cao",
};

/** 480 → "8 giờ", 90 → "1 giờ 30 phút", 12 → "12 phút". */
export function formatDuration(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "";
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (h === 0) return `${m} phút`;
  return m === 0 ? `${h} giờ` : `${h} giờ ${m} phút`;
}

/** "Solana Developer" → "Lộ trình Solana Developer". */
export function trackLabel(track: string | null): string | null {
  const t = track?.trim();
  if (!t) return null;
  return /^lộ trình\s/i.test(t) ? t : `Lộ trình ${t}`;
}
