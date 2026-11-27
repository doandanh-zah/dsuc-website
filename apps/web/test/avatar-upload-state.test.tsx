// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const stubs = vi.hoisted(() => ({ upload: vi.fn() }));
vi.mock("@/lib/api/upload", () => ({ uploadImage: (...args: unknown[]) => stubs.upload(...args) }));
import { AvatarUpload } from "@/components/profile/avatar-upload";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const change = vi.fn(), busy = vi.fn(), error = vi.fn();
const oldUrl = "https://images.example.test/old.jpg";
async function render(disabled = false) { await act(async () => root.render(<AvatarUpload name="Test member" url={oldUrl} disabled={disabled} onChange={change} onBusyChange={busy} onErrorChange={error} />)); }
async function pickTwice() {
  const input = host.querySelector<HTMLInputElement>('input[type="file"]')!;
  Object.defineProperty(input, "files", { configurable: true, value: [new File(["fixture-image"], "photo.png", { type: "image/png" })] });
  await act(async () => { input.dispatchEvent(new Event("change", { bubbles: true })); input.dispatchEvent(new Event("change", { bubbles: true })); });
}
function deferred<T>() { let resolve!: (value: T) => void; let reject!: (error: unknown) => void; const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.stubGlobal("URL", class extends URL { static createObjectURL = vi.fn(() => "blob:fixture-photo"); static revokeObjectURL = vi.fn(); });
  stubs.upload.mockReset(); change.mockReset(); busy.mockReset(); error.mockReset();
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

it("uploads once, exposes pending state and respects the parent disabled state", async () => {
  const pending = deferred<unknown>(); stubs.upload.mockReturnValue(pending.promise);
  await render(); await pickTwice();
  expect(stubs.upload).toHaveBeenCalledOnce(); expect(busy.mock.calls).toEqual([[true]]);
  expect(host.querySelector<HTMLInputElement>("input")!.disabled).toBe(true);
  await render(true); await act(async () => pending.resolve({ url: "https://images.example.test/new.jpg" }));
  expect(change).toHaveBeenCalledWith("https://images.example.test/new.jpg"); expect(busy.mock.calls).toEqual([[true], [false]]);
  expect([...host.querySelectorAll<HTMLButtonElement>("button")].every(button => button.disabled)).toBe(true);
});

it("restores the previous image on upload failure and reports the failure to its parent", async () => {
  stubs.upload.mockRejectedValue(new Error("Upload unavailable"));
  await render(); await pickTwice();
  expect(change).not.toHaveBeenCalled(); expect(error.mock.calls).toEqual([[null], ["Upload unavailable"]]);
  expect(host.querySelector("img")?.getAttribute("src")).toBe(oldUrl);
  expect(host.querySelector('[role="alert"]')?.textContent).toContain("Upload unavailable");
  expect(busy.mock.calls).toEqual([[true], [false]]);
});

it("does not publish an upload result or state updates after its account editor unmounts", async () => {
  const pending = deferred<unknown>(); stubs.upload.mockReturnValue(pending.promise);
  await render(); await pickTwice(); await act(async () => root.render(<div>Another account</div>));
  await act(async () => pending.resolve({ url: "https://images.example.test/previous-account.jpg" }));
  expect(change).not.toHaveBeenCalled(); expect(busy.mock.calls).toEqual([[true]]);
  expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:fixture-photo");
});
