"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ExternalLinkIcon, PlayIcon } from "@/components/ui/icons";
import { buttonClass } from "@/components/ui/button";
import {
  formatTimestampMs,
  videoEmbed,
  type LessonSubtitleTrack,
  type LessonSubtitlesResponse,
  type SubtitleCue,
  type SubtitleTrackSummary,
} from "@/lib/academy/lesson";
import {
  fetchLessonSubtitles,
  selectDisplayTracks,
  type SubtitleLangMode,
} from "@/lib/academy/subtitles";
import {
  findActiveCueIndex,
  Html5VideoAdapter,
  loadYouTubeIframeApi,
  SubtitleSyncEngine,
  YouTubeAdapter,
  type PlayerAdapter,
} from "@/lib/academy/player-sync";
import { useLocale } from "@/lib/i18n";
import { getAcademyCopy } from "@/lib/i18n/academy";
import { EXTERNAL_LINK_PROPS } from "@/lib/links";

export type SubtitleFontSize = "sm" | "md" | "lg";
export type Html5DisplayMode = "overlay" | "docked";

export type CinemaPlayerProps = {
  lessonId?: string;
  title: string;
  videoUrl: string;
  posterUrl: string | null;
  videoAssetId?: string | null;
  startSeconds?: number | null;
  endSeconds?: number | null;
  subtitleSummaries?: SubtitleTrackSummary[];
  nextLessonHref?: string | null;
  initialTracks?: LessonSubtitleTrack[];
  testAdapter?: PlayerAdapter | null;
  defaultTranscriptOpen?: boolean;
};

const FONT_PRIMARY: Record<SubtitleFontSize, string> = {
  sm: "text-sm leading-snug",
  md: "text-base leading-snug md:text-[17px]",
  lg: "text-lg leading-snug md:text-xl",
};

const FONT_SECONDARY: Record<SubtitleFontSize, string> = {
  sm: "text-xs leading-snug",
  md: "text-sm leading-snug",
  lg: "text-base leading-snug",
};

function isCueOutsideSegment(
  cue: SubtitleCue,
  startSeconds: number | null | undefined,
  endSeconds: number | null | undefined,
): boolean {
  const minMs = startSeconds != null ? startSeconds * 1000 : 0;
  const maxMs = endSeconds != null ? endSeconds * 1000 : Number.POSITIVE_INFINITY;
  return cue.end_ms <= minMs || cue.start_ms >= maxMs;
}

function normalizeSearch(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .trim();
}

export function CinemaPlayer({
  lessonId,
  title,
  videoUrl,
  posterUrl,
  videoAssetId = null,
  startSeconds = null,
  endSeconds = null,
  subtitleSummaries,
  nextLessonHref = null,
  initialTracks,
  testAdapter = null,
  defaultTranscriptOpen = true,
}: CinemaPlayerProps) {
  const { locale } = useLocale();
  const copy = getAcademyCopy(locale).lesson;
  const embed = useMemo(() => videoEmbed(videoUrl), [videoUrl]);
  const isYouTube = embed.kind === "iframe" && embed.provider === "youtube";
  const isHtml5 = embed.kind === "file";

  const [playing, setPlaying] = useState(Boolean(testAdapter));
  const pendingSeekRef = useRef<number | null>(null);

  // Subtitle tracks state
  const hasSubtitleSource = Boolean(
    (initialTracks && initialTracks.length > 0) ||
    (subtitleSummaries && subtitleSummaries.length > 0) ||
    videoAssetId,
  );
  const [subtitlesData, setSubtitlesData] = useState<LessonSubtitlesResponse | null>(() =>
    initialTracks && initialTracks.length > 0
      ? {
          video_asset_id: videoAssetId ?? "initial",
          clip: false,
          start_seconds: startSeconds,
          end_seconds: endSeconds,
          tracks: initialTracks,
        }
      : null,
  );
  const [subtitlesError, setSubtitlesError] = useState(false);
  const [fetchAttempt, setFetchAttempt] = useState(0);
  const subtitlesLoading = hasSubtitleSource && !subtitlesData && !subtitlesError;

  // User subtitle preferences
  const [langMode, setLangMode] = useState<SubtitleLangMode>("bilingual");
  const [fontSize, setFontSize] = useState<SubtitleFontSize>("md");
  // YouTube is ALWAYS docked; HTML5 defaults to overlay and can toggle Overlay | Docked.
  const [html5Mode, setHtml5Mode] = useState<Html5DisplayMode>("overlay");
  const effectiveDisplayMode: Html5DisplayMode = isYouTube ? "docked" : html5Mode;

  // Sync engine & playback state
  const [currentTimeMs, setCurrentTimeMs] = useState(() => (startSeconds != null && startSeconds > 0 ? startSeconds * 1000 : 0));
  const [segmentEnded, setSegmentEnded] = useState(false);
  const [transcriptOpen, setTranscriptOpen] = useState(defaultTranscriptOpen);
  const [transcriptQuery, setTranscriptQuery] = useState("");

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const ytIframeRef = useRef<HTMLIFrameElement | null>(null);
  const adapterRef = useRef<PlayerAdapter | null>(null);
  const engineRef = useRef<SubtitleSyncEngine | null>(null);

  // Fetch published subtitles when available
  useEffect(() => {
    if (initialTracks && initialTracks.length > 0) return;
    if (!lessonId || !hasSubtitleSource) return;

    const ac = new AbortController();

    fetchLessonSubtitles({
      lessonId,
      videoAssetId,
      clip: false,
      signal: ac.signal,
    })
      .then((res) => {
        if (ac.signal.aborted) return;
        setSubtitlesError(false);
        setSubtitlesData(res.data);
        if (res.data.tracks.length === 1) {
          setLangMode(res.data.tracks[0].lang);
        }
      })
      .catch(() => {
        if (!ac.signal.aborted) setSubtitlesError(true);
      });

    return () => ac.abort();
  }, [lessonId, videoAssetId, hasSubtitleSource, initialTracks, fetchAttempt]);

  const effectiveStartSeconds = startSeconds ?? subtitlesData?.start_seconds ?? null;
  const effectiveEndSeconds = endSeconds ?? subtitlesData?.end_seconds ?? null;

  const ytIframeSrc = useMemo(() => {
    if (!isYouTube) return embed.src;
    try {
      const u = new URL(embed.src);
      u.searchParams.set("controls", "1");
      if (effectiveStartSeconds != null && effectiveStartSeconds > 0) {
        u.searchParams.set("start", String(effectiveStartSeconds));
      }
      if (typeof window !== "undefined" && window.location.origin.startsWith("http")) {
        u.searchParams.set("origin", window.location.origin);
      }
      return u.toString();
    } catch {
      return embed.src;
    }
  }, [embed.src, isYouTube, effectiveStartSeconds]);

  const attachSyncEngine = useCallback(
    (adapter: PlayerAdapter) => {
      engineRef.current?.stop();
      adapterRef.current = adapter;
      const pendingSeek = pendingSeekRef.current;
      const engine = new SubtitleSyncEngine({
        adapter,
        startSeconds: pendingSeek ?? effectiveStartSeconds,
        endSeconds: effectiveEndSeconds,
        onTimeUpdate: (timeMs) => {
          setCurrentTimeMs(timeMs);
        },
        onSegmentEnd: () => {
          setSegmentEnded(true);
        },
      });
      engineRef.current = engine;
      engine.start();
      if (pendingSeek != null) {
        adapter.seekTo(pendingSeek);
        engine.notifySeek(pendingSeek);
        pendingSeekRef.current = null;
      }
    },
    [effectiveStartSeconds, effectiveEndSeconds],
  );

  // Wire testAdapter if provided (unit tests)
  useEffect(() => {
    if (!testAdapter) return;
    attachSyncEngine(testAdapter);
    return () => {
      engineRef.current?.stop();
      engineRef.current = null;
      adapterRef.current = null;
    };
  }, [testAdapter, attachSyncEngine]);

  // Wire HTML5 <video> adapter when playing
  useEffect(() => {
    if (testAdapter || !playing || !isHtml5) return;
    const el = videoRef.current;
    if (!el) return;
    const adapter = new Html5VideoAdapter(el);
    attachSyncEngine(adapter);
    return () => {
      engineRef.current?.stop();
      engineRef.current = null;
      adapter.destroy();
      adapterRef.current = null;
    };
  }, [playing, isHtml5, testAdapter, attachSyncEngine]);

  // Wire YouTube IFrame API adapter when playing
  useEffect(() => {
    if (testAdapter || !playing || !isYouTube) return;
    const iframe = ytIframeRef.current;
    if (!iframe) return;

    let cancelled = false;
    let ytAdapter: YouTubeAdapter | null = null;

    void loadYouTubeIframeApi().then((YT) => {
      if (cancelled || !YT?.Player || !ytIframeRef.current) return;
      try {
        new YT.Player(ytIframeRef.current, {
          events: {
            onReady: (ev) => {
              if (cancelled) return;
              ytAdapter = new YouTubeAdapter(ev.target);
              attachSyncEngine(ytAdapter);
            },
            onStateChange: (ev) => {
              ytAdapter?.handlePlayerStateChange(ev.data);
            },
            onPlaybackRateChange: () => {
              ytAdapter?.handlePlaybackRateChange();
            },
          },
        });
      } catch {
        // Iframe still plays normally with native YouTube controls even if JS API fails.
      }
    });

    return () => {
      cancelled = true;
      engineRef.current?.stop();
      engineRef.current = null;
      ytAdapter?.destroy();
      adapterRef.current = null;
    };
  }, [playing, isYouTube, testAdapter, attachSyncEngine]);

  const tracks = useMemo(() => subtitlesData?.tracks ?? [], [subtitlesData]);
  const { primary: primaryTrack, secondary: secondaryTrack } = useMemo(
    () => selectDisplayTracks(tracks, langMode),
    [tracks, langMode],
  );

  const primaryCueIdx = useMemo(
    () => (primaryTrack ? findActiveCueIndex(primaryTrack.cues, currentTimeMs) : -1),
    [primaryTrack, currentTimeMs],
  );
  const primaryCue = primaryCueIdx >= 0 && primaryTrack ? primaryTrack.cues[primaryCueIdx] : null;

  const secondaryCueIdx = useMemo(
    () => (secondaryTrack ? findActiveCueIndex(secondaryTrack.cues, currentTimeMs) : -1),
    [secondaryTrack, currentTimeMs],
  );
  const secondaryCue = secondaryCueIdx >= 0 && secondaryTrack ? secondaryTrack.cues[secondaryCueIdx] : null;

  // Build transcript rows paired by primary track (or first available track when subtitles are "off")
  const transcriptBaseTrack = primaryTrack ?? tracks[0] ?? null;
  const transcriptSecondaryTrack =
    secondaryTrack ?? (tracks.length > 1 ? tracks.find((t) => t !== transcriptBaseTrack) ?? null : null);

  const filteredTranscriptCues = useMemo(() => {
    if (!transcriptBaseTrack) return [];
    const q = normalizeSearch(transcriptQuery);
    return transcriptBaseTrack.cues
      .map((cue, index) => {
        const secCue = transcriptSecondaryTrack
          ? transcriptSecondaryTrack.cues[findActiveCueIndex(transcriptSecondaryTrack.cues, cue.start_ms + 10)] ?? null
          : null;
        return { cue, index, secondaryText: secCue?.text ?? null };
      })
      .filter((row) => {
        if (!q) return true;
        return (
          normalizeSearch(row.cue.text).includes(q) ||
          (row.secondaryText ? normalizeSearch(row.secondaryText).includes(q) : false)
        );
      });
  }, [transcriptBaseTrack, transcriptSecondaryTrack, transcriptQuery]);

  const activeTranscriptIdx = useMemo(
    () => (transcriptBaseTrack ? findActiveCueIndex(transcriptBaseTrack.cues, currentTimeMs) : -1),
    [transcriptBaseTrack, currentTimeMs],
  );

  const handleSeekToCue = useCallback(
    (startMs: number) => {
      const targetSec = startMs / 1000;
      setSegmentEnded(false);
      setCurrentTimeMs(startMs);
      if (!playing) {
        pendingSeekRef.current = targetSec;
        setPlaying(true);
        return;
      }
      adapterRef.current?.seekTo(targetSec);
      engineRef.current?.notifySeek(targetSec);
    },
    [playing],
  );

  const handleReplaySegment = useCallback(() => {
    setSegmentEnded(false);
    engineRef.current?.replaySegment();
  }, []);

  const handleContinuePastEnd = useCallback(() => {
    setSegmentEnded(false);
    engineRef.current?.continuePastEnd();
  }, []);

  const poster = posterUrl ?? (embed.kind === "iframe" ? embed.thumbnail : null);
  const frameClass = "relative aspect-video w-full overflow-hidden bg-surface";
  const outerFrameClass = "overflow-hidden rounded-xl border border-line bg-[#060911] shadow-glow-blue-m";

  if (videoUrl === "about:blank") {
    return (
      <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-line bg-surface shadow-glow-blue-m">
        <p role="status" className="type-body-s absolute inset-0 flex items-center justify-center p-6 text-center text-soft">
          {copy.videoUnavailable}
        </p>
      </div>
    );
  }

  const showSubtitleUi = hasSubtitleSource && (isYouTube || isHtml5);
  const showOverlayOnHtml5 = showSubtitleUi && isHtml5 && effectiveDisplayMode === "overlay" && langMode !== "off";
  const showDockedStrip = showSubtitleUi && effectiveDisplayMode === "docked" && langMode !== "off";

  const hasVi = tracks.some((t) => t.lang.toLowerCase() === "vi");
  const hasEn = tracks.some((t) => t.lang.toLowerCase() === "en");
  const canBilingual = tracks.length >= 2;

  const langOptions: { key: SubtitleLangMode; label: string }[] = [
    ...(canBilingual ? [{ key: "bilingual", label: copy.subtitleBilingual }] : []),
    ...(hasVi ? [{ key: "vi", label: "VI" }] : []),
    ...(hasEn ? [{ key: "en", label: "EN" }] : []),
    ...tracks
      .filter((t) => !["vi", "en"].includes(t.lang.toLowerCase()))
      .map((t) => ({ key: t.lang, label: t.lang.toUpperCase() })),
    { key: "off", label: copy.subtitleOff },
  ];

  const playButton = (
    <span className="flex size-[60px] items-center justify-center rounded-full bg-accent text-on-accent shadow-glow-yellow transition-transform group-hover:scale-105 md:size-[72px]">
      <PlayIcon size={28} />
    </span>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className={outerFrameClass}>
        {/* 1. Video stage */}
        <div className={frameClass} data-provider={isYouTube ? "youtube" : isHtml5 ? "html5" : embed.kind}>
          {playing && embed.kind === "iframe" ? (
            <iframe
              ref={isYouTube ? ytIframeRef : undefined}
              src={ytIframeSrc}
              title={`Video: ${title}`}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              className="absolute inset-0 size-full border-0"
            />
          ) : playing && embed.kind === "file" ? (
            <video
              ref={videoRef}
              src={embed.src}
              poster={poster ?? undefined}
              controls
              autoPlay
              className="absolute inset-0 size-full bg-bg"
            />
          ) : (
            <>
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
                  {playButton}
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
                  {playButton}
                </button>
              )}
            </>
          )}

          {/* Direct Cinema Overlay — ONLY for HTML5 <video> when in overlay mode; NEVER rendered for YouTube */}
          {showOverlayOnHtml5 && (primaryCue || secondaryCue) && (
            <div
              data-testid="subtitle-overlay"
              aria-live="polite"
              className="pointer-events-none absolute inset-x-3 bottom-12 z-10 flex justify-center md:inset-x-6 md:bottom-14"
            >
              <div className="max-w-[90%] rounded-lg bg-black/75 px-4 py-2 text-center shadow-lg backdrop-blur-[2px]">
                {primaryCue && (
                  <p className={`font-semibold text-white drop-shadow ${FONT_PRIMARY[fontSize]}`}>
                    {primaryCue.text}
                  </p>
                )}
                {secondaryCue && (
                  <p className={`mt-1 text-[var(--yellow)] drop-shadow ${FONT_SECONDARY[fontSize]}`}>
                    {secondaryCue.text}
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* 2. 0px-gap Letterbox Docked Subtitle strip — fused directly below the video, ABOVE the controls bar */}
        {showDockedStrip && (
          <div
            data-testid="subtitle-docked"
            aria-live="polite"
            className="flex min-h-[76px] flex-col items-center justify-center border-t border-white/10 bg-[#05070E] px-4 py-3 text-center md:min-h-[84px] md:px-8"
          >
            {subtitlesLoading ? (
              <p className="type-body-s text-dim">{copy.subtitleLoading}</p>
            ) : subtitlesError ? (
              <div className="flex items-center gap-3">
                <p className="type-body-s text-soft">{copy.subtitleError}</p>
                <button
                  type="button"
                  onClick={() => {
                    setSubtitlesError(false);
                    setFetchAttempt((n) => n + 1);
                  }}
                  className="type-micro rounded border border-line px-2.5 py-1 text-fg hover:bg-surface-hover"
                >
                  {copy.subtitleRetry}
                </button>
              </div>
            ) : primaryCue || secondaryCue ? (
              <>
                {primaryCue && (
                  <p className={`max-w-[78ch] font-semibold text-white ${FONT_PRIMARY[fontSize]}`}>
                    {primaryCue.text}
                  </p>
                )}
                {secondaryCue && (
                  <p className={`mt-1 max-w-[78ch] text-[var(--yellow)] ${FONT_SECONDARY[fontSize]}`}>
                    {secondaryCue.text}
                  </p>
                )}
              </>
            ) : (
              <p className="type-body-s text-dim">{copy.subtitleEmptyCue}</p>
            )}
          </div>
        )}

        {/* 3. End-of-segment action bar (shown once when reaching end_seconds) */}
        {segmentEnded && (
          <div
            role="region"
            aria-label={copy.segmentEndedTitle}
            data-testid="segment-end-bar"
            className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--yellow)]/30 bg-surface-selected px-4 py-3 md:px-5"
          >
            <p className="type-body-s font-medium text-fg">{copy.segmentEndedTitle}</p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleReplaySegment}
                className={buttonClass("secondary", "s")}
              >
                {copy.segmentReplay}
              </button>
              <button
                type="button"
                onClick={handleContinuePastEnd}
                className={buttonClass("ghost", "s")}
              >
                {copy.segmentContinue}
              </button>
              {nextLessonHref && (
                <Link href={nextLessonHref} className={buttonClass("primary", "s")}>
                  {copy.segmentNextLesson}
                </Link>
              )}
            </div>
          </div>
        )}

        {/* 4. Slim Controls Bar — ALWAYS placed BELOW the subtitle strip (never between video and subtitle) */}
        {showSubtitleUi && (
          <div
            role="toolbar"
            aria-label={copy.subtitleControlsAria}
            data-testid="subtitle-controls"
            className="flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle bg-surface px-3 py-2 md:px-4"
          >
            {/* Language switcher */}
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label={copy.subtitleControlsAria}>
              {langOptions.map((opt) => {
                const active = langMode === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setLangMode(opt.key)}
                    className={`type-micro rounded-md px-2.5 py-1 transition-colors ${
                      active
                        ? "bg-surface-selected text-fg ring-1 ring-[var(--yellow)]/60"
                        : "text-dim hover:bg-surface-hover hover:text-fg"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {/* Right controls: YouTube indicator OR HTML5 Overlay/Docked toggle, Font size, Transcript toggle */}
            <div className="flex flex-wrap items-center gap-2">
              {effectiveStartSeconds != null && effectiveEndSeconds != null && (
                <span className="type-micro hidden rounded bg-surface-hover px-2 py-1 text-soft sm:inline-block">
                  {copy.segmentRangeBadge(
                    formatTimestampMs(effectiveStartSeconds * 1000),
                    formatTimestampMs(effectiveEndSeconds * 1000),
                  )}
                </span>
              )}

              {isYouTube ? (
                <span
                  data-testid="youtube-docked-badge"
                  className="type-micro rounded border border-line-subtle bg-[#05070E] px-2 py-1 text-soft"
                >
                  {copy.subtitleDockedYoutube}
                </span>
              ) : (
                <div
                  role="group"
                  aria-label={copy.subtitleModeAria}
                  className="inline-flex overflow-hidden rounded-md border border-line-subtle bg-bg"
                >
                  {(["overlay", "docked"] as const).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={html5Mode === mode}
                      onClick={() => setHtml5Mode(mode)}
                      className={`type-micro px-2.5 py-1 transition-colors ${
                        html5Mode === mode
                          ? "bg-surface-selected text-fg"
                          : "text-dim hover:text-fg"
                      }`}
                    >
                      {mode === "overlay" ? copy.subtitleOverlayMode : copy.subtitleDockedMode}
                    </button>
                  ))}
                </div>
              )}

              {/* Font size A- / M / A+ */}
              <div
                role="group"
                aria-label={copy.subtitleFontSizeAria}
                className="inline-flex overflow-hidden rounded-md border border-line-subtle bg-bg"
              >
                {(
                  [
                    { key: "sm", label: "A-" },
                    { key: "md", label: "M" },
                    { key: "lg", label: "A+" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    aria-pressed={fontSize === item.key}
                    onClick={() => setFontSize(item.key)}
                    className={`type-micro px-2 py-1 transition-colors ${
                      fontSize === item.key
                        ? "bg-surface-selected text-fg"
                        : "text-dim hover:text-fg"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              {tracks.length > 0 && (
                <button
                  type="button"
                  aria-expanded={transcriptOpen}
                  onClick={() => setTranscriptOpen((open) => !open)}
                  className="type-micro rounded-md border border-line-subtle px-2.5 py-1 text-soft transition-colors hover:border-line hover:text-fg"
                >
                  {transcriptOpen ? copy.transcriptToggleHide : copy.transcriptToggleShow}
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 5. Interactive Transcript Panel */}
      {showSubtitleUi && transcriptOpen && transcriptBaseTrack && (
        <section
          aria-label={copy.transcriptHeading}
          data-testid="transcript-panel"
          className="flex flex-col gap-3 rounded-xl border border-line-subtle bg-surface p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="type-label-s text-fg">{copy.transcriptHeading}</h2>
            <input
              type="search"
              value={transcriptQuery}
              onChange={(e) => setTranscriptQuery(e.target.value)}
              placeholder={copy.transcriptSearchPlaceholder}
              aria-label={copy.transcriptSearchAria}
              className="type-body-s w-full rounded-lg border border-line-subtle bg-bg px-3 py-1.5 text-fg placeholder:text-dim focus:border-[var(--yellow)] focus:outline-none sm:w-64"
            />
          </div>

          {filteredTranscriptCues.length === 0 ? (
            <p className="type-body-s py-4 text-center text-dim">{copy.transcriptNoMatch}</p>
          ) : (
            <ul className="flex max-h-[300px] flex-col gap-1.5 overflow-y-auto pr-1">
              {filteredTranscriptCues.map(({ cue, index, secondaryText }) => {
                const isActive = index === activeTranscriptIdx;
                const outsideSegment =
                  !subtitlesData?.clip &&
                  (effectiveStartSeconds != null || effectiveEndSeconds != null) &&
                  isCueOutsideSegment(cue, effectiveStartSeconds, effectiveEndSeconds);

                return (
                  <li key={`${cue.start_ms}-${index}`}>
                    <button
                      type="button"
                      onClick={() => handleSeekToCue(cue.start_ms)}
                      aria-current={isActive ? "true" : undefined}
                      data-out-of-segment={outsideSegment ? "true" : undefined}
                      className={`flex w-full items-start gap-3 rounded-lg border px-3 py-2 text-left transition-colors ${
                        isActive
                          ? "border-[var(--yellow)] bg-surface-selected text-fg"
                          : "border-transparent bg-transparent text-soft hover:border-line-subtle hover:bg-surface-hover"
                      } ${outsideSegment ? "opacity-45" : ""}`}
                    >
                      <span className="type-code shrink-0 pt-0.5 text-xs text-[var(--accent-text)]">
                        {formatTimestampMs(cue.start_ms)}
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="type-body-s font-medium text-fg">
                          {cue.text}
                          {outsideSegment && (
                            <span className="sr-only">{copy.transcriptOutOfSegmentSr}</span>
                          )}
                        </span>
                        {secondaryText && langMode === "bilingual" && (
                          <span className="text-xs text-[var(--yellow)]/90">{secondaryText}</span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
