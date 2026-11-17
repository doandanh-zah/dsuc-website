import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { ArrowRightIcon, AwardIcon, BookOpenIcon, ClockIcon } from "@/components/ui/icons";
import { ProgressBar } from "@/components/ui/progress-bar";
import { LEVEL_LABELS, formatDuration, trackLabel } from "@/lib/academy/format";
import { courseHref, type Course } from "@/lib/api/home";

// Figma "CourseCard" (8:433): cover, track, title, meta; then by status:
// not started → "Bắt đầu học", in progress → progress + "Học tiếp", complete → 100% + "Xem chứng chỉ".

export type CourseStatus = "not_started" | "in_progress" | "completed";

export function courseStatus(progress: number | null | undefined): CourseStatus {
  if (progress == null || progress <= 0) return "not_started";
  return progress >= 100 ? "completed" : "in_progress";
}

const ACTION: Record<CourseStatus, { label: string; variant: "secondary" | "ghost" }> = {
  not_started: { label: "Bắt đầu học", variant: "secondary" },
  in_progress: { label: "Học tiếp", variant: "secondary" },
  completed: { label: "Xem chứng chỉ", variant: "ghost" },
};

export function CourseMeta({ course, className = "" }: { course: Course; className?: string }) {
  const items = [
    course.lesson_count > 0 && { Icon: BookOpenIcon, text: `${course.lesson_count} bài` },
    course.duration_minutes > 0 && { Icon: ClockIcon, text: formatDuration(course.duration_minutes) },
    { Icon: AwardIcon, text: LEVEL_LABELS[course.level] },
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
        <img src={src} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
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
  const status = courseStatus(progress);
  const action = ACTION[status];
  const track = trackLabel(course.track);
  const href = status === "completed" ? `${courseHref(course)}#chung-chi` : courseHref(course);

  return (
    <article className={`flex flex-col overflow-hidden rounded-xl border border-line-subtle bg-surface ${className}`}>
      <CourseCover src={course.cover_url} className="h-[170px] shrink-0" />
      <div className="flex flex-1 flex-col items-start gap-3 p-5">
        {track && <p className="type-micro text-[var(--accent-text)]">{track}</p>}
        <h3 className="type-h4 text-fg">{course.title}</h3>
        <CourseMeta course={course} />
        {status !== "not_started" && <ProgressBar value={progress ?? 0} className="w-full" />}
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
