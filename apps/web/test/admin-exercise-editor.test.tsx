// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ path: "/admin/courses/c-1/lessons/l-3-3/exercises/new", query: "", push: vi.fn(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.path,
  useSearchParams: () => new URLSearchParams(nav.query),
  useRouter: () => ({ push: nav.push, replace: nav.replace }),
}));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("@/lib/api/client", async (original) => ({ ...(await original<object>()), apiFetch: vi.fn() }));
vi.mock("@/components/ui/sheet", () => ({
  Sheet: ({ open, label, children }: { open: boolean; label: string; children: ReactNode }) => (open ? <div role="dialog" aria-label={label}>{children}</div> : null),
}));
// CodeMirror needs layout APIs jsdom lacks; a textarea stands in for it here.
vi.mock("@/components/academy/playground/code-editor", () => ({
  CodeEditor: ({ path, value, onChange }: { path: string; value: string; onChange: (p: string, v: string) => void }) => (
    <textarea aria-label="Code" value={value} onChange={(e) => onChange(path, e.target.value)} />
  ),
}));

import { ExerciseEditor } from "@/components/admin/lessons/exercise-editor";
import { apiFetch } from "@/lib/api/client";
import { MOCK_ME_STORAGE_KEY, mockFetch } from "@/lib/api/mock";
import { readCatalog } from "@/lib/api/mock-academy-store";

let host: HTMLDivElement;
let root: Root;
const calls: string[] = [];
const identity = { did: "did:privy:admin" };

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
  nav.replace.mockClear();
  vi.mocked(apiFetch).mockImplementation(((path: string, init?: RequestInit) => {
    // The approval status of the exercise loads on its own; not part of the save sequence.
    if (!path.startsWith("/admin/exercise-approvals")) calls.push(`${init?.method ?? "GET"} ${path.split("?")[0]}`);
    return mockFetch(path, init, identity);
  }) as never);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("ExerciseEditor", () => {
  it("creates the exercise of a code question, then publishing explains the operator approval", async () => {
    const code = (await mockFetch(
      "/admin/tables/questions",
      { method: "POST", body: JSON.stringify({ lesson_id: "l-3-3", prompt: "Viết counter có giới hạn", kind: "code", options: null, correct_answer: null, sort_order: 3 }) },
      identity,
    )) as { id: string };
    nav.query = `question=${code.id}`;
    await act(async () => root.render(<ExerciseEditor />));
    await flush(20);
    expect(host.querySelector("h1")?.textContent).toContain("Viết counter có giới hạn");
    expect(host.textContent).toContain("Cần duyệt");
    await act(async () => input(byLabel("Program Id (devnet)"), "11111111111111111111111111111111"));
    calls.length = 0;
    await act(async () => button("Lưu nháp").click());
    await flush(20);
    expect(calls).toEqual(["POST /admin/tables/exercises", "GET /admin/courses/c-1"]);
    const stored = readCatalog().courses.find((c) => c.id === "c-1")!.exercises!.at(-1)!;
    expect(stored.public_config).toMatchObject({ question_id: code.id, entry: "client/main.ts" });
    expect(JSON.stringify(stored.public_config)).not.toContain("official");
    expect(nav.replace).toHaveBeenCalledWith(`/admin/courses/c-1/lessons/l-3-3/exercises/${stored.id}`);
    await act(async () => button("Xuất bản").click());
    await flush(20);
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Duyệt bài code");
  });

  it("writes the reference solution in its own tab and saves it as solution_files only", async () => {
    nav.path = "/admin/courses/c-1/lessons/l-3-3/exercises/ex-counter-limit";
    nav.query = "";
    await act(async () => root.render(<ExerciseEditor />));
    await flush(20);
    expect(button("Chạy test với lời giải mẫu").disabled).toBe(true);
    const sample = (host.querySelector('textarea[aria-label="Code"]') as HTMLTextAreaElement).value;
    await act(async () => button("Lời giải").click());
    const editor = host.querySelector('textarea[aria-label="Code"]') as HTMLTextAreaElement;
    expect(editor.value).toBe("");
    await act(async () => input(editor, "export const SOLVED = 1;"));
    expect(button("Chạy test với lời giải mẫu").disabled).toBe(false);
    await act(async () => button("Code mẫu").click());
    expect((host.querySelector('textarea[aria-label="Code"]') as HTMLTextAreaElement).value).toBe(sample);
    calls.length = 0;
    await act(async () => button("Lưu nháp").click());
    await flush(20);
    expect(calls).toEqual(["PATCH /admin/tables/exercises/ex-counter-limit", "GET /admin/courses/c-1"]);
    const stored = readCatalog().courses.find((c) => c.id === "c-1")!.exercises!.find((x) => x.id === "ex-counter-limit")!;
    expect(stored.solution_files).toEqual({ "client/increment.ts": "export const SOLVED = 1;" });
    expect(JSON.stringify(stored.public_config)).not.toContain("SOLVED");
    nav.path = "/admin/courses/c-1/lessons/l-3-3/exercises/new";
  });

  it("refuses to save without a title and lists what blocks publishing", async () => {
    nav.query = "";
    await act(async () => root.render(<ExerciseEditor />));
    await flush(20);
    calls.length = 0;
    await act(async () => button("Lưu nháp").click());
    await flush(10);
    expect(calls).toEqual([]);
    expect(host.textContent).toContain("Nhập tên bài Playground.");
    expect(host.textContent).toContain("Cần bộ test ẩn");
  });
});
