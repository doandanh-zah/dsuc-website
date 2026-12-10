"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { CourseCard } from "@/components/academy/course-card";
import { TrackCard } from "@/components/academy/track-card";
import { Button } from "@/components/ui/button";
import { FilterChip } from "@/components/ui/chip";
import {
  ACADEMY_PATHS,
  filterCourses,
  filtersFromParams,
  filtersToSearch,
  parseCourseSummaries,
  parseTracks,
  trackStats,
  type CatalogFilters,
} from "@/lib/academy/catalog";
import { ApiError } from "@/lib/api/client";
import { useApiData } from "@/lib/api/use-api-data";
import { useLocale } from "@/lib/i18n";
import { getAcademyCopy } from "@/lib/i18n/academy";

function Skeleton({ className }: { className: string }) {
  return <div className={`animate-pulse rounded-xl bg-skeleton ${className}`} />;
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-xl border border-line-subtle bg-surface p-6 md:p-8">
      <h3 className="type-h4 text-fg">{title}</h3>
      {children}
    </div>
  );
}

export function AcademyPageHeader() {
  const { locale } = useLocale();
  const copy = getAcademyCopy(locale).page;
  return (
    <header className="flex flex-col gap-3 md:gap-4">
      <p className="type-micro text-[var(--accent-text)]">{copy.eyebrow}</p>
      <h1 className="type-display-l text-fg">{copy.title}</h1>
      <p className="type-body-l max-w-[720px] text-soft">{copy.description}</p>
    </header>
  );
}

/** Figma "Academy · Danh sách" (57:2 / 57:309): tracks with the user's progress, then every course with filters. */
export function AcademyCatalog() {
  const { locale } = useLocale();
  const copy = getAcademyCopy(locale).catalog;
  const statusChips = [
    { value: "in_progress", label: copy.inProgress },
    { value: "completed", label: copy.completed },
  ] as const;
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const filters = useMemo(() => filtersFromParams(params), [params]);

  // Bumping the key refetches the same contracted URLs after an error.
  const [attempt, setAttempt] = useState(0);
  const tracksData = useApiData(ACADEMY_PATHS.tracks, parseTracks, true, attempt);
  const coursesData = useApiData(ACADEMY_PATHS.courses, parseCourseSummaries, true, attempt);

  const navigate = useCallback(
    (next: CatalogFilters) => router.replace(`${pathname}${filtersToSearch(next)}`, { scroll: false }),
    [router, pathname],
  );

  const courses = coursesData.data ?? [];
  const tracks = trackStats(tracksData.data ?? [], courses).filter((t) => t.course_count > 0);
  const visible = filterCourses(courses, filters);
  const loading = coursesData.loading || tracksData.loading;
  const hasFilters = Boolean(filters.status || filters.track);

  const toggleTrack = (key: string) => navigate({ ...filters, track: filters.track === key ? null : key });

  return (
    <div className="flex flex-col gap-12 md:gap-16">
      {(loading || tracks.length > 0 || tracksData.error) && (
        <section aria-labelledby="academy-tracks" className="flex flex-col gap-4 md:gap-4">
          <h2 id="academy-tracks" className="type-h2 text-fg">
            {copy.tracksHeading}
          </h2>
          {loading ? (
            <div aria-busy="true" aria-label={copy.loadingTracksAria} className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 md:gap-4">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-[180px] md:h-[196px]" />
              ))}
            </div>
          ) : tracksData.error ? (
            <Notice title={copy.tracksErrorTitle}>
              <p className="type-body-s text-soft">{tracksData.error.message}</p>
              <Button variant="secondary" size="s" onClick={() => setAttempt((n) => n + 1)}>
                {copy.retry}
              </Button>
            </Notice>
          ) : (
            <ul className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 md:gap-4">
              {tracks.map((t, i) => (
                <li key={t.key} className="flex w-full max-w-full min-w-0">
                  <TrackCard track={t} index={i} />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section aria-labelledby="academy-courses" className="flex flex-col gap-4 md:gap-5">
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-6">
          <h2 id="academy-courses" className="type-h2 text-fg">
            {copy.coursesHeading}
          </h2>
          <div
            role="group"
            aria-label={copy.filterGroupAria}
            className="-mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0 md:pb-0"
          >
            <FilterChip selected={!hasFilters} onClick={() => navigate({ status: null, track: null })}>
              {copy.all}
            </FilterChip>
            {statusChips.map((c) => (
              <FilterChip
                key={c.value}
                selected={filters.status === c.value}
                onClick={() => navigate({ ...filters, status: filters.status === c.value ? null : c.value })}
              >
                {c.label}
              </FilterChip>
            ))}
            {tracks.map((t) => (
              <FilterChip key={t.key} selected={filters.track === t.key} onClick={() => toggleTrack(t.key)}>
                {t.title}
              </FilterChip>
            ))}
          </div>
        </div>

        <p className="sr-only" role="status">
          {loading ? "" : copy.courseCountSr(visible.length)}
        </p>

        {loading ? (
          <div aria-busy="true" aria-label={copy.loadingCoursesAria} className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-[345px] max-md:[&:nth-child(n+3)]:hidden" />
            ))}
          </div>
        ) : coursesData.error ? (
          <Notice title={coursesData.error instanceof ApiError && coursesData.error.status === 403 ? copy.forbiddenTitle : copy.coursesErrorTitle}>
            <p className="type-body-s text-soft">{coursesData.error.message}</p>
            <Button variant="secondary" size="s" onClick={() => setAttempt((n) => n + 1)}>
              {copy.retry}
            </Button>
          </Notice>
        ) : courses.length === 0 ? (
          <Notice title={copy.emptyTitle}>
            <p className="type-body-s text-soft">{copy.emptyBody}</p>
          </Notice>
        ) : visible.length === 0 ? (
          <Notice title={copy.noMatchTitle}>
            <p className="type-body-s text-soft">
              {filters.status === "completed"
                ? copy.noMatchCompleted
                : filters.status === "in_progress"
                  ? copy.noMatchInProgress
                  : copy.noMatchGeneric}
            </p>
            <Button variant="secondary" size="s" onClick={() => navigate({ status: null, track: null })}>
              {copy.viewAll}
            </Button>
          </Notice>
        ) : (
          <ul className="grid items-start gap-6 md:grid-cols-2 lg:grid-cols-3">
            {visible.map((c) => (
              <li key={c.id} className="flex">
                <CourseCard course={c} progress={c.progress} className="w-full" />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
