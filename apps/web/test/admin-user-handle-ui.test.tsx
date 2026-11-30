// @vitest-environment jsdom
// @vitest-environment-options {"url":"http://admin.localhost:3453/users"}
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/errors";

const state = vi.hoisted(() => ({ api: vi.fn(), refresh: vi.fn(), me: { id: "admin", role: "member", position: "president" } }));
vi.mock("next/navigation", () => ({ usePathname: () => "/users", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/lib/api/client", () => ({ apiFetch: (...args: unknown[]) => state.api(...args) }));
vi.mock("@/lib/api/use-me", () => ({ useMe: () => ({ me: state.me, loading: false, error: null, refresh: state.refresh }) }));
vi.mock("@/components/admin/admin-counts", () => ({ useDepartments: () => ({ departments: [], loading: false, error: null, reload: vi.fn() }) }));
vi.mock("@/components/admin/users/departments-panel", () => ({ DepartmentsPanel: () => <aside /> }));
import { UsersAdmin } from "@/components/admin/users/users-admin";
import { HandleDrawer } from "@/components/admin/users/user-drawers";
import type { AdminUser } from "@/lib/admin/users";

const baseUser: AdminUser = {
  id: "admin", privy_did: null, display_name: "Thành viên thử", handle: null, email: "member@example.test",
  avatar_url: null, role: "member", position: "president", department: null, status: "active", lock_reason: null,
  member_number: 7, featured: false, created_at: "2026-11-01T00:00:00Z", last_seen_at: null,
};
let serverUser: AdminUser;
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
async function mount(node = <UsersAdmin />) { await act(async () => root.render(node)); }
const field = () => host.querySelector<HTMLInputElement>('input[name="handle"]')!;
const saveButton = () => [...host.querySelectorAll<HTMLButtonElement>("button")].find(button => ["Lưu", "Đang lưu…", "Thử lại"].includes(button.textContent?.trim() ?? ""))!;
async function input(value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(field(), value);
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function openMenu() {
  await act(async () => host.querySelector<HTMLButtonElement>('button[aria-label="Thao tác cho Thành viên thử"]')!.click());
}
async function edit() {
  await openMenu();
  await act(async () => [...host.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent === "Sửa handle")!.click());
}

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value() { this.open = true; } });
  Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value() { this.open = false; this.dispatchEvent(new Event("close")); } });
  serverUser = { ...baseUser }; state.api.mockReset(); state.refresh.mockReset();
  state.api.mockImplementation((path: string, init?: RequestInit) => {
    if (path.startsWith("/admin/users?") && !init) return Promise.resolve({ items: [{ ...serverUser }], next_cursor: null, total: 1 });
    throw new Error(`Unexpected request ${path}`);
  });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); });

it("requires a valid handle and normalizes typing without sending null", async () => {
  const save = vi.fn().mockResolvedValue(undefined);
  await mount(<HandleDrawer user={baseUser} onClose={vi.fn()} onSave={save} />);
  expect(field().value).toBe(""); expect(saveButton().disabled).toBe(true);
  await input("ab"); expect(saveButton().disabled).toBe(true);
  await act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  expect(field().getAttribute("aria-invalid")).toBe("true"); expect(save).not.toHaveBeenCalled();
  await input(" MEMBER_NEW "); expect(field().value).toBe(" member_new ");
  await act(async () => saveButton().click()); expect(save).toHaveBeenCalledWith("member_new");
});

it("saves its own handle once, blocks close while pending and refreshes the confirmed row and eligibility", async () => {
  const pending = deferred<AdminUser>();
  state.api.mockImplementation((path: string, init?: RequestInit) => init?.method === "PATCH" ? pending.promise : Promise.resolve({ items: [{ ...serverUser }], next_cursor: null, total: 1 }));
  await mount(); await edit(); await input("new_handle");
  await act(async () => { saveButton().click(); host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
  const writes = state.api.mock.calls.filter(call => (call[1] as RequestInit)?.method === "PATCH");
  expect(writes).toEqual([["/admin/users/admin", { method: "PATCH", body: '{"handle":"new_handle"}' }]]);
  expect(field().disabled).toBe(true); expect(saveButton().disabled).toBe(true);
  expect(host.querySelector<HTMLButtonElement>('button[aria-label="Đóng"]')!.disabled).toBe(true);
  const dialog = host.querySelector<HTMLDialogElement>('dialog[aria-label="Sửa handle"]')!;
  const cancel = new Event("cancel", { bubbles: true, cancelable: true });
  await act(async () => dialog.dispatchEvent(cancel)); expect(cancel.defaultPrevented).toBe(true); expect(dialog.open).toBe(true);
  expect(host.textContent).not.toContain("Đã cập nhật handle"); expect(state.refresh).not.toHaveBeenCalled();
  await act(async () => { serverUser = { ...serverUser, handle: "new_handle" }; pending.resolve(serverUser); });
  expect(dialog.open).toBe(false); expect(state.refresh).toHaveBeenCalledOnce();
  expect(host.textContent).toContain("@new_handle"); expect(host.textContent).toContain("Đã cập nhật handle");
  await openMenu();
  expect([...host.querySelectorAll<HTMLAnchorElement>("a")].some(link => link.href.endsWith("/members/new_handle"))).toBe(true);
  const featured = [...host.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent === "Thêm vào nổi bật")!;
  expect(featured.disabled).toBe(false);
});

it.each([[409, "handle_taken"], [422, "invalid_handle"]] as const)("keeps %s field errors inline and editable", async (status, code) => {
  const save = vi.fn().mockRejectedValue(new ApiError(status, code, "Server message", "handle"));
  await mount(<HandleDrawer user={baseUser} onClose={vi.fn()} onSave={save} />); await input("member_new");
  await act(async () => saveButton().click());
  expect(field().value).toBe("member_new"); expect(field().getAttribute("aria-invalid")).toBe("true");
  expect(document.activeElement).toBe(field()); expect(saveButton().disabled).toBe(true);
  expect(field().getAttribute("aria-describedby")).toBeTruthy();
  await input("another_handle"); expect(field().getAttribute("aria-invalid")).toBeNull(); expect(saveButton().disabled).toBe(false);
});

it("preserves a failed network draft for an explicit retry", async () => {
  const save = vi.fn().mockRejectedValueOnce(new Error("Offline")).mockResolvedValue(undefined);
  await mount(<HandleDrawer user={baseUser} onClose={vi.fn()} onSave={save} />); await input("member_new");
  await act(async () => saveButton().click());
  expect(field().value).toBe("member_new"); expect(host.querySelector('[role="alert"]')?.textContent).toContain("Không lưu được handle");
  expect(saveButton().textContent).toBe("Thử lại"); await act(async () => saveButton().click()); expect(save).toHaveBeenCalledTimes(2);
});

it.each([{ ...baseUser, id: "another", handle: "member_new" }, { ...baseUser, handle: "wrong_handle" }])("does not report success for an unconfirmed response", async response => {
  state.api.mockImplementation((path: string, init?: RequestInit) => Promise.resolve(init?.method === "PATCH" ? response : { items: [{ ...serverUser }], next_cursor: null, total: 1 }));
  await mount(); await edit(); await input("member_new"); await act(async () => saveButton().click());
  expect(host.querySelector<HTMLDialogElement>('dialog[aria-label="Sửa handle"]')!.open).toBe(true);
  expect(host.textContent).not.toContain("Đã cập nhật handle"); expect(state.refresh).not.toHaveBeenCalled();
  expect(host.textContent).toContain("Không lưu được handle"); expect(field().value).toBe("member_new");
});

it("ignores an older list response after confirming a handle change", async () => {
  vi.useFakeTimers();
  const stale = deferred<unknown>(); const fresh = deferred<unknown>();
  let lists = 0;
  state.api.mockImplementation((path: string, init?: RequestInit) => {
    if (init?.method === "PATCH") return Promise.resolve({ ...serverUser, handle: "saved_handle" });
    lists += 1;
    return lists === 1 ? Promise.resolve({ items: [{ ...serverUser }], next_cursor: null, total: 1 }) : lists === 2 ? stale.promise : fresh.promise;
  });
  await mount();
  const search = host.querySelector<HTMLInputElement>('input[type="search"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(search, "Thành viên");
    search.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => vi.advanceTimersByTime(300));
  await edit(); await input("saved_handle"); await act(async () => saveButton().click());
  expect(host.textContent).toContain("@saved_handle");
  await act(async () => stale.resolve({ items: [{ ...baseUser }], next_cursor: null, total: 1 }));
  expect(host.textContent).toContain("@saved_handle");
  await act(async () => fresh.resolve({ items: [{ ...baseUser, handle: "saved_handle" }], next_cursor: null, total: 1 }));
  expect(host.textContent).toContain("@saved_handle");
});
