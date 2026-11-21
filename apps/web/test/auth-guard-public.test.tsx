// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://dsuc.website/profile"}
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
const actions = vi.hoisted(() => ({ replace: vi.fn(), login: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: actions.replace }) }));
vi.mock("@/lib/auth/session", () => ({ useSession: () => ({ ready: true, configured: true, authenticated: false, login: actions.login }) }));
vi.mock("@/lib/api/use-me", () => ({ useMe: () => ({ loading: false, error: null }) }));
import { AuthGuard } from "@/components/auth/auth-guard";
let cleanup: (() => Promise<void>) | undefined;
afterEach(async () => cleanup?.());
it("keeps the existing public sign-in redirect without publishing protected content", async () => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  const host = document.createElement("div"); document.body.append(host);
  const root = createRoot(host); cleanup = async () => { await act(async () => root.unmount()); host.remove(); };
  await act(async () => root.render(<AuthGuard><p>Private profile</p></AuthGuard>));
  expect(actions.replace).toHaveBeenCalledWith("/?login=1");
  expect(actions.login).not.toHaveBeenCalled();
  expect(host.textContent).not.toContain("Private profile");
});
