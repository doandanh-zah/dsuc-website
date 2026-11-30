"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { ChapterList } from "@/components/academy/chapter-list";
import { CourseCover, CourseMeta } from "@/components/academy/course-card";
import { ApplyButton } from "@/components/site/apply-button";
import { Button, buttonClass } from "@/components/ui/button";
import { Tag } from "@/components/ui/chip";
import { ArrowRightIcon, AwardIcon, CheckCircleIcon, ChevronRightIcon, LockIcon, UserIcon } from "@/components/ui/icons";
import { ProgressBar } from "@/components/ui/progress-bar";
import { ACADEMY_PATHS, lessonHref, nextLesson, openLessons, parseCourseDetail, type CourseDetail } from "@/lib/academy/catalog";
import { MY_CERTIFICATES_PATH, certificateFor, parseMyCertificates, verifyHref } from "@/lib/academy/certificate";
import { trackLabel } from "@/lib/academy/format";
import { ApiError } from "@/lib/api/client";
import { useApiData } from "@/lib/api/use-api-data";
import { useLocale, type Locale } from "@/lib/i18n";
import { getAcademyCopy, type AcademyCopy } from "@/lib/i18n/academy";

/** "/academy/<slug>" → slug; null for anything else. */
export function courseSlugFromPath(pathname: string): string | null {
  const m = /^\/academy\/([^/]+)\/?$/.exec(pathname);
  if (!m) return null;
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return null;
  }
}

function formatDate(iso: string, locale: Locale): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleDateString(locale === "en" ? "en-US" : "vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function Cta({ course, certCode, copy }: { course: CourseDetail; certCode: string | null; copy: AcademyCopy["course"] }) {
  const next = nextLesson(course);
  const progress = course.progress ?? 0;
  const first = openLessons(course)[0];
  // An omitted flag keeps the legacy behavior; explicit false always suppresses certificate links.
  if (progress >= 100 && course.certificate.enabled !== false) {
    const code = certCode;
    const cls = buttonClass("primary", "m", "w-full md:w-auto");
    return code ? (
      <Link href={verifyHref(code)} className={cls}>
        {copy.viewCertificate}
        <AwardIcon />
      </Link>
    ) : (
      <a href="#chung-chi" className={cls}>
        {copy.viewCertificate}
        <AwardIcon />
      </a>
    );
  }
  const target = progress >= 100 ? first : next ?? first;
  if (!target) return null;
  const label = progress >= 100 || !next ? copy.reviewCourse : progress > 0 ? copy.continueLesson(next.number) : copy.startLearning;
  return (
    <Link href={lessonHref(course.slug, target)} className={buttonClass("primary", "m", "w-full md:w-auto")}>
      {label}
      <ArrowRightIcon />
    </Link>
  );
}

function Sidebar({ course, certCode, copy, locale }: { course: CourseDetail; certCode: string | null; copy: AcademyCopy["course"]; locale: Locale }) {
  const enabled = course.certificate.enabled !== false;
  const earned = enabled ? course.certificate.earned_at : null;
  return (
    <aside className="flex flex-col gap-6">
      <section
        id="chung-chi"
        aria-labelledby="chung-chi-title"
        className={`flex scroll-mt-24 flex-col gap-4 rounded-xl border bg-surface p-5 md:p-6 ${earned ? "border-success/50" : "border-line"}`}
      >
        <div className="flex items-center gap-3">
          <span
            aria-hidden="true"
            className={`flex size-9 items-center justify-center rounded-full border ${earned ? "border-success/60 text-success" : "border-[var(--position-border)] text-accent"}`}
          >
            <AwardIcon size={18} />
          </span>
          <h2 id="chung-chi-title" className="type-h4 text-fg">
            {!enabled ? copy.certTitleDisabled : earned ? copy.certTitleEarned : copy.certTitlePending}
          </h2>
        </div>
        <p className="type-body-s text-soft">
          {!enabled ? copy.certDisabledBody : earned ? copy.certEarnedBody(formatDate(earned, locale)) : course.certificate.requirement}
        </p>
        {earned && certCode && (
          <Link href={verifyHref(certCode)} className={buttonClass("secondary", "s", "self-start")}>
            {copy.viewCertificate}
            <ArrowRightIcon size={14} />
          </Link>
        )}
      </section>

      {course.prerequisites.length > 0 && (
        <section aria-labelledby="yeu-cau-truoc" className="flex flex-col gap-2">
          <h2 id="yeu-cau-truoc" className="type-micro text-dim">
            {copy.prerequisitesHeading}
          </h2>
          <ul className="flex flex-col gap-2">
            {course.prerequisites.map((p) => (
              <li key={p.slug}>
                <Link
                  href={`/academy/${encodeURIComponent(p.slug)}`}
                  className="type-body-s flex items-center gap-2 rounded-lg border border-line-subtle px-3 py-[10px] text-fg transition-colors hover:border-line hover:bg-surface-hover"
                >
                  {p.completed ? (
                    <CheckCircleIcon size={16} className="text-success" />
                  ) : (
                    <span aria-hidden="true" className="size-4 shrink-0 rounded-full border border-line" />
                  )}
                  {p.title}
                  <span className="sr-only">{p.completed ? copy.prereqDoneSr : copy.prereqPendingSr}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {course.tags.length > 0 && (
        <ul aria-label={copy.tagsAria} className="flex flex-wrap gap-2">
          {course.tags.map((t) => (
            <li key={t}>
              <Tag>{t}</Tag>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}

function DetailSkeleton({ label }: { label: string }) {
  return (
    <div aria-busy="true" aria-label={label} className="flex flex-col gap-10">
      <div className="flex flex-col gap-6 md:flex-row md:gap-14">
        <div className="flex flex-1 flex-col gap-4">
          <div className="h-4 w-48 animate-pulse rounded bg-skeleton" />
          <div className="h-24 w-full animate-pulse rounded bg-skeleton" />
          <div className="h-5 w-2/3 animate-pulse rounded bg-skeleton" />
          <div className="h-12 w-56 animate-pulse rounded bg-skeleton" />
        </div>
        <div className="h-[180px] animate-pulse rounded-xl bg-skeleton md:h-[320px] md:w-[520px]" />
      </div>
      <div className="h-[260px] animate-pulse rounded-xl bg-skeleton md:w-2/3" />
    </div>
  );
}

function Message({ title, text, retry, copy }: { title: string; text: string; retry?: () => void; copy: AcademyCopy["course"] }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-xl border border-line-subtle bg-surface p-6 md:p-8">
      <h1 className="type-h4 text-fg">{title}</h1>
      <p className="type-body-s text-soft">{text}</p>
      <div className="flex flex-wrap gap-3">
        {retry && (
          <Button variant="secondary" size="s" onClick={retry}>
            {copy.retry}
          </Button>
        )}
        <Link href="/academy" className={buttonClass("ghost", "s")}>
          {copy.backToAcademy}
        </Link>
      </div>
    </div>
  );
}

/** Figma "Academy · Chi tiết khoá" (57:469 / 57:666). */
export function CourseDetailView() {
  const { locale } = useLocale();
  const copy = getAcademyCopy(locale).course;
  const slug = courseSlugFromPath(usePathname());
  const [attempt, setAttempt] = useState(0);
  const path = slug ? ACADEMY_PATHS.course(slug) : "";
  const { data, loading, error } = useApiData(path, parseCourseDetail, Boolean(slug), attempt);
  // The public code of an earned certificate comes from GET /me/certificates (contract `Certificate.id`).
  const earned = data?.certificate.enabled !== false && Boolean(data?.certificate.earned_at);
  const { data: certs } = useApiData(MY_CERTIFICATES_PATH, parseMyCertificates, earned);
  const certCode = slug ? (certificateFor(certs, slug)?.code ?? null) : null;

  if (!slug || (error instanceof ApiError && error.status === 404) || (!loading && !error && !data)) {
    return <Message title={copy.notFoundTitle} text={copy.notFoundBody} copy={copy} />;
  }
  if (error instanceof ApiError && error.status === 403) return <Message title={copy.forbiddenTitle} text={error.message} copy={copy} />;
  if (loading) return <DetailSkeleton label={copy.loadingAria} />;
  if (error || !data) {
    return <Message title={copy.loadErrorTitle} text={copy.loadErrorBody} retry={() => setAttempt((n) => n + 1)} copy={copy} />;
  }

  const course = data;
  const locked = course.access_locked === true;
  const memberOnly = course.visibility === "member_only" || locked;
  const track = trackLabel(course.track, locale);
  const eyebrow = [track, course.track_position && copy.courseInTrack(course.track_position.index, course.track_position.total)]
    .filter(Boolean)
    .join(" · ");
  const current = locked ? null : nextLesson(course);

  return (
    <div className="flex flex-col gap-10 md:gap-12">
      <nav aria-label={copy.breadcrumbAria} className="type-micro flex flex-wrap items-center gap-2 text-dim">
        <Link href="/academy" className="transition-colors hover:text-fg">
          Academy
        </Link>
        {track && course.track_key && (
          <>
            <ChevronRightIcon size={14} />
            <Link
              href={`/academy?track=${encodeURIComponent(course.track_key)}`}
              className="text-soft transition-colors hover:text-fg"
            >
              {track}
            </Link>
          </>
        )}
      </nav>

      <header className="flex flex-col gap-6 md:-mt-4 lg:flex-row lg:items-center lg:gap-14">
        <div className="relative lg:order-2 lg:w-[520px] lg:shrink-0">
          <div aria-hidden="true" className="halo halo-soft inset-[-60px] -z-10 max-lg:hidden" />
          <CourseCover src={course.cover_url} className="aspect-[16/9] w-full rounded-xl shadow-glow-blue-m lg:aspect-[520/320]" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col items-start gap-4 md:gap-5">
          {(eyebrow || memberOnly) && (
            <div className="flex flex-wrap items-center gap-2.5">
              {eyebrow && <p className="type-micro text-[var(--accent-text)]">{eyebrow}</p>}
              {memberOnly && (
                <span
                  className={`type-micro inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 ${
                    locked
                      ? "border-[var(--warning)]/40 bg-[var(--warning-bg)] text-[var(--warning)]"
                      : "border-line bg-[var(--blue-muted)] text-[var(--role-member)]"
                  }`}
                >
                  <LockIcon size={12} />
                  {copy.memberOnlyBadge}
                </span>
              )}
            </div>
          )}
          <h1 className="type-display-m text-fg">{course.title}</h1>
          {course.description && <p className="type-body-l text-soft">{course.description}</p>}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <CourseMeta course={course} />
            {course.mentor && (
              <p className="type-body-s flex items-center gap-1.5 text-dim">
                <UserIcon size={16} />
                {copy.mentorLabel}{" "}
                {course.mentor.handle ? (
                  <Link href={`/members/${encodeURIComponent(course.mentor.handle)}`} className="hover:text-fg">
                    {course.mentor.display_name}
                  </Link>
                ) : (
                  course.mentor.display_name
                )}
              </p>
            )}
          </div>
          {locked ? (
            <div
              role="status"
              className="flex w-full flex-col items-start gap-3 rounded-xl border border-[var(--warning)]/40 bg-[var(--warning-bg)] p-4 md:p-5"
            >
              <div className="flex items-center gap-2 text-[var(--warning)]">
                <LockIcon size={18} className="shrink-0" />
                <p className="type-label-m font-semibold">{copy.lockedBannerTitle}</p>
              </div>
              <p className="type-body-s text-soft">{copy.lockedBannerBody}</p>
              <ApplyButton fullLabel size="s" />
            </div>
          ) : (
            <>
              <ProgressBar value={course.progress ?? 0} label={copy.progressLabel} className="w-full" />
              <Cta course={course} certCode={certCode} copy={copy} />
            </>
          )}
        </div>
      </header>

      <div className="flex flex-col gap-10 lg:flex-row lg:items-start lg:gap-10">
        <section aria-labelledby="noi-dung-khoa" className="flex min-w-0 flex-1 flex-col gap-5 md:gap-6">
          <h2 id="noi-dung-khoa" className="type-h2 text-fg">
            {copy.contentHeading}
          </h2>
          <ChapterList courseSlug={course.slug} chapters={course.chapters} currentLessonId={current?.id ?? null} />
        </section>
        <div className="lg:sticky lg:top-24 lg:w-[380px] lg:shrink-0">
          <Sidebar course={course} certCode={certCode} copy={copy} locale={locale} />
        </div>
      </div>
    </div>
  );
}
