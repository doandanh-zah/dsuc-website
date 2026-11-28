vi.mock("server-only", () => ({}));
import { describe, expect, it, vi } from "vitest";
import {
  findActiveCue,
  findActiveCueIndex,
  Html5VideoAdapter,
  SubtitleSyncEngine,
  YouTubeAdapter,
  type PlayerAdapter,
  type PlayerState,
  type YTPlayerLike,
} from "@/lib/academy/player-sync";
import {
  fetchLessonSubtitles,
  parseLessonSubtitlesResponse,
  selectDisplayTracks,
  SubtitleCache,
  subtitleCacheKey,
  subtitleInFlightKey,
  tracksMatchExpected,
} from "@/lib/academy/subtitles";
import { createApiWarmth, ApiError } from "@/lib/api/client";
import {
  LESSON_PATHS,
  parseLessonDetail,
  parseMediaRef,
  type SubtitleCue,
} from "@/lib/academy/lesson";
import {
  MOCK_HTML5_ASSET_ID,
  MOCK_YOUTUBE_ASSET_ID,
} from "@/lib/api/mock-academy-subtitles";

function makeFakeAdapter(initial?: { time?: number; rate?: number; state?: PlayerState }) {
  let time = initial?.time ?? 0;
  let rate = initial?.rate ?? 1;
  let state: PlayerState = initial?.state ?? "paused";
  const listeners = new Set<() => void>();
  const seekCalls: number[] = [];
  let playCalls = 0;
  let pauseCalls = 0;

  const adapter: PlayerAdapter = {
    provider: "youtube",
    getCurrentTime: () => time,
    getPlaybackRate: () => rate,
    getState: () => state,
    seekTo: (s) => {
      seekCalls.push(s);
      time = s;
    },
    play: () => {
      playCalls += 1;
      state = "playing";
    },
    pause: () => {
      pauseCalls += 1;
      state = "paused";
    },
    subscribe: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    destroy: () => listeners.clear(),
  };

  return {
    adapter,
    setTime: (t: number) => {
      time = t;
    },
    setRate: (r: number) => {
      rate = r;
      for (const l of listeners) l();
    },
    setState: (s: PlayerState) => {
      state = s;
      for (const l of listeners) l();
    },
    get seekCalls() {
      return seekCalls;
    },
    get playCalls() {
      return playCalls;
    },
    get pauseCalls() {
      return pauseCalls;
    },
  };
}

describe("binary search subtitle cue lookup", () => {
  const cues: SubtitleCue[] = [
    { start_ms: 1000, end_ms: 3000, text: "First" },
    { start_ms: 3500, end_ms: 6000, text: "Second" },
    { start_ms: 6000, end_ms: 9000, text: "Third" },
    { start_ms: 10000, end_ms: 15000, text: "Outer" },
    { start_ms: 11000, end_ms: 12000, text: "Inner" },
  ];

  it("finds active cues at exact start, middle, gaps, and overlapping ranges", () => {
    expect(findActiveCueIndex([], 1000)).toBe(-1);
    expect(findActiveCueIndex(cues, 999)).toBe(-1);
    expect(findActiveCueIndex(cues, 1000)).toBe(0);
    expect(findActiveCueIndex(cues, 2999)).toBe(0);
    expect(findActiveCueIndex(cues, 3000)).toBe(-1);
    expect(findActiveCueIndex(cues, 3250)).toBe(-1);
    expect(findActiveCueIndex(cues, 6000)).toBe(2);
    expect(findActiveCue(cues, 11500)?.text).toBe("Inner");
    // After Inner ends at 12000, Outer (10000..15000) is still active.
    expect(findActiveCue(cues, 13000)?.text).toBe("Outer");
    expect(findActiveCueIndex(cues, 15000)).toBe(-1);
  });
});

describe("60fps rAF subtitle sync engine", () => {
  it("interpolates smoothly with playbackRate, re-anchors on drift > 80ms, and freezes on pause/buffering", () => {
    let clock = 1000;
    const fake = makeFakeAdapter({ time: 10, rate: 1, state: "playing" });
    const reported: number[] = [];

    const engine = new SubtitleSyncEngine({
      adapter: fake.adapter,
      onTimeUpdate: (ms) => reported.push(Math.round(ms)),
      now: () => clock,
      requestFrame: () => 1,
      cancelFrame: () => undefined,
    });

    engine.start();
    expect(reported.at(-1)).toBe(10_000);

    // Advance 50ms wall clock at 1x while real player time hasn't ticked yet (drift = 50ms <= 80ms)
    clock += 50;
    expect(Math.round(engine.tick())).toBe(10_050);

    // Switch playbackRate to 2x -> re-anchors, then advances 30ms wall clock -> +60ms media time
    fake.setTime(10.05);
    fake.setRate(2);
    clock += 30;
    expect(Math.round(engine.tick())).toBe(10_110);

    // Seek forward by 5s -> drift > 80ms triggers immediate re-anchor
    fake.setTime(15.2);
    clock += 16;
    expect(Math.round(engine.tick())).toBe(15_200);

    // Buffering freezes interpolation at real time
    fake.setState("buffering");
    clock += 500;
    expect(Math.round(engine.tick())).toBe(15_200);

    // Pause freezes interpolation
    fake.setState("paused");
    clock += 500;
    expect(Math.round(engine.tick())).toBe(15_200);

    engine.stop();
  });

  it("enforces start_seconds and auto-pauses once at end_seconds, then supports replay and continuePastEnd", () => {
    let clock = 0;
    const fake = makeFakeAdapter({ time: 0, rate: 1, state: "playing" });
    const onSegmentEnd = vi.fn();

    const engine = new SubtitleSyncEngine({
      adapter: fake.adapter,
      startSeconds: 10,
      endSeconds: 30,
      onTimeUpdate: () => undefined,
      onSegmentEnd,
      now: () => clock,
      requestFrame: () => 1,
      cancelFrame: () => undefined,
    });

    engine.start();
    // Auto-seeks to start_seconds on start
    expect(fake.seekCalls).toEqual([10]);

    // Reach end_seconds = 30 -> auto-pauses once and triggers onSegmentEnd
    fake.setTime(30.1);
    clock += 16;
    engine.tick();
    expect(fake.pauseCalls).toBe(1);
    expect(onSegmentEnd).toHaveBeenCalledTimes(1);

    // User chooses "Xem tiếp" -> continues past end_seconds without re-pausing
    engine.continuePastEnd();
    expect(fake.playCalls).toBe(1);
    fake.setTime(35);
    clock += 16;
    engine.tick();
    expect(fake.pauseCalls).toBe(1);
    expect(onSegmentEnd).toHaveBeenCalledTimes(1);

    // User chooses "Xem lại đoạn" -> seeks back to start_seconds and re-arms end_seconds pause
    engine.replaySegment();
    expect(fake.seekCalls.at(-1)).toBe(10);
    fake.setTime(30.2);
    clock += 16;
    engine.tick();
    expect(fake.pauseCalls).toBe(2);
    expect(onSegmentEnd).toHaveBeenCalledTimes(2);

    engine.stop();
  });
});

describe("player adapters", () => {
  it("maps YouTube states and forwards seek/play/pause", () => {
    let ytState = 2;
    const player: YTPlayerLike = {
      getCurrentTime: () => 12.5,
      getPlaybackRate: () => 1.5,
      getPlayerState: () => ytState,
      seekTo: vi.fn(),
      playVideo: vi.fn(),
      pauseVideo: vi.fn(),
    };
    const adapter = new YouTubeAdapter(player);
    expect(adapter.getCurrentTime()).toBe(12.5);
    expect(adapter.getPlaybackRate()).toBe(1.5);
    expect(adapter.getState()).toBe("paused");

    const listener = vi.fn();
    adapter.subscribe(listener);
    ytState = 1;
    adapter.handlePlayerStateChange(1);
    expect(adapter.getState()).toBe("playing");
    expect(listener).toHaveBeenCalledTimes(1);

    adapter.handlePlayerStateChange(3);
    expect(adapter.getState()).toBe("buffering");

    adapter.seekTo(20);
    expect(player.seekTo).toHaveBeenCalledWith(20, true);
    adapter.destroy();
  });

  it("wraps HTMLVideoElement events cleanly", () => {
    const events = new Map<string, Set<() => void>>();
    const video = {
      currentTime: 4,
      playbackRate: 1.25,
      paused: false,
      ended: false,
      readyState: 4,
      play: vi.fn(() => Promise.resolve()),
      pause: vi.fn(),
      addEventListener: (name: string, fn: () => void) => {
        if (!events.has(name)) events.set(name, new Set());
        events.get(name)!.add(fn);
      },
      removeEventListener: (name: string, fn: () => void) => {
        events.get(name)?.delete(fn);
      },
    } as unknown as HTMLVideoElement;

    const adapter = new Html5VideoAdapter(video);
    expect(adapter.getState()).toBe("playing");
    events.get("waiting")?.forEach((fn) => fn());
    expect(adapter.getState()).toBe("buffering");
    events.get("playing")?.forEach((fn) => fn());
    expect(adapter.getState()).toBe("playing");

    adapter.seekTo(8.5);
    expect(video.currentTime).toBe(8.5);
    adapter.destroy();
  });
});

describe("ETag / 304 subtitle cache and cross-lesson reuse", () => {
  it("reuses cached tracks on 304 Not Modified in mock mode across lessons sharing video_asset_id", async () => {
    const cache = new SubtitleCache();
    // Lesson l-2-1 (Video Lesson) fetches YouTube asset
    const first = await fetchLessonSubtitles({
      lessonId: "l-2-1",
      videoAssetId: MOCK_YOUTUBE_ASSET_ID,
      mock: true,
      cache,
    });
    expect(first.fromCache).toBe(false);
    expect(first.etag).toBeTruthy();
    expect(first.data.tracks.map((t) => t.lang)).toEqual(["vi", "en"]);

    // Lesson l-2-2 (Reading Lesson media item) shares the SAME video_asset_id -> 304 cache hit!
    const second = await fetchLessonSubtitles({
      lessonId: "l-2-2",
      videoAssetId: MOCK_YOUTUBE_ASSET_ID,
      mock: true,
      cache,
    });
    expect(second.fromCache).toBe(true);
    expect(second.data.video_asset_id).toBe(MOCK_YOUTUBE_ASSET_ID);
    expect(second.data.tracks).toEqual(first.data.tracks);
  });

  it("sends If-None-Match and handles HTTP 304 Not Modified on real API requests", async () => {
    const cache = new SubtitleCache();
    const payload = {
      video_asset_id: MOCK_HTML5_ASSET_ID,
      clip: false,
      start_seconds: null,
      end_seconds: null,
      tracks: [
        {
          lang: "vi",
          label: "Tiếng Việt",
          is_default: true,
          version: 1,
          cue_count: 1,
          updated_at: "2026-11-24T09:00:00.000Z",
          cues: [{ start_ms: 0, end_ms: 2000, text: "Xin chào" }],
        },
      ],
    };

    const seenHeaders: Array<string | null> = [];
    const fetchMock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      const inm = headers.get("If-None-Match");
      seenHeaders.push(inm);
      if (inm === '"etag-v1"') {
        return new Response(null, { status: 304, headers: { ETag: '"etag-v1"' } });
      }
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json", ETag: '"etag-v1"' },
      });
    });

    const r1 = await fetchLessonSubtitles({
      lessonId: "l-1-1",
      videoAssetId: MOCK_HTML5_ASSET_ID,
      langs: ["vi"],
      mock: false,
      baseUrl: "https://api.dsuc.website",
      fetchImpl: fetchMock as unknown as typeof fetch,
      getToken: async () => "test-token",
      cache,
    });
    expect(r1.fromCache).toBe(false);
    expect(seenHeaders[0]).toBeNull();

    const r2 = await fetchLessonSubtitles({
      lessonId: "l-2-2",
      videoAssetId: MOCK_HTML5_ASSET_ID,
      langs: ["vi"],
      mock: false,
      baseUrl: "https://api.dsuc.website",
      fetchImpl: fetchMock as unknown as typeof fetch,
      getToken: async () => "test-token",
      cache,
    });
    expect(r2.fromCache).toBe(true);
    expect(seenHeaders[1]).toBe('"etag-v1"');
    expect(r2.data.tracks[0].cues[0].text).toBe("Xin chào");
    expect(subtitleCacheKey(MOCK_HTML5_ASSET_ID, ["en", "vi"], false)).toBe(
      subtitleCacheKey(MOCK_HTML5_ASSET_ID, ["vi", "en"], false),
    );
  });

  it("selects bilingual, single-language, and off display tracks cleanly", () => {
    const tracks = [
      { lang: "vi", label: "Tiếng Việt", is_default: true, version: 1, cue_count: 0, updated_at: "2026-11-24T00:00:00Z", cues: [] },
      { lang: "en", label: "English", is_default: false, version: 1, cue_count: 0, updated_at: "2026-11-24T00:00:00Z", cues: [] },
    ];
    expect(selectDisplayTracks(tracks, "bilingual").primary?.lang).toBe("vi");
    expect(selectDisplayTracks(tracks, "bilingual").secondary?.lang).toBe("en");
    expect(selectDisplayTracks(tracks, "en")).toEqual({ primary: tracks[1], secondary: null });
    expect(selectDisplayTracks(tracks, "off")).toEqual({ primary: null, secondary: null });
  });

  it("coalesces 6 simultaneous requests sharing videoAssetId into 1 HTTP fetch even when one caller aborts", async () => {
    const cache = new SubtitleCache();
    const sharedAssetId = "d3edcb96-76dc-4fd8-92c8-ac835b4aa7f7";
    let resolveFetch!: (res: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );

    const payload = {
      video_asset_id: sharedAssetId,
      clip: false,
      start_seconds: null,
      end_seconds: null,
      tracks: [
        {
          lang: "vi",
          label: "Tiếng Việt",
          is_default: true,
          version: 2,
          cue_count: 1,
          updated_at: "2026-11-27T10:00:00.000Z",
          cues: [{ start_ms: 0, end_ms: 4000, text: "Xin chào Bootcamp 2026" }],
        },
      ],
    };

    const abortedController = new AbortController();
    const promises = Array.from({ length: 6 }, (_, i) =>
      fetchLessonSubtitles({
        lessonId: "l-c2-reading",
        videoAssetId: sharedAssetId,
        clip: false,
        signal: i === 0 ? abortedController.signal : undefined,
        mock: false,
        baseUrl: "https://api.dsuc.website",
        fetchImpl: fetchMock as unknown as typeof fetch,
        getToken: async () => "token-1",
        warmth: createApiWarmth(),
        cache,
      }),
    );

    // Wait a microtask so the single fetch is dispatched
    await Promise.resolve();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Abort caller #0 mid-flight (simulating React StrictMode unmount or single player unmount)
    abortedController.abort();
    await expect(promises[0]).rejects.toThrow();

    // Shared fetch still completes and resolves callers #1..#5
    resolveFetch(
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json", ETag: '"etag-v2"' },
      }),
    );

    const results = await Promise.all(promises.slice(1));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    for (const r of results) {
      expect(r.data.video_asset_id).toBe(sharedAssetId);
      expect(r.data.tracks[0].version).toBe(2);
    }

    // Subsequent call within the SAME lesson with matching expectedTracks uses cache with 0 HTTP requests
    const cachedHit = await fetchLessonSubtitles({
      lessonId: "l-c2-reading",
      videoAssetId: sharedAssetId,
      clip: false,
      expectedTracks: [
        {
          lang: "vi",
          label: "Tiếng Việt",
          is_default: true,
          version: 2,
          cue_count: 1,
          updated_at: "2026-11-27T10:00:00.000Z",
        },
      ],
      mock: false,
      baseUrl: "https://api.dsuc.website",
      fetchImpl: fetchMock as unknown as typeof fetch,
      getToken: async () => "token-1",
      warmth: createApiWarmth(),
      cache,
    });
    expect(cachedHit.fromCache).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("invalidates stale cache when expectedTracks bumps v1 -> v2 and isolates clipped cache keys by segmentKey", async () => {
    const cache = new SubtitleCache();
    const assetId = "d3edcb96-76dc-4fd8-92c8-ac835b4aa7f7";
    const v1Payload = {
      video_asset_id: assetId,
      clip: false,
      start_seconds: null,
      end_seconds: null,
      tracks: [
        {
          lang: "vi",
          label: "Tiếng Việt",
          is_default: true,
          version: 1,
          cue_count: 1,
          updated_at: "2026-11-20T00:00:00.000Z",
          cues: [{ start_ms: 0, end_ms: 2000, text: "Phiên bản v1" }],
        },
      ],
    };
    const v2Payload = {
      ...v1Payload,
      tracks: [
        {
          ...v1Payload.tracks[0],
          version: 2,
          updated_at: "2026-11-27T00:00:00.000Z",
          cues: [{ start_ms: 0, end_ms: 2000, text: "Phiên bản v2 mới nhất" }],
        },
      ],
    };

    const seenInm: Array<string | null> = [];
    const fetchMock = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      const inm = headers.get("If-None-Match");
      seenInm.push(inm);
      if (seenInm.length === 1) {
        return new Response(JSON.stringify(v1Payload), {
          status: 200,
          headers: { "Content-Type": "application/json", ETag: '"etag-v1"' },
        });
      }
      // If a stale If-None-Match were sent, simulate a bad 304; unconditional returns v2.
      if (inm === '"etag-v1"') {
        return new Response(null, { status: 304, headers: { ETag: '"etag-v1"' } });
      }
      return new Response(JSON.stringify(v2Payload), {
        status: 200,
        headers: { "Content-Type": "application/json", ETag: '"etag-v2"' },
      });
    });

    const warmth = createApiWarmth();
    warmth.markAwake();

    const first = await fetchLessonSubtitles({
      lessonId: "l-1",
      videoAssetId: assetId,
      mock: false,
      baseUrl: "https://api.dsuc.website",
      fetchImpl: fetchMock as unknown as typeof fetch,
      getToken: async () => "t1",
      warmth,
      cache,
    });
    expect(first.data.tracks[0].version).toBe(1);

    // expectedTracks indicates v2 is published -> MUST NOT send stale If-None-Match!
    const second = await fetchLessonSubtitles({
      lessonId: "l-1",
      videoAssetId: assetId,
      expectedTracks: [
        {
          lang: "vi",
          label: "Tiếng Việt",
          is_default: true,
          version: 2,
          cue_count: 1,
          updated_at: "2026-11-27T00:00:00.000Z",
        },
      ],
      mock: false,
      baseUrl: "https://api.dsuc.website",
      fetchImpl: fetchMock as unknown as typeof fetch,
      getToken: async () => "t1",
      warmth,
      cache,
    });
    expect(seenInm).toEqual([null, null]);
    expect(second.fromCache).toBe(false);
    expect(second.data.tracks[0].version).toBe(2);
    expect(second.data.tracks[0].cues[0].text).toBe("Phiên bản v2 mới nhất");
    expect(tracksMatchExpected(second.data.tracks, [
      { lang: "vi", label: "Tiếng Việt", is_default: true, version: 2, cue_count: 1, updated_at: "2026-11-27T00:00:00.000Z" },
    ])).toBe(true);

    // Segment isolation when clip === true
    expect(subtitleCacheKey(assetId, ["vi"], true, "media-1")).not.toBe(
      subtitleCacheKey(assetId, ["vi"], true, "media-2"),
    );
    expect(subtitleCacheKey(assetId, ["vi"], false, "media-1")).toBe(
      subtitleCacheKey(assetId, ["vi"], false, "media-2"),
    );

    // Parser accepts undefined start_seconds / end_seconds as null
    const parsedUndef = parseLessonSubtitlesResponse({
      video_asset_id: assetId,
      clip: false,
      tracks: [],
    });
    expect(parsedUndef).toEqual({
      video_asset_id: assetId,
      clip: false,
      start_seconds: null,
      end_seconds: null,
      tracks: [],
    });
  });

  it("retries transient network errors and 503 cold starts, and refreshes token once on 401", async () => {
    const cache = new SubtitleCache();
    const assetId = MOCK_HTML5_ASSET_ID;
    const payload = {
      video_asset_id: assetId,
      clip: false,
      start_seconds: null,
      end_seconds: null,
      tracks: [
        {
          lang: "vi",
          label: "Tiếng Việt",
          is_default: true,
          version: 1,
          cue_count: 1,
          updated_at: "2026-11-24T09:00:00.000Z",
          cues: [{ start_ms: 0, end_ms: 2000, text: "Khôi phục thành công" }],
        },
      ],
    };

    // 1) Network error -> 503 cold start -> 200 OK
    const warmth = createApiWarmth();
    expect(warmth.isCold()).toBe(true);
    let callCount = 0;
    const retryFetch = vi.fn(async () => {
      callCount += 1;
      if (callCount === 1) throw new TypeError("Failed to fetch");
      if (callCount === 2) return new Response(null, { status: 503 });
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json", ETag: '"etag-ok"' },
      });
    });

    const recovered = await fetchLessonSubtitles({
      lessonId: "l-cold",
      videoAssetId: assetId,
      mock: false,
      baseUrl: "https://api.dsuc.website",
      fetchImpl: retryFetch as unknown as typeof fetch,
      getToken: async () => "token-ok",
      warmth,
      retryDelayBaseMs: 1,
      cache,
    });
    expect(callCount).toBe(3);
    expect(warmth.isCold()).toBe(false);
    expect(recovered.data.tracks[0].cues[0].text).toBe("Khôi phục thành công");

    // 2) HTTP 401 -> refreshToken -> retry with fresh token -> 200 OK
    const seenAuth: Array<string | null> = [];
    const authFetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const auth = new Headers(init?.headers).get("Authorization");
      seenAuth.push(auth);
      if (auth === "Bearer stale-token") {
        return new Response(JSON.stringify({ error: { code: "unauthorized" } }), { status: 401 });
      }
      return new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json", ETag: '"etag-auth"' },
      });
    });
    const refreshToken = vi.fn(async () => "fresh-token");

    const authed = await fetchLessonSubtitles({
      lessonId: "l-auth",
      videoAssetId: assetId,
      forceRefresh: true,
      mock: false,
      baseUrl: "https://api.dsuc.website",
      fetchImpl: authFetch as unknown as typeof fetch,
      getToken: async () => "stale-token",
      refreshToken,
      warmth,
      retryDelayBaseMs: 1,
      cache: new SubtitleCache(),
    });
    expect(refreshToken).toHaveBeenCalledTimes(1);
    expect(seenAuth).toEqual(["Bearer stale-token", "Bearer fresh-token"]);
    expect(authed.data.tracks[0].cues[0].text).toBe("Khôi phục thành công");

    // 3) Persistent 401 -> throws session_expired ApiError
    const always401 = vi.fn(async () => new Response(null, { status: 401 }));
    await expect(
      fetchLessonSubtitles({
        lessonId: "l-401",
        videoAssetId: assetId,
        mock: false,
        baseUrl: "https://api.dsuc.website",
        fetchImpl: always401 as unknown as typeof fetch,
        getToken: async () => "bad-1",
        refreshToken: async () => "bad-2",
        warmth,
        retryDelayBaseMs: 1,
        cache: new SubtitleCache(),
      }),
    ).rejects.toMatchObject({ status: 401, code: "session_expired" });

    // 4) Per-attempt timeout throws timeout ApiError
    const hangingFetch = vi.fn(
      (_url: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
        }),
    );
    await expect(
      fetchLessonSubtitles({
        lessonId: "l-timeout",
        videoAssetId: assetId,
        mock: false,
        baseUrl: "https://api.dsuc.website",
        fetchImpl: hangingFetch as unknown as typeof fetch,
        getToken: async () => "t",
        warmth,
        timeoutMs: 15,
        maxRetries: 0,
        retryDelayBaseMs: 1,
        cache: new SubtitleCache(),
      }),
    ).rejects.toSatisfy((e: unknown) => e instanceof ApiError && e.code === "timeout");
  });

  it("builds LESSON_PATHS.subtitles with media_id and clip=true, and omits blank mediaId", () => {
    expect(
      LESSON_PATHS.subtitles("l-2-2", {
        videoAssetId: MOCK_YOUTUBE_ASSET_ID,
        mediaId: "seg-1",
        langs: ["vi", "en"],
        clip: true,
      }),
    ).toBe(`/lessons/l-2-2/subtitles?video_asset_id=${MOCK_YOUTUBE_ASSET_ID}&media_id=seg-1&langs=vi%2Cen&clip=true`);

    expect(
      LESSON_PATHS.subtitles("l-2-2", {
        videoAssetId: MOCK_YOUTUBE_ASSET_ID,
        mediaId: "   ",
        clip: false,
      }),
    ).toBe(`/lessons/l-2-2/subtitles?video_asset_id=${MOCK_YOUTUBE_ASSET_ID}`);
  });

  it("sends clip=true&media_id=..., isolates cache and ETag per (lessonId, mediaId, segment), and preserves dedupe for identical clipped requests", async () => {
    const cache = new SubtitleCache();
    const sharedAssetId = MOCK_YOUTUBE_ASSET_ID;
    const warmth = createApiWarmth();
    warmth.markAwake();

    const makeClippedPayload = (start: number, end: number, label: string) => ({
      video_asset_id: sharedAssetId,
      clip: true,
      start_seconds: start,
      end_seconds: end,
      tracks: [
        {
          lang: "vi",
          label: "Tiếng Việt",
          is_default: true,
          version: 1,
          cue_count: 1,
          updated_at: "2026-11-28T00:00:00.000Z",
          cues: [{ start_ms: start * 1000, end_ms: end * 1000, text: label }],
        },
      ],
    });

    const requests: Array<{ url: string; inm: string | null }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const inm = new Headers(init?.headers).get("If-None-Match");
      requests.push({ url, inm });

      const parsedUrl = new URL(url);
      const mediaId = parsedUrl.searchParams.get("media_id");
      const isLessonB = parsedUrl.pathname.includes("/l-clip-b/");

      if (isLessonB && mediaId === "seg-1") {
        return new Response(JSON.stringify(makeClippedPayload(200, 260, "Lesson B seg-1")), {
          status: 200,
          headers: { "Content-Type": "application/json", ETag: '"etag-b-seg1"' },
        });
      }
      if (mediaId === "seg-2") {
        return new Response(JSON.stringify(makeClippedPayload(120, 180, "Lesson A seg-2")), {
          status: 200,
          headers: { "Content-Type": "application/json", ETag: '"etag-a-seg2"' },
        });
      }
      return new Response(JSON.stringify(makeClippedPayload(0, 60, "Lesson A seg-1")), {
        status: 200,
        headers: { "Content-Type": "application/json", ETag: '"etag-a-seg1"' },
      });
    });

    // 1) Lesson A, seg-1 (segmentKey omitted -> defaults cleanly using lessonId + mediaId)
    const a1 = await fetchLessonSubtitles({
      lessonId: "l-clip-a",
      videoAssetId: sharedAssetId,
      mediaId: "seg-1",
      clip: true,
      mock: false,
      baseUrl: "https://api.dsuc.website",
      fetchImpl: fetchMock as unknown as typeof fetch,
      getToken: async () => "token",
      warmth,
      cache,
    });
    expect(a1.fromCache).toBe(false);
    expect(a1.data.clip).toBe(true);
    expect(a1.data.tracks[0].cues[0].text).toBe("Lesson A seg-1");
    expect(requests[0].url).toContain("clip=true");
    expect(requests[0].url).toContain("media_id=seg-1");
    expect(requests[0].inm).toBeNull();

    // 2) Lesson A, seg-2 sharing the same videoAssetId -> MUST NOT reuse seg-1 cache or send seg-1 ETag
    const a2 = await fetchLessonSubtitles({
      lessonId: "l-clip-a",
      videoAssetId: sharedAssetId,
      mediaId: "seg-2",
      clip: true,
      mock: false,
      baseUrl: "https://api.dsuc.website",
      fetchImpl: fetchMock as unknown as typeof fetch,
      getToken: async () => "token",
      warmth,
      cache,
    });
    expect(a2.fromCache).toBe(false);
    expect(a2.data.tracks[0].cues[0].text).toBe("Lesson A seg-2");
    expect(requests[1].url).toContain("media_id=seg-2");
    expect(requests[1].inm).toBeNull();

    // 3) Lesson B, seg-1 sharing same videoAssetId AND mediaId -> MUST NOT collide with Lesson A cache/ETag
    const b1 = await fetchLessonSubtitles({
      lessonId: "l-clip-b",
      videoAssetId: sharedAssetId,
      mediaId: "seg-1",
      clip: true,
      mock: false,
      baseUrl: "https://api.dsuc.website",
      fetchImpl: fetchMock as unknown as typeof fetch,
      getToken: async () => "token",
      warmth,
      cache,
    });
    expect(b1.fromCache).toBe(false);
    expect(b1.data.tracks[0].cues[0].text).toBe("Lesson B seg-1");
    expect(requests[2].inm).toBeNull();

    // 4) Re-fetching Lesson A seg-1 hits local cache (0 extra requests)
    const a1Cached = await fetchLessonSubtitles({
      lessonId: "l-clip-a",
      videoAssetId: sharedAssetId,
      mediaId: "seg-1",
      clip: true,
      mock: false,
      baseUrl: "https://api.dsuc.website",
      fetchImpl: fetchMock as unknown as typeof fetch,
      getToken: async () => "token",
      warmth,
      cache,
    });
    expect(a1Cached.fromCache).toBe(true);
    expect(a1Cached.data.tracks[0].cues[0].text).toBe("Lesson A seg-1");
    expect(fetchMock).toHaveBeenCalledTimes(3);

    // 5) In-flight dedupe preserved for identical (lessonId, videoAssetId, mediaId, clip, segmentKey)
    let resolvePending!: (res: Response) => void;
    const dedupeFetch = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolvePending = resolve;
        }),
    );
    const dedupeCache = new SubtitleCache();
    const p1 = fetchLessonSubtitles({
      lessonId: "l-dedupe",
      videoAssetId: sharedAssetId,
      mediaId: "seg-1",
      clip: true,
      segmentKey: "l-dedupe:seg-1:0:60",
      mock: false,
      baseUrl: "https://api.dsuc.website",
      fetchImpl: dedupeFetch as unknown as typeof fetch,
      getToken: async () => "token",
      warmth,
      cache: dedupeCache,
    });
    const p2 = fetchLessonSubtitles({
      lessonId: "l-dedupe",
      videoAssetId: sharedAssetId,
      mediaId: "seg-1",
      clip: true,
      segmentKey: "l-dedupe:seg-1:0:60",
      mock: false,
      baseUrl: "https://api.dsuc.website",
      fetchImpl: dedupeFetch as unknown as typeof fetch,
      getToken: async () => "token",
      warmth,
      cache: dedupeCache,
    });
    await Promise.resolve();
    expect(dedupeFetch).toHaveBeenCalledTimes(1);
    resolvePending(
      new Response(JSON.stringify(makeClippedPayload(0, 60, "Deduped seg-1")), {
        status: 200,
        headers: { "Content-Type": "application/json", ETag: '"etag-dedupe"' },
      }),
    );
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.data.tracks[0].cues[0].text).toBe("Deduped seg-1");
    expect(r2.data.tracks[0].cues[0].text).toBe("Deduped seg-1");

    // In-flight key distinguishes different mediaIds when clip === true
    expect(subtitleInFlightKey("l-1", sharedAssetId, ["vi"], true, "seg", "media-1")).not.toBe(
      subtitleInFlightKey("l-1", sharedAssetId, ["vi"], true, "seg", "media-2"),
    );
  });
});

describe("lesson parser extensions & #media:<id> links", () => {
  it("parses valid #media:<id> links and rejects invalid ones", () => {
    expect(parseMediaRef("#media:cpi-walkthrough")).toBe("cpi-walkthrough");
    expect(parseMediaRef("#media:step_1")).toBe("step_1");
    expect(parseMediaRef("#media:UPPERCASE")).toBeNull();
    expect(parseMediaRef("#L10-15")).toBeNull();
    expect(parseMediaRef("https://example.com/#media:cpi")).toBeNull();
  });

  it("parses ReadingContent.media[] (capped at 6, deduplicated) and VideoContent subtitle fields", () => {
    const base = {
      id: "l-test",
      course_slug: "rust",
      course_title: "Rust",
      number: "1.1",
      title: "Test",
      kind: "reading",
      duration_minutes: 10,
      chapter: { number: 1, title: "Ch1" },
      completed: false,
      prev: null,
      next: null,
      questions: [],
      answers: [],
    };
    const items = Array.from({ length: 8 }, (_, i) => ({
      id: i === 1 ? "vid-0" : `vid-${i}`,
      title: `Video ${i}`,
      video_url: `https://cdn.example.com/v${i}.mp4`,
      poster_url: null,
      video_asset_id: MOCK_HTML5_ASSET_ID,
      start_seconds: 0,
      end_seconds: 30,
    }));
    const parsed = parseLessonDetail({
      ...base,
      content: { type: "reading", markdown: "# Hi", files: [], media: items },
    });
    expect(parsed?.content.type).toBe("reading");
    if (parsed?.content.type === "reading") {
      expect(parsed.content.media).toHaveLength(6);
      expect(new Set(parsed.content.media?.map((m) => m.id)).size).toBe(6);
    }
  });
});
