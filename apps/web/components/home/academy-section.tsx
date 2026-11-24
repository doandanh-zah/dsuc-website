"use client";

import Link from "next/link";
import { useState } from "react";
import { CourseCard, CourseCover } from "@/components/academy/course-card";
import { Button, buttonClass } from "@/components/ui/button";
import { ArrowRightIcon, PlayIcon } from "@/components/ui/icons";
import { ProgressBar } from "@/components/ui/progress-bar";
import { formatDuration } from "@/lib/academy/format";
import {
  HOME_PATHS,
  courseHref,
  currentCourse,
  parseCourses,
  parseLearning,
  type LearningItem,
} from "@/lib/api/home";
import { useApiData } from "@/lib/api/use-api-data";
import { useLocale } from "@/lib/i18n";
import { getHomeCopy } from "@/lib/i18n/home";

const COURSE_LIMIT = 3;
const coursesPath = HOME_PATHS.courses(COURSE_LIMIT);

function ContinueCard({ item }: { item: LearningItem }) {
  const { locale } = useLocale();
  const copy = getHomeCopy(locale).academy;
  const { course, next_lesson: lesson } = item;
  const eyebrow = [copy.continueLabel, lesson?.number && copy.lessonOf(lesson.number, course.lesson_count)]
    .filter(Boolean)
    .join(" · ");
  const lessonMeta = lesson
    ? `${lesson.title} · ${lesson.kind === "video" ? copy.video : copy.reading}${
        lesson.duration_minutes ? ` ${formatDuration(lesson.duration_minutes, locale)}` : ""
      }`
    : null;

  return (
    <article className="flex flex-col gap-5 overflow-hidden rounded-xl border border-line bg-surface p-4 shadow-glow-blue-m md:flex-row md:items-center md:gap-8 md:p-6">
      <CourseCover src={course.cover_url} className="h-[184px] shrink-0 rounded-lg md:h-[210px] md:w-[360px]" />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-3">
        <p className="type-micro text-[var(--accent-text)]">{eyebrow}</p>
        <h3 className="type-h3 text-fg">{course.title}</h3>
        {lessonMeta && <p className="type-body-s text-soft">{lessonMeta}</p>}
        <ProgressBar value={item.progress} className="w-full" />
        <Link
          href={courseHref(course)}
          className={buttonClass("secondary", "m", "mt-1")}
          aria-label={copy.continueAria(course.title)}
        >
          {copy.continueBtn}
          <PlayIcon />
        </Link>
      </div>
    </article>
  );
}

function CardsSkeleton({ label }: { label: string }) {
  return (
    <div aria-busy="true" aria-label={label} className="flex flex-col gap-6">
      <div className="h-[260px] animate-pulse rounded-xl bg-skeleton" />
      <div className="grid gap-6 md:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-[345px] animate-pulse rounded-xl bg-skeleton max-md:[&:not(:first-child)]:hidden" />
        ))}
      </div>
    </div>
  );
}

/** Figma "2 · Lối vào Academy" (45:765): resume the latest course, then three courses. */
export function AcademySection({ id }: { id: string }) {
  const { locale } = useLocale();
  const copy = getHomeCopy(locale).academy;
  const [attempt, setAttempt] = useState(0);
  const learning = useApiData(HOME_PATHS.myLearning, parseLearning, true, attempt);
  const courses = useApiData(coursesPath, parseCourses, true, attempt);

  const items = learning.data ?? [];
  const resume = currentCourse(items);
  const progressById = new Map(items.map((i) => [i.course.id, i.progress]));
  const list = courses.data ?? [];
  const loading = learning.loading || courses.loading;
  const error = learning.error ?? courses.error;
  const empty = !loading && !resume && list.length === 0;

  return (
    <section
      id={id}
      aria-labelledby="home-academy-title"
      className="relative isolate overflow-hidden bg-bg px-4 py-16 md:px-[120px] md:py-[120px]"
    >
      <div
        aria-hidden="true"
        className="halo top-[60px] left-[-200px] -z-10"
        style={{ width: "calc(500px + 400 * var(--fluid))", height: "calc(460px + 240 * var(--fluid))" }}
      />
      <div className="mx-auto flex max-w-[1200px] flex-col gap-6 md:gap-10">
        <div className="flex flex-col items-start gap-4 md:flex-row md:items-end md:justify-between">
          <div className="flex flex-col gap-3">
            <p className="type-micro text-[var(--accent-text)]">{copy.eyebrow}</p>
            <h2 id="home-academy-title" className="type-display-m text-fg">
              {copy.title}
            </h2>
          </div>
          <Link href="/academy" className={buttonClass("secondary", "m")}>
            {copy.allCourses}
            <ArrowRightIcon />
          </Link>
        </div>

        {loading ? (
          <CardsSkeleton label={copy.loadingAria} />
        ) : empty && !error ? (
          <div className="rounded-xl border border-line-subtle bg-surface p-6 md:p-8">
            <h3 className="type-h4 text-fg">{copy.emptyTitle}</h3>
            <p className="type-body-s mt-2 text-soft">
              {copy.emptyBody}
            </p>
          </div>
        ) : (
          <>
            {error && (
              <div role="alert" className="flex flex-col items-start gap-3 rounded-xl border border-line-subtle bg-surface p-6 md:p-8">
                <h3 className="type-h4 text-fg">{copy.errorTitle}</h3>
                <p className="type-body-s text-soft">{error.message}</p>
                <Button variant="secondary" size="s" onClick={() => setAttempt((n) => n + 1)}>
                  {copy.retry}
                </Button>
              </div>
            )}
            {resume && <ContinueCard item={resume} />}
            {list.length > 0 && (
              <ul className="-mx-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-3 md:gap-6 md:overflow-visible md:px-0 md:pb-0">
                {list.map((course) => (
                  <li key={course.id} className="flex w-[280px] shrink-0 snap-start md:w-auto">
                    <CourseCard course={course} progress={progressById.get(course.id)} className="w-full" />
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </section>
  );
}
