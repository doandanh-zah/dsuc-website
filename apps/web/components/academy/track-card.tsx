"use client";

import Link from "next/link";
import { ArrowRightIcon } from "@/components/ui/icons";
import { ProgressBar } from "@/components/ui/progress-bar";
import type { TrackStats } from "@/lib/academy/catalog";
import { useLocale } from "@/lib/i18n";
import { getAcademyCopy } from "@/lib/i18n/academy";

/**
 * Academy track card: course count, track title, clamped description, user progress,
 * subtle ghost index, and link to the dedicated track detail page.
 */
export function TrackCard({
  track,
  index,
}: {
  track: TrackStats;
  index: number;
}) {
  const { locale } = useLocale();
  const copy = getAcademyCopy(locale).catalog;

  return (
    <Link
      href={`/academy/tracks/${encodeURIComponent(track.key)}`}
      className="group relative isolate flex w-full max-w-full min-w-0 flex-col items-start gap-2.5 overflow-hidden rounded-xl border border-line bg-surface p-4 text-left transition-[border-color,box-shadow] hover:border-soft hover:shadow-glow-blue-s md:p-5"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute right-[-4px] bottom-[-18px] -z-10 font-display text-[72px] leading-none font-black text-surface-selected opacity-60 md:text-[92px]"
      >
        {String(index + 1).padStart(2, "0")}
      </span>
      <span className="type-micro text-[var(--accent-text)]">{copy.trackCourseCount(track.course_count)}</span>
      <span className="w-full max-w-full min-w-0 font-display text-[18px] leading-[1.2] font-bold tracking-[0.02em] uppercase text-fg break-words [overflow-wrap:anywhere] md:text-[20px]">
        {track.title}
      </span>
      {track.description && (
        <span className="type-body-s line-clamp-2 w-full text-soft break-words">{track.description}</span>
      )}
      <div className="mt-auto flex w-full min-w-0 flex-col gap-2 pt-1">
        <ProgressBar value={track.progress} label={copy.progressLabel} className="w-full" />
        <span className="type-micro inline-flex items-center gap-1 text-[var(--accent-text)]">
          {copy.viewTrack}
          <ArrowRightIcon size={14} className="transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  );
}
