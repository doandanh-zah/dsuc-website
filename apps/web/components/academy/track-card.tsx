"use client";

import { ProgressBar } from "@/components/ui/progress-bar";
import type { TrackStats } from "@/lib/academy/catalog";
import { useLocale } from "@/lib/i18n";
import { getAcademyCopy } from "@/lib/i18n/academy";

/**
 * Figma "lộ trình/<tên>" (57:42): course count, track name, one-line description, the user's progress,
 * and a large ghost number in the corner. A toggle for the track filter of the course list.
 */
export function TrackCard({
  track,
  index,
  selected,
  onToggle,
}: {
  track: TrackStats;
  index: number;
  selected: boolean;
  onToggle: () => void;
}) {
  const { locale } = useLocale();
  const copy = getAcademyCopy(locale).catalog;
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onToggle}
      className={`relative isolate flex w-full flex-col items-start gap-3 overflow-hidden rounded-xl border bg-surface px-[18px] pt-5 pb-5 text-left transition-[border-color,box-shadow] md:px-7 md:pt-7 md:pb-7 ${
        selected ? "border-blue-hover shadow-glow-blue-s" : "border-line hover:border-soft"
      }`}
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-[-12px] bottom-[-56px] -z-10 font-display text-[120px] leading-none font-black text-surface-selected md:bottom-[-64px] md:text-[160px]"
      >
        {String(index + 1).padStart(2, "0")}
      </span>
      <span className="type-micro text-[var(--accent-text)]">{copy.trackCourseCount(track.course_count)}</span>
      <span className="type-display-s text-fg">{track.title}</span>
      {track.description && <span className="type-body-s text-soft">{track.description}</span>}
      <ProgressBar value={track.progress} label={copy.progressLabel} className="mt-1 w-full" />
    </button>
  );
}
