"use client";

import { Children, isValidElement, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { CinemaPlayer } from "@/components/academy/lesson/cinema-player";
import { CodePanel, type CodeFocus } from "@/components/academy/lesson/code-panel";
import { useLocale } from "@/lib/i18n";
import { getAcademyCopy } from "@/lib/i18n/academy";
import { EXTERNAL_LINK_PROPS } from "@/lib/links";
import {
  formatTimestampMs,
  markdownHeadings,
  parseLineRef,
  parseMediaRef,
  safeUrl,
  slugify,
  type LineRef,
  type ReadingContent,
} from "@/lib/academy/lesson";

function textOf(node: ReactNode): string {
  return Children.toArray(node)
    .map((c) => (typeof c === "string" || typeof c === "number" ? String(c) : isValidElement<{ children?: ReactNode }>(c) ? textOf(c.props.children) : ""))
    .join("");
}

const REMARK_PLUGINS = [remarkGfm];

/** Markdown elements in DSUC type styles. Raw HTML in the markdown is never rendered (react-markdown default + skipHtml). */
function markdownComponents(
  onLineRef: (ref: LineRef) => void,
  viewInCodeSr: string,
  onMediaRef: (mediaId: string) => void,
  jumpToMediaSr: string,
): Components {
  return {
    h2: ({ children }) => (
      <h2 id={slugify(textOf(children))} className="type-h4 mt-2 scroll-mt-24 text-fg first:mt-0">
        {children}
      </h2>
    ),
    h3: ({ children }) => <h3 className="type-label-s mt-1 text-fg">{children}</h3>,
    p: ({ children }) => <p className="type-body-l text-soft">{children}</p>,
    ul: ({ children, className }) => {
      const isTaskList = className?.includes("contains-task-list");
      return (
        <ul className={`type-body-l flex flex-col gap-1.5 text-soft ${isTaskList ? "list-none pl-1" : "list-disc pl-6 marker:text-dim"}`}>
          {children}
        </ul>
      );
    },
    ol: ({ children }) => <ol className="type-body-l flex list-decimal flex-col gap-1.5 pl-6 text-soft marker:text-dim">{children}</ol>,
    strong: ({ children }) => <strong className="font-semibold text-fg">{children}</strong>,
    del: ({ children }) => <del className="text-dim line-through">{children}</del>,
    blockquote: ({ children }) => (
      <blockquote className="flex flex-col gap-2 rounded-lg border border-[var(--blue-hover)]/50 bg-[var(--blue-muted)] px-4 py-3 [&_p]:text-[15px] [&_p]:text-fg">
        {children}
      </blockquote>
    ),
    table: ({ children }) => (
      <div className="my-5 max-w-full overflow-x-auto rounded-lg border border-line">
        <table className="w-full border-collapse text-left type-body-s">{children}</table>
      </div>
    ),
    thead: ({ children }) => <thead className="border-b border-line bg-surface-selected">{children}</thead>,
    tbody: ({ children }) => <tbody className="divide-y divide-line-subtle">{children}</tbody>,
    tr: ({ children }) => <tr className="transition-colors hover:bg-surface-hover/50">{children}</tr>,
    th: ({ children, style }) => (
      <th style={style} className="type-label-s whitespace-nowrap px-3.5 py-2.5 font-semibold text-fg">
        {children}
      </th>
    ),
    td: ({ children, style }) => (
      <td style={style} className="px-3.5 py-2.5 align-top text-soft">
        {children}
      </td>
    ),
    input: ({ type, checked }) =>
      type === "checkbox" ? (
        <input
          type="checkbox"
          checked={Boolean(checked)}
          disabled
          readOnly
          aria-label={checked ? "Đã hoàn thành" : "Chưa hoàn thành"}
          className="mr-2 inline-block h-4 w-4 rounded-sm border border-line bg-surface align-middle accent-[var(--yellow)]"
        />
      ) : null,
    code: ({ children, className }) =>
      className ? (
        <code className="type-code block overflow-x-auto rounded-lg border border-line-subtle bg-[var(--code-bg)] p-4 text-fg">{children}</code>
      ) : (
        <code className="type-code rounded-sm bg-surface-hover px-1.5 py-0.5 text-[0.9em] text-fg">{children}</code>
      ),
    pre: ({ children }) => <pre className="whitespace-pre">{children}</pre>,
    a: ({ href, children }) => {
      const ref = parseLineRef(href);
      if (ref) {
        return (
          <button
            type="button"
            onClick={() => onLineRef(ref)}
            className="rounded-sm text-[var(--accent-text)] underline decoration-dotted underline-offset-4 hover:decoration-solid"
          >
            {children}
            <span className="sr-only">{viewInCodeSr}</span>
          </button>
        );
      }
      const mediaId = parseMediaRef(href);
      if (mediaId) {
        return (
          <button
            type="button"
            onClick={() => onMediaRef(mediaId)}
            className="rounded-sm text-[var(--accent-text)] underline decoration-dotted underline-offset-4 hover:decoration-solid"
          >
            {children}
            <span className="sr-only">{jumpToMediaSr}</span>
          </button>
        );
      }
      if (href?.startsWith("#")) return <a href={href} className="text-[var(--link)] underline underline-offset-2">{children}</a>;
      const url = safeUrl(href);
      return url ? (
        <a href={url} {...EXTERNAL_LINK_PROPS} className="text-[var(--link)] underline underline-offset-2">
          {children}
        </a>
      ) : (
        <span>{children}</span>
      );
    },
    img: ({ src, alt }) => {
      const url = typeof src === "string" ? safeUrl(src) : null;
      // Lesson images live on the image host.
      // eslint-disable-next-line @next/next/no-img-element
      return url ? <img src={url} alt={alt ?? ""} loading="lazy" className="rounded-lg border border-line-subtle" /> : null;
    },
  };
}

/** Highlights the heading of the section being read. */
function useActiveHeading(ids: string[]): string | null {
  const [active, setActive] = useState<string | null>(ids[0] ?? null);
  useEffect(() => {
    const els = ids.map((id) => document.getElementById(id)).filter((el): el is HTMLElement => el !== null);
    if (!els.length || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) setActive(top.target.id);
      },
      { rootMargin: "-80px 0px -65% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [ids]);
  return active;
}

export function ReadingToc({ markdown, hasQuestions }: { markdown: string; hasQuestions: boolean }) {
  const { locale } = useLocale();
  const copy = getAcademyCopy(locale).lesson;
  const headings = markdownHeadings(markdown);
  const [ids] = useState(() => headings.map((h) => h.id));
  const active = useActiveHeading(ids);
  if (!headings.length && !hasQuestions) return null;
  return (
    <nav aria-label={copy.inThisLesson} className="flex flex-col gap-2">
      <p className="type-micro text-[var(--accent-text)]">{copy.inThisLesson}</p>
      <ul className="flex flex-col gap-1">
        {headings.map((h) => (
          <li key={h.id}>
            <a
              href={`#${h.id}`}
              aria-current={active === h.id ? "location" : undefined}
              className={`type-body-s block rounded-md border-l-2 px-3 py-2 transition-colors ${
                active === h.id ? "border-accent bg-surface-hover text-fg" : "border-line-subtle text-soft hover:text-fg"
              }`}
            >
              {h.title}
            </a>
          </li>
        ))}
        {hasQuestions && (
          <li>
            <a href="#cau-hoi" className="type-body-s block px-0 py-2 text-soft transition-colors hover:text-fg">
              {copy.endQuestions}
            </a>
          </li>
        )}
      </ul>
    </nav>
  );
}

/**
 * The markdown body of a reading lesson with the learner styles (react-markdown, raw HTML skipped).
 * Also used by the Admin preview, which renders it from the draft in the browser.
 */
export function ReadingArticle({
  markdown,
  onLineRef,
  onMediaRef,
  className = "",
}: {
  markdown: string;
  onLineRef?: (ref: LineRef) => void;
  onMediaRef?: (mediaId: string) => void;
  className?: string;
}) {
  const { locale } = useLocale();
  const lessonCopy = getAcademyCopy(locale).lesson;
  const components = useMemo(
    () =>
      markdownComponents(
        onLineRef ?? (() => undefined),
        lessonCopy.viewInCodePanelSr,
        onMediaRef ?? (() => undefined),
        lessonCopy.jumpToMediaSr,
      ),
    [onLineRef, onMediaRef, lessonCopy.viewInCodePanelSr, lessonCopy.jumpToMediaSr],
  );
  return (
    <article className={`flex min-w-0 flex-col gap-5 ${className}`}>
      <Markdown remarkPlugins={REMARK_PLUGINS} components={components} skipHtml>
        {markdown}
      </Markdown>
    </article>
  );
}

/**
 * Figma "Học bài · Đọc + Video nhúng & Phụ đề" (169:1848 / 169:1918): article and sticky code panel
 * side by side from 1024px, plus up to 6 embedded ReadingMediaItem players reusing CinemaPlayer.
 */
export function ReadingLesson({
  content,
  lessonId,
  nextLessonHref,
}: {
  content: ReadingContent;
  lessonId?: string;
  nextLessonHref?: string | null;
}) {
  const { locale } = useLocale();
  const copy = getAcademyCopy(locale).lesson;
  const [focus, setFocus] = useState<CodeFocus | null>(null);
  const [focusedMediaId, setFocusedMediaId] = useState<string | null>(null);

  const onLineRef = useCallback((ref: LineRef) => {
    setFocus((f) => ({ ...ref, seq: (f?.seq ?? 0) + 1 }));
    // Under 1024px the panel sits below the article: bring it into view.
    if (!window.matchMedia("(min-width: 1024px)").matches) {
      document.getElementById("code-panel")?.scrollIntoView({ block: "start" });
    }
  }, []);

  const onMediaRef = useCallback((mediaId: string) => {
    setFocusedMediaId(mediaId);
    const el = document.getElementById(`media-${mediaId}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      el.focus({ preventScroll: true });
    }
  }, []);

  const hasCode = content.files.length > 0;
  const mediaItems = (content.media ?? []).slice(0, 6);

  return (
    <div className="flex flex-col gap-8">
      <div className={hasCode ? "grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:items-start lg:gap-10" : "w-full min-w-0 max-w-[720px]"}>
        <ReadingArticle markdown={content.markdown} onLineRef={onLineRef} onMediaRef={onMediaRef} />
        {hasCode && (
          <div id="code-panel" className="min-w-0 scroll-mt-20 lg:sticky lg:top-[88px]">
            <CodePanel files={content.files} focus={focus} className="max-h-[70vh] lg:max-h-[calc(100vh-112px)]" />
          </div>
        )}
      </div>

      {mediaItems.length > 0 && (
        <section aria-label={copy.readingMediaHeading} className="flex flex-col gap-5">
          <h2 className="type-h4 text-fg">{copy.readingMediaHeading}</h2>
          <div className="flex flex-col gap-6">
            {mediaItems.map((item) => {
              const isHighlighted = focusedMediaId === item.id;
              return (
                <div
                  key={item.id}
                  id={`media-${item.id}`}
                  data-media-id={item.id}
                  tabIndex={-1}
                  className={`flex scroll-mt-24 flex-col gap-3 rounded-xl border p-4 transition-colors focus:outline-none ${
                    isHighlighted
                      ? "border-[var(--yellow)] bg-surface-selected/40"
                      : "border-line-subtle bg-surface/60"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="type-label-s text-fg">{item.title}</h3>
                    {item.start_seconds != null && item.end_seconds != null && (
                      <span className="type-micro rounded bg-surface-hover px-2 py-0.5 text-soft">
                        {copy.segmentRangeBadge(
                          formatTimestampMs(item.start_seconds * 1000),
                          formatTimestampMs(item.end_seconds * 1000),
                        )}
                      </span>
                    )}
                  </div>
                  <CinemaPlayer
                    key={`${lessonId ?? ""}:${item.id}:${item.video_url}:${item.video_asset_id ?? ""}`}
                    lessonId={lessonId}
                    mediaId={item.id}
                    title={item.title}
                    videoUrl={item.video_url}
                    posterUrl={item.poster_url}
                    videoAssetId={item.video_asset_id ?? null}
                    startSeconds={item.start_seconds ?? null}
                    endSeconds={item.end_seconds ?? null}
                    subtitleSummaries={item.subtitles}
                    nextLessonHref={nextLessonHref ?? null}
                    defaultTranscriptOpen={false}
                  />
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
