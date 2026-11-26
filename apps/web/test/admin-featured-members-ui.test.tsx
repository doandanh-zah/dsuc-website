// @vitest-environment jsdom
// @vitest-environment-options {"url":"http://admin.localhost:3453/users"}
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/errors";

const state = vi.hoisted(() => ({ api: vi.fn(), me: { id: "admin", role: "member", position: "president" } }));
vi.mock("next/navigation", () => ({ usePathname: () => "/users", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/lib/api/client", () => ({ apiFetch: (...args: unknown[]) => state.api(...args) }));
vi.mock("@/lib/api/use-me", () => ({ useMe: () => ({ me: state.me, loading: false, error: null }) }));
vi.mock("@/components/admin/admin-counts", () => ({ useDepartments: () => ({ departments: [], loading: false, error: null, reload: vi.fn() }) }));
vi.mock("@/components/admin/users/departments-panel", () => ({ DepartmentsPanel: () => <aside /> }));
import { UsersAdmin } from "@/components/admin/users/users-admin";
import { RowMenu } from "@/components/admin/users/row-menu";

const baseUser = {
  id: "admin", privy_did: "did:privy:admin", display_name: "Thành viên thử", handle: "member_test", email: null,
  avatar_url: null, role: "member", position: "president", department: null, status: "active", member_number: 7,
  featured: false, created_at: "2026-11-01T00:00:00Z",
};
let serverUser: Record<string, unknown>;
let cleanup: (() => Promise<void>) | undefined;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

async function mount(node = <UsersAdmin />) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  cleanup = async () => { await act(async () => root.unmount()); host.remove(); };
  await act(async () => root.render(node));
  return host;
}

function action(host: HTMLElement, label: string) {
  return Array.from(host.querySelectorAll("button")).find((button) => !button.closest("[hidden]") && button.textContent?.startsWith(label))!;
}

async function openUserMenu(host: HTMLElement) {
  const button = host.querySelector<HTMLButtonElement>('button[aria-label="Thao tác cho Thành viên thử"]')!;
  await act(async () => button.click());
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  serverUser = { ...baseUser };
  state.api.mockReset();
  state.api.mockImplementation((path: string, init?: RequestInit) => {
    if (path.startsWith("/admin/users?") && !init) return Promise.resolve({ items: [{ ...serverUser }], next_cursor: null, total: 1 });
    throw new Error(`Unexpected request ${path}`);
  });
});

afterEach(async () => {
  await cleanup?.(); cleanup = undefined;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it("saves once, shows pending state and marks featured only after the server confirms", async () => {
  const pending = deferred<Record<string, unknown>>();
  state.api.mockImplementation((path: string, init?: RequestInit) => init?.method === "PATCH" ? pending.promise : Promise.resolve({ items: [{ ...serverUser }], next_cursor: null, total: 1 }));
  const host = await mount();
  await openUserMenu(host);
  const add = action(host, "Thêm vào nổi bật");
  await act(async () => { add.click(); add.click(); });
  const writes = state.api.mock.calls.filter((call) => (call[1] as RequestInit | undefined)?.method === "PATCH");
  expect(writes).toHaveLength(1);
  expect(writes[0]).toEqual(["/admin/users/admin", { method: "PATCH", body: '{"featured":true}' }]);
  expect(host.querySelectorAll('[aria-busy="true"]')).toHaveLength(2);
  expect(host.textContent).toContain("Đang lưu…");
  expect(host.textContent).not.toContain("Đã thêm Thành viên thử vào nổi bật");
  expect(Array.from(host.querySelectorAll("span")).some((span) => span.textContent === "Nổi bật")).toBe(false);
  await openUserMenu(host);
  expect(action(host, "Đang lưu…").disabled).toBe(true);
  await act(async () => {
    serverUser = { ...serverUser, featured: true };
    pending.resolve({ ...serverUser });
  });
  expect(host.querySelectorAll('[aria-busy="true"]')).toHaveLength(0);
  expect(Array.from(host.querySelectorAll("span")).filter((span) => span.textContent === "Nổi bật")).toHaveLength(2);
  expect(host.textContent).toContain("Đã thêm Thành viên thử vào nổi bật");
  expect(action(host, "Gỡ khỏi nổi bật").disabled).toBe(false);
});

it("keeps the old state on 422 and supports an explicit retry", async () => {
  let reject = true;
  state.api.mockImplementation((_path: string, init?: RequestInit) => {
    if (!init) return Promise.resolve({ items: [{ ...serverUser }], next_cursor: null, total: 1 });
    if (reject) return Promise.reject(new ApiError(422, "featured_ineligible", "Eligibility changed", "featured"));
    serverUser = { ...serverUser, featured: true };
    return Promise.resolve({ ...serverUser });
  });
  const host = await mount();
  await openUserMenu(host);
  await act(async () => action(host, "Thêm vào nổi bật").click());
  expect(host.querySelector('[role="alert"]')?.textContent).toContain("không còn đủ điều kiện");
  expect(host.textContent).not.toContain("Đã thêm Thành viên thử vào nổi bật");
  expect(Array.from(host.querySelectorAll("span")).some((span) => span.textContent === "Nổi bật")).toBe(false);
  reject = false;
  await act(async () => action(host, "Thử lại").click());
  expect(host.querySelector('[role="alert"]')).toBeNull();
  expect(host.textContent).toContain("Đã thêm Thành viên thử vào nổi bật");
});

it("does not announce success for a malformed mutation response", async () => {
  state.api.mockImplementation((_path: string, init?: RequestInit) => init ? Promise.resolve({ ...baseUser, featured: undefined }) : Promise.resolve({ items: [{ ...serverUser }], next_cursor: null, total: 1 }));
  const host = await mount();
  await openUserMenu(host);
  await act(async () => action(host, "Thêm vào nổi bật").click());
  expect(host.querySelector('[role="alert"]')?.textContent).toContain("Không xác nhận được trạng thái");
  expect(host.textContent).not.toContain("Đã thêm Thành viên thử vào nổi bật");
});

it("can remove a selected account after it loses directory eligibility", async () => {
  serverUser = { ...serverUser, featured: true, status: "locked", role: "community", member_number: null, handle: null };
  state.api.mockImplementation((_path: string, init?: RequestInit) => {
    if (init) serverUser = { ...serverUser, featured: false };
    return Promise.resolve(init ? { ...serverUser } : { items: [{ ...serverUser }], next_cursor: null, total: 1 });
  });
  const host = await mount();
  await openUserMenu(host);
  expect(action(host, "Gỡ khỏi nổi bật").disabled).toBe(false);
  await act(async () => action(host, "Gỡ khỏi nổi bật").click());
  expect(state.api.mock.calls.find((call) => (call[1] as RequestInit | undefined)?.method === "PATCH")?.[1]).toEqual({ method: "PATCH", body: '{"featured":false}' });
  expect(host.textContent).toContain("Đã gỡ Thành viên thử khỏi nổi bật");
});

it("exposes a visible and described reason for unavailable selection metadata", async () => {
  delete serverUser.featured;
  const host = await mount();
  await openUserMenu(host);
  const add = action(host, "Thêm vào nổi bật");
  expect(add.disabled).toBe(true);
  expect(add.textContent).toContain("Chưa tải được trạng thái nổi bật");
  expect(document.getElementById(add.getAttribute("aria-describedby")!)?.textContent).toContain("tải lại danh sách");
});

it("ignores a pre-mutation list response that arrives after the saved selection", async () => {
  vi.useFakeTimers();
  const olderRead = deferred<unknown>();
  let reads = 0;
  state.api.mockImplementation((_path: string, init?: RequestInit) => {
    if (init) { serverUser = { ...serverUser, featured: true }; return Promise.resolve({ ...serverUser }); }
    reads += 1;
    if (reads === 2) return olderRead.promise;
    return Promise.resolve({ items: [{ ...serverUser }], next_cursor: null, total: 1 });
  });
  const host = await mount();
  const input = host.querySelector<HTMLInputElement>('input[type="search"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, "Thành viên");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => vi.advanceTimersByTime(350));
  await openUserMenu(host);
  await act(async () => action(host, "Thêm vào nổi bật").click());
  await act(async () => olderRead.resolve({ items: [{ ...baseUser, featured: false }], next_cursor: null, total: 1 }));
  expect(Array.from(host.querySelectorAll("span")).filter((span) => span.textContent === "Nổi bật")).toHaveLength(2);
});

it("keeps the expanded action panel within a short viewport and supports keyboard/mobile descriptions", async () => {
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 400 });
  vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(227);
  vi.spyOn(HTMLButtonElement.prototype, "getBoundingClientRect").mockReturnValue({ top: 340, bottom: 364, left: 340, right: 364, width: 24, height: 24, x: 340, y: 340, toJSON: () => ({}) });
  const host = await mount(<RowMenu label="Thao tác thử" items={[{ label: "Thêm vào nổi bật", icon: <span />, onSelect: vi.fn(), disabled: "Chưa đủ điều kiện", description: "Cần role Member/Mentor, tài khoản đang hoạt động, handle hợp lệ và số thành viên." }]} />);
  const toggle = host.querySelector<HTMLButtonElement>("button")!;
  await act(async () => toggle.click());
  const panel = document.getElementById(toggle.getAttribute("aria-controls")!)!;
  expect(panel.style.top).toBe("109px");
  expect(panel.style.maxHeight).toBe("calc(100dvh - 16px)");
  const item = panel.querySelector<HTMLButtonElement>("button")!;
  expect(item.disabled).toBe(true);
  expect(document.getElementById(item.getAttribute("aria-describedby")!)?.textContent).toContain("số thành viên");
  await act(async () => panel.dispatchEvent(new Event("scroll")));
  expect(panel.hidden).toBe(false);
  await act(async () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })));
  expect(panel.hidden).toBe(true);
  expect(document.activeElement).toBe(toggle);
});
