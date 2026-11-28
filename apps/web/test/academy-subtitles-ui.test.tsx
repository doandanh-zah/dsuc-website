// @vitest-environment jsdom
vi.mock("server-only", () => ({}));
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CinemaPlayer } from "@/components/academy/lesson/cinema-player";
import { ReadingLesson } from "@/components/academy/lesson/reading-lesson";
import type { LessonSubtitleTrack, ReadingContent } from "@/lib/academy/lesson";
import type { PlayerAdapter, PlayerState } from "@/lib/academy/player-sync";
import * as subtitlesMod from "@/lib/academy/subtitles";
import { ApiError } from "@/lib/api/errors";
import { MOCK_HTML5_ASSET_ID } from "@/lib/api/mock-academy-subtitles";

let root: Root;
let host: HTMLDivElement;

beforeAll(() => {
  Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }),
  });
});

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});

async function render(node: Parameters<Root["render"]>[0]) {
  await act(async () => root.render(node));
}

async function click(element: Element | null) {
  expect(element).not.toBeNull();
  await act(async () => (element as HTMLElement).click());
}

const SAMPLE_TRACKS: LessonSubtitleTrack[] = [
  {
    lang: "vi",
    label: "Tiếng Việt",
    is_default: true,
    version: 1,
    cue_count: 3,
    updated_at: "2026-11-24T00:00:00.000Z",
    cues: [
      { start_ms: 0, end_ms: 9000, text: "Mở đầu ngoài đoạn bài học" },
      { start_ms: 10000, end_ms: 25000, text: "Câu phụ đề chính tiếng Việt" },
      { start_ms: 26000, end_ms: 40000, text: "Câu kết thúc ngoài đoạn" },
    ],
  },
  {
    lang: "en",
    label: "English",
    is_default: false,
    version: 1,
    cue_count: 3,
    updated_at: "2026-11-24T00:00:00.000Z",
    cues: [
      { start_ms: 0, end_ms: 9000, text: "Intro outside segment" },
      { start_ms: 10000, end_ms: 25000, text: "Primary English subtitle line" },
      { start_ms: 26000, end_ms: 40000, text: "Outro outside segment" },
    ],
  },
];

function createStubAdapter(provider: "youtube" | "html5", initialSec = 12) {
  let time = initialSec;
  let state: PlayerState = "playing";
  const listeners = new Set<() => void>();
  const seekTo = vi.fn((s: number) => {
    time = s;
    for (const l of listeners) l();
  });
  const play = vi.fn(() => {
    state = "playing";
    for (const l of listeners) l();
  });
  const pause = vi.fn(() => {
    state = "paused";
    for (const l of listeners) l();
  });
  const adapter: PlayerAdapter = {
    provider,
    getCurrentTime: () => time,
    getPlaybackRate: () => 1,
    getState: () => state,
    seekTo,
    play,
    pause,
    subscribe: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    destroy: () => listeners.clear(),
  };
  return {
    adapter,
    seekTo,
    play,
    pause,
    advanceTo: (s: number) => {
      time = s;
      for (const l of listeners) l();
    },
  };
}

describe("CinemaPlayer YouTube & HTML5 subtitle UI policies", () => {
  it("enforces 0px-gap Letterbox Docked subtitle for YouTube (NEVER overlays YouTube iframe) and keeps controls below strip", async () => {
    const stub = createStubAdapter("youtube", 12);
    await render(
      <CinemaPlayer
        lessonId="l-2-1"
        title="Mint và token account"
        videoUrl="https://www.youtube.com/watch?v=0P8JeL3TURU"
        posterUrl={null}
        startSeconds={10}
        endSeconds={25}
        initialTracks={SAMPLE_TRACKS}
        nextLessonHref="/academy/rust-anchor-co-ban/l-2-2"
        testAdapter={stub.adapter}
      />,
    );

    // YouTube MUST NEVER render an overlay over the iframe
    expect(host.querySelector('[data-testid="subtitle-overlay"]')).toBeNull();
    const docked = host.querySelector('[data-testid="subtitle-docked"]');
    const controls = host.querySelector('[data-testid="subtitle-controls"]');
    expect(docked).not.toBeNull();
    expect(controls).not.toBeNull();
    // Docked subtitle strip must come BEFORE controls bar in DOM order
    expect(docked!.compareDocumentPosition(controls!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(host.querySelector('[data-testid="youtube-docked-badge"]')?.textContent).toContain("DOCKED (YOUTUBE)");
    expect(docked!.textContent).toContain("Câu phụ đề chính tiếng Việt");
    expect(docked!.textContent).toContain("Primary English subtitle line");
    // Native YouTube iframe keeps allowFullScreen
    expect(host.querySelector("iframe")?.hasAttribute("allowfullscreen")).toBe(true);

    // Transcript defaults to segment-only cues [10, 25] to avoid rendering thousands of out-of-segment rows
    expect(host.querySelectorAll('[data-testid="transcript-cue"]').length).toBe(1);
    expect(host.querySelectorAll('[data-out-of-segment="true"]').length).toBe(0);

    // Toggling "Toàn bộ video" reveals all 3 cues with the 2 outside [10, 25] dimmed
    const allScopeBtn = host.querySelector('[data-testid="transcript-scope-all"]');
    await click(allScopeBtn);
    const outOfSegment = host.querySelectorAll('[data-out-of-segment="true"]');
    expect(outOfSegment.length).toBe(2);

    // Clicking a transcript cue seeks immediately
    const cueButtons = [...host.querySelectorAll('[data-testid="transcript-cue"]')];
    await click(cueButtons[0]);
    expect(stub.seekTo).toHaveBeenCalledWith(0);

    // Reaching end_seconds triggers end-of-segment action bar
    await act(async () => {
      stub.advanceTo(25.5);
    });
    const endBar = host.querySelector('[data-testid="segment-end-bar"]');
    expect(endBar).not.toBeNull();
    expect(endBar!.textContent).toContain("Xem lại đoạn");
    expect(endBar!.textContent).toContain("Xem tiếp");
    expect(endBar!.textContent).toContain("Chuyển bài tiếp theo");

    // Clicking "Xem tiếp" hides bar and resumes without re-pausing
    const continueBtn = [...endBar!.querySelectorAll("button")].find((b) => b.textContent?.includes("Xem tiếp"))!;
    await click(continueBtn);
    expect(host.querySelector('[data-testid="segment-end-bar"]')).toBeNull();
    expect(stub.play).toHaveBeenCalled();
  });

  it("renders Direct Cinema Overlay by default for HTML5 <video> with Overlay | Docked toggle and no duplicate docked box", async () => {
    const stub = createStubAdapter("html5", 12);
    await render(
      <CinemaPlayer
        lessonId="l-1-1"
        title="Account và chương trình"
        videoUrl="https://media.example.test/lesson.mp4"
        posterUrl={null}
        initialTracks={SAMPLE_TRACKS}
        testAdapter={stub.adapter}
      />,
    );

    // Default: Direct Cinema Overlay active, NO duplicate docked box below
    expect(host.querySelector('[data-testid="subtitle-overlay"]')?.textContent).toContain("Câu phụ đề chính tiếng Việt");
    expect(host.querySelector('[data-testid="subtitle-docked"]')).toBeNull();

    // Toggle to Docked -> overlay disappears, docked strip appears
    const dockedBtn = [...host.querySelectorAll("button")].find((b) => b.textContent === "Docked")!;
    await click(dockedBtn);
    expect(host.querySelector('[data-testid="subtitle-overlay"]')).toBeNull();
    expect(host.querySelector('[data-testid="subtitle-docked"]')?.textContent).toContain("Câu phụ đề chính tiếng Việt");

    // Switch language to Off -> neither overlay nor docked box rendered
    const offBtn = [...host.querySelectorAll("button")].find((b) => b.textContent === "Tắt")!;
    await click(offBtn);
    expect(host.querySelector('[data-testid="subtitle-overlay"]')).toBeNull();
    expect(host.querySelector('[data-testid="subtitle-docked"]')).toBeNull();
  });
});

describe("ReadingLesson media[] and #media:<id> anchor links", () => {
  it("renders embedded media cards and scrolls/focuses target card when clicking #media:<id>", async () => {
    const content: ReadingContent = {
      type: "reading",
      files: [],
      markdown: "Xem [video minh hoạ CPI](#media:cpi-walkthrough) bên dưới.",
      media: [
        {
          id: "cpi-walkthrough",
          title: "Minh hoạ luồng gọi CPI",
          video_url: "https://media.example.test/cpi.mp4",
          poster_url: null,
          video_asset_id: MOCK_HTML5_ASSET_ID,
          start_seconds: 0,
          end_seconds: null,
        },
      ],
    };

    await render(<ReadingLesson content={content} lessonId="l-2-2" />);
    const card = host.querySelector("#media-cpi-walkthrough") as HTMLElement | null;
    expect(card).not.toBeNull();
    const scrollSpy = vi.spyOn(card!, "scrollIntoView");
    const focusSpy = vi.spyOn(card!, "focus");

    const mediaBtn = [...host.querySelectorAll("article button")].find((b) =>
      b.textContent?.includes("video minh hoạ CPI"),
    )!;
    await click(mediaBtn);

    expect(scrollSpy).toHaveBeenCalledWith({ behavior: "smooth", block: "start" });
    expect(focusSpy).toHaveBeenCalled();
  });

  it("fetches clipped subtitles with mediaId and segmentKey per segmented ReadingMediaItem and renders isolated segment cues", async () => {
    subtitlesMod.subtitleCache.clear();
    const sharedAssetId = "d3edcb96-76dc-4fd8-92c8-ac835b4aa7f7";
    const clippedByMediaId: Record<string, { start: number; end: number; cue: { start_ms: number; end_ms: number; text: string } }> = {
      "seg-1": { start: 0, end: 60, cue: { start_ms: 0, end_ms: 30000, text: "Đoạn 1: Giới thiệu Solana" } },
      "seg-2": { start: 120, end: 180, cue: { start_ms: 120000, end_ms: 150000, text: "Đoạn 2: Tạo PDA trong Anchor" } },
      "seg-3": { start: 300, end: 360, cue: { start_ms: 300000, end_ms: 330000, text: "Đoạn 3: Deploy lên Devnet" } },
    };

    const fetchSpy = vi.spyOn(subtitlesMod, "fetchLessonSubtitles").mockImplementation(async (params) => {
      const seg = params.mediaId ? clippedByMediaId[params.mediaId] : undefined;
      expect(seg).toBeDefined();
      return {
        data: {
          video_asset_id: sharedAssetId,
          clip: Boolean(params.clip),
          start_seconds: seg!.start,
          end_seconds: seg!.end,
          tracks: [
            {
              lang: "vi",
              label: "Tiếng Việt",
              is_default: true,
              version: 2,
              cue_count: 1,
              updated_at: "2026-11-28T00:00:00.000Z",
              cues: [seg!.cue],
            },
          ],
        },
        fromCache: false,
        etag: `"etag-${params.mediaId}"`,
      };
    });

    const content: ReadingContent = {
      type: "reading",
      files: [],
      markdown: "Bài đọc nhiều đoạn video cùng nguồn.",
      media: [
        {
          id: "seg-1",
          title: "Phần 1",
          video_url: "https://www.youtube.com/watch?v=0P8JeL3TURU",
          poster_url: null,
          video_asset_id: sharedAssetId,
          start_seconds: 0,
          end_seconds: 60,
        },
        {
          id: "seg-2",
          title: "Phần 2",
          video_url: "https://www.youtube.com/watch?v=0P8JeL3TURU",
          poster_url: null,
          video_asset_id: sharedAssetId,
          start_seconds: 120,
          end_seconds: 180,
        },
        {
          id: "seg-3",
          title: "Phần 3",
          video_url: "https://www.youtube.com/watch?v=0P8JeL3TURU",
          poster_url: null,
          video_asset_id: sharedAssetId,
          start_seconds: 300,
          end_seconds: 360,
        },
      ],
    };

    await render(<ReadingLesson content={content} lessonId="l-c4-multi" />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchSpy).toHaveBeenCalledTimes(3);
    expect(fetchSpy).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        lessonId: "l-c4-multi",
        videoAssetId: sharedAssetId,
        mediaId: "seg-1",
        clip: true,
        segmentKey: "l-c4-multi:seg-1:0:60",
      }),
    );
    expect(fetchSpy).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        lessonId: "l-c4-multi",
        videoAssetId: sharedAssetId,
        mediaId: "seg-2",
        clip: true,
        segmentKey: "l-c4-multi:seg-2:120:180",
      }),
    );
    expect(fetchSpy).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({
        lessonId: "l-c4-multi",
        videoAssetId: sharedAssetId,
        mediaId: "seg-3",
        clip: true,
        segmentKey: "l-c4-multi:seg-3:300:360",
      }),
    );

    const dockedStrips = [...host.querySelectorAll('[data-testid="subtitle-docked"]')];
    expect(dockedStrips).toHaveLength(3);
    expect(dockedStrips[0].textContent).toContain("Đoạn 1: Giới thiệu Solana");
    expect(dockedStrips[1].textContent).toContain("Đoạn 2: Tạo PDA trong Anchor");
    expect(dockedStrips[2].textContent).toContain("Đoạn 3: Deploy lên Devnet");
    // Clipped server responses do not render an unclipped "Toàn bộ video" toggle
    expect(host.querySelector('[data-testid="transcript-scope-all"]')).toBeNull();
  });

  it("passes clip: false and segmentKey: null when CinemaPlayer is unsegmented", async () => {
    const fetchSpy = vi.spyOn(subtitlesMod, "fetchLessonSubtitles").mockResolvedValueOnce({
      data: {
        video_asset_id: MOCK_HTML5_ASSET_ID,
        clip: false,
        start_seconds: null,
        end_seconds: null,
        tracks: [SAMPLE_TRACKS[0]],
      },
      fromCache: false,
      etag: '"etag-full"',
    });

    await render(
      <CinemaPlayer
        lessonId="l-unsegmented"
        mediaId="full-walkthrough"
        title="Full video"
        videoUrl="https://www.youtube.com/watch?v=0P8JeL3TURU"
        posterUrl={null}
        videoAssetId={MOCK_HTML5_ASSET_ID}
      />,
    );
    await act(async () => {
      await Promise.resolve();
    });

    expect(fetchSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        lessonId: "l-unsegmented",
        mediaId: "full-walkthrough",
        videoAssetId: MOCK_HTML5_ASSET_ID,
        clip: false,
        segmentKey: null,
      }),
    );
  });
});

describe("CinemaPlayer 4 subtitle states, retry recovery, and lesson transitions", () => {
  it("distinguishes loading, error (+ Retry recovery), unavailable, and empty silent-gap states in Docked mode", async () => {
    let rejectFirst!: (err: unknown) => void;
    let resolveSecond!: (res: subtitlesMod.FetchLessonSubtitlesResult) => void;
    const spy = vi
      .spyOn(subtitlesMod, "fetchLessonSubtitles")
      .mockImplementationOnce(
        () =>
          new Promise((_resolve, reject) => {
            rejectFirst = reject;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve;
          }),
      );

    const stub = createStubAdapter("youtube", 12);
    await render(
      <CinemaPlayer
        lessonId="l-states"
        title="Trạng thái phụ đề"
        videoUrl="https://www.youtube.com/watch?v=0P8JeL3TURU"
        posterUrl={null}
        videoAssetId="asset-states"
        testAdapter={stub.adapter}
      />,
    );

    // 1. Loading state
    const docked = () => host.querySelector('[data-testid="subtitle-docked"]');
    expect(docked()?.getAttribute("data-subtitle-state")).toBe("loading");
    expect(docked()?.textContent).toContain("Đang tải phụ đề");

    // 2. Error state with specific ApiError message + Retry button
    await act(async () => {
      rejectFirst(new ApiError(0, "network_error", "Không thể kết nối máy chủ. Kiểm tra kết nối rồi thử lại."));
    });
    expect(docked()?.getAttribute("data-subtitle-state")).toBe("error");
    expect(docked()?.textContent).toContain("Không thể kết nối máy chủ");

    // Click Retry -> immediately enters loading and passes forceRefresh: true
    const retryBtn = host.querySelector('[data-testid="subtitle-retry-btn"]');
    await click(retryBtn);
    expect(docked()?.getAttribute("data-subtitle-state")).toBe("loading");
    expect(spy).toHaveBeenLastCalledWith(expect.objectContaining({ forceRefresh: true }));

    // Resolve Retry with valid track -> active cue at 12s
    await act(async () => {
      resolveSecond({
        data: {
          video_asset_id: "asset-states",
          clip: false,
          start_seconds: null,
          end_seconds: null,
          tracks: [SAMPLE_TRACKS[0]],
        },
        fromCache: false,
        etag: '"v1"',
      });
    });
    expect(docked()?.getAttribute("data-subtitle-state")).toBe("active");
    expect(docked()?.textContent).toContain("Câu phụ đề chính tiếng Việt");

    // 3. Silent gap (9.5s is between cue 0..9s and cue 10..25s) -> empty state
    await act(async () => {
      stub.advanceTo(9.5);
    });
    expect(docked()?.getAttribute("data-subtitle-state")).toBe("empty");

    // 4. Unavailable state when backend returns 0 published tracks
    spy.mockResolvedValueOnce({
      data: {
        video_asset_id: "asset-empty",
        clip: false,
        start_seconds: null,
        end_seconds: null,
        tracks: [],
      },
      fromCache: false,
      etag: null,
    });
    await render(
      <CinemaPlayer
        lessonId="l-no-tracks"
        title="Chưa có phụ đề"
        videoUrl="https://www.youtube.com/watch?v=0P8JeL3TURU"
        posterUrl={null}
        videoAssetId="asset-empty"
        testAdapter={stub.adapter}
      />,
    );
    await act(async () => {
      await Promise.resolve();
    });
    expect(docked()?.getAttribute("data-subtitle-state")).toBe("unavailable");
    expect(docked()?.textContent).toContain("Chưa có phụ đề cho ngôn ngữ này");
  });

  it("shows error + working Retry button in HTML5 Overlay mode", async () => {
    vi.spyOn(subtitlesMod, "fetchLessonSubtitles")
      .mockRejectedValueOnce(new ApiError(503, "server_error", "Máy chủ đang gặp sự cố. Vui lòng thử lại sau."))
      .mockResolvedValueOnce({
        data: {
          video_asset_id: "asset-h5",
          clip: false,
          start_seconds: null,
          end_seconds: null,
          tracks: [SAMPLE_TRACKS[0]],
        },
        fromCache: false,
        etag: '"h5"',
      });

    const stub = createStubAdapter("html5", 12);
    await render(
      <CinemaPlayer
        lessonId="l-h5-err"
        title="HTML5 Overlay Error"
        videoUrl="https://media.example.test/lesson.mp4"
        posterUrl={null}
        videoAssetId="asset-h5"
        testAdapter={stub.adapter}
      />,
    );
    await act(async () => {
      await Promise.resolve();
    });

    const overlay = () => host.querySelector('[data-testid="subtitle-overlay"]');
    expect(overlay()?.getAttribute("data-subtitle-state")).toBe("error");
    expect(overlay()?.textContent).toContain("Máy chủ đang gặp sự cố");

    await click(host.querySelector('[data-testid="subtitle-retry-btn"]'));
    await act(async () => {
      await Promise.resolve();
    });
    expect(overlay()?.getAttribute("data-subtitle-state")).toBe("active");
    expect(overlay()?.textContent).toContain("Câu phụ đề chính tiếng Việt");
  });

  it("auto-selects available track on lesson switch so Vietsub is never blanked out, and syncs at 1.5x / pause / resume", async () => {
    let time = 12;
    let rate = 1.5;
    let state: PlayerState = "playing";
    const listeners = new Set<() => void>();
    const adapter: PlayerAdapter = {
      provider: "youtube",
      getCurrentTime: () => time,
      getPlaybackRate: () => rate,
      getState: () => state,
      seekTo: (s) => {
        time = s;
        for (const l of listeners) l();
      },
      play: () => {
        state = "playing";
        for (const l of listeners) l();
      },
      pause: () => {
        state = "paused";
        for (const l of listeners) l();
      },
      subscribe: (l) => {
        listeners.add(l);
        return () => listeners.delete(l);
      },
      destroy: () => listeners.clear(),
    };

    // Start on lesson with VI + EN, user chooses EN
    await render(
      <CinemaPlayer
        lessonId="l-a"
        title="Lesson A"
        videoUrl="https://www.youtube.com/watch?v=0P8JeL3TURU"
        posterUrl={null}
        videoAssetId="asset-a"
        startSeconds={10}
        endSeconds={25}
        initialTracks={SAMPLE_TRACKS}
        testAdapter={adapter}
      />,
    );
    const enBtn = [...host.querySelectorAll("button")].find((b) => b.textContent === "EN")!;
    await click(enBtn);
    expect(host.querySelector('[data-testid="subtitle-docked"]')?.textContent).toContain("Primary English subtitle line");

    // Pause, resume, seek at 1.5x
    await act(async () => {
      adapter.pause();
      time = 15;
      rate = 1.5;
      adapter.play();
    });
    expect(host.querySelector('[data-testid="subtitle-docked"]')?.textContent).toContain("Primary English subtitle line");

    // Switch to lesson B which ONLY has VI track -> MUST auto-select VI instead of blanking out!
    await render(
      <CinemaPlayer
        lessonId="l-b"
        title="Lesson B"
        videoUrl="https://www.youtube.com/watch?v=0P8JeL3TURU"
        posterUrl={null}
        videoAssetId="asset-b"
        startSeconds={10}
        endSeconds={25}
        initialTracks={[SAMPLE_TRACKS[0]]}
        testAdapter={adapter}
      />,
    );
    expect(host.querySelector('[data-testid="subtitle-docked"]')?.getAttribute("data-subtitle-state")).toBe("active");
    expect(host.querySelector('[data-testid="subtitle-docked"]')?.textContent).toContain("Câu phụ đề chính tiếng Việt");
  });
});
