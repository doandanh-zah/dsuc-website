"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, buttonClass } from "@/components/ui/button";
import { ArrowRightIcon, AwardIcon, BookOpenIcon, CheckCircleIcon, ClockIcon, CloseIcon, UnlockIcon } from "@/components/ui/icons";
import { lessonHref, type LessonKind } from "@/lib/academy/catalog";
import { formatClock, lessonsToReview, type TestInfo, type TestResult } from "@/lib/academy/test";
import { getAcademyCopy, useLocale, type Locale } from "@/lib/i18n";

function timeOfDay(iso: string, locale: Locale): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString(locale === "en" ? "en-US" : "vi-VN", { hour: "2-digit", minute: "2-digit" });
}

/** Figma "Bài test · Kết quả đạt / chưa đạt" (84:4258 / 84:4446, 84:4350 / 84:4524). */
export function TestResultView({
  info,
  result,
  now,
  onRetry,
  busy,
}: {
  info: TestInfo;
  result: TestResult;
  now: number;
  onRetry: () => void;
  busy: boolean;
}) {
  const { locale } = useLocale();
  const copy = getAcademyCopy(locale);
  const t = copy.test;
  const [onlyWrong, setOnlyWrong] = useState(false);
  const courseHref = `/academy/${encodeURIComponent(info.course_slug)}`;
  const toReview = lessonsToReview(result.review);
  const review = onlyWrong ? result.review.filter((r) => !r.correct) : result.review;
  const waitSeconds = result.next_attempt_at ? (Date.parse(result.next_attempt_at) - now) / 1000 : 0;
  const first = result.unlocked?.first_lesson;
  const nextHref = first ? lessonHref(info.course_slug, { id: first.id, kind: first.kind as LessonKind }) : courseHref;
  const chapterStart = toReview[0]?.lesson ?? null;

  return (
    <div className="mx-auto flex w-full max-w-[800px] flex-col gap-5 md:gap-6">
      <section
        aria-labelledby="test-score"
        className={`flex flex-col items-center gap-4 rounded-2xl border bg-surface px-5 py-8 text-center md:px-10 md:py-10 ${
          result.passed ? "border-accent shadow-glow-yellow" : "border-line"
        }`}
      >
        <p
          className={`type-micro inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 ${
            result.passed ? "border-success/60 text-[var(--success-text)]" : "border-danger/60 bg-danger/10 text-danger"
          }`}
        >
          {result.passed ? <CheckCircleIcon size={14} /> : <CloseIcon size={14} />}
          {result.passed ? t.passed : t.failed}
        </p>
        <h1 id="test-score" className={`font-display text-[72px] leading-none font-bold md:text-[96px] ${result.passed ? "text-accent" : "text-fg"}`}>
          {result.percent}%<span className="sr-only">, {info.title}</span>
        </h1>
        <p className="type-body-m text-soft">
          {result.passed
            ? t.passedSummary(result.score, result.total, result.pass_percent, formatClock(result.duration_seconds))
            : t.failedSummary(result.score, result.total, result.pass_percent, result.attempt_number, result.max_attempts)}
        </p>
        {result.auto_submitted && <p className="type-micro text-[var(--warning)]">{t.autoSubmittedNotice}</p>}
        <div
          role="progressbar"
          aria-label={t.scoreProgressAria}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={result.percent}
          className="relative h-2 w-full overflow-hidden rounded-full bg-surface-hover"
        >
          <div className={`h-full rounded-full ${result.passed ? "bg-accent" : "bg-danger"}`} style={{ width: `${result.percent}%` }} />
          <div aria-hidden="true" className="absolute top-0 h-full w-0.5 bg-soft" style={{ left: `${result.pass_percent}%` }} />
        </div>
      </section>

      {result.passed ? (
        <div className="grid gap-4 md:grid-cols-2">
          {result.unlocked ? (
            <div className="flex flex-col items-start gap-3 rounded-xl border border-line-subtle bg-surface p-5">
              <UnlockIcon size={20} className="text-accent" />
              <h2 className="type-h4 text-fg">{t.unlockedChapter(result.unlocked.chapter_number)}</h2>
              <p className="type-body-s text-soft">
                {result.unlocked.title} · {t.lessonCount(result.unlocked.lesson_count)}
              </p>
              <Link href={nextHref} className={buttonClass("secondary", "s")}>
                {t.continueBtn}
                <ArrowRightIcon size={14} />
              </Link>
            </div>
          ) : null}
          <div className={`flex flex-col items-start gap-3 rounded-xl border border-line-subtle bg-surface p-5 ${result.unlocked ? "" : "md:col-span-2"}`}>
            <AwardIcon size={20} className="text-accent" />
            <h2 className="type-h4 text-fg">{t.certInfoTitle}</h2>
            <p className="type-body-s text-soft">
              {t.certInfoBody}
            </p>
            <Link href={courseHref} className={buttonClass("secondary", "s")}>
              {copy.lesson.backToCoursePage}
              <ArrowRightIcon size={14} />
            </Link>
          </div>
        </div>
      ) : (
        <>
          {toReview.length > 0 && (
            <section aria-labelledby="on-lai" className="flex flex-col gap-3 rounded-xl border border-line-subtle bg-surface p-4 md:p-5">
              <h2 id="on-lai" className="type-h4 text-fg">
                {t.reviewLessonsHeading}
              </h2>
              <ul className="flex flex-col gap-2">
                {toReview.map((r) => (
                  <li key={r.lesson.id}>
                    <Link
                      href={lessonHref(info.course_slug, { id: r.lesson.id, kind: "reading" })}
                      className="type-body-s flex items-center gap-3 rounded-lg border border-line-subtle bg-bg px-3 py-3 text-fg transition-colors hover:border-line"
                    >
                      <BookOpenIcon size={16} className="text-[var(--link)]" />
                      <span className="min-w-0 flex-1">
                        {r.lesson.number} {r.lesson.title}
                      </span>
                      <span className="type-micro shrink-0 text-danger">
                        {t.wrongOfTotal(r.wrong, r.total)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <p className="type-body-s flex items-start gap-3 rounded-xl border border-[var(--warning)] bg-[var(--warning-bg)] px-4 py-3 text-fg">
            <ClockIcon size={18} className="mt-0.5 text-[var(--warning)]" />
            {result.attempts_left > 0
              ? t.attemptsLeftNotice(
                  result.attempts_left,
                  result.next_attempt_at ? t.cooldownAt(info.cooldown_minutes, timeOfDay(result.next_attempt_at, locale)) : "",
                )
              : t.noAttemptsLeftNotice}
          </p>
        </>
      )}

      <section aria-labelledby="xem-lai" className="flex flex-col gap-3 rounded-xl border border-line-subtle bg-surface p-4 md:p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="xem-lai" className="type-h4 text-fg">
            {t.reviewAnswersHeading}
          </h2>
          <button
            type="button"
            aria-pressed={onlyWrong}
            onClick={() => setOnlyWrong((v) => !v)}
            className="type-micro text-[var(--link)] transition-colors hover:text-fg aria-pressed:text-accent"
          >
            {onlyWrong ? t.showAll : t.onlyWrong}
          </button>
        </div>
        {review.length === 0 ? (
          <p className="type-body-s text-soft">{t.noWrongAnswers}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {review.map((r) => (
              <li key={r.question_id} className="flex flex-col gap-1.5 rounded-lg border border-line-subtle bg-bg px-3 py-3 md:px-4">
                <p className="type-body-s flex items-start gap-2.5 text-fg">
                  {r.correct ? (
                    <CheckCircleIcon size={16} className="mt-0.5 text-success" />
                  ) : (
                    <CloseIcon size={16} className="mt-0.5 text-danger" />
                  )}
                  <span>
                    {t.questionPrefix(r.number)}
                    {r.prompt}
                    <span className="sr-only">{r.correct ? t.correctSr : t.wrongSr}</span>
                  </span>
                </p>
                {!r.correct && (
                  <p className="type-micro pl-[26px] text-dim">
                    {t.yourChoiceLabel(
                      Array.isArray(r.your_answer) ? (r.your_answer.length ? r.your_answer.join(", ") : t.blankAnswer) : (r.your_answer ?? t.blankAnswer),
                      Array.isArray(r.correct_answer) ? (r.correct_answer.length ? r.correct_answer.join(", ") : "—") : (r.correct_answer ?? "—"),
                    )}
                    {r.explanation ? `. ${r.explanation}` : ""}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="flex flex-col-reverse gap-3 md:flex-row md:justify-end">
        {result.passed ? (
          <>
            <Link href={courseHref} className={buttonClass("secondary", "m")}>
              {copy.lesson.backToCourse}
            </Link>
            {result.unlocked && (
              <Link href={nextHref} className={buttonClass("primary", "m")}>
                {t.studyChapter(result.unlocked.chapter_number)}
                <ArrowRightIcon size={16} />
              </Link>
            )}
          </>
        ) : (
          <>
            <Link
              href={chapterStart ? lessonHref(info.course_slug, { id: chapterStart.id, kind: "reading" }) : courseHref}
              className={buttonClass("secondary", "m")}
            >
              {t.reviewChapter(info.chapter.number)}
            </Link>
            {result.attempts_left > 0 &&
              (waitSeconds > 0 ? (
                <Button variant="primary" disabled>
                  {t.retryAfter(formatClock(waitSeconds))}
                </Button>
              ) : (
                <Button onClick={onRetry} disabled={busy}>
                  {t.retryTest}
                  <ArrowRightIcon size={16} />
                </Button>
              ))}
          </>
        )}
      </div>
    </div>
  );
}
