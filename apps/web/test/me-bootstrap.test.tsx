// @vitest-environment jsdom
import { act, useLayoutEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("@/lib/env", () => ({ API_MOCK: false }));
vi.mock("@/lib/api/client", () => ({ apiFetch: vi.fn(), setApiAuth: vi.fn() }));
import { apiFetch } from "@/lib/api/client";
import { MeProvider, useMe } from "@/lib/api/use-me";
import { SessionProvider, type Session } from "@/lib/auth/session";

let root: Root;
let host: HTMLDivElement;
const frames: string[] = [];
const session: Session = { configured: true, ready: true, authenticated: true, privyDid: "first", email: null, solanaAddress: null, login() {}, logout: async () => {} };
const user = (did: string) => ({ privy_did: did });
function Probe() {
  const { me, loading } = useMe();
  const frame = `${me?.privy_did ?? "none"}:${loading}`;
  useLayoutEffect(() => { frames.push(frame); });
  return <p>{frame}</p>;
}
async function render(did: string | null) {
  await act(async () => {
    root.render(<SessionProvider value={{ ...session, privyDid: did, authenticated: did !== null }}><MeProvider><Probe /></MeProvider></SessionProvider>);
  });
}
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  frames.length = 0; vi.mocked(apiFetch).mockReset();
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });

it("bootstraps with POST before publishing the authenticated profile", async () => {
  vi.mocked(apiFetch).mockResolvedValue({ user: user("first"), isAdmin: false });
  await render("first");
  expect(apiFetch).toHaveBeenCalledWith("/auth/session", { method: "POST" });
  expect(frames[0]).toBe("none:true");
  expect(host.textContent).toBe("first:false");
});

it("does not restore an old profile while bootstrapping the same DID after logout", async () => {
  vi.mocked(apiFetch).mockResolvedValueOnce({ user: user("first"), isAdmin: false }).mockImplementation(() => new Promise(() => {}));
  await render("first");
  expect(host.textContent).toBe("first:false");
  await render(null);
  frames.length = 0;
  await render("first");
  expect(frames).not.toContain("first:false");
  expect(host.textContent).toBe("none:true");
});

it("ignores an old account bootstrap completing after an account switch", async () => {
  let resolveFirst!: (value: unknown) => void;
  vi.mocked(apiFetch).mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
    .mockResolvedValueOnce({ user: user("second"), isAdmin: false });
  await render("first");
  await render("second");
  await act(async () => { resolveFirst({ user: user("first"), isAdmin: false }); });
  expect(host.textContent).toBe("second:false");
});
