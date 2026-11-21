// @vitest-environment jsdom
import { act, useLayoutEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("@/lib/env", () => ({ API_MOCK: false, API_URL: "https://api.example.test" }));
vi.mock("@/lib/api/client", async (original) => ({ ...await original<object>(), apiFetch: vi.fn(), setApiAuth: vi.fn() }));
import { ApiError, apiFetch } from "@/lib/api/client";
import { MeProvider, useMe } from "@/lib/api/use-me";
import { SessionProvider, type Session } from "@/lib/auth/session";

let root: Root;
let host: HTMLDivElement;
const frames: string[] = [];
const session: Session = { configured: true, ready: true, authenticated: true, privyDid: "first", email: null, solanaAddress: null, login() {}, logout: async () => {} };
const user = (did: string) => ({ privy_did: did });
function Probe() {
  const { me, loading, error, refresh } = useMe();
  const frame = error ? error.message : `${me?.privy_did ?? "none"}:${loading}`;
  useLayoutEffect(() => { frames.push(frame); });
  return <><p>{frame}</p><button onClick={refresh}>Refresh</button></>;
}
const result = () => host.querySelector("p")?.textContent;
async function render(did: string | null) {
  await act(async () => {
    root.render(<SessionProvider value={{ ...session, privyDid: did, authenticated: did !== null }}><MeProvider><Probe /></MeProvider></SessionProvider>);
  });
}
async function refresh() { await act(async () => { host.querySelector("button")!.click(); }); }
function respond(did: string) {
  vi.mocked(apiFetch).mockImplementation(async (path) => path === "/auth/session" ? { user: user(did), isAdmin: false } : user(did));
}
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  frames.length = 0; vi.mocked(apiFetch).mockReset();
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

it("waits for POST bootstrap then reads persisted /me before publishing the profile", async () => {
  let finish!: (value: unknown) => void;
  vi.mocked(apiFetch).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; })).mockResolvedValueOnce(user("first"));
  await render("first");
  expect(apiFetch).toHaveBeenCalledOnce();
  expect(apiFetch).toHaveBeenCalledWith("/auth/session", { method: "POST", signal: expect.any(AbortSignal) });
  expect(result()).toBe("none:true");
  await act(async () => { finish({ user: user("first"), isAdmin: false }); });
  expect(apiFetch).toHaveBeenNthCalledWith(2, "/me", { signal: expect.any(AbortSignal) });
  expect(result()).toBe("first:false");
});

it("refreshes /me after saves without bootstrapping another session", async () => {
  respond("first"); await render("first");
  await refresh();
  expect(vi.mocked(apiFetch).mock.calls.map(([path]) => path)).toEqual(["/auth/session", "/me", "/me"]);
  expect(result()).toBe("first:false");
});

it("retries a failed /me without repeating a successful bootstrap", async () => {
  vi.mocked(apiFetch).mockResolvedValueOnce({}).mockRejectedValueOnce(new ApiError(0, "timeout", "Timed out")).mockResolvedValueOnce(user("first"));
  await render("first"); expect(result()).toBe("Timed out");
  await refresh();
  expect(vi.mocked(apiFetch).mock.calls.map(([path]) => path)).toEqual(["/auth/session", "/me", "/me"]);
  expect(result()).toBe("first:false");
});

it.each([new ApiError(403, "account_locked", "Locked"), new ApiError(0, "network_error", "Offline")])("stops at failed bootstrap without reading /me or fabricating a profile (%s)", async (error) => {
  vi.mocked(apiFetch).mockRejectedValue(error);
  await render("first");
  expect(apiFetch).toHaveBeenCalledOnce();
  expect(result()).toBe(error.message);
});

it("rejects a profile belonging to another DID", async () => {
  vi.mocked(apiFetch).mockResolvedValueOnce({}).mockResolvedValueOnce(user("other"));
  await render("first");
  expect(result()).toBe("Dữ liệu tài khoản từ máy chủ không hợp lệ.");
  expect(frames).not.toContain("other:false");
});

it("does not restore an old profile while bootstrapping the same DID after logout", async () => {
  respond("first"); await render("first");
  expect(result()).toBe("first:false");
  await render(null);
  vi.mocked(apiFetch).mockImplementation(() => new Promise(() => {}));
  frames.length = 0; await render("first");
  expect(frames).not.toContain("first:false");
  expect(result()).toBe("none:true");
  expect(apiFetch).toHaveBeenLastCalledWith("/auth/session", { method: "POST", signal: expect.any(AbortSignal) });
});

it("aborts old bootstrap on account switch and never starts its /me request", async () => {
  let finish!: (value: unknown) => void;
  vi.mocked(apiFetch).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  await render("first");
  const oldSignal = vi.mocked(apiFetch).mock.calls[0][1]?.signal;
  respond("second"); await render("second");
  expect(oldSignal?.aborted).toBe(true);
  await act(async () => { finish({ user: user("first"), isAdmin: false }); });
  expect(result()).toBe("second:false");
  expect(vi.mocked(apiFetch).mock.calls.map(([path]) => path)).toEqual(["/auth/session", "/auth/session", "/me"]);
});

it("ignores an old /me completing after a switch", async () => {
  let finish!: (value: unknown) => void;
  vi.mocked(apiFetch).mockResolvedValueOnce({}).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  await render("first"); respond("second"); await render("second");
  await act(async () => { finish(user("first")); });
  expect(result()).toBe("second:false");
});
