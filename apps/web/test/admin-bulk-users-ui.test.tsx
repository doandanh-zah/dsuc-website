// @vitest-environment jsdom
// @vitest-environment-options {"url":"http://admin.localhost:3455/users"}
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/errors";
import type { AdminUser } from "@/lib/admin/users";

const state = vi.hoisted(() => ({ api: vi.fn(), refresh: vi.fn(), reloadDepartments: vi.fn(), departmentsLoading: false, departmentsError: null as string | null, me: { id: "admin", privy_did: "did:privy:admin", role: "member", position: "president" } }));
vi.mock("next/navigation", () => ({ usePathname: () => "/users", useSearchParams: () => new URLSearchParams(), useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/lib/api/client", () => ({ apiFetch: (...args: unknown[]) => state.api(...args) }));
vi.mock("@/lib/api/use-me", () => ({ useMe: () => ({ me: state.me, loading: false, error: null, refresh: state.refresh }) }));
vi.mock("@/components/admin/admin-counts", () => ({ useDepartments: () => ({ departments: [{ key: "Media", name: "Media", lead_user_id: null, lead: null, member_count: 3 }, { key: "Tech", name: "Kỹ thuật", lead_user_id: null, lead: null, member_count: 0 }], loading: state.departmentsLoading, error: state.departmentsError, reload: state.reloadDepartments }) }));
vi.mock("@/components/admin/users/departments-panel", () => ({ DepartmentsPanel: ({ onChanged }: { onChanged: () => void }) => <button onClick={onChanged}>Tải lại ban</button> }));
import { UsersAdmin } from "@/components/admin/users/users-admin";

const user = (id: string, patch: Partial<AdminUser> = {}): AdminUser => ({
  id, privy_did: `did:privy:${id}`, display_name: `Người ${id}`, handle: `member_${id}`, email: null, avatar_url: null,
  role: "member", position: null, department: "Media", status: "active", lock_reason: null, member_number: 10, featured: false,
  created_at: "2026-11-27T00:00:00Z", last_seen_at: null, ...patch,
});
let rows: AdminUser[];
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const writes = () => state.api.mock.calls.filter((call) => (call[1] as RequestInit)?.method);
const buttons = () => [...host.querySelectorAll<HTMLButtonElement>("button")];
const button = (label: string) => buttons().find((item) => item.textContent?.trim() === label)!;
const dialog = () => host.querySelector<HTMLDialogElement>('dialog[aria-label="Thao tác nhiều người"]')!;
const applyButton = () => [...dialog().querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent?.startsWith("Áp dụng cho"))!;
const check = (id: string) => host.querySelector<HTMLInputElement>(`table input[aria-label="Chọn Người ${id}"]`)!;
const field = (name: string) => dialog().querySelector<HTMLInputElement>(`input[name="${name}"]`)!;
function deferred<T>() { let resolve!: (value: T) => void; let reject!: (error: unknown) => void; const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
async function mount() { await act(async () => root.render(<UsersAdmin />)); }
async function click(element: HTMLElement) { await act(async () => element.click()); }
async function input(element: HTMLInputElement | HTMLTextAreaElement, value: string) {
  await act(async () => {
    const prototype = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value")!.set!.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function select(element: HTMLSelectElement, value: string) { await act(async () => { element.value = value; element.dispatchEvent(new Event("change", { bubbles: true })); }); }
function selectByLabel(label: string) { const el = [...dialog().querySelectorAll("label")].find((item) => item.textContent === label)!; return dialog().querySelector<HTMLSelectElement>(`select[id="${el.htmlFor}"]`)!; }
async function openBulk(kind: string) { await select(host.querySelector<HTMLSelectElement>('div[aria-label="Thao tác với người đã chọn"] select')!, kind); }
async function selectAll() { await click(host.querySelector<HTMLInputElement>('table input[aria-label="Chọn trang này"]')!); }

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value() { this.open = true; } });
  Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value() { this.open = false; this.dispatchEvent(new Event("close")); } });
  state.me = { id: "admin", privy_did: "did:privy:admin", role: "member", position: "president" };
  state.departmentsLoading = false; state.departmentsError = null;
  rows = [user("admin", { position: "president" }), user("a"), user("b")];
  state.api.mockReset(); state.refresh.mockReset(); state.reloadDepartments.mockReset();
  state.api.mockImplementation(async (path: string, init?: RequestInit) => {
    if (!init?.method) return { items: rows.map((row) => ({ ...row })), next_cursor: null, total: rows.length };
    const id = path.split("/")[3];
    const current = rows.find((row) => row.id === id)!;
    const patch = JSON.parse(String(init.body));
    const updated = { ...current, ...patch };
    rows = rows.map((row) => row.id === id ? updated : row);
    return updated;
  });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); });

it("selects the visible page, exposes mixed state and clears selection before a debounced search can apply", async () => {
  await mount(); await click(check("a"));
  expect(host.textContent).toContain("Đã chọn 1 người");
  expect(host.querySelector<HTMLInputElement>('table input[aria-label="Chọn trang này"]')!.indeterminate).toBe(true);
  await input(host.querySelector<HTMLInputElement>('input[type="search"]')!, "nothing");
  expect(host.querySelector('div[aria-label="Thao tác với người đã chọn"]')).toBeNull();
  expect(check("a").checked).toBe(false);
  expect(writes()).toHaveLength(0);
});

it("requires a second explicit acknowledgement for admin grants and skips own role changes", async () => {
  await mount(); await selectAll(); await openBulk("role");
  await select(selectByLabel("Position"), "corelead");
  expect(dialog().textContent).toContain("Bạn không thể tự đổi role");
  await click(applyButton());
  expect(dialog().textContent).toContain("Xác nhận thay đổi");
  expect(applyButton().disabled).toBe(true); expect(writes()).toHaveLength(0);
  await click(dialog().querySelector<HTMLInputElement>('input[type="checkbox"]')!);
  await click(applyButton());
  expect(writes().map((call) => [call[0], JSON.parse(String((call[1] as RequestInit).body))])).toEqual([
    ["/admin/users/a", { position: "corelead", note: null }], ["/admin/users/b", { position: "corelead", note: null }],
  ]);
  expect(dialog().textContent).toContain("Đã cập nhật 2");
});

it("blocks multiple Media leads and duplicate per-person handles without a write", async () => {
  await mount(); await click(check("a")); await click(check("b")); await openBulk("role");
  await select(selectByLabel("Position"), "media_lead");
  expect(dialog().textContent).toContain("chỉ có một Media lead"); expect(applyButton().disabled).toBe(true);
  await select(selectByLabel("Thao tác"), "handle");
  await input(field("handle-a"), "same_handle"); await input(field("handle-b"), "same_handle");
  await act(async () => field("handle-b").dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
  expect(applyButton().disabled).toBe(true); expect(dialog().textContent).toContain("bị trùng"); expect(writes()).toHaveLength(0);
});

it("requires an explicit department choice before applying, including explicit removal", async () => {
  await mount(); await click(check("b")); await openBulk("department");
  expect(applyButton().disabled).toBe(true); expect(writes()).toHaveLength(0);
  await select(selectByLabel("Ban"), "");
  expect(applyButton().disabled).toBe(false); await click(applyButton());
  expect(writes().map((call) => JSON.parse(String((call[1] as RequestInit).body)))).toEqual([{ department: null, note: null }]);
});

it("blocks department changes while authoritative departments are loading or failed", async () => {
  state.departmentsLoading = true;
  await mount(); await click(check("a")); await openBulk("department");
  expect(selectByLabel("Ban").disabled).toBe(true); expect(applyButton().disabled).toBe(true);
  state.departmentsLoading = false; state.departmentsError = "Không tải được ban"; await mount();
  expect(applyButton().disabled).toBe(true); await click(button("Thử tải lại ban")); expect(state.reloadDepartments).toHaveBeenCalledOnce();
  expect(writes()).toHaveLength(0);
});

it("clears page selection when paging instead of applying it to a different cursor", async () => {
  state.api.mockImplementation(async (path: string) => ({ items: path.includes("cursor=page2") ? [user("next")] : rows, next_cursor: path.includes("cursor=page2") ? null : "page2", total: 4 }));
  await mount(); await selectAll(); expect(host.textContent).toContain("Đã chọn 3 người");
  await click(button("Sau"));
  expect(host.textContent).toContain("Người next"); expect(host.querySelector('div[aria-label="Thao tác với người đã chọn"]')).toBeNull();
  expect(host.querySelector<HTMLInputElement>('table input[aria-label="Chọn trang này"]')!.checked).toBe(false);
});

it("requires a lock reason, confirms access removal, skips self and supports unlocking the selected result", async () => {
  state.api.mockImplementation(async (path: string, init?: RequestInit) => {
    if (!init?.method) return { items: rows, next_cursor: null, total: rows.length };
    const id = path.split("/")[3];
    const locked = path.endsWith("/lock");
    const updated = { ...rows.find((row) => row.id === id)!, status: locked ? "locked" : "active", lock_reason: locked ? "Xác minh thành viên" : null };
    rows = rows.map((row) => row.id === id ? updated as AdminUser : row);
    return updated;
  });
  await mount(); await click(check("admin")); await click(check("a")); await openBulk("lock");
  expect(applyButton().disabled).toBe(true);
  await input(dialog().querySelector("textarea")!, " Xác minh thành viên ");
  await click(applyButton()); expect(writes()).toHaveLength(0);
  expect(dialog().textContent).toContain("Xác nhận thay đổi"); await click(applyButton());
  expect(writes().map((call) => [call[0], JSON.parse(String((call[1] as RequestInit).body))])).toEqual([["/admin/users/a/lock", { reason: "Xác minh thành viên" }]]);
  await click(button("Đóng")); await click(check("a")); await openBulk("unlock"); await click(applyButton());
  expect(writes().at(-1)?.[0]).toBe("/admin/users/a/unlock");
  expect(JSON.parse(String((writes().at(-1)?.[1] as RequestInit).body))).toEqual({ note: null });
});

it("keeps partial results, freezes close and retries only the failed user", async () => {
  const first = deferred<AdminUser>(); let failed = false;
  state.api.mockImplementation((path: string, init?: RequestInit) => {
    if (!init?.method) return Promise.resolve({ items: rows.map((row) => ({ ...row })), next_cursor: null, total: rows.length });
    if (path.endsWith("/a")) return first.promise;
    if (!failed) { failed = true; return Promise.reject(new ApiError(422, "featured_ineligible", "Không đủ điều kiện.")); }
    return Promise.resolve(user("b", { featured: true }));
  });
  await mount(); await click(check("a")); await click(check("b")); await openBulk("featured_add");
  await click(applyButton());
  await act(async () => dialog().querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  expect(writes()).toHaveLength(1); expect(dialog().querySelector<HTMLButtonElement>('button[aria-label="Đóng"]')!.disabled).toBe(true);
  const cancel = new Event("cancel", { cancelable: true }); await act(async () => dialog().dispatchEvent(cancel)); expect(cancel.defaultPrevented).toBe(true);
  await act(async () => { first.resolve(user("a", { featured: true })); });
  expect(dialog().textContent).toContain("Đã cập nhật 1 · Lỗi 1");
  expect(state.reloadDepartments).not.toHaveBeenCalled();
  await click(button("Thử lại 1 người"));
  expect(writes().map((call) => call[0])).toEqual(["/admin/users/a", "/admin/users/b", "/admin/users/b"]);
  expect(dialog().textContent).toContain("Đã cập nhật 2 · Lỗi 0");
  await click(button("Đóng")); expect(state.reloadDepartments).toHaveBeenCalledOnce();
});

it("keeps confirmed self-handle results visible and refreshes own profile only on close", async () => {
  await mount(); await click(check("admin")); await click(check("a")); await openBulk("handle");
  await input(field("handle-admin"), "owner_new"); await input(field("handle-a"), "member_new");
  await click(applyButton());
  expect(writes().map((call) => JSON.parse(String((call[1] as RequestInit).body)))).toEqual([{ handle: "owner_new" }, { handle: "member_new" }]);
  expect(dialog().open).toBe(true); expect(state.refresh).not.toHaveBeenCalled(); expect(host.textContent).toContain("@owner_new");
  await click(button("Đóng")); expect(state.refresh).toHaveBeenCalledOnce();
});

it("ignores stale background lists while the snapshot drawer is open", async () => {
  await mount(); await click(check("a"));
  const stale = deferred<{ items: AdminUser[]; next_cursor: null; total: number }>();
  state.api.mockImplementation(() => stale.promise);
  await click(button("Tải lại ban")); await openBulk("handle");
  await act(async () => stale.resolve({ items: [user("different")], next_cursor: null, total: 1 }));
  expect(dialog().textContent).toContain("Người a"); expect(host.querySelector("table")?.textContent).not.toContain("different");
});

it("stops after account change without writing the rest of the selected page", async () => {
  const first = deferred<AdminUser>();
  state.api.mockImplementation((path: string, init?: RequestInit) => init?.method ? first.promise : Promise.resolve({ items: rows, next_cursor: null, total: rows.length }));
  await mount(); await click(check("a")); await click(check("b")); await openBulk("featured_add"); await click(applyButton());
  state.me = { ...state.me, id: "next_admin", privy_did: "did:privy:next" }; await mount();
  await act(async () => first.resolve(user("a", { featured: true })));
  expect(writes()).toHaveLength(1); expect(host.textContent).not.toContain("Đã cập nhật 1 người dùng");
});

it("does not offer a blind retry for an invalid success response", async () => {
  state.api.mockImplementation((path: string, init?: RequestInit) => Promise.resolve(init?.method ? { bad: true } : { items: rows, next_cursor: null, total: rows.length }));
  await mount(); await click(check("a")); await openBulk("featured_add"); await click(applyButton());
  expect(dialog().textContent).toContain("Chưa xác nhận"); expect(dialog().textContent).toContain("Tải lại danh sách");
  expect(button("Thử lại 1 người")).toBeUndefined(); expect(writes()).toHaveLength(1);
});

it("treats a server or gateway failure as an unknown write outcome requiring a reload", async () => {
  state.api.mockImplementation((path: string, init?: RequestInit) => init?.method
    ? Promise.reject(new ApiError(503, "service_unavailable", "Dịch vụ gián đoạn."))
    : Promise.resolve({ items: rows, next_cursor: null, total: rows.length }));
  await mount(); await click(check("a")); await openBulk("featured_add"); await click(applyButton());
  expect(dialog().textContent).toContain("Chưa xác nhận"); expect(button("Thử lại 1 người")).toBeUndefined();
  expect(writes()).toHaveLength(1);
});

it("does not open a batch while an individual featured write is pending", async () => {
  const pending = deferred<AdminUser>();
  await mount(); await click(check("a"));
  state.api.mockImplementation((path: string, init?: RequestInit) => init?.method ? pending.promise : Promise.resolve({ items: rows, next_cursor: null, total: rows.length }));
  await click(host.querySelector<HTMLButtonElement>('ul button[aria-label="Thao tác cho Người b"]')!);
  await click(button("Thêm vào nổi bật"));
  expect(host.querySelector<HTMLSelectElement>('div[aria-label="Thao tác với người đã chọn"] select')!.disabled).toBe(true);
  expect(dialog().open).toBe(false);
  await act(async () => pending.resolve(user("b", { featured: true })));
});
