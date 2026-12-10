"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { CourseCard } from "@/components/academy/course-card";
import { Button, buttonClass } from "@/components/ui/button";
import { FilterChip } from "@/components/ui/chip";
import { ArrowLeftIcon } from "@/components/ui/icons";
import { ProgressBar } from "@/components/ui/progress-bar";
import {
  ACADEMY_PATHS,
  filterCourses,
  parseCourseSummaries,
  parseTracks,
  trackStats,
  type CourseStatusFilter,
} from "@/lib/academy/catalog";
import { useApiData } from "@/lib/api/use-api-data";
import { useLocale } from "@/lib/i18n";
import { getAcademyCopy } from "@/lib/i18n/academy";

/** "/academy/tracks/<key>" → key; null for anything else. */
export function trackKeyFromPath(pathname: string): string | null {
  const m = /^\/academy\/tracks\/([^/]+)\/?$/.exec(pathname);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return null;
  }
}

function decodeTrackKey(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function Skeleton({ className }: { className: string }) {
  return <div className={`animate-pulse rounded-xl bg-skeleton ${className}`} />;
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-xl border border-line-subtle bg-surface p-6 md:p-8">
      <h2 className="type-h4 text-fg">{title}</h2>
      {children}
    </div>
  );
}

export function TrackDetail({ trackKey }: { trackKey?: string } = {}) {
  const { locale } = useLocale();
  const copy = getAcademyCopy(locale).track;
  const pathname = usePathname();
  const decodedKey = trackKey !== undefined ? decodeTrackKey(trackKey) : trackKeyFromPath(pathname ?? "");

  const [attempt, setAttempt] = useState(0);
  const [statusFilter, setStatusFilter] = useState<CourseStatusFilter | null>(null);

  const enabled = Boolean(decodedKey);
  const tracksData = useApiData(ACADEMY_PATHS.tracks, parseTracks, enabled, attempt);
  const coursesData = useApiData(ACADEMY_PATHS.courses, parseCourseSummaries, enabled, attempt);

  const loading = tracksData.loading || coursesData.loading;
  const error = tracksData.error ?? coursesData.error;
  const courses = coursesData.data ?? [];
  const allTrackStats = trackStats(tracksData.data ?? [], courses);
  const track = decodedKey ? (allTrackStats.find((t) => t.key === decodedKey) ?? null) : null;
  const trackCourses = track ? courses.filter((c) => c.track_key === track.key) : [];
  const visible = statusFilter ? filterCourses(trackCourses, { status: statusFilter, track: null }) : trackCourses;

  const statusChips = [
    { value: "in_progress", label: copy.inProgress },
    { value: "completed", label: copy.completed },
  ] as const;

  const backLink = (
    <Link
      href="/academy"
      className="type-label-s inline-flex items-center gap-1.5 self-start text-soft transition-colors hover:text-fg"
    >
      <ArrowLeftIcon size={16} />
      {copy.backToAcademy}
    </Link>
  );

  if (loading) {
    return (
      <div aria-busy="true" aria-label={copy.loadingAria} className="flex flex-col gap-8 md:gap-12">
        {backLink}
        <div className="flex flex-col gap-3">
          <Skeleton className="h-6 w-28" />
          <Skeleton className="h-10 w-full max-w-[480px]" />
          <Skeleton className="h-5 w-full max-w-[640px]" />
          <Skeleton className="mt-2 h-6 w-full max-w-[420px]" />
        </div>
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-[345px]" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col gap-6">
        {backLink}
        <Notice title={copy.loadErrorTitle}>
          <p className="type-body-s text-soft">{error.message || copy.loadErrorBody}</p>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" size="s" onClick={() => setAttempt((n) => n + 1)}>
              {copy.retry}
            </Button>
            <Link href="/academy" className={buttonClass("ghost", "s")}>
              {copy.backToAcademy}
            </Link>
          </div>
        </Notice>
      </div>
    );
  }

  if (!track) {
    return (
      <div className="flex flex-col gap-6">
        {backLink}
        <Notice title={copy.notFoundTitle}>
          <p className="type-body-s text-soft">{copy.notFoundBody}</p>
          <Link href="/academy" className={buttonClass("secondary", "s")}>
            {copy.backToAcademy}
          </Link>
        </Notice>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-10 md:gap-14">
      <header className="flex min-w-0 flex-col gap-4">
        {backLink}
        <span className="type-micro inline-flex self-start rounded-full border border-line bg-surface px-3 py-1 text-[var(--accent-text)]">
          {copy.courseCount(track.course_count)}
        </span>
        <h1 className="w-full max-w-full min-w-0 font-display text-2xl leading-[1.15] font-bold tracking-[0.02em] uppercase text-fg break-words [overflow-wrap:anywhere] md:text-4xl">
          {track.title}
        </h1>
        {track.description && (
          <p className="type-body-l max-w-[720px] text-soft break-words">{track.description}</p>
        )}
        <ProgressBar value={track.progress} label={copy.progressLabel} className="w-full max-w-[420px] pt-1" />
      </header>

      <section aria-labelledby="track-courses" className="flex min-w-0 flex-col gap-4 md:gap-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-6">
          <h2 id="track-courses" className="type-h2 text-fg">
            {copy.coursesHeading}
          </h2>
          {trackCourses.length > 0 && (
            <div
              role="group"
              aria-label={copy.filterGroupAria}
              className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0 md:pb-0"
            >
              <FilterChip selected={statusFilter === null} onClick={() => setStatusFilter(null)}>
                {copy.all}
              </FilterChip>
              {statusChips.map((c) => (
                <FilterChip
                  key={c.value}
                  selected={statusFilter === c.value}
                  onClick={() => setStatusFilter((prev) => (prev === c.value ? null : c.value))}
                >
                  {c.label}
                </FilterChip>
              ))}
            </div>
          )}
        </div>

        <p className="sr-only" role="status">
          {copy.courseCountSr(visible.length)}
        </p>

        {trackCourses.length === 0 ? (
          <Notice title={copy.emptyTitle}>
            <p className="type-body-s text-soft">{copy.emptyBody}</p>
          </Notice>
        ) : visible.length === 0 ? (
          <Notice title={copy.noMatchTitle}>
            <p className="type-body-s text-soft">
              {statusFilter === "completed" ? copy.noMatchCompleted : copy.noMatchInProgress}
            </p>
            <Button variant="secondary" size="s" onClick={() => setStatusFilter(null)}>
              {copy.viewAll}
            </Button>
          </Notice>
        ) : (
          <ul className="grid items-start gap-6 md:grid-cols-2 lg:grid-cols-3">
            {visible.map((c) => (
              <li key={c.id} className="flex min-w-0">
                <CourseCard course={c} progress={c.progress} className="w-full" />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
