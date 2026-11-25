// @vitest-environment jsdom
vi.mock("server-only", () => ({}));
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CinemaPlayer } from "@/components/academy/lesson/cinema-player";
import { ReadingLesson } from "@/components/academy/lesson/reading-lesson";
import type { LessonSubtitleTrack, ReadingContent } from "@/lib/academy/lesson";
import type { PlayerAdapter, PlayerState } from "@/lib/academy/player-sync";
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

    // Transcript dims cues outside [10, 25]
    const outOfSegment = host.querySelectorAll('[data-out-of-segment="true"]');
    expect(outOfSegment.length).toBe(2);

    // Clicking a transcript cue seeks immediately
    const cueButtons = [...host.querySelectorAll('[data-testid="transcript-panel"] button')];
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
});
