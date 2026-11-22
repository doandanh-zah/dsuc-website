// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ path: "/admin/courses/c-1/lessons/x", push: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path, useRouter: () => ({ push: nav.push }) }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("@/lib/api/client", async (original) => ({ ...(await original<object>()), apiFetch: vi.fn() }));
vi.mock("@/components/ui/sheet", () => ({
  Sheet: ({ open, label, children }: { open: boolean; label: string; children: ReactNode }) => (open ? <div role="dialog" aria-label={label}>{children}</div> : null),
}));

import { AUTOSAVE_MS, LessonEditor } from "@/components/admin/lessons/lesson-editor";
import { apiFetch } from "@/lib/api/client";
import { MOCK_ME_STORAGE_KEY, mockFetch } from "@/lib/api/mock";
import { readCatalog } from "@/lib/api/mock-academy-store";

let host: HTMLDivElement;
let root: Root;
const calls: string[] = [];

function readingLesson() {
  const rust = readCatalog().courses.find((c) => c.id === "c-1")!;
  return rust.draft.chapters[0].lessons.find((l) => l.kind === "reading")!;
}

async function flush(ms = 0) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}

function input(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

const byLabel = (label: string) => [...host.querySelectorAll("label")].find((l) => l.textContent?.trim() === label)!.control as HTMLInputElement;
const button = (text: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === text)!;

beforeEach(async () => {
  localStorage.clear();
  localStorage.setItem(MOCK_ME_STORAGE_KEY, JSON.stringify({ role: "member", position: "president" }));
  calls.length = 0;
  vi.mocked(apiFetch).mockImplementation(((path: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${path.split("?")[0]}`);
    return mockFetch(path, init, { did: "did:privy:admin" });
  }) as never);
  window.matchMedia = vi.fn(() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as never;
  nav.path = `/admin/courses/c-1/lessons/${readingLesson().id}`;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(<LessonEditor />));
  await flush(10);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("LessonEditor", () => {
  it("loads the lesson and autosaves content, then the structure on the fresh updated_at", async () => {
    expect(host.querySelector("h1")?.textContent).toContain(readingLesson().title);
    const md = host.querySelector("textarea")!;
    await act(async () => input(md, "## Mới\n\nNội dung mới"));
    await act(async () => input(byLabel("Tiêu đề bài"), "Tiêu đề mới"));
    expect(host.textContent).toContain("Chưa lưu");
    calls.length = 0;
    await flush(AUTOSAVE_MS + 100);
    expect(calls).toEqual(["PATCH /admin/tables/lessons/" + readingLesson().id, "GET /admin/courses/c-1", "PATCH /admin/courses/c-1"]);
    expect(host.textContent).toContain("Đã lưu nháp");
    expect(readingLesson().title).toBe("Tiêu đề mới");
    const stored = readCatalog().courses.find((c) => c.id === "c-1")!.content![readingLesson().id];
    expect(stored).toMatchObject({ type: "reading", markdown: "## Mới\n\nNội dung mới" });
    expect(host.textContent).toContain("Mới");
  });

  it("shows the stale banner on 409 and keeps the edits until the draft is reloaded", async () => {
    // Someone else saves the structure meanwhile.
    const other = await mockFetch("/admin/courses/c-1", undefined, { did: "did:privy:admin" }) as { updated_at: string };
    await new Promise((r) => setTimeout(r, 5));
    await mockFetch("/admin/courses/c-1", { method: "PATCH", body: JSON.stringify({ description: "khác", base_updated_at: other.updated_at }) }, { did: "did:privy:admin" });

    await act(async () => input(byLabel("Tiêu đề bài"), "Sửa của tôi"));
    await flush(AUTOSAVE_MS + 100);
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("vừa được người khác lưu");
    expect(host.textContent).toContain("Lưu lỗi");
    expect(readingLesson().title).not.toBe("Sửa của tôi");

    await act(async () => button("Tải lại bản nháp").click());
    await flush(AUTOSAVE_MS + 100);
    expect(host.textContent).not.toContain("vừa được người khác lưu");
    expect(readingLesson().title).toBe("Sửa của tôi");
    expect(readCatalog().courses.find((c) => c.id === "c-1")!.draft.description).toBe("khác");
  });

  it("asks before leaving through a link with unsaved edits", async () => {
    await act(async () => input(byLabel("Tiêu đề bài"), "Chưa lưu"));
    const link = [...host.querySelectorAll("a")].find((a) => a.textContent === "Khoá học")!;
    await act(async () => link.click());
    const dialog = host.querySelector('[role="dialog"][aria-label="Rời trang khi chưa lưu"]')!;
    expect(dialog.textContent).toContain("Đổi tiêu đề bài");
    await act(async () => button("Rời trang, bỏ thay đổi").click());
    expect(nav.push).toHaveBeenCalledWith("/admin/courses");
  });

  it("blocks publishing with the problems of this lesson, field by field", async () => {
    await act(async () => input(host.querySelector("textarea")!, " "));
    await act(async () => button("Xuất bản").click());
    await flush(10);
    expect(host.textContent).toContain("Bài này chưa xuất bản được");
    expect(host.textContent).toContain("Bài đọc chưa có nội dung.");
  });
});
