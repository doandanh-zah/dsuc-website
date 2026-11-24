// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ path: "/admin/exercise-approvals", query: "", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.path,
  useSearchParams: () => new URLSearchParams(nav.query),
  useRouter: () => ({ push: vi.fn(), replace: nav.replace }),
}));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock("@/lib/api/client", async (original) => ({ ...(await original<object>()), apiFetch: vi.fn() }));
vi.mock("@/components/ui/sheet", () => ({
  Sheet: ({ open, label, children }: { open: boolean; label: string; children: ReactNode }) => (open ? <div role="dialog" aria-label={label}>{children}</div> : null),
}));

import { ExerciseApprovalsAdmin } from "@/components/admin/exercise-approvals/exercise-approvals-admin";
import { adminExercisesApi } from "@/lib/admin/exercise-config";
import { apiFetch } from "@/lib/api/client";
import { MOCK_ME_STORAGE_KEY, mockFetch } from "@/lib/api/mock";

let host: HTMLDivElement;
let root: Root;
const calls: string[] = [];
const identity = { did: "did:privy:admin" };

async function flush(ms = 20) {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
}
const button = (text: string) => [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === text);
const dialog = (label: string) => host.querySelector(`[role="dialog"][aria-label="${label}"]`);

async function mount(query = "") {
  nav.query = query;
  await act(async () => root.render(<ExerciseApprovalsAdmin />));
  await flush();
}

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem(MOCK_ME_STORAGE_KEY, JSON.stringify({ role: "member", position: "president", display_name: "Trần Minh Khoa" }));
  calls.length = 0;
  nav.replace.mockClear();
  vi.mocked(apiFetch).mockImplementation(((path: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? "GET"} ${path.split("?")[0]}`);
    return mockFetch(path, init, identity);
  }) as never);
  window.matchMedia = vi.fn(() => ({ matches: true, addEventListener() {}, removeEventListener() {} })) as never;
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe("Duyệt bài code", () => {
  it("lists waiting and approved exercises with creator/agent metadata and opens one by URL", async () => {
    await mount();
    expect(host.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe("Chờ duyệt · 2");
    expect(host.textContent).toContain("Người tạo");
    expect(host.textContent).toContain("Cập nhật");
    expect(host.textContent).toContain("Counter có giới hạn");
    expect(host.textContent).toContain("Nguyễn Minh Anh");
    expect(host.textContent).toContain("Agent · DSUC Author Bot");
    expect(host.textContent).toContain("Chưa đủ");
    expect(host.textContent).not.toContain("Mint token qua CPI");
    await act(async () => button("Đã duyệt · 1")!.click());
    expect(host.textContent).toContain("Mint token qua CPI");
    expect(host.textContent).toContain("Đoàn Thành Danh");
    await act(async () => (host.querySelector('button[aria-label="Mở Mint token qua CPI"]') as HTMLButtonElement).click());
    expect(nav.replace).toHaveBeenCalledWith("/admin/exercise-approvals?exercise=ex-mint-cpi");
  });

  it("shows description and starter files directly without an extra exercises fetch, and approves after confirming", async () => {
    await mount("exercise=ex-counter-limit");
    // Backend #187: detail uses description & files from /admin/exercise-approvals with no extra /admin/tables/exercises fetch.
    expect(calls).toEqual(["GET /admin/exercise-approvals"]);
    const d = dialog("Duyệt bài code: Counter có giới hạn")!;
    expect(d.textContent).toContain("Nguyễn Minh Anh");
    expect(d.textContent).toContain("Agent · DSUC Author Bot");
    expect(d.textContent).toContain("Gọi increment cho tới khi counter đạt 1000");
    expect(d.textContent).toContain("client/increment.ts");
    expect(d.textContent).toContain("trạng thái on-chain: count tăng đúng 1");
    expect(d.querySelector("pre script, pre b")).toBeNull();
    expect(d.textContent).toMatch(/[0-9a-f]{64}/);
    await act(async () => button("Duyệt")!.click());
    const confirm = dialog("Xác nhận duyệt")!;
    const ok = [...confirm.querySelectorAll("button")].find((b) => b.textContent === "Duyệt")!;
    expect(ok.disabled).toBe(true);
    await act(async () => (confirm.querySelector('input[type="checkbox"]') as HTMLInputElement).click());
    expect(ok.disabled).toBe(false);
    calls.length = 0;
    await act(async () => ok.click());
    await flush();
    expect(calls.slice(0, 2)).toEqual(["POST /admin/exercise-approvals", "GET /admin/exercise-approvals"]);
    expect(host.textContent).toContain("Đã duyệt “Counter có giới hạn”");
  });

  it("asks for a reload when the tests changed while reading (409 stale_exercise)", async () => {
    await mount("exercise=ex-counter-limit");
    const ex = (await adminExercisesApi(((p: string, i?: RequestInit) => mockFetch(p, i, identity)) as never).get("ex-counter-limit"))!;
    await adminExercisesApi(((p: string, i?: RequestInit) => mockFetch(p, i, identity)) as never).update(ex.id, { ...ex.draft, hidden: ex.draft.hidden.slice(0, 2).concat({ name: "khác", data: "" }) });
    await act(async () => button("Duyệt")!.click());
    await act(async () => (dialog("Xác nhận duyệt")!.querySelector('input[type="checkbox"]') as HTMLInputElement).click());
    await act(async () => [...dialog("Xác nhận duyệt")!.querySelectorAll("button")].find((b) => b.textContent === "Duyệt")!.click());
    await flush();
    expect(host.textContent).toContain("Bài đã thay đổi trong lúc bạn đọc");
    expect(button("Duyệt")!.disabled).toBe(true);
    await act(async () => button("Tải lại")!.click());
    await flush();
    expect(host.textContent).not.toContain("Bài đã thay đổi trong lúc bạn đọc");
    expect(button("Duyệt")!.disabled).toBe(false);
  });

  it("lets other admins read but not approve or revoke", async () => {
    localStorage.setItem(MOCK_ME_STORAGE_KEY, JSON.stringify({ role: "member", position: "corelead" }));
    await mount("exercise=ex-counter-limit");
    expect(button("Duyệt")!.disabled).toBe(true);
    expect(host.textContent).toContain("Chỉ Chủ nhiệm hoặc Phó chủ nhiệm duyệt được");
    await mount("exercise=ex-mint-cpi");
    expect(button("Thu hồi")).toBeUndefined();
  });

  it("revokes an approval after confirming, and sends incomplete ones to the Playground setup", async () => {
    await mount("exercise=ex-mint-cpi");
    await act(async () => button("Thu hồi")!.click());
    calls.length = 0;
    await act(async () => [...dialog("Xác nhận thu hồi")!.querySelectorAll("button")].find((b) => b.textContent === "Thu hồi")!.click());
    await flush();
    expect(calls.slice(0, 2)).toEqual(["DELETE /admin/exercise-approvals/apr-mint-cpi", "GET /admin/exercise-approvals"]);
    expect(host.textContent).toContain("Đã thu hồi duyệt");
    await mount("exercise=ex-sol-transfer");
    expect(host.textContent).toContain("Chưa duyệt được");
    expect(host.querySelector('a[href="/admin/courses/c-1/lessons/l-2-3/exercises/ex-sol-transfer"]')).not.toBeNull();
    expect(button("Duyệt")).toBeUndefined();
  });

  it("shows the error state with a retry", async () => {
    vi.mocked(apiFetch).mockImplementation((() => Promise.reject(new Error("Mất kết nối"))) as never);
    await mount();
    expect(host.textContent).toContain("Không tải được hàng chờ");
    expect(button("Thử lại")).toBeDefined();
  });
});
