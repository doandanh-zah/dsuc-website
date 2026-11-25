import type { SubtitleCue } from "./lesson";

export type PlayerState = "idle" | "playing" | "paused" | "buffering" | "ended";

export interface PlayerAdapter {
  readonly provider: "youtube" | "html5";
  getCurrentTime(): number;
  getPlaybackRate(): number;
  getState(): PlayerState;
  seekTo(seconds: number): void;
  play(): void;
  pause(): void;
  subscribe(listener: () => void): () => void;
  destroy(): void;
}

/**
 * Binary search over cues sorted by `start_ms` ascending.
 * Returns the index of the active cue (`start_ms <= timeMs < end_ms`), or -1 if none.
 */
export function findActiveCueIndex(cues: readonly SubtitleCue[], timeMs: number): number {
  const n = cues.length;
  if (n === 0 || !Number.isFinite(timeMs) || timeMs < 0) return -1;

  // Find the rightmost cue with start_ms <= timeMs.
  let lo = 0;
  let hi = n - 1;
  let candidate = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (cues[mid].start_ms <= timeMs) {
      candidate = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  if (candidate === -1) return -1;
  if (timeMs < cues[candidate].end_ms) return candidate;

  // Handle overlapping cues where an earlier cue extends past a shorter nested cue.
  for (let i = candidate - 1; i >= 0 && i >= candidate - 8; i--) {
    if (cues[i].start_ms <= timeMs && timeMs < cues[i].end_ms) return i;
  }
  return -1;
}

export function findActiveCue(cues: readonly SubtitleCue[], timeMs: number): SubtitleCue | null {
  const idx = findActiveCueIndex(cues, timeMs);
  return idx >= 0 ? cues[idx] : null;
}

// ---- HTML5 <video> adapter ----

export class Html5VideoAdapter implements PlayerAdapter {
  readonly provider = "html5" as const;
  private readonly listeners = new Set<() => void>();
  private buffering = false;
  private readonly handleEvent = () => {
    this.notify();
  };
  private readonly handleWaiting = () => {
    this.buffering = true;
    this.notify();
  };
  private readonly handlePlaying = () => {
    this.buffering = false;
    this.notify();
  };
  private readonly handlePauseOrEnd = () => {
    this.buffering = false;
    this.notify();
  };

  constructor(private readonly video: HTMLVideoElement) {
    video.addEventListener("waiting", this.handleWaiting);
    video.addEventListener("stalled", this.handleWaiting);
    video.addEventListener("playing", this.handlePlaying);
    video.addEventListener("canplay", this.handlePlaying);
    video.addEventListener("pause", this.handlePauseOrEnd);
    video.addEventListener("ended", this.handlePauseOrEnd);
    video.addEventListener("play", this.handleEvent);
    video.addEventListener("seeking", this.handleEvent);
    video.addEventListener("seeked", this.handleEvent);
    video.addEventListener("ratechange", this.handleEvent);
    video.addEventListener("loadedmetadata", this.handleEvent);
  }

  getCurrentTime(): number {
    return Number.isFinite(this.video.currentTime) ? this.video.currentTime : 0;
  }

  getPlaybackRate(): number {
    return Number.isFinite(this.video.playbackRate) && this.video.playbackRate > 0 ? this.video.playbackRate : 1;
  }

  getState(): PlayerState {
    if (this.video.ended) return "ended";
    if (this.video.paused) return "paused";
    if (this.buffering || this.video.readyState < 3) return "buffering";
    return "playing";
  }

  seekTo(seconds: number): void {
    const target = Math.max(0, seconds);
    this.video.currentTime = target;
    this.notify();
  }

  play(): void {
    void this.video.play?.()?.catch(() => undefined);
  }

  pause(): void {
    this.video.pause();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }

  destroy(): void {
    this.video.removeEventListener("waiting", this.handleWaiting);
    this.video.removeEventListener("stalled", this.handleWaiting);
    this.video.removeEventListener("playing", this.handlePlaying);
    this.video.removeEventListener("canplay", this.handlePlaying);
    this.video.removeEventListener("pause", this.handlePauseOrEnd);
    this.video.removeEventListener("ended", this.handlePauseOrEnd);
    this.video.removeEventListener("play", this.handleEvent);
    this.video.removeEventListener("seeking", this.handleEvent);
    this.video.removeEventListener("seeked", this.handleEvent);
    this.video.removeEventListener("ratechange", this.handleEvent);
    this.video.removeEventListener("loadedmetadata", this.handleEvent);
    this.listeners.clear();
  }
}

// ---- YouTube IFrame API adapter ----

export interface YTPlayerLike {
  getCurrentTime(): number;
  getPlaybackRate(): number;
  getPlayerState(): number;
  seekTo(seconds: number, allowSeekAhead?: boolean): void;
  playVideo(): void;
  pauseVideo(): void;
  destroy?: () => void;
}

export function mapYouTubeState(code: number): PlayerState {
  switch (code) {
    case 1:
      return "playing";
    case 2:
    case 5:
      return "paused";
    case 3:
      return "buffering";
    case 0:
      return "ended";
    default:
      return "idle";
  }
}

export class YouTubeAdapter implements PlayerAdapter {
  readonly provider = "youtube" as const;
  private readonly listeners = new Set<() => void>();
  private stateOverride: PlayerState | null = null;

  constructor(private readonly player: YTPlayerLike) {}

  getCurrentTime(): number {
    try {
      const t = this.player.getCurrentTime();
      return Number.isFinite(t) && t >= 0 ? t : 0;
    } catch {
      return 0;
    }
  }

  getPlaybackRate(): number {
    try {
      const r = this.player.getPlaybackRate();
      return Number.isFinite(r) && r > 0 ? r : 1;
    } catch {
      return 1;
    }
  }

  getState(): PlayerState {
    if (this.stateOverride) return this.stateOverride;
    try {
      return mapYouTubeState(this.player.getPlayerState());
    } catch {
      return "idle";
    }
  }

  /** Called by the YouTube onStateChange / onPlaybackRateChange callbacks. */
  handlePlayerStateChange(code: number): void {
    this.stateOverride = mapYouTubeState(code);
    this.notify();
  }

  handlePlaybackRateChange(): void {
    this.notify();
  }

  seekTo(seconds: number): void {
    try {
      this.player.seekTo(Math.max(0, seconds), true);
    } catch {
      // ignore if player not ready
    }
    this.notify();
  }

  play(): void {
    try {
      this.player.playVideo();
    } catch {
      // ignore
    }
  }

  pause(): void {
    try {
      this.player.pauseVideo();
    } catch {
      // ignore
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }

  destroy(): void {
    this.listeners.clear();
  }
}

// ---- Lazy YouTube IFrame API loader (browser only) ----

type YTNamespace = {
  Player: new (
    element: HTMLElement | string,
    options: {
      videoId?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (event: { target: YTPlayerLike }) => void;
        onStateChange?: (event: { data: number; target: YTPlayerLike }) => void;
        onPlaybackRateChange?: (event: { data: number; target: YTPlayerLike }) => void;
      };
    },
  ) => YTPlayerLike;
};

declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let ytApiPromise: Promise<YTNamespace | null> | null = null;

export function loadYouTubeIframeApi(): Promise<YTNamespace | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (ytApiPromise) return ytApiPromise;

  ytApiPromise = new Promise<YTNamespace | null>((resolve) => {
    const existingReady = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      existingReady?.();
      resolve(window.YT ?? null);
    };
    if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
      const script = document.createElement("script");
      script.src = "https://www.youtube.com/iframe_api";
      script.async = true;
      script.onerror = () => resolve(null);
      document.head.appendChild(script);
    }
  });
  return ytApiPromise;
}

// ---- 60fps Sync Engine ----

export const DRIFT_REANCHOR_MS = 80;

export type SubtitleSyncOptions = {
  adapter: PlayerAdapter;
  startSeconds?: number | null;
  endSeconds?: number | null;
  onTimeUpdate: (timeMs: number, state: PlayerState) => void;
  onSegmentEnd?: () => void;
  now?: () => number;
  requestFrame?: (cb: FrameRequestCallback) => number;
  cancelFrame?: (id: number) => void;
};

/**
 * 60fps subtitle sync engine anchored to real media `currentTime` + `playbackRate`.
 * - Interpolates smoothly via `requestAnimationFrame` + `performance.now()`.
 * - Re-anchors immediately when drift exceeds 80ms (seek, buffering resume, rate change).
 * - Freezes interpolation on `paused`, `buffering`, `idle`, or `ended`.
 * - Enforces `[startSeconds, endSeconds]`: seeks to `startSeconds` on start, auto-pauses ONCE
 *   at `endSeconds` and invokes `onSegmentEnd`. Calling `continuePastEnd()` lets playback continue
 *   beyond `endSeconds` without re-pausing.
 */
export class SubtitleSyncEngine {
  private readonly adapter: PlayerAdapter;
  private readonly startSeconds: number | null;
  private readonly endSeconds: number | null;
  private readonly onTimeUpdate: (timeMs: number, state: PlayerState) => void;
  private readonly onSegmentEnd?: () => void;
  private readonly now: () => number;
  private readonly requestFrame: (cb: FrameRequestCallback) => number;
  private readonly cancelFrame: (id: number) => void;

  private anchorMediaMs = 0;
  private anchorPerfMs = 0;
  private anchorRate = 1;
  private initializedAnchor = false;
  private appliedStartSeek = false;
  private segmentEnded = false;
  private continuedPastEnd = false;
  private running = false;
  private rafId: number | null = null;
  private unsubscribeAdapter: (() => void) | null = null;
  private lastReportedMs = -1;
  private lastReportedState: PlayerState | null = null;

  constructor(options: SubtitleSyncOptions) {
    this.adapter = options.adapter;
    this.startSeconds = options.startSeconds ?? null;
    this.endSeconds = options.endSeconds ?? null;
    this.onTimeUpdate = options.onTimeUpdate;
    this.onSegmentEnd = options.onSegmentEnd;
    this.now = options.now ?? (() => (typeof performance !== "undefined" ? performance.now() : Date.now()));
    this.requestFrame =
      options.requestFrame ??
      ((cb) => (typeof requestAnimationFrame !== "undefined" ? requestAnimationFrame(cb) : Number(setTimeout(() => cb(this.now()), 16))));
    this.cancelFrame =
      options.cancelFrame ??
      ((id) => {
        if (typeof cancelAnimationFrame !== "undefined") cancelAnimationFrame(id);
        else clearTimeout(id);
      });
  }

  start(): void {
    if (this.running) return;
    this.running = true;

    if (this.startSeconds != null && this.startSeconds > 0 && !this.appliedStartSeek) {
      this.appliedStartSeek = true;
      const current = this.adapter.getCurrentTime();
      if (current < this.startSeconds - 0.25) {
        this.adapter.seekTo(this.startSeconds);
      }
    }

    this.reanchor(this.adapter.getCurrentTime() * 1000, this.adapter.getPlaybackRate());
    this.unsubscribeAdapter = this.adapter.subscribe(() => {
      this.tick(true);
    });
    this.tick(true);
    this.scheduleNext();
  }

  stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      this.cancelFrame(this.rafId);
      this.rafId = null;
    }
    this.unsubscribeAdapter?.();
    this.unsubscribeAdapter = null;
  }

  /** Re-anchor immediately after a user-initiated seek (e.g. clicking a transcript cue). */
  notifySeek(seconds: number): void {
    const ms = Math.max(0, seconds * 1000);
    if (this.endSeconds != null && seconds < this.endSeconds) {
      this.segmentEnded = false;
    }
    this.reanchor(ms, this.adapter.getPlaybackRate());
    this.emit(ms, this.adapter.getState(), true);
  }

  /** Replay from `startSeconds` (or 0) and re-arm the `endSeconds` auto-pause. */
  replaySegment(): void {
    this.segmentEnded = false;
    this.continuedPastEnd = false;
    const target = this.startSeconds ?? 0;
    this.adapter.seekTo(target);
    this.reanchor(target * 1000, this.adapter.getPlaybackRate());
    this.adapter.play();
    this.emit(target * 1000, this.adapter.getState(), true);
  }

  /** Continue watching past `endSeconds` without re-pausing. */
  continuePastEnd(): void {
    this.continuedPastEnd = true;
    this.segmentEnded = false;
    this.reanchor(this.adapter.getCurrentTime() * 1000, this.adapter.getPlaybackRate());
    this.adapter.play();
  }

  /** Single synchronous tick (exposed for deterministic unit tests as well as the rAF loop). */
  tick(forceEmit = false): number {
    const state = this.adapter.getState();
    const realMs = Math.max(0, this.adapter.getCurrentTime() * 1000);
    const rate = this.adapter.getPlaybackRate() || 1;
    const nowMs = this.now();

    let currentMs: number;
    if (state !== "playing") {
      // Freeze interpolation when paused, buffering, idle, or ended.
      this.reanchor(realMs, rate, nowMs);
      currentMs = realMs;
    } else if (!this.initializedAnchor || rate !== this.anchorRate) {
      this.reanchor(realMs, rate, nowMs);
      currentMs = realMs;
    } else {
      const interpolatedMs = this.anchorMediaMs + Math.max(0, nowMs - this.anchorPerfMs) * this.anchorRate;
      if (Math.abs(interpolatedMs - realMs) > DRIFT_REANCHOR_MS) {
        this.reanchor(realMs, rate, nowMs);
        currentMs = realMs;
      } else {
        currentMs = interpolatedMs;
      }
    }

    if (
      this.endSeconds != null &&
      !this.continuedPastEnd &&
      !this.segmentEnded &&
      state === "playing" &&
      currentMs >= this.endSeconds * 1000
    ) {
      this.segmentEnded = true;
      currentMs = this.endSeconds * 1000;
      this.reanchor(currentMs, rate, nowMs);
      this.adapter.pause();
      this.emit(currentMs, "paused", true);
      this.onSegmentEnd?.();
      return currentMs;
    }

    this.emit(currentMs, state, forceEmit);
    return currentMs;
  }

  private reanchor(mediaMs: number, rate: number, nowMs = this.now()): void {
    this.anchorMediaMs = mediaMs;
    this.anchorPerfMs = nowMs;
    this.anchorRate = rate;
    this.initializedAnchor = true;
  }

  private emit(timeMs: number, state: PlayerState, force: boolean): void {
    const rounded = Math.round(timeMs);
    if (force || rounded !== this.lastReportedMs || state !== this.lastReportedState) {
      this.lastReportedMs = rounded;
      this.lastReportedState = state;
      this.onTimeUpdate(timeMs, state);
    }
  }

  private scheduleNext(): void {
    if (!this.running) return;
    this.rafId = this.requestFrame(() => {
      if (!this.running) return;
      this.tick(false);
      this.scheduleNext();
    });
  }
}
