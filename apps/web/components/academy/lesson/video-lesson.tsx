"use client";

import { useState, type ComponentType } from "react";
import { CinemaPlayer } from "@/components/academy/lesson/cinema-player";
import { ExternalLinkIcon, FileTextIcon, GithubIcon, GlobeIcon, type IconProps } from "@/components/ui/icons";
import { type Resource, type VideoContent } from "@/lib/academy/lesson";
import { useLocale } from "@/lib/i18n";
import { getAcademyCopy } from "@/lib/i18n/academy";
import { EXTERNAL_LINK_PROPS } from "@/lib/links";

const RESOURCE_ICONS: Record<Resource["kind"], ComponentType<IconProps>> = {
  pdf: FileTextIcon,
  github: GithubIcon,
  link: GlobeIcon,
};

/** Poster first; delegates to the shared CinemaPlayer with subtitle & transcript support. */
export function VideoPlayer({
  content,
  title,
  lessonId,
  nextLessonHref,
}: {
  content: VideoContent;
  title: string;
  lessonId?: string;
  nextLessonHref?: string | null;
}) {
  return (
    <CinemaPlayer
      lessonId={lessonId}
      title={title}
      videoUrl={content.video_url}
      posterUrl={content.poster_url}
      videoAssetId={content.video_asset_id ?? null}
      startSeconds={content.start_seconds ?? null}
      endSeconds={content.end_seconds ?? null}
      subtitleSummaries={content.subtitles}
      nextLessonHref={nextLessonHref ?? null}
      defaultTranscriptOpen
    />
  );
}

/** Figma "Học bài · Video + Phụ đề" (169:1703 / 169:1777): cinema player, subtitle & transcript, summary and resources tabs. */
export function VideoLesson({
  content,
  title,
  lessonId,
  nextLessonHref,
}: {
  content: VideoContent;
  title: string;
  lessonId?: string;
  nextLessonHref?: string | null;
}) {
  const { locale } = useLocale();
  const copy = getAcademyCopy(locale).lesson;
  const [tab, setTab] = useState<"summary" | "resources">("summary");
  const tabs = [
    { key: "summary" as const, label: copy.videoSummaryTab },
    ...(content.resources.length ? [{ key: "resources" as const, label: copy.videoResourcesTab(content.resources.length) }] : []),
  ];
  const showSummary = tab === "summary" && content.summary;

  return (
    <div className="flex flex-col gap-6 md:gap-8">
      <VideoPlayer
        key={`${lessonId ?? ""}:${content.video_url}:${content.video_asset_id ?? ""}:${content.start_seconds ?? ""}:${content.end_seconds ?? ""}`}
        content={content}
        title={title}
        lessonId={lessonId}
        nextLessonHref={nextLessonHref}
      />
      {(content.summary || content.resources.length > 0) && (
        <div className="flex flex-col gap-5">
          <div role="tablist" aria-label={copy.videoTabsAria} className="flex gap-7 border-b border-line-subtle">
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                id={`video-tab-${t.key}`}
                aria-selected={tab === t.key}
                aria-controls="video-tabpanel"
                onClick={() => setTab(t.key)}
                className={`type-micro -mb-px border-b-2 px-0.5 pb-3 transition-colors ${
                  tab === t.key ? "border-accent text-fg" : "border-transparent text-dim hover:text-soft"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div role="tabpanel" id="video-tabpanel" aria-labelledby={`video-tab-${tab}`} className="flex flex-col gap-5">
            {showSummary && <p className="type-body-l text-soft">{content.summary}</p>}
            {content.resources.length > 0 && (
              <ul className="flex flex-col gap-2.5">
                {content.resources.map((r) => {
                  const Icon = RESOURCE_ICONS[r.kind];
                  return (
                    <li key={r.url}>
                      <a
                        href={r.url}
                        {...EXTERNAL_LINK_PROPS}
                        className="type-body-s flex items-center gap-3 rounded-lg border border-line-subtle px-3 py-3 text-fg transition-colors hover:border-line hover:bg-surface-hover"
                      >
                        <Icon size={16} className="text-soft" />
                        <span className="min-w-0 flex-1">{r.title}</span>
                        <ExternalLinkIcon size={14} className="text-dim" />
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
