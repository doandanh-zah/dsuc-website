"use client";

import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { ArrowRightIcon, AwardIcon, BookOpenIcon, ClockIcon, LockIcon } from "@/components/ui/icons";
import { ProgressBar } from "@/components/ui/progress-bar";
import { formatDuration, levelLabel, trackLabel } from "@/lib/academy/format";
import { courseHref, type Course } from "@/lib/api/home";
import { useLocale } from "@/lib/i18n";
import { getAcademyCopy } from "@/lib/i18n/academy";

// Figma "CourseCard" (8:433): cover, track, title, meta; then by status:
// not started → "Bắt đầu học", in progress → progress + "Học tiếp", complete → 100% + "Xem chứng chỉ".

export type CourseStatus = "not_started" | "in_progress" | "completed";

export function courseStatus(progress: number | null | undefined): CourseStatus {
  if (progress == null || progress <= 0) return "not_started";
  return progress >= 100 ? "completed" : "in_progress";
}

export function CourseMeta({ course, className = "" }: { course: Course; className?: string }) {
  const { locale } = useLocale();
  const copy = getAcademyCopy(locale).card;
  const items = [
    course.lesson_count > 0 && { Icon: BookOpenIcon, text: copy.lessonCount(course.lesson_count) },
    course.duration_minutes > 0 && { Icon: ClockIcon, text: formatDuration(course.duration_minutes, locale) },
    { Icon: AwardIcon, text: levelLabel(course.level, locale) },
  ].filter((i) => i !== false);
  return (
    <ul className={`type-body-s flex flex-wrap items-center gap-x-4 gap-y-1 text-dim ${className}`}>
      {items.map(({ Icon, text }) => (
        <li key={text} className="flex items-center gap-1.5 whitespace-nowrap">
          <Icon size={16} />
          {text}
        </li>
      ))}
    </ul>
  );
}

export function CourseCover({ src, className = "" }: { src: string | null; className?: string }) {
  return (
    <div aria-hidden="true" className={`relative overflow-hidden bg-skeleton ${className}`}>
      {src && (
        // Course covers live on the image host (any URL), so a plain lazy <img>.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" decoding="async" className="absolute inset-0 size-full object-cover" />
      )}
    </div>
  );
}

export function CourseCard({
  course,
  progress,
  className = "",
}: {
  course: Course;
  /** The user's progress (0–100); undefined when they have not started. */
  progress?: number | null;
  className?: string;
}) {
  const { locale } = useLocale();
  const copy = getAcademyCopy(locale).card;
  const locked = course.access_locked === true;
  const memberOnly = course.visibility === "member_only" || locked;
  const status = locked ? "not_started" : courseStatus(progress);
  const action = locked
    ? { label: copy.viewSyllabus, variant: "ghost" as const }
    : status === "not_started"
      ? { label: copy.notStarted, variant: "secondary" as const }
      : status === "in_progress"
        ? { label: copy.inProgress, variant: "secondary" as const }
        : { label: copy.completed, variant: "ghost" as const };
  const track = trackLabel(course.track, locale);
  const href = !locked && status === "completed" ? `${courseHref(course)}#chung-chi` : courseHref(course);

  return (
    <article className={`flex flex-col overflow-hidden rounded-xl border border-line-subtle bg-surface ${className}`}>
      <CourseCover src={course.cover_url} className="h-[170px] shrink-0" />
      <div className="flex flex-1 flex-col items-start gap-3 p-5">
        {(track || memberOnly) && (
          <div className="flex w-full flex-wrap items-center gap-2">
            {track && <p className="type-micro text-[var(--accent-text)]">{track}</p>}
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
        <h3 className="type-h4 text-fg">{course.title}</h3>
        <CourseMeta course={course} />
        {!locked && status !== "not_started" && <ProgressBar value={progress ?? 0} className="w-full" />}
        <Link
          href={href}
          className={buttonClass(action.variant, "s")}
          aria-label={`${action.label}: ${course.title}`}
        >
          {action.label}
          <ArrowRightIcon size={16} />
        </Link>
      </div>
    </article>
  );
}
