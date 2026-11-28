// @vitest-environment jsdom
// @vitest-environment-options {"url":"http://social.localhost:3473/channels/facebook/callback?code=fixture-code&state=fixture-state#fixture"}
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api/errors";
import type { Me } from "@/lib/api/types";

const stubs = vi.hoisted(() => ({
  api: vi.fn(), refresh: vi.fn(), logout: vi.fn(), mounted: vi.fn(), locale: "vi" as "vi" | "en",
  state: { me: null as Me | null, loading: false, error: null as Error | null },
  session: { authenticated: true, privyDid: "did:privy:one" as string | null },
}));
vi.mock("@/lib/api/client", async original => ({ ...await original<object>(), apiFetch: (...args: unknown[]) => stubs.api(...args) }));
vi.mock("@/lib/api/use-me", () => ({ useMe: () => ({ ...stubs.state, refresh: stubs.refresh }) }));
vi.mock("@/lib/auth/session", () => ({ useSession: () => ({ ...stubs.session, logout: stubs.logout }) }));
vi.mock("@/lib/i18n", () => ({ useLocale: () => ({ locale: stubs.locale }) }));
vi.mock("next/image", () => ({ default: (props: object) => <span {...props} /> }));
vi.mock("@/components/profile/avatar-upload", () => ({ AvatarUpload: ({ disabled, onChange, onBusyChange, onErrorChange }: { disabled: boolean; onChange: (url: string) => void; onBusyChange: (value: boolean) => void; onErrorChange: (error: string | null) => void }) => (
  <div>
    <button type="button" data-upload disabled={disabled} onClick={() => { onErrorChange(null); onChange("https://images.example.test/new.jpg"); }}>Upload photo</button>
    <button type="button" data-upload-start disabled={disabled} onClick={() => onBusyChange(true)}>Start upload</button>
    <button type="button" data-upload-fail onClick={() => { onBusyChange(false); onErrorChange("Upload failed"); }}>Fail upload</button>
    <button type="button" data-upload-success onClick={() => { onBusyChange(false); onErrorChange(null); onChange("https://images.example.test/new.jpg"); }}>Finish upload</button>
  </div>
) }));
import { ProfileCompletionBoundary } from "@/components/profile/profile-completion-boundary";

const incomplete = (did = "did:privy:one"): Me => ({
  id: did === "did:privy:one" ? "one" : "two", privy_did: did, email: null,
  display_name: null, handle: null, avatar_url: null, socials: null, solana_address: null,
  role: "community", position: null, department: null, title: null, bio: null, skills: [],
  show_wallet: false, member_number: null, created_at: "2026-11-01T00:00:00.000Z",
});
const completed = () => ({ ...incomplete(), display_name: "Nguyễn Hà An", handle: "ha_an", avatar_url: "https://images.example.test/new.jpg" });
function Child() { useEffect(() => { stubs.mounted(); }, []); return <div data-application>Application</div>; }
let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const name = () => host.querySelector<HTMLInputElement>('input[name="display_name"]')!;
const handle = () => host.querySelector<HTMLInputElement>('input[name="handle"]')!;
const submit = () => host.querySelector<HTMLButtonElement>('button[type="submit"]')!;
const logout = () => host.querySelector<HTMLButtonElement>("header button")!;
async function render() { await act(async () => root.render(<ProfileCompletionBoundary><Child /></ProfileCompletionBoundary>)); }
async function input(element: HTMLInputElement, value: string) {
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(element, value); element.dispatchEvent(new Event("input", { bubbles: true })); });
}
async function fill() { await input(name(), " Nguyễn Hà An "); await input(handle(), "HA_AN"); await act(async () => host.querySelector<HTMLButtonElement>("[data-upload]")!.click()); }
async function clickSave() { await act(async () => submit().click()); }
function deferred<T>() { let resolve!: (value: T) => void; let reject!: (error: unknown) => void; const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }

beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  stubs.state = { me: incomplete(), loading: false, error: null };
  stubs.session = { authenticated: true, privyDid: "did:privy:one" };
  stubs.locale = "vi";
  for (const fn of [stubs.api, stubs.refresh, stubs.logout, stubs.mounted]) fn.mockReset();
  stubs.logout.mockResolvedValue(undefined);
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

it("passes guests and complete accounts while keeping authenticated loading and errors outside application effects", async () => {
  stubs.session.authenticated = false; await render(); expect(stubs.mounted).toHaveBeenCalledOnce();
  stubs.mounted.mockClear(); stubs.session.authenticated = true; stubs.state = { me: null, loading: true, error: null }; await render();
  expect(host.querySelector("[data-application]")).toBeNull(); expect(stubs.mounted).not.toHaveBeenCalled();
  expect(host.textContent).not.toContain("Hoàn thiện hồ sơ");
  expect(host.textContent).not.toContain("Thêm tên, handle và ảnh đại diện");
  expect(host.querySelector("form")).toBeNull();
  stubs.state = { me: null, loading: false, error: new Error("Offline") }; await render();
  expect(host.textContent).toContain("Chưa tải được hồ sơ");
  expect(host.textContent).not.toContain("Hoàn thiện hồ sơ");
  expect(host.textContent).not.toContain("Thêm tên, handle và ảnh đại diện");
  await act(async () => [...host.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent === "Thử lại")!.click());
  expect(stubs.refresh).toHaveBeenCalledOnce(); expect(stubs.mounted).not.toHaveBeenCalled();
  stubs.state = { me: completed(), loading: false, error: null }; await render();
  expect(stubs.mounted).toHaveBeenCalledOnce(); expect(stubs.api).not.toHaveBeenCalled();
});

it("requires all three fields and never fills missing identity with placeholder text", async () => {
  await render(); expect(name().value).toBe(""); expect(handle().value).toBe(""); expect(submit().disabled).toBe(true);
  expect(host.querySelector("a")).toBeNull(); expect(host.textContent).not.toContain("Huỷ");
  await input(name(), "Hà An"); await input(handle(), "ha_an"); expect(submit().disabled).toBe(true);
  await act(async () => host.querySelector<HTMLButtonElement>("[data-upload]")!.click()); expect(submit().disabled).toBe(false);
  await input(handle(), "featured"); expect(submit().disabled).toBe(true);
  await act(async () => host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));
  expect(handle().getAttribute("aria-invalid")).toBe("true"); expect(stubs.api).not.toHaveBeenCalled();
});

it("explains invalid disabled fields after blur and clears the inline error when corrected", async () => {
  await render(); expect(handle().getAttribute("aria-invalid")).toBeNull();
  await input(handle(), "featured");
  await act(async () => handle().dispatchEvent(new FocusEvent("focusout", { bubbles: true })));
  expect(handle().getAttribute("aria-invalid")).toBe("true"); expect(host.textContent).toContain("không dùng handle featured");
  expect(submit().disabled).toBe(true); expect(handle().getAttribute("aria-describedby")).toBeTruthy();
  await input(handle(), "ha_an"); expect(handle().getAttribute("aria-invalid")).toBeNull();
});

it("accepts a server-completed provider profile before a save attempt and keeps locked accounts blocked", async () => {
  await render(); await input(name(), "Local draft");
  stubs.state.me = completed(); await render(); expect(stubs.mounted).toHaveBeenCalledOnce();
  stubs.state = { me: null, loading: false, error: new ApiError(403, "account_locked", "Locked") }; await render();
  expect(host.querySelector("[data-application]")).toBeNull(); expect(host.textContent).toContain("Tài khoản đã bị khoá");
  expect(host.textContent).not.toContain("Hoàn thiện hồ sơ");
  expect(host.textContent).not.toContain("Thêm tên, handle và ảnh đại diện");
  expect([...host.querySelectorAll("button")].some(button => button.textContent === "Thử lại")).toBe(false);
  expect(logout().disabled).toBe(false);
});

it("only shows the profile completion prompt after an incomplete profile is loaded", async () => {
  stubs.state = { me: null, loading: true, error: null }; await render();
  expect(host.querySelector('[role="status"]')).not.toBeNull();
  expect(host.querySelector("form")).toBeNull();
  expect(host.textContent).not.toContain("Hoàn thiện hồ sơ");
  expect(host.textContent).not.toContain("Thêm tên, handle và ảnh đại diện");
  stubs.locale = "en"; await render();
  expect(host.textContent).not.toContain("Complete your profile");
  stubs.locale = "vi"; stubs.state = { me: incomplete(), loading: false, error: null }; await render();
  expect(host.textContent).toContain("Hoàn thiện hồ sơ");
  expect(host.textContent).toContain("Thêm tên, handle và ảnh đại diện");
  expect(host.querySelector("form")).not.toBeNull();
});

it("sends required fields once and waits for confirmed persisted data before mounting the original page", async () => {
  const pending = deferred<unknown>(); stubs.api.mockReturnValue(pending.promise);
  const originalUrl = window.location.href;
  await render(); await fill();
  await act(async () => { submit().click(); host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
  expect(stubs.api).toHaveBeenCalledOnce();
  expect(stubs.api.mock.calls[0][0]).toBe("/me");
  expect(stubs.api.mock.calls[0][1]).toMatchObject({ method: "PATCH", body: JSON.stringify({ display_name: "Nguyễn Hà An", handle: "ha_an", avatar_url: "https://images.example.test/new.jpg" }) });
  expect(name().disabled).toBe(true); expect(logout().disabled).toBe(true); expect(submit().disabled).toBe(true);
  await act(async () => pending.resolve(completed())); expect(stubs.refresh).toHaveBeenCalledOnce(); expect(stubs.mounted).not.toHaveBeenCalled();
  stubs.state = { me: null, loading: true, error: null }; await render();
  expect(name().value).toBe(" Nguyễn Hà An "); expect(submit().disabled).toBe(true);
  stubs.state = { me: completed(), loading: false, error: null }; await render();
  expect(stubs.mounted).toHaveBeenCalledOnce(); expect(window.location.href).toBe(originalUrl);
});

it("keeps field errors inline and preserves the draft through a retryable network failure", async () => {
  stubs.api.mockRejectedValueOnce(new ApiError(409, "handle_taken", "Private server text", "handle")).mockRejectedValueOnce(new Error("Offline")).mockResolvedValue(completed());
  await render(); await fill(); await clickSave();
  expect(handle().getAttribute("aria-invalid")).toBe("true"); expect(host.textContent).toContain("Handle này đã có người dùng");
  expect(host.textContent).not.toContain("Private server text"); expect(stubs.refresh).not.toHaveBeenCalled();
  await input(handle(), "another_handle"); expect(handle().getAttribute("aria-invalid")).toBeNull();
  await input(handle(), "ha_an"); await clickSave(); expect(host.textContent).toContain("Dữ liệu bạn nhập vẫn được giữ lại");
  expect(name().value).toBe(" Nguyễn Hà An "); expect(handle().value).toBe("ha_an");
  await clickSave(); expect(stubs.refresh).toHaveBeenCalledOnce(); expect(stubs.api).toHaveBeenCalledTimes(3);
});

it.each([{}, { ...completed(), privy_did: "did:privy:other" }, { ...completed(), handle: "wrong_handle" }])("does not accept malformed or mismatched successful PATCH responses", async response => {
  stubs.api.mockResolvedValue(response); await render(); await fill(); await clickSave();
  expect(stubs.mounted).not.toHaveBeenCalled(); expect(stubs.refresh).not.toHaveBeenCalled();
  expect(host.textContent).toContain("Chưa lưu được hồ sơ"); expect(handle().value).toBe("ha_an");
});

it("retains a saved draft after verification failure and retries the read without duplicating PATCH", async () => {
  stubs.api.mockResolvedValue(completed()); await render(); await fill(); await clickSave();
  stubs.state = { me: null, loading: true, error: null }; await render();
  stubs.state = { me: null, loading: false, error: new Error("Read unavailable") }; await render();
  expect(name().value).toBe(" Nguyễn Hà An "); expect(host.textContent).toContain("Chưa xác nhận được hồ sơ đã lưu");
  expect(submit().disabled).toBe(false); await clickSave(); expect(stubs.refresh).toHaveBeenCalledTimes(2); expect(stubs.api).toHaveBeenCalledOnce();
  stubs.state = { me: { ...completed(), handle: "stale_handle" }, loading: false, error: null }; await render();
  expect(stubs.mounted).not.toHaveBeenCalled(); expect(handle().value).toBe("ha_an");
  await input(name(), "Nguyễn Hà An");
  expect(stubs.mounted).not.toHaveBeenCalled(); expect(handle().value).toBe("ha_an");
  await clickSave(); expect(stubs.api).toHaveBeenCalledTimes(2);
  stubs.state = { me: completed(), loading: false, error: null }; await render(); expect(stubs.mounted).toHaveBeenCalledOnce();
});

it("blocks continuing and logout during upload and does not reuse an old image after failed replacement", async () => {
  stubs.state.me = { ...completed(), display_name: null }; await render(); await input(name(), "Nguyễn Hà An");
  await act(async () => host.querySelector<HTMLButtonElement>("[data-upload-start]")!.click());
  expect(submit().disabled).toBe(true); expect(logout().disabled).toBe(true);
  await act(async () => host.querySelector<HTMLButtonElement>("[data-upload-fail]")!.click());
  expect(submit().disabled).toBe(true); expect(logout().disabled).toBe(false);
  await input(name(), "Nguyễn Hà An "); expect(submit().disabled).toBe(true);
  await act(async () => host.querySelector<HTMLButtonElement>("[data-upload-success]")!.click()); expect(submit().disabled).toBe(false);
});

it("clears drafts on an account switch and ignores an old save result", async () => {
  const pending = deferred<unknown>(); stubs.api.mockReturnValue(pending.promise);
  await render(); await fill(); await clickSave(); const signal = stubs.api.mock.calls[0][1].signal as AbortSignal;
  stubs.session.privyDid = "did:privy:two"; stubs.state.me = incomplete("did:privy:two"); await render();
  expect(signal.aborted).toBe(true); expect(name().value).toBe(""); expect(handle().value).toBe("");
  await act(async () => pending.resolve(completed())); expect(stubs.refresh).not.toHaveBeenCalled(); expect(stubs.mounted).not.toHaveBeenCalled();
});

it("keeps the draft on logout failure and shows completion copy in English", async () => {
  stubs.locale = "en"; stubs.logout.mockRejectedValueOnce(new Error("Offline"));
  await render(); await input(name(), "Test name"); await act(async () => logout().click());
  expect(host.textContent).toContain("Complete your profile"); expect(host.textContent).toContain("You could not be signed out"); expect(name().value).toBe("Test name");
  expect(logout().disabled).toBe(false);
});

it("prevents saves and image changes while logout is pending", async () => {
  const pending = deferred<void>(); stubs.logout.mockReturnValue(pending.promise);
  await render(); await fill();
  await act(async () => { logout().click(); host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); });
  expect(stubs.logout).toHaveBeenCalledOnce(); expect(stubs.api).not.toHaveBeenCalled();
  expect(name().disabled).toBe(true); expect(handle().disabled).toBe(true); expect(submit().disabled).toBe(true);
  expect(host.querySelector<HTMLButtonElement>("[data-upload]")!.disabled).toBe(true);
  await act(async () => pending.reject(new Error("Offline")));
  expect(name().disabled).toBe(false); expect(submit().disabled).toBe(false); expect(handle().value).toBe("ha_an");
});
