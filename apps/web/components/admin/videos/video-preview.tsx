"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { PlayIcon } from "@/components/ui/icons";
import { extractYouTubeId, formatMs, type SubtitleCue, type VideoProvider } from "@/lib/admin/subtitles";

/**
 * Synchronized Video Preview (YouTube nocookie or HTML5 <video>) with a Docked black letterbox
 * subtitle bar directly below the frame (0px gap, matching Academy letterbox style).
 */
export function VideoPreview({
  provider,
  sourceUrl,
  title,
  durationSeconds,
  cues,
  currentMs,
  onTimeChange,
  seekSignal,
}: {
  provider: VideoProvider;
  sourceUrl: string;
  title: string;
  durationSeconds: number | null;
  cues: SubtitleCue[];
  currentMs: number;
  onTimeChange: (ms: number) => void;
  /** Incrementing token `{ ms, seq }` to programmatically seek the player. */
  seekSignal: { ms: number; seq: number } | null;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [ytReady, setYtReady] = useState(false);

  const ytId = provider === "youtube" ? extractYouTubeId(sourceUrl) : null;
  const maxMs = useMemo(() => {
    const cueMax = cues.reduce((m, c) => Math.max(m, c.end_ms), 0);
    const durMs = (durationSeconds ?? 0) * 1000;
    return Math.max(durMs, cueMax, 60_000);
  }, [cues, durationSeconds]);

  // Seek HTML5 video or YouTube iframe when user clicks a cue or scrubber
  useEffect(() => {
    if (!seekSignal) return;
    const sec = seekSignal.ms / 1000;
    if (provider === "html5" && videoRef.current) {
      videoRef.current.currentTime = sec;
    } else if (provider === "youtube" && iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage(
        JSON.stringify({ event: "command", func: "seekTo", args: [sec, true] }),
        "https://www.youtube-nocookie.com",
      );
    }
  }, [seekSignal, provider]);

  // Listen to YouTube postMessage infoDelivery for currentTime
  useEffect(() => {
    if (provider !== "youtube" || !ytId) return;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== "https://www.youtube-nocookie.com" && e.origin !== "https://www.youtube.com") return;
      try {
        const data = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
        if (data?.event === "infoDelivery" && typeof data?.info?.currentTime === "number") {
          onTimeChange(Math.round(data.info.currentTime * 1000));
        }
      } catch {
        // ignore non-JSON messages
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [provider, ytId, onTimeChange]);

  // Active cue(s) at currentMs
  const activeCues = useMemo(
    () => cues.filter((c) => currentMs >= c.start_ms && currentMs <= c.end_ms),
    [cues, currentMs],
  );

  return (
    <div className="flex flex-col overflow-hidden rounded-lg border border-line-subtle bg-black">
      <div className="relative aspect-video w-full bg-black">
        {provider === "youtube" && ytId ? (
          ytReady ? (
            <iframe
              ref={iframeRef}
              title={title}
              src={`https://www.youtube-nocookie.com/embed/${ytId}?enablejsapi=1&rel=0&modestbranding=1`}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              className="h-full w-full border-0"
              onLoad={() => {
                iframeRef.current?.contentWindow?.postMessage(
                  JSON.stringify({ event: "listening" }),
                  "https://www.youtube-nocookie.com",
                );
              }}
            />
          ) : (
            <button
              type="button"
              onClick={() => setYtReady(true)}
              className="group relative flex h-full w-full flex-col items-center justify-center gap-3 bg-surface/80 text-fg transition-colors hover:bg-surface"
            >
              <span className="flex size-14 items-center justify-center rounded-full bg-accent text-on-accent shadow-lg transition-transform group-hover:scale-105">
                <PlayIcon size={22} />
              </span>
              <span className="type-label-s text-fg">Tải trình phát YouTube Preview</span>
              <span className="type-micro text-dim">youtube-nocookie.com · ID {ytId}</span>
            </button>
          )
        ) : (
          <video
            ref={videoRef}
            src={sourceUrl}
            controls
            playsInline
            preload="metadata"
            onTimeUpdate={(e) => onTimeChange(Math.round(e.currentTarget.currentTime * 1000))}
            className="h-full w-full bg-black object-contain"
          />
        )}
      </div>

      {/* 0px Docked Subtitle Preview Bar */}
      <div
        aria-live="polite"
        className="flex min-h-[68px] flex-col items-center justify-center border-t border-white/10 bg-[#05070d] px-4 py-3 text-center"
      >
        {activeCues.length > 0 ? (
          activeCues.map((c, idx) => (
            <p key={idx} className="type-body-m max-w-[60ch] whitespace-pre-line font-semibold leading-snug text-white">
              {c.text}
            </p>
          ))
        ) : (
          <p className="type-micro text-white/40">Không có phụ đề tại {formatMs(currentMs)}</p>
        )}
      </div>

      {/* Precision Scrubber & Current Time */}
      <div className="flex items-center gap-3 border-t border-line-subtle bg-raised px-3 py-2">
        <span className="type-code shrink-0 text-xs text-accent" data-testid="preview-time">
          {formatMs(currentMs)}
        </span>
        <input
          type="range"
          min={0}
          max={maxMs}
          step={100}
          value={Math.min(currentMs, maxMs)}
          aria-label="Mốc thời gian xem trước video"
          onChange={(e) => {
            const next = Number(e.target.value);
            onTimeChange(next);
            if (provider === "html5" && videoRef.current) {
              videoRef.current.currentTime = next / 1000;
            } else if (provider === "youtube" && iframeRef.current?.contentWindow) {
              iframeRef.current.contentWindow.postMessage(
                JSON.stringify({ event: "command", func: "seekTo", args: [next / 1000, true] }),
                "https://www.youtube-nocookie.com",
              );
            }
          }}
          className="h-1.5 flex-1 cursor-pointer accent-accent"
        />
        <span className="type-code shrink-0 text-xs text-dim">{formatMs(maxMs)}</span>
      </div>
    </div>
  );
}
