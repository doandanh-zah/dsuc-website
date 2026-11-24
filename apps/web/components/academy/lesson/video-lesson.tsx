"use client";

import { useState, type ComponentType } from "react";
import { ExternalLinkIcon, FileTextIcon, GithubIcon, GlobeIcon, PlayIcon, type IconProps } from "@/components/ui/icons";
import { videoEmbed, type Resource, type VideoContent } from "@/lib/academy/lesson";
import { useLocale } from "@/lib/i18n";
import { getAcademyCopy } from "@/lib/i18n/academy";
import { EXTERNAL_LINK_PROPS } from "@/lib/links";

const RESOURCE_ICONS: Record<Resource["kind"], ComponentType<IconProps>> = {
  pdf: FileTextIcon,
  github: GithubIcon,
  link: GlobeIcon,
};

/** Poster first; the player (YouTube / Vimeo iframe or <video>) loads only when the user presses play. */
export function VideoPlayer({ content, title }: { content: VideoContent; title: string }) {
  const { locale } = useLocale();
  const copy = getAcademyCopy(locale).lesson;
  const embed = videoEmbed(content.video_url);
  const [playing, setPlaying] = useState(false);
  const poster = content.poster_url ?? (embed.kind === "iframe" ? embed.thumbnail : null);
  const frame = "relative aspect-video w-full overflow-hidden rounded-xl border border-line bg-surface shadow-glow-blue-m";

  if (content.video_url === "about:blank") {
    return (
      <div className={frame}>
        <p role="status" className="type-body-s absolute inset-0 flex items-center justify-center p-6 text-center text-soft">
          {copy.videoUnavailable}
        </p>
      </div>
    );
  }

  if (playing && embed.kind === "iframe") {
    return (
      <div className={frame}>
        <iframe
          src={embed.src}
          title={`Video: ${title}`}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="absolute inset-0 size-full"
        />
      </div>
    );
  }
  if (playing && embed.kind === "file") {
    return (
      <div className={frame}>
        {/* Mentor videos have no caption track yet. */}
        <video src={embed.src} poster={poster ?? undefined} controls autoPlay className="absolute inset-0 size-full bg-bg" />
      </div>
    );
  }
  const button = (
    <span className="flex size-[60px] items-center justify-center rounded-full bg-accent text-on-accent shadow-glow-yellow transition-transform group-hover:scale-105 md:size-[72px]">
      <PlayIcon size={28} />
    </span>
  );
  return (
    <div className={frame}>
      {poster && (
        // Poster comes from the image host or YouTube, so a plain <img>.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={poster} alt="" className="absolute inset-0 size-full object-cover opacity-70" />
      )}
      {embed.kind === "link" ? (
        <a
          href={embed.src}
          {...EXTERNAL_LINK_PROPS}
          className="group absolute inset-0 flex flex-col items-center justify-center gap-3"
          aria-label={copy.openVideoAria(title)}
        >
          {button}
          <span className="type-micro inline-flex items-center gap-1.5 rounded-sm bg-overlay px-3 py-1.5 text-fg">
            {copy.openVideo} <ExternalLinkIcon size={12} />
          </span>
        </a>
      ) : (
        <button
          type="button"
          onClick={() => setPlaying(true)}
          className="group absolute inset-0 flex items-center justify-center"
          aria-label={copy.playVideoAria(title)}
        >
          {button}
        </button>
      )}
    </div>
  );
}

/** Figma "Học bài · Video" (65:557 / 65:728): player, then summary and resources tabs. */
export function VideoLesson({ content, title }: { content: VideoContent; title: string }) {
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
      <VideoPlayer key={content.video_url} content={content} title={title} />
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
