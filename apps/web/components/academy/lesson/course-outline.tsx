"use client";

import Link from "next/link";
import { ArrowLeftIcon, CheckCircleIcon, FileTextIcon, LockIcon, PlayIcon, BookOpenIcon, SlidesIcon } from "@/components/ui/icons";
import { ProgressBar } from "@/components/ui/progress-bar";
import { lessonHref, lessonMeta, type CourseDetail, type LessonKind } from "@/lib/academy/catalog";
import { useLocale } from "@/lib/i18n";
import { getAcademyCopy } from "@/lib/i18n/academy";

const KIND_ICONS = { video: PlayIcon, reading: BookOpenIcon, slide: SlidesIcon, quiz: FileTextIcon, test: FileTextIcon } satisfies Record<
  LessonKind,
  unknown
>;

/** Course outline of the lesson page (Figma 65:557 left column): back link, title, progress, every lesson. */
export function CourseOutline({
  course,
  currentId,
  onNavigate,
  showHeader = true,
}: {
  course: CourseDetail;
  currentId: string;
  onNavigate?: () => void;
  showHeader?: boolean;
}) {
  const { locale } = useLocale();
  const academy = getAcademyCopy(locale);
  const copy = academy.lesson;
  return (
    <nav aria-label={copy.courseOutline} className="flex flex-col gap-5">
      {showHeader && (
        <div className="flex flex-col gap-2 px-2">
          <Link
            href={`/academy/${encodeURIComponent(course.slug)}`}
            onClick={onNavigate}
            className="type-micro inline-flex items-center gap-1.5 text-[var(--link)] transition-colors hover:text-fg"
          >
            <ArrowLeftIcon size={14} />
            {copy.courseDetails}
          </Link>
          <p className="type-h4 text-fg">{course.title}</p>
          <ProgressBar value={course.progress ?? 0} label={academy.course.progressLabel} />
        </div>
      )}
      <ol className="flex flex-col gap-4">
        {course.chapters.map((ch) => {
          const locked = ch.status === "locked";
          return (
            <li key={ch.id} className="flex flex-col gap-1">
              <p className="type-micro px-2 text-dim">
                {academy.chapters.chapterPrefix(ch.number, ch.title)}
              </p>
              <ul className="flex flex-col gap-0.5">
                {ch.lessons.map((l) => {
                  const current = l.id === currentId;
                  const Icon = locked ? LockIcon : l.completed ? CheckCircleIcon : current ? PlayIcon : KIND_ICONS[l.kind];
                  const iconClass = locked ? "text-disabled" : l.completed ? "text-success" : current ? "text-accent" : "text-soft";
                  const body = (
                    <>
                      <Icon size={18} className={iconClass} />
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <span className={`type-label-s ${locked ? "text-dim" : "text-fg"}`}>
                          {l.number} · {l.title}
                          {l.completed && <span className="sr-only">{copy.completedSr}</span>}
                        </span>
                        <span className={`type-body-s ${locked ? "text-dim" : "text-soft"}`}>{lessonMeta(l, locale)}</span>
                      </span>
                    </>
                  );
                  const row = "flex items-center gap-3 rounded-lg px-3 py-2";
                  return (
                    <li key={l.id}>
                      {locked ? (
                        <div aria-disabled="true" className={`${row} cursor-not-allowed`}>
                          {body}
                        </div>
                      ) : (
                        <Link
                          href={lessonHref(course.slug, l)}
                          onClick={onNavigate}
                          aria-current={current ? "page" : undefined}
                          className={`${row} transition-colors hover:bg-surface-hover ${current ? "bg-surface-hover" : ""}`}
                        >
                          {body}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
