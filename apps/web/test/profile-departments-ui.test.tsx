// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const stubs = vi.hoisted(() => ({ api: vi.fn(), push: vi.fn(), refresh: vi.fn(), skills: [] as string[] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: stubs.push }) }));
vi.mock("next/link", () => ({ default: ({ children, href }: { children: ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock("@/lib/api/client", async (original) => ({ ...await original<typeof import("@/lib/api/client")>(), apiFetch: stubs.api }));
vi.mock("@/lib/api/use-me", () => ({ useMe: () => ({ me: { id: "u1", display_name: "Member", handle: "member", department: " Old/Key ", skills: stubs.skills }, loading: false, error: null, refresh: stubs.refresh }) }));
vi.mock("@/lib/auth/session", () => ({ useSession: () => ({ solanaAddress: null }) }));
vi.mock("@/components/profile/avatar-upload", () => ({ AvatarUpload: () => null }));
vi.mock("@/components/profile/projects-editor", () => ({ ProjectsEditor: () => null }));
vi.mock("@/components/profile/wallet-line", () => ({ WalletLine: () => null }));
import { ApiError } from "@/lib/api/client";
import { ProfileEdit } from "@/components/profile/profile-edit-form";
let host: HTMLDivElement;
let root: Root;
const row = { key: "R&D/01", name: "Research", lead_user_id: null, lead: null, member_count: 1 };
function input(label: string) {
  const id = Array.from(host.querySelectorAll("label")).find((l) => l.textContent === label)?.htmlFor;
  return document.getElementById(id!) as HTMLInputElement;
}
async function changeName(value = "Updated") {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input("Họ và tên"), value);
    input("Họ và tên").dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function submit() {
  await act(async () => { host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
}
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { return window.setTimeout(() => callback(0), 0); });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  stubs.api.mockReset(); stubs.push.mockClear(); stubs.skills = [];
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
describe("profile public department states and field errors", () => {
  it("preserves the selection during delayed load and after an empty result", async () => {
    let resolve!: (value: unknown) => void;
    stubs.api.mockReturnValue(new Promise((r) => { resolve = r; }));
    await act(async () => root.render(<ProfileEdit />));
    expect(input("Ban").value).toBe(" Old/Key ");
    expect(host.textContent).toContain("Đang tải danh sách ban…");
    await changeName(); await act(async () => resolve([]));
    expect(input("Ban").value).toBe(" Old/Key ");
    expect(host.textContent).toContain("Chưa có ban để chọn.");
    expect(input("Họ và tên").value).toBe("Updated");
  });
  it("shows a failed request, retries and uses the server key as the option value", async () => {
    stubs.api.mockRejectedValueOnce(new ApiError(403, "forbidden", "Không đủ quyền")).mockResolvedValueOnce([row]);
    await act(async () => root.render(<ProfileEdit />));
    expect(host.querySelector('[role="alert"]')?.textContent).toBe("Không đủ quyền");
    const retry = Array.from(host.querySelectorAll("button")).find((b) => b.textContent === "Thử lại danh sách ban")!;
    await act(async () => retry.click());
    expect(Array.from(host.querySelectorAll("option")).some((o) => o.value === row.key && o.text === row.name)).toBe(true);
    expect(input("Ban").value).toBe(" Old/Key ");
    expect(stubs.api.mock.calls.map((c) => c[0])).toEqual(["/departments", "/departments"]);
  });
  it("focuses the skills field even when the add input is disabled at ten skills", async () => {
    stubs.skills = Array.from({ length: 10 }, (_, i) => `skill${i}`);
    stubs.api.mockImplementation((path: string) => path === "/departments" ? Promise.resolve([row]) : Promise.reject(Object.assign(new ApiError(422, "invalid", "Check skills"), { field: "skills" })));
    await act(async () => root.render(<ProfileEdit />));
    await changeName(); await submit();
    await vi.waitFor(() => expect(document.activeElement).toBe(host.querySelector('[aria-label="Kỹ năng"][aria-invalid="true"]')));
  });
  it("keeps a permission error global instead of assigning it to a form field", async () => {
    stubs.api.mockImplementation((path: string) => path === "/departments" ? Promise.resolve([row]) : Promise.reject(Object.assign(new ApiError(403, "forbidden", "Không đủ quyền lưu"), { field: "handle" })));
    await act(async () => root.render(<ProfileEdit />));
    await changeName(); await submit();
    expect(host.textContent).toContain("Không đủ quyền lưu");
    expect(host.querySelector('[aria-invalid="true"]')).toBeNull();
    expect(stubs.push).not.toHaveBeenCalled();
  });
  for (const status of [409, 422]) {
    it(`renders and focuses the runtime field for ${status}, then clears it when edited`, async () => {
      stubs.api.mockImplementation((path: string) => path === "/departments" ? Promise.resolve([row]) : Promise.reject(Object.assign(new ApiError(status, "handle_taken", "Check name"), { field: "display_name" })));
      await act(async () => root.render(<ProfileEdit />));
      await changeName(); await submit();
      expect(input("Họ và tên").getAttribute("aria-invalid")).toBe("true");
      await vi.waitFor(() => expect(document.activeElement).toBe(input("Họ và tên")));
      expect(input("Handle").hasAttribute("aria-invalid")).toBe(false);
      expect(stubs.push).not.toHaveBeenCalled();
      await changeName("Corrected");
      expect(input("Họ và tên").hasAttribute("aria-invalid")).toBe(false);
      stubs.api.mockResolvedValue({}); await submit();
      expect(stubs.push).toHaveBeenCalledWith("/profile?saved=1");
      const patch = stubs.api.mock.calls.find((c) => c[0] === "/me")![1];
      expect(JSON.parse(patch.body)).not.toHaveProperty("department");
    });
  }
});
