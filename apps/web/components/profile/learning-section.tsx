"use client";

import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { ArrowRightIcon } from "@/components/ui/icons";
import { ProgressBar } from "@/components/ui/progress-bar";
import { MY_CERTIFICATES_PATH, certificateFor, parseMyCertificates, verifyHref } from "@/lib/academy/certificate";
import { HOME_PATHS, courseHref, parseLearning, type LearningItem } from "@/lib/api/home";
import { useApiData } from "@/lib/api/use-api-data";
import { useLocale } from "@/lib/i18n";
import { getProfileCopy, type ProfileCopy } from "@/lib/i18n/profile";

function statusText(item: LearningItem, copy: ProfileCopy["learning"]): { text: string; done: boolean } {
  if (item.progress >= 100) return { text: copy.certified, done: true };
  if (item.progress <= 0) return { text: copy.notStarted, done: false };
  const lesson = item.next_lesson?.number;
  return { text: lesson ? copy.lessonOf(lesson, item.course.lesson_count) : copy.inProgress, done: false };
}

/** Figma "section/Tiến độ học" (49:1073): one row per started course. */
export function LearningSection() {
  const { locale } = useLocale();
  const copy = getProfileCopy(locale).learning;
  const { data, loading, error } = useApiData(HOME_PATHS.myLearning, parseLearning);
  const items = data ?? [];
  // Certificate codes come from GET /me/certificates (contract `Certificate.id`), matched by course slug.
  const { data: certs } = useApiData(MY_CERTIFICATES_PATH, parseMyCertificates, items.some((i) => i.progress >= 100));

  return (
    <section aria-labelledby="learning-title" className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-4">
        <h2 id="learning-title" className="type-h2 text-fg">
          {copy.title}
        </h2>
        <Link href="/academy" className={buttonClass("ghost", "s")}>
          {copy.openAcademy}
          <ArrowRightIcon size={16} />
        </Link>
      </div>
      {loading ? (
        <div aria-busy="true" aria-label={copy.loadingAria} className="h-[210px] animate-pulse rounded-lg bg-skeleton" />
      ) : error ? (
        <p className="type-body-s rounded-lg border border-line-subtle bg-surface p-4 text-soft">
          {copy.error}
        </p>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-line-subtle bg-surface p-5">
          <p className="type-label-s text-fg">{copy.emptyTitle}</p>
          <p className="type-body-s mt-1 text-soft">{copy.emptyBody}</p>
        </div>
      ) : (
        <ul className="overflow-hidden rounded-lg border border-line-subtle">
          {items.map((item) => {
            const status = statusText(item, copy);
            const cert = certificateFor(certs, item.course.slug);
            return (
              <li
                key={item.course.id}
                className="flex items-center gap-4 border-line-subtle bg-bg px-4 py-4 not-first:border-t"
              >
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <Link href={courseHref(item.course)} className="text-[15px] leading-[1.3] font-medium text-fg hover:text-accent">
                    {item.course.title}
                  </Link>
                  {status.done && cert ? (
                    <Link
                      href={verifyHref(cert.code)}
                      className="type-micro self-start text-[var(--success-text)] underline-offset-4 hover:underline"
                    >
                      {status.text} · {copy.viewCertificate}
                    </Link>
                  ) : (
                    <p className={`type-micro ${status.done ? "text-[var(--success-text)]" : "text-dim"}`}>{status.text}</p>
                  )}
                </div>
                <div className="flex shrink-0 items-center gap-4">
                  <ProgressBar value={item.progress} showMeta={false} label={copy.progressAria(item.course.title)} className="w-[72px]" />
                  <span className={`type-label-s w-10 text-right ${status.done ? "text-[var(--success-text)]" : "text-fg"}`}>
                    {item.progress}%
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
