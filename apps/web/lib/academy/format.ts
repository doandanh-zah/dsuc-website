import type { CourseLevel } from "@/lib/api/home";
import type { Locale } from "@/lib/i18n/types";

export const LEVEL_LABELS: Record<CourseLevel, string> = {
  beginner: "Cơ bản",
  intermediate: "Trung cấp",
  advanced: "Nâng cao",
};

const LEVEL_LABELS_EN: Record<CourseLevel, string> = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};

export function levelLabel(level: CourseLevel, locale: Locale = "vi"): string {
  return locale === "en" ? LEVEL_LABELS_EN[level] : LEVEL_LABELS[level];
}

/** 480 → "8 giờ" / "8h", 90 → "1 giờ 30 phút" / "1h 30m", 12 → "12 phút" / "12 min". */
export function formatDuration(minutes: number, locale: Locale = "vi"): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "";
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (locale === "en") {
    if (h === 0) return `${m} min`;
    return m === 0 ? `${h}h` : `${h}h ${m}m`;
  }
  if (h === 0) return `${m} phút`;
  return m === 0 ? `${h} giờ` : `${h} giờ ${m} phút`;
}

/** "Solana Developer" → "Lộ trình Solana Developer" (VI) / "Solana Developer Track" (EN). */
export function trackLabel(track: string | null, locale: Locale = "vi"): string | null {
  const t = track?.trim();
  if (!t) return null;
  if (locale === "en") {
    const clean = t.replace(/^lộ trình\s+/i, "");
    return /track$/i.test(clean) ? clean : `${clean} Track`;
  }
  return /^lộ trình\s/i.test(t) ? t : `Lộ trình ${t}`;
}
