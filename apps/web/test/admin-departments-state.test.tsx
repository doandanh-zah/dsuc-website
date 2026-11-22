// @vitest-environment jsdom
import { act, useLayoutEffect, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api/client", async (original) => ({ ...await original<object>(), apiFetch: vi.fn() }));
vi.mock("@/components/ui/sheet", () => ({ Sheet: ({ open, label, children }: { open: boolean; label: string; children: ReactNode }) => open ? <div role="dialog" aria-label={label}>{children}</div> : null }));

import { AdminCountsProvider, useDepartments } from "@/components/admin/admin-counts";
import { DepartmentsPanel } from "@/components/admin/users/departments-panel";
import { DepartmentDrawer } from "@/components/admin/users/user-drawers";
import { ApproveDrawer } from "@/components/admin/roles/approve-drawer";
import { apiFetch } from "@/lib/api/client";
import { departmentsApi, type Department } from "@/lib/admin/departments";
import { parseRoleRequest } from "@/lib/admin/role-requests";
import { parseAdminUser } from "@/lib/admin/users";

const lab: Department = { key: "lab/2026", name: "Nhóm nghiên cứu", lead_user_id: null, lead: null, member_count: 0 };
const request = parseRoleRequest({ id: "r1", user: { id: "u1", role: "community" }, requested_role: "member", department: "lab/2026", status: "pending", created_at: "2026-11-21T00:00:00Z" })!;
const user = parseAdminUser({ id: "u1", role: "member", department: "Technical", created_at: "2026-11-21T00:00:00Z" })!;
const changed = vi.fn();
const approved = vi.fn(async () => {});
const saved = vi.fn(async () => {});
const load = vi.fn<(signal?: AbortSignal | null) => Promise<unknown>>();
const frames: string[][] = [];
let host: HTMLDivElement;
let root: Root;

function pending() {
  let resolve!: (value: unknown) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function Probe() {
  const { departments, loading, error, reload } = useDepartments();
  useLayoutEffect(() => { frames.push(departments.map((d) => d.key)); });
  return <><output data-state>{JSON.stringify({ departments, loading, error })}</output><button onClick={reload}>Reload departments</button></>;
}
async function render(pickers = false) {
  await act(async () => { root.render(<AdminCountsProvider><Probe /><DepartmentsPanel onChanged={changed} />{pickers && <><section data-role-picker><ApproveDrawer request={request} onClose={() => {}} onApprove={approved} /></section><section data-user-picker><DepartmentDrawer user={user} meId={null} onClose={() => {}} onSave={saved} /></section></>}</AdminCountsProvider>); });
}
const state = () => JSON.parse(host.querySelector("[data-state]")!.textContent!);
const cards = () => [...host.querySelectorAll<HTMLButtonElement>('button[aria-label^="Sửa ban "]')];
const button = (name: string) => [...host.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === name)!;
async function click(target: HTMLButtonElement) { await act(async () => { target.click(); }); }
function departmentSelect(area: string) {
  const label = [...host.querySelectorAll<HTMLLabelElement>(`${area} label`)].find((l) => l.textContent === "Ban");
  return label ? document.getElementById(label.htmlFor) as HTMLSelectElement : null;
}
function options(area: string) {
  return [...(departmentSelect(area)?.options ?? [])].filter((o) => o.value).map((o) => ({ value: o.value, label: o.text }));
}
async function submit(area: string) {
  await act(async () => { host.querySelector(`${area} form`)!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
}
async function selectDepartment(area: string, value: string) {
  await act(async () => {
    const select = departmentSelect(area)!; select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  load.mockReset(); changed.mockReset(); approved.mockClear(); saved.mockClear(); frames.length = 0;
  vi.mocked(apiFetch).mockReset().mockImplementation(async (path, init) => {
    if (path === "/admin/departments") return load(init?.signal);
    if (path.startsWith("/admin/users?") || path.startsWith("/admin/role-requests?")) return { items: [], next_cursor: null, counts: { pending: 0 } };
    throw new Error(`Unexpected API request: ${path}`);
  });
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

describe("admin departments use only API rows", () => {
  it("starts empty while loading and preserves an empty success in both department pickers", async () => {
    const response = pending(); load.mockReturnValue(response.promise);
    await render(true);
    expect(state()).toEqual({ departments: [], loading: true, error: null });
    expect(host.textContent).toContain("Đang tải danh sách ban…");
    expect(button("Thêm ban").disabled).toBe(true);
    expect(cards()).toHaveLength(0);
    expect(options("[data-role-picker]")).toEqual([]);
    expect(options("[data-user-picker]")).toEqual([]);
    await act(async () => { response.resolve([]); });
    expect(state()).toEqual({ departments: [], loading: false, error: null });
    expect(host.textContent).toContain("Chưa có ban nào.");
    expect(button("Thêm ban").disabled).toBe(false);
    expect(frames.every((keys) => keys.length === 0)).toBe(true);
    expect(options("[data-role-picker]")).toEqual([]);
    expect(options("[data-user-picker]")).toEqual([]);
  });

  it("shows an error with no fabricated rows, then retries into API-only cards and pickers", async () => {
    load.mockRejectedValueOnce(new Error("Không thể kết nối máy chủ.")).mockResolvedValueOnce([lab]);
    await render(true);
    expect(state()).toEqual({ departments: [], loading: false, error: "Không thể kết nối máy chủ." });
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("Không tải được danh sách ban.");
    expect(host.textContent).not.toContain("danh sách mặc định");
    expect(cards()).toHaveLength(0);
    expect(button("Thêm ban").disabled).toBe(true);
    await click(button("Thử lại"));
    expect(cards().map((b) => b.getAttribute("aria-label"))).toEqual(["Sửa ban Nhóm nghiên cứu"]);
    expect(options("[data-role-picker]")).toEqual([{ value: lab.key, label: lab.name }]);
    expect(options("[data-user-picker]")).toEqual([{ value: lab.key, label: lab.name }]);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("clears previously loaded cards, pickers and an open editor during reload, including failure", async () => {
    const response = pending(); load.mockResolvedValueOnce([lab]).mockReturnValueOnce(response.promise).mockResolvedValueOnce([lab]);
    await render(true); await click(cards()[0]);
    expect(host.querySelector('[role="dialog"]')).not.toBeNull();
    await click(button("Reload departments"));
    expect(state()).toEqual({ departments: [], loading: true, error: null });
    expect(cards()).toHaveLength(0);
    expect(options("[data-user-picker]")).toEqual([]);
    expect(host.querySelector('[role="dialog"]')).toBeNull();
    await act(async () => { response.reject(new Error("Offline")); });
    expect(state().departments).toEqual([]);
    expect(cards()).toHaveLength(0);
    await click(button("Thử lại"));
    expect(cards()).toHaveLength(1);
    expect(host.querySelector('[role="dialog"]')).toBeNull();
  });

  it.each(["resolve", "reject"] as const)("ignores a superseded request that later %ss", async (outcome) => {
    const old = pending(); const latest = pending();
    load.mockReturnValueOnce(old.promise).mockReturnValueOnce(latest.promise);
    await render();
    const oldSignal = load.mock.calls[0][0];
    await click(button("Reload departments"));
    expect(oldSignal?.aborted).toBe(true);
    await act(async () => { latest.resolve([]); });
    await act(async () => { if (outcome === "resolve") old.resolve([lab]); else old.reject(new Error("Old failure")); });
    expect(state()).toEqual({ departments: [], loading: false, error: null });
    expect(frames.every((keys) => keys.length === 0)).toBe(true);
  });

  it("aborts a pending request on unmount", async () => {
    load.mockReturnValue(pending().promise); await render();
    const signal = load.mock.calls[0][0];
    await act(async () => { root.render(null); });
    expect(signal?.aborted).toBe(true);
  });
});

describe("department-dependent writes wait for verified data", () => {
  it("keeps the requested department when the API arrives after opening approval", async () => {
    const response = pending(); load.mockReturnValue(response.promise);
    await render(true);
    await submit("[data-role-picker]");
    expect(approved).not.toHaveBeenCalled();
    await act(async () => { response.resolve([lab]); });
    expect(departmentSelect("[data-role-picker]")?.value).toBe(lab.key);
    await submit("[data-role-picker]");
    expect(approved).toHaveBeenCalledWith({ role: "member", department: lab.key, position: null, note: null });
  });

  it("preserves an explicit clear choice when the department list reloads", async () => {
    load.mockResolvedValue([lab]); await render(true);
    expect(departmentSelect("[data-role-picker]")?.value).toBe(lab.key);
    await selectDepartment("[data-role-picker]", "");
    await click(button("Reload departments"));
    expect(departmentSelect("[data-role-picker]")?.value).toBe("");
    await submit("[data-role-picker]");
    expect(approved).toHaveBeenCalledWith({ role: "member", department: null, position: null, note: null });
  });

  it("blocks approval on an error and retries without silently clearing the requested department", async () => {
    load.mockRejectedValueOnce(new Error("Offline")).mockResolvedValueOnce([lab]);
    await render(true); await submit("[data-role-picker]");
    expect(approved).not.toHaveBeenCalled();
    const retry = [...host.querySelectorAll<HTMLButtonElement>("[data-role-picker] button")].find((b) => b.textContent === "Thử lại")!;
    await click(retry);
    expect(departmentSelect("[data-role-picker]")?.value).toBe(lab.key);
    await submit("[data-role-picker]");
    expect(approved).toHaveBeenCalledWith({ role: "member", department: lab.key, position: null, note: null });
  });

  it("explains a requested department missing from a successful list before approving without it", async () => {
    load.mockResolvedValue([]); await render(true);
    expect(host.querySelector("[data-role-picker]")?.textContent).toContain("Ban được đề nghị không còn trong danh sách.");
    await submit("[data-role-picker]");
    expect(approved).toHaveBeenCalledWith({ role: "member", department: null, position: null, note: null });
  });

  it("preserves an explicit user department clear through loading, error and retry", async () => {
    const current = { ...lab, key: "Technical", name: "Ban đang có" };
    const response = pending();
    load.mockResolvedValueOnce([current, lab]).mockReturnValueOnce(response.promise).mockResolvedValueOnce([current, lab]);
    await render(true); await selectDepartment("[data-user-picker]", "");
    await click(button("Reload departments"));
    expect(host.querySelector("[data-user-picker] form")).toBeNull();
    await act(async () => { response.reject(new Error("Offline")); });
    const retry = [...host.querySelectorAll<HTMLButtonElement>("[data-user-picker] button")].find((b) => b.textContent === "Thử lại")!;
    await click(retry);
    expect(departmentSelect("[data-user-picker]")?.value).toBe("");
    await submit("[data-user-picker]");
    expect(saved).toHaveBeenCalledWith({ department: null, note: null });
  });

  it("blocks the user department editor until loading/error is resolved", async () => {
    const response = pending(); load.mockReturnValueOnce(response.promise).mockResolvedValueOnce([lab]);
    await render(true);
    expect(host.querySelector("[data-user-picker] form")).toBeNull();
    expect(saved).not.toHaveBeenCalled();
    await act(async () => { response.reject(new Error("Offline")); });
    expect(host.querySelector("[data-user-picker] form")).toBeNull();
    const retry = [...host.querySelectorAll<HTMLButtonElement>("[data-user-picker] button")].find((b) => b.textContent === "Thử lại")!;
    await click(retry);
    await selectDepartment("[data-user-picker]", lab.key);
    await submit("[data-user-picker]");
    expect(saved).toHaveBeenCalledWith({ department: lab.key, note: null });
  });
});

describe("department response validation", () => {
  it.each([null, {}, { items: [] }, [null], [{ key: "ghost" }], [{ ...lab, member_count: undefined }], [{ ...lab, member_count: -1 }], [{ ...lab, member_count: 1.5 }], [{ ...lab, lead_user_id: undefined }], [{ ...lab, lead: undefined }]])("rejects malformed API data instead of claiming empty success: %j", async (value) => {
    const fetcher = vi.fn().mockResolvedValue(value);
    await expect(departmentsApi(fetcher).list()).rejects.toThrow("Phản hồi từ máy chủ không hợp lệ.");
  });
});
