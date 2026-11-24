"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronRightIcon, DownloadIcon, MaximizeIcon } from "@/components/ui/icons";
import type { SlideContent } from "@/lib/academy/lesson";
import { useLocale } from "@/lib/i18n";
import { getAcademyCopy } from "@/lib/i18n/academy";

const navButton =
  "flex size-9 shrink-0 items-center justify-center rounded-sm border border-line text-fg transition-colors " +
  "hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:border-line-subtle disabled:text-disabled disabled:hover:text-disabled";

const toolButton =
  "type-micro inline-flex h-9 items-center gap-2 rounded-sm border border-line px-3 text-soft transition-colors hover:border-accent hover:text-accent";

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

/** Figma "Học bài · Slide" (83:1076 / 83:1227): one page at a time, ← → keys, F for full screen, thumbnails, PDF. */
export function SlideLesson({ content, title }: { content: SlideContent; title: string }) {
  const { locale } = useLocale();
  const copy = getAcademyCopy(locale).lesson;
  const { pages } = content;
  const [index, setIndex] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const frameRef = useRef<HTMLDivElement>(null);
  const thumbsRef = useRef<HTMLOListElement>(null);
  const total = pages.length;

  const go = useCallback((i: number) => setIndex(Math.min(total - 1, Math.max(0, i))), [total]);

  const toggleFullscreen = useCallback(() => {
    const el = frameRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!total) return;
    const onChange = () => setFullscreen(document.fullscreenElement === frameRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, [total]);

  // Page keys work anywhere on the lesson except while typing an answer.
  useEffect(() => {
    if (!total) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || isTyping(e.target)) return;
      if (e.key === "ArrowRight" || e.key === "PageDown") {
        e.preventDefault();
        setIndex((i) => Math.min(total - 1, i + 1));
      } else if (e.key === "ArrowLeft" || e.key === "PageUp") {
        e.preventDefault();
        setIndex((i) => Math.max(0, i - 1));
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        toggleFullscreen();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [total, toggleFullscreen]);

  useEffect(() => {
    thumbsRef.current?.children[index]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [index]);

  const page = pages[index];

  if (!total) {
    return (
      <div className="flex flex-col gap-4">
        <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-line bg-surface shadow-glow-blue-m">
          <p role="status" className="type-body-s absolute inset-0 flex items-center justify-center p-6 text-center text-soft">
            {copy.slidesUnavailable}
          </p>
        </div>
        {content.pdf_url && (
          <a href={content.pdf_url} download className={`${toolButton} self-start`} aria-label={copy.downloadPdfAria(title)}>
            <DownloadIcon size={14} />
            {copy.downloadPdf}
          </a>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div
        ref={frameRef}
        className={`flex flex-col overflow-hidden border border-line bg-surface ${fullscreen ? "h-full justify-center" : "rounded-xl shadow-glow-blue-m"}`}
      >
        <div className={`relative w-full bg-bg ${fullscreen ? "min-h-0 flex-1" : "aspect-video"}`}>
          {/* Slide pages are images on the image host. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={page.image_url}
            src={page.image_url}
            alt={page.alt || copy.slidePageAlt(index + 1)}
            className="absolute inset-0 size-full object-contain"
          />
          {/* Preload the next page so paging feels instant. */}
          {pages[index + 1] && <link rel="prefetch" as="image" href={pages[index + 1].image_url} />}
        </div>

        <div className="flex flex-col gap-4 border-t border-line-subtle p-3 md:p-4">
          <div className="flex items-center gap-3">
            <button type="button" className={navButton} onClick={() => go(index - 1)} disabled={index === 0} aria-label={copy.prevPageAria}>
              <ChevronRightIcon size={16} className="rotate-180" />
            </button>
            <p className="type-code shrink-0 text-fg" aria-live="polite">
              {copy.pageOf(index + 1, total)}
            </p>
            <button
              type="button"
              className={`${navButton} ${index < total - 1 ? "border-accent text-accent" : ""}`}
              onClick={() => go(index + 1)}
              disabled={index >= total - 1}
              aria-label={copy.nextPageAria}
            >
              <ChevronRightIcon size={16} />
            </button>
            <div aria-hidden="true" className="h-1 min-w-10 flex-1 overflow-hidden rounded-full bg-surface-hover">
              <div className="h-full rounded-full bg-accent" style={{ width: `${((index + 1) / total) * 100}%` }} />
            </div>
            {content.pdf_url && (
              <a href={content.pdf_url} download className={`${toolButton} max-md:hidden`} aria-label={copy.downloadPdfAria(title)}>
                <DownloadIcon size={14} />
                PDF
              </a>
            )}
            <button
              type="button"
              onClick={toggleFullscreen}
              className={`${toolButton} max-md:w-9 max-md:justify-center max-md:px-0`}
              aria-label={fullscreen ? copy.exitFullscreenAria : copy.fullscreenAria}
            >
              <MaximizeIcon size={14} />
              <span className="max-md:hidden">{fullscreen ? copy.exitFullscreen : copy.fullscreen}</span>
            </button>
          </div>

          <ol ref={thumbsRef} aria-label={copy.slidesListAria} className="flex gap-2 overflow-x-auto pb-1 max-md:hidden">
            {pages.map((p, i) => (
              <li key={p.image_url + i} className="shrink-0">
                <button
                  type="button"
                  onClick={() => go(i)}
                  aria-label={copy.slideThumbAria(i + 1, p.alt)}
                  aria-current={i === index ? "true" : undefined}
                  className={`relative flex h-[52px] w-[96px] items-center justify-center overflow-hidden rounded-md border bg-bg transition-colors ${
                    i === index ? "border-accent" : "border-line-subtle hover:border-line"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.image_url} alt="" loading="lazy" className="absolute inset-0 size-full object-cover opacity-35" />
                  <span className={`type-micro relative ${i === index ? "text-accent" : "text-soft"}`}>
                    {String(i + 1).padStart(2, "0")}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <p className="type-micro text-dim">
        {copy.slideShortcutHint}
        {content.pdf_url && (
          <>
            {" "}
            <a href={content.pdf_url} download className="text-[var(--link)] underline-offset-2 hover:underline md:hidden">
              {copy.downloadPdf}
            </a>
          </>
        )}
      </p>
    </div>
  );
}
