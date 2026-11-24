"use client";

import Link from "next/link";
import type { ComponentType } from "react";
import {
  BookOpenIcon,
  CheckCircleIcon,
  FileTextIcon,
  LockIcon,
  PlayIcon,
  SlidesIcon,
  type IconProps,
} from "@/components/ui/icons";
import { lessonHref, lessonMeta, type Chapter, type LessonKind, type LessonSummary } from "@/lib/academy/catalog";
import { useLocale, type Locale } from "@/lib/i18n";
import { getAcademyCopy, type AcademyCopy } from "@/lib/i18n/academy";

const KIND_ICONS: Record<LessonKind, ComponentType<IconProps>> = {
  video: PlayIcon,
  reading: BookOpenIcon,
  slide: SlidesIcon,
  quiz: FileTextIcon,
  test: FileTextIcon,
};

function chapterLabel(ch: Chapter, copy: AcademyCopy["chapters"]): { text: string; className: string } | null {
  if (ch.status === "locked") return { text: ch.lock_reason ?? copy.lockedDefault, className: "text-dim" };
  if (ch.test_result?.passed) {
    return { text: copy.passedTest(ch.test_result.score, ch.test_result.total), className: "text-[var(--success-text)]" };
  }
  if (ch.status === "completed") return { text: copy.completed, className: "text-[var(--success-text)]" };
  if (ch.status === "in_progress") return { text: copy.inProgress, className: "text-[var(--accent-text)]" };
  return null;
}

function LessonRow({
  courseSlug,
  lesson,
  locked,
  current,
  copy,
  locale,
}: {
  courseSlug: string;
  lesson: LessonSummary;
  locked: boolean;
  current: boolean;
  copy: AcademyCopy["chapters"];
  locale: Locale;
}) {
  const Icon = locked ? LockIcon : lesson.completed ? CheckCircleIcon : current ? PlayIcon : KIND_ICONS[lesson.kind];
  const iconClass = locked
    ? "text-disabled"
    : lesson.completed
      ? "text-success"
      : current
        ? "text-accent"
        : "text-soft";
  const status = locked ? copy.statusLockedSr : lesson.completed ? copy.statusCompletedSr : current ? copy.statusNextSr : null;
  const body = (
    <>
      <Icon size={18} className={iconClass} />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className={`type-label-s ${locked ? "text-dim" : "text-fg"}`}>
          {lesson.number && `${lesson.number} · `}
          {lesson.title}
          {status && <span className="sr-only"> ({status})</span>}
        </span>
        <span className={`type-body-s ${locked ? "text-dim" : "text-soft"}`}>{lessonMeta(lesson, locale)}</span>
      </span>
    </>
  );
  const rowClass = "flex items-center gap-[14px] rounded-lg px-3 py-[10px]";
  return (
    <li>
      {locked ? (
        <div className={`${rowClass} cursor-not-allowed`} aria-disabled="true">
          {body}
        </div>
      ) : (
        <Link
          href={lessonHref(courseSlug, lesson)}
          aria-current={current ? "step" : undefined}
          className={`${rowClass} transition-colors hover:bg-surface-hover ${current ? "bg-surface-hover" : ""}`}
        >
          {body}
        </Link>
      )}
    </li>
  );
}

/** Figma "Nội dung khoá" (57:469): one card per chapter; locked chapters show why and cannot be opened. */
export function ChapterList({
  courseSlug,
  chapters,
  currentLessonId,
}: {
  courseSlug: string;
  chapters: Chapter[];
  currentLessonId: string | null;
}) {
  const { locale } = useLocale();
  const copy = getAcademyCopy(locale).chapters;
  return (
    <ol className="flex flex-col gap-6">
      {chapters.map((ch) => {
        const label = chapterLabel(ch, copy);
        const locked = ch.status === "locked";
        return (
          <li key={ch.id}>
            <section
              aria-labelledby={`chapter-${ch.id}`}
              className="flex flex-col gap-3 rounded-xl border border-line-subtle bg-surface p-3 pt-5 md:pt-6"
            >
              <header className="flex flex-col gap-1 px-3 md:flex-row md:items-baseline md:justify-between md:gap-4">
                <h3 id={`chapter-${ch.id}`} className="type-h4 text-fg">
                  {copy.chapterPrefix(ch.number, ch.title)}
                </h3>
                {label && <p className={`type-micro shrink-0 ${label.className}`}>{label.text}</p>}
              </header>
              <ul className="flex flex-col gap-1">
                {ch.lessons.map((l) => (
                  <LessonRow
                    key={l.id}
                    courseSlug={courseSlug}
                    lesson={l}
                    locked={locked}
                    current={!locked && l.id === currentLessonId}
                    copy={copy}
                    locale={locale}
                  />
                ))}
              </ul>
            </section>
          </li>
        );
      })}
    </ol>
  );
}
