// @vitest-environment jsdom
import fs from "node:fs";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { VideoLesson } from "@/components/academy/lesson/video-lesson";
import { SlideLesson } from "@/components/academy/lesson/slide-lesson";
import { parseLessonDetail, safeUrl, type VideoContent, type SlideContent } from "@/lib/academy/lesson";
import { mockLessonBody } from "@/lib/api/mock-academy-content";
import { mockFetch } from "@/lib/api/mock";
import { checkLearnerResponse } from "@/lib/api/learner-contract";

let root: Root;
let host: HTMLDivElement;
beforeAll(() => {
  Object.defineProperty(Element.prototype, "scrollIntoView", { configurable: true, value() {} });
});
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  localStorage.clear();
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.restoreAllMocks(); });

async function render(node: Parameters<Root["render"]>[0]) { await act(async () => root.render(node)); }
async function click(element: Element | null) {
  expect(element).not.toBeNull();
  await act(async () => (element as HTMLElement).click());
}
const lesson = {
  id: "fixture-lesson", course_slug: "fixture", course_title: "Fixture", number: "1.1", title: "Fixture lesson",
  kind: "video", chapter: { number: 1, title: "Fixture chapter" }, duration_minutes: null, completed: false,
  prev: null, next: null, questions: [], answers: [],
};

describe("learner media mappings", () => {
  it("serves the affected lesson without a substitute video and keeps its real PDF link", async () => {
    const raw = await mockFetch("/lessons/l-2-3", undefined, { did: "did:privy:test" });
    expect(() => checkLearnerResponse("/lessons/l-2-3", "GET", 200, raw)).not.toThrow();
    const parsed = parseLessonDetail(raw)!;
    expect(parsed.title).toBe("Tạo token SPL đầu tiên");
    expect(parsed.content.type).toBe("video");
    if (parsed.content.type !== "video") throw new Error("Expected video content");
    expect(parsed.content.video_url).toBe("about:blank");
    expect(parsed.content.poster_url).toBeNull();
    expect(parsed.content.summary).toContain("nội dung video vẫn còn thiếu");
    const pdf = parsed.content.resources.find((r) => r.kind === "pdf")!;
    expect(pdf.url).toMatch(/\/images\/mock\/slides\/token-account\.pdf$/);
    await render(<VideoLesson content={parsed.content} title={parsed.title} />);
    expect(host.querySelector("[role=status]")?.textContent).toContain("Chưa có video bài học được duyệt");
    expect(host.querySelector("iframe,video,img,button[aria-label^='Phát video'],a[aria-label^='Mở video']")).toBeNull();
    expect(host.querySelector('a[href$="/images/mock/slides/token-account.pdf"]')).not.toBeNull();
    await click([...host.querySelectorAll("[role=tab]")].find((tab) => tab.textContent?.includes("Tài liệu"))!);
    expect(host.querySelector('a[href$="/images/mock/slides/token-account.pdf"]')).not.toBeNull();
  });

  it.each(["Nền tảng Solana", "Product discovery", "Media planning"])("does not reuse a sample video for %s", async (title) => {
    const { content } = mockLessonBody("unmapped-video", title, "video");
    expect(content).toMatchObject({ type: "video", video_url: "about:blank", poster_url: null, resources: [] });
    expect(JSON.stringify(content)).not.toContain("M7lc1UVf-VE");
    expect(content.type === "video" && content.summary).toContain("Chưa có video được duyệt");
    await render(<VideoLesson content={content as VideoContent} title={title} />);
    expect(host.querySelector("iframe,video,img,a,button[aria-label^='Phát video']")).toBeNull();
  });

  it("does not reuse token-account slides for an unmapped lesson", async () => {
    const body = mockLessonBody("unmapped-slides", "Product discovery", "slide");
    expect(body.content).toEqual({ type: "slide", pages: [], pdf_url: null });
    const parsed = parseLessonDetail({ ...lesson, kind: "slide", content: body.content });
    expect(parsed?.content).toEqual(body.content);
    expect(() => checkLearnerResponse("/lessons/fixture-lesson", "GET", 200, { ...lesson, kind: "slide", content: body.content })).not.toThrow();
    await render(<SlideLesson content={body.content as SlideContent} title="Product discovery" />);
    expect(host.querySelector("[role=status]")?.textContent).toContain("Chưa có slide bài học được duyệt");
    expect(host.querySelector("img,a,button")).toBeNull();
    await act(async () => { for (const key of ["ArrowRight", "ArrowLeft", "f"]) window.dispatchEvent(new KeyboardEvent("keydown", { key })); });
    expect(host.textContent).not.toMatch(/Trang [01] \/ 0|NaN/);
  });

  it("retains all six topic-specific slide assets and the existing six-page PDF", async () => {
    const { content } = mockLessonBody("l-2-4", "Token account và ATA", "slide");
    if (content.type !== "slide") throw new Error("Expected slide content");
    expect(content.pages).toHaveLength(6);
    expect(content.pages[0].alt).toBe("Token account và ATA");
    expect(content.pdf_url).toBe("/images/mock/slides/token-account.pdf");
    for (const p of content.pages) {
      const bytes = fs.readFileSync(`test/fixtures/media/mock/${p.image_url.replace("/images/mock/", "")}`);
      expect(bytes.subarray(1, 4).toString()).toBe("PNG");
    }
    const pdf = fs.readFileSync("test/fixtures/media/mock/slides/token-account.pdf");
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
    expect((pdf.toString("latin1").match(/\/Type\s*\/Page\b/g) ?? [])).toHaveLength(6);
    await render(<SlideLesson content={content} title="Token account và ATA" />);
    expect(host.querySelector('img[alt="Token account và ATA"]')).not.toBeNull();
    await click(host.querySelector('button[aria-label="Trang sau"]'));
    expect(host.querySelector('img[alt="Mint giữ tổng cung và quyền mint"]')).not.toBeNull();
    expect(host.querySelector('a[href="/images/mock/slides/token-account.pdf"]')).not.toBeNull();
  });
});

describe("media state compatibility", () => {
  it("accepts only the exact blank-video marker while other unsafe schemes remain rejected", () => {
    expect(parseLessonDetail({ ...lesson, content: { type: "video", video_url: "about:blank", poster_url: null, summary: null, resources: [] } })?.content.type).toBe("video");
    expect(safeUrl("about:blank")).toBeNull();
    for (const video_url of ["javascript:alert(1)", "data:video/mp4;base64,AAAA", "about:srcdoc"]) {
      expect(parseLessonDetail({ ...lesson, content: { type: "video", video_url, resources: [] } })).toBeNull();
    }
    expect(parseLessonDetail({ ...lesson, kind: "slide", content: { type: "slide", pages: null, pdf_url: null } })).toBeNull();
    expect(parseLessonDetail({ ...lesson, kind: "slide", content: { type: "slide", pages: [{ image_url: "javascript:alert(1)" }], pdf_url: null } })).toBeNull();
  });

  it("keeps a provided video lazy and resets playback when its source changes", async () => {
    const content: VideoContent = { type: "video", video_url: "https://media.example.test/lesson.mp4", poster_url: null, summary: null, resources: [] };
    await render(<VideoLesson content={content} title="Fixture video" />);
    expect(host.querySelector("video,iframe")).toBeNull();
    await click(host.querySelector('button[aria-label="Phát video: Fixture video"]'));
    expect(host.querySelector("video")?.getAttribute("src")).toBe(content.video_url);
    await render(<VideoLesson content={{ ...content, video_url: "about:blank" }} title="Missing video" />);
    expect(host.querySelector("video,iframe")).toBeNull();
    await render(<VideoLesson content={{ ...content, video_url: "https://media.example.test/next.mp4" }} title="Next fixture" />);
    expect(host.querySelector("video,iframe")).toBeNull();
    expect(host.querySelector('button[aria-label="Phát video: Next fixture"]')).not.toBeNull();
  });

  it("keeps a supplied PDF available even before slide images are ready", async () => {
    await render(<SlideLesson content={{ type: "slide", pages: [], pdf_url: "/images/mock/slides/token-account.pdf" }} title="PDF fixture" />);
    expect(host.querySelector('a[aria-label="Tải PDF: PDF fixture"]')?.getAttribute("href")).toBe("/images/mock/slides/token-account.pdf");
    expect(host.querySelector("img,button")).toBeNull();
  });
});
