"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { CourseOutline } from "@/components/academy/lesson/course-outline";
import { TestView } from "@/components/academy/test/test-view";
import { LessonQuestions } from "@/components/academy/lesson/lesson-questions";
import { ReadingLesson, ReadingToc } from "@/components/academy/lesson/reading-lesson";
import { SlideLesson } from "@/components/academy/lesson/slide-lesson";
import { VideoLesson } from "@/components/academy/lesson/video-lesson";
import { ApplyButton } from "@/components/site/apply-button";
import { Button, buttonClass } from "@/components/ui/button";
import { ArrowLeftIcon, ArrowRightIcon, BookOpenIcon, CheckIcon, ChevronDownIcon, LockIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { ACADEMY_PATHS, lessonHref, lessonKindLabel, parseCourseDetail, type CourseDetail } from "@/lib/academy/catalog";
import { LESSON_PATHS, parseLessonDetail, type LessonDetail, type LessonLink } from "@/lib/academy/lesson";
import { ApiError, apiFetch } from "@/lib/api/client";
import { useApiData } from "@/lib/api/use-api-data";
import { useLocale, type Locale } from "@/lib/i18n";
import { getAcademyCopy, type AcademyCopy } from "@/lib/i18n/academy";

export type AcademyRoute =
  | { kind: "lesson"; course: string; lesson: string }
  | { kind: "test"; course: string; test: string };

/** "/academy/<course>/<lesson>" or "/academy/<course>/test/<id>"; null for anything else. */
export function academyRouteFromPath(pathname: string): AcademyRoute | null {
  const parts = pathname.replace(/\/+$/, "").split("/").slice(1);
  if (parts[0] !== "academy") return null;
  try {
    const [course, a, b] = parts.slice(1).map(decodeURIComponent);
    if (parts.length === 3 && course && a) return { kind: "lesson", course, lesson: a };
    if (parts.length === 4 && course && a === "test" && b) return { kind: "test", course, test: b };
  } catch {
    // malformed escape
  }
  return null;
}

function Eyebrow({ lesson, copy, locale }: { lesson: LessonDetail; copy: AcademyCopy["lesson"]; locale: Locale }) {
  const minutes = lesson.duration_minutes && copy.minutes(lesson.duration_minutes);
  const pages = lesson.content.type === "slide" && copy.pages(lesson.content.pages.length);
  const questions = lesson.kind === "quiz" && copy.questions(lesson.questions.length);
  return (
    <p className="type-micro flex flex-wrap gap-x-2 text-dim">
      <span className="text-[var(--accent-text)]">
        {copy.chapterLesson(lesson.chapter.number, lesson.number)}
      </span>
      <span>{[lessonKindLabel(lesson.kind, locale), pages || questions || minutes].filter(Boolean).join(" · ")}</span>
    </p>
  );
}

/** Mobile (and narrow reading layout) course bar: "RUST & ANCHOR · BÀI 2.3 / 12" with the outline below. */
function CourseBar({ course, lessonId, copy, className = "" }: { course: CourseDetail; lessonId: string; copy: AcademyCopy["lesson"]; className?: string }) {
  const [open, setOpen] = useState(false);
  const all = course.chapters.flatMap((c) => c.lessons);
  const position = all.findIndex((l) => l.id === lessonId) + 1;
  return (
    <div className={`border-b border-line-subtle bg-bg ${className}`}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="course-bar-outline"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left md:px-8"
      >
        <BookOpenIcon size={18} className="text-soft" />
        <span className="flex min-w-0 flex-1 flex-col gap-1.5">
          <span className="type-micro truncate text-soft">
            {copy.barPosition(position || "—", all.length, course.title)}
          </span>
          <span aria-hidden="true" className="h-1 overflow-hidden rounded-full bg-surface-hover">
            <span className="block h-full rounded-full bg-accent" style={{ width: `${course.progress ?? 0}%` }} />
          </span>
        </span>
        <span className="sr-only">{copy.outlineSr}</span>
        <ChevronDownIcon size={16} className={`text-soft transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <div id="course-bar-outline" hidden={!open} className="max-h-[60vh] overflow-y-auto px-2 pb-4 md:px-6">
        <CourseOutline course={course} currentId={lessonId} onNavigate={() => setOpen(false)} />
      </div>
    </div>
  );
}

function NavBar({
  lesson,
  completed,
  marking,
  onMark,
  sticky,
  copy,
}: {
  lesson: LessonDetail;
  completed: boolean;
  marking: boolean;
  onMark: () => void;
  sticky: boolean;
  copy: AcademyCopy["lesson"];
}) {
  const linkTo = (l: LessonLink) => lessonHref(lesson.course_slug, l);
  const nextLabel = lesson.next ? (lesson.next.kind === "test" ? lesson.next.title : copy.lessonNum(lesson.next.number)) : null;
  const markButton = (
    <Button variant="secondary" onClick={onMark} disabled={completed || marking} aria-live="polite">
      {completed ? copy.completedBtn : marking ? copy.savingBtn : copy.markCompleteBtn}
      <CheckIcon size={16} />
    </Button>
  );
  return (
    <>
      {/* Mobile: mark as done inline, prev/next pinned to the bottom. */}
      <div className="flex md:hidden [&>button]:w-full">{markButton}</div>
      <nav
        aria-label={copy.lessonNavAria}
        className={`flex items-center justify-between gap-3 border-t border-line-subtle bg-overlay backdrop-blur-[9px] max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-30 max-md:px-4 max-md:py-3 ${
          sticky ? "md:sticky md:bottom-0 md:z-30 md:-mx-8 md:px-8 md:py-4" : "md:bg-transparent md:pt-6 md:backdrop-blur-none"
        }`}
      >
        {lesson.prev ? (
          <Link href={linkTo(lesson.prev)} className={buttonClass("ghost", "m", "max-md:px-3")} aria-label={copy.prevAria(lesson.prev.title)}>
            <ArrowLeftIcon size={16} />
            <span className="max-md:hidden">{copy.prevLesson}</span>
            <span className="md:hidden">{copy.prevShort}</span>
          </Link>
        ) : (
          <span />
        )}
        <div className="max-md:hidden">{markButton}</div>
        {lesson.next ? (
          <Link
            href={linkTo(lesson.next)}
            className={buttonClass("primary", "m", "min-w-0 max-md:px-4")}
            aria-label={copy.nextAria(lesson.next.title)}
          >
            <span className="truncate max-md:hidden">{copy.nextLessonPrefix(nextLabel ?? "")}</span>
            <span className="md:hidden">{copy.nextLessonShort}</span>
            <ArrowRightIcon size={16} />
          </Link>
        ) : (
          <Link href={`/academy/${encodeURIComponent(lesson.course_slug)}`} className={buttonClass("primary", "m", "max-md:px-4")}>
            {copy.backToCourse}
            <ArrowRightIcon size={16} />
          </Link>
        )}
      </nav>
    </>
  );
}

function Message({ title, text, courseSlug, retry, locked, apply, copy }: { title: string; text: string; courseSlug: string | null; retry?: () => void; locked?: boolean; apply?: boolean; copy: AcademyCopy["lesson"] }) {
  return (
    <div className="mx-auto mt-12 flex max-w-[640px] flex-col items-start gap-3 rounded-xl border border-line-subtle bg-surface p-6 md:p-8">
      {locked && <LockIcon size={22} className={apply ? "text-[var(--warning)]" : "text-dim"} />}
      <h1 className="type-h4 text-fg">{title}</h1>
      <p className="type-body-s text-soft">{text}</p>
      <div className="flex flex-wrap items-center gap-3">
        {apply && <ApplyButton fullLabel size="s" />}
        {retry && (
          <Button variant="secondary" size="s" onClick={retry}>
            {copy.retry}
          </Button>
        )}
        <Link href={courseSlug ? `/academy/${encodeURIComponent(courseSlug)}` : "/academy"} className={buttonClass("ghost", "s")}>
          {courseSlug ? copy.backToCoursePage : copy.backToAcademy}
        </Link>
      </div>
    </div>
  );
}

function Skeleton({ label }: { label: string }) {
  return (
    <div aria-busy="true" aria-label={label} className="flex flex-col gap-5 px-4 pt-8 md:px-12">
      <div className="h-4 w-60 animate-pulse rounded bg-skeleton" />
      <div className="h-12 w-3/4 animate-pulse rounded bg-skeleton" />
      <div className="aspect-video w-full max-w-[1024px] animate-pulse rounded-xl bg-skeleton" />
    </div>
  );
}

/** Lesson page: Figma 65:557 (video), 83:1328 (reading split view), 83:1076 (slide), with mobile frames. */
export function LessonView() {
  const { locale } = useLocale();
  const copy = getAcademyCopy(locale).lesson;
  const route = academyRouteFromPath(usePathname());
  const lessonId = route?.kind === "lesson" ? route.lesson : null;
  const courseSlug = route?.course ?? null;

  const [attempt, setAttempt] = useState(0);
  const [courseRev, setCourseRev] = useState(0);
  const lessonPath = lessonId ? LESSON_PATHS.lesson(lessonId) : "";
  const coursePath = courseSlug ? ACADEMY_PATHS.course(courseSlug) : "";
  const lessonData = useApiData(lessonPath, parseLessonDetail, Boolean(lessonId), attempt);
  const courseData = useApiData(coursePath, parseCourseDetail, Boolean(courseSlug), courseRev);

  const [marked, setMarked] = useState<Record<string, boolean>>({});
  const [marking, setMarking] = useState(false);
  const [markError, setMarkError] = useState(false);
  const [outlineOpen, setOutlineOpen] = useState(false);

  if (route?.kind === "test") {
    return (
      <div className="relative isolate px-4 pt-8 pb-20 md:px-12 md:pt-16">
        <div aria-hidden="true" className="halo halo-soft top-[-160px] left-1/2 -z-10 h-[360px] w-[900px] -translate-x-1/2" />
        <TestView courseSlug={route.course} testId={route.test} />
      </div>
    );
  }
  if (!lessonId) return <Message title={copy.notFoundTitle} text={copy.invalidPathBody} courseSlug={null} copy={copy} />;

  const err = lessonData.error;
  if (err instanceof ApiError && err.status === 403) {
    if (err.code === "members_only") {
      return <Message locked apply title={copy.memberOnlyTitle} text={copy.memberOnlyBody} courseSlug={courseSlug} copy={copy} />;
    }
    return <Message locked title={copy.lockedTitle} text={err.message || copy.lockedFallback} courseSlug={courseSlug} copy={copy} />;
  }
  if (err instanceof ApiError && err.status === 404) {
    return <Message title={copy.notFoundTitle} text={copy.notFoundBody} courseSlug={courseSlug} copy={copy} />;
  }
  if (lessonData.loading) return <Skeleton label={copy.loadingAria} />;
  const lesson = lessonData.data;
  if (err || !lesson) {
    return <Message title={copy.loadErrorTitle} text={copy.loadErrorBody} courseSlug={courseSlug} retry={() => setAttempt((n) => n + 1)} copy={copy} />;
  }
  if (lesson.course_slug !== courseSlug) {
    return <Message title={copy.notFoundTitle} text={copy.wrongCourseBody} courseSlug={courseSlug} copy={copy} />;
  }

  const course = courseData.data;
  const completed = lesson.completed || Boolean(marked[lesson.id]);
  const isReading = lesson.content.type === "reading";

  const mark = async () => {
    setMarking(true);
    setMarkError(false);
    try {
      await apiFetch(LESSON_PATHS.complete(lesson.id), { method: "POST" });
      setMarked((m) => ({ ...m, [lesson.id]: true }));
      setCourseRev((n) => n + 1);
    } catch {
      setMarkError(true);
    } finally {
      setMarking(false);
    }
  };

  const header = (
    <header className="flex flex-col gap-3 md:gap-4">
      <Eyebrow lesson={lesson} copy={copy} locale={locale} />
      <h1 className="type-h1 text-fg">{lesson.title}</h1>
    </header>
  );

  const questions = (
    <LessonQuestions key={lesson.id} lessonId={lesson.id} questions={lesson.questions} initialAnswers={lesson.answers} />
  );

  const nav = (
    <>
      {markError && (
        <p role="alert" className="type-body-s text-danger">
          {copy.markError}
        </p>
      )}
      <NavBar lesson={lesson} completed={completed} marking={marking} onMark={mark} sticky={isReading} copy={copy} />
    </>
  );

  // Placeholder rows keep the layout steady while the course outline loads.
  const outline = course ? (
    <CourseOutline course={course} currentId={lesson.id} />
  ) : (
    <div aria-hidden="true" className="flex flex-col gap-3 px-2">
      {[0, 1, 2, 3, 4].map((i) => (
        <div key={i} className="h-12 animate-pulse rounded-lg bg-skeleton" />
      ))}
    </div>
  );

  const nextHref = lesson.next ? lessonHref(lesson.course_slug, lesson.next) : null;

  if (isReading && lesson.content.type === "reading") {
    const content = lesson.content;
    return (
      <div className="flex flex-1 flex-col max-md:pb-[72px]">
        {course && <CourseBar course={course} lessonId={lesson.id} copy={copy} className="xl:hidden" />}
        <div className="flex flex-1 gap-10 px-4 pt-6 md:px-8 md:pt-10 xl:pl-5">
          <aside className="w-[200px] shrink-0 max-xl:hidden">
            <div className="sticky top-[100px] flex flex-col gap-5">
              <button
                type="button"
                onClick={() => setOutlineOpen(true)}
                className="type-micro inline-flex items-center gap-1.5 self-start text-[var(--link)] transition-colors hover:text-fg"
              >
                <ArrowLeftIcon size={14} />
                {copy.courseOutline}
              </button>
              <ReadingToc markdown={content.markdown} hasQuestions={lesson.questions.length > 0} />
            </div>
          </aside>
          <div className="flex min-w-0 flex-1 flex-col gap-8 md:gap-10">
            {header}
            <ReadingLesson content={content} lessonId={lesson.id} nextLessonHref={nextHref} />
            {questions}
            {nav}
          </div>
        </div>
        <Sheet open={outlineOpen} onClose={() => setOutlineOpen(false)} label={copy.courseOutline} variant="left">
          <div className="h-full overflow-y-auto p-4">{course && <CourseOutline course={course} currentId={lesson.id} onNavigate={() => setOutlineOpen(false)} />}</div>
        </Sheet>
      </div>
    );
  }

  return (
    <div className="flex flex-1 max-md:pb-[72px]">
      <aside className="w-[320px] shrink-0 border-r border-line-subtle max-lg:hidden">
        <div className="sticky top-[75px] max-h-[calc(100vh-75px)] overflow-y-auto px-4 py-6">{outline}</div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        {course && <CourseBar course={course} lessonId={lesson.id} copy={copy} className="lg:hidden" />}
        <div className="mx-auto flex w-full max-w-[1072px] flex-col gap-6 px-4 pt-6 pb-10 md:gap-8 md:px-12 md:pt-10">
          {header}
          {lesson.content.type === "video" && (
            <VideoLesson content={lesson.content} title={lesson.title} lessonId={lesson.id} nextLessonHref={nextHref} />
          )}
          {lesson.content.type === "slide" && <SlideLesson content={lesson.content} title={lesson.title} />}
          {lesson.content.type === "quiz" && lesson.content.intro && <p className="type-body-l text-soft">{lesson.content.intro}</p>}
          {questions}
          {nav}
        </div>
      </div>
    </div>
  );
}
