// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://social.dsuc.website"}
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  replace: vi.fn(),
  login: vi.fn(),
  session: { ready: true, configured: true, authenticated: false },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: state.replace }) }));
vi.mock("@/lib/auth/session", () => ({ useSession: () => ({ ...state.session, login: state.login }) }));
vi.mock("@/lib/api/use-me", () => ({ useMe: () => ({ loading: false, error: null }) }));
import { AuthGuard } from "@/components/auth/auth-guard";

let cleanup: (() => Promise<void>) | undefined;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  state.replace.mockClear();
  state.login.mockClear();
  state.session = { ready: true, configured: true, authenticated: false };
});
afterEach(async () => { await cleanup?.(); cleanup = undefined; });

async function mountGuard() {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  cleanup = async () => {
    await act(async () => root.unmount());
    host.remove();
  };
  const render = () => root.render(<AuthGuard><p>Social workspace</p></AuthGuard>);
  await act(async () => render());
  return { host, render };
}

it.each([
  "/?login=1",
  "/?code=test-code&state=test-state#oauth-return",
  "/posts/new?plan=plan-1#caption",
  "/channels/x/callback?code=test-code&state=test-state#return",
])("opens login in place and preserves the Social URL %s", async (path) => {
  history.replaceState(null, "", path);
  const { host } = await mountGuard();
  expect(state.login).toHaveBeenCalledTimes(1);
  expect(state.replace).not.toHaveBeenCalled();
  expect(location.href).toBe(`https://social.dsuc.website${path}`);
  expect(host.textContent).not.toContain("Social workspace");
});

it("opens once, supports retry after cancellation and renders after authentication", async () => {
  history.replaceState(null, "", "/channels");
  const { host, render } = await mountGuard();
  await act(async () => render());
  expect(state.login).toHaveBeenCalledTimes(1);
  await act(async () => host.querySelector("button")!.click());
  expect(state.login).toHaveBeenCalledTimes(2);
  expect(state.replace).not.toHaveBeenCalled();
  expect(host.textContent).not.toContain("Social workspace");
  state.session.authenticated = true;
  await act(async () => render());
  expect(host.textContent).toContain("Social workspace");
});

it("waits until the login service is ready before opening the modal", async () => {
  history.replaceState(null, "", "/approvals");
  state.session.ready = false;
  const { host, render } = await mountGuard();
  expect(state.login).not.toHaveBeenCalled();
  expect(state.replace).not.toHaveBeenCalled();
  expect(host.textContent).not.toContain("Social workspace");
  state.session.ready = true;
  await act(async () => render());
  expect(state.login).toHaveBeenCalledTimes(1);
  expect(location.pathname).toBe("/approvals");
});
