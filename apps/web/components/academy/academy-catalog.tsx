"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { CourseCard } from "@/components/academy/course-card";
import { TrackCard } from "@/components/academy/track-card";
import { Button } from "@/components/ui/button";
import { ChevronDownIcon } from "@/components/ui/icons";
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

const selectBaseClass =
  "select-clean type-body-s min-h-[40px] min-w-0 w-full sm:w-auto truncate whitespace-nowrap appearance-none bg-none " +
  "rounded-lg border border-line bg-surface pr-9 pl-3 text-fg outline-none " +
  "transition-colors duration-150 hover:border-line-strong " +
  "focus-visible:border-accent focus-visible:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)]";

/** Figma "Academy · Danh sách" (57:2 / 57:309): tracks with the user's progress, then every course with filters. */
export function AcademyCatalog() {
  const { locale } = useLocale();
  const copy = getAcademyCopy(locale).catalog;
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
          <h2 id="academy-courses" className="type-h2 shrink-0 text-fg md:whitespace-nowrap">
            {copy.coursesHeading}
          </h2>
          <div
            role="group"
            aria-label={copy.filterGroupAria}
            className="grid min-w-0 grid-cols-1 gap-2 sm:flex sm:flex-wrap sm:items-center"
          >
            <div className="relative min-w-0 w-full sm:w-auto">
              <select
                aria-label={copy.statusFilterAria}
                value={filters.status ?? ""}
                onChange={(e) => {
                  const v = e.target.value;
                  navigate({
                    ...filters,
                    status: v === "in_progress" || v === "completed" ? v : null,
                  });
                }}
                className={selectBaseClass}
              >
                <option value="">{copy.allStatuses}</option>
                <option value="in_progress">{copy.inProgress}</option>
                <option value="completed">{copy.completed}</option>
              </select>
              <ChevronDownIcon
                size={16}
                className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-soft"
              />
            </div>
            {tracks.length > 0 && (
              <div className="relative min-w-0 w-full sm:w-auto">
                <select
                  aria-label={copy.trackFilterAria}
                  value={filters.track ?? ""}
                  onChange={(e) => navigate({ ...filters, track: e.target.value || null })}
                  className={`${selectBaseClass} max-w-full sm:max-w-[260px]`}
                >
                  <option value="">{copy.allTracks}</option>
                  {tracks.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.title}
                    </option>
                  ))}
                </select>
                <ChevronDownIcon
                  size={16}
                  className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-soft"
                />
              </div>
            )}
            {hasFilters && (
              <Button
                variant="ghost"
                size="s"
                onClick={() => navigate({ status: null, track: null })}
                className="min-h-[40px] justify-self-start sm:w-auto"
              >
                {copy.clearFilters}
              </Button>
            )}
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
