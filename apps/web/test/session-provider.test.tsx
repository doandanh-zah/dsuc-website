// @vitest-environment jsdom
import { act, lazy, StrictMode, Suspense, useEffect, useState, type ComponentType, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({
  value: {
    ready: true, authenticated: true,
    user: { id: "did:privy:first", email: { address: "first@example.test" }, linkedAccounts: [] },
    getAccessToken: async () => "first-token" as string | null,
    logout: async () => {}, login: () => {},
  },
  listeners: new Set<() => void>(),
  replace: vi.fn(),
  churn: false,
  renders: 0,
}));

vi.mock("@privy-io/react-auth", async () => {
  const { useSyncExternalStore } = await import("react");
  return {
    PrivyProvider: ({ children }: { children: ReactNode }) => {
      sdk.renders++;
      if (sdk.churn && sdk.renders > 80) throw new Error("Session bridge did not settle after 80 provider renders");
      return children;
    },
    usePrivy: () => {
      const value = useSyncExternalStore((notify) => { sdk.listeners.add(notify); return () => sdk.listeners.delete(notify); }, () => sdk.value);
      return sdk.churn ? { ...value, login: () => value.login(), logout: () => value.logout(), getAccessToken: () => value.getAccessToken() } : value;
    },
  };
});
vi.mock("@privy-io/react-auth/solana", () => ({ toSolanaWalletConnectors: () => [] }));
vi.mock("@/components/wallet/privy-wallet-backend", () => ({ usePrivyWalletBackend: () => null }));
vi.mock("@/components/wallet/wallet-provider", () => ({ WalletProvider: ({ children }: { children: ReactNode }) => children }));
vi.mock("@/lib/env", () => ({ API_MOCK: true, API_URL: "https://api.example.test", PRIVY_APP_ID: "test-app", DEV_LOGIN: false, TEST_AUTH: false }));
vi.mock("next/navigation", () => ({ usePathname: () => "/profile", useRouter: () => ({ replace: sdk.replace }) }));
vi.mock("next/dynamic", () => ({
  default: (load: () => Promise<{ default: ComponentType<Record<string, unknown>> }>) => {
    const Component = lazy(load);
    return function Deferred(props: Record<string, unknown>) { return <Suspense fallback={null}><Component {...props} /></Suspense>; };
  },
}));

import { Providers } from "@/app/providers";
import { AuthGuard } from "@/components/auth/auth-guard";
import { apiFetch, currentAccessToken, setApiAuth } from "@/lib/api/client";
import * as client from "@/lib/api/client";
import { useMe } from "@/lib/api/use-me";
import { useSession } from "@/lib/auth/session";

let root: Root;
let host: HTMLDivElement;

function Probe({ path }: { path: string }) {
  const [result, setResult] = useState("loading");
  useEffect(() => {
    apiFetch(path).then(() => setResult("loaded"), (error: Error) => setResult(error.message));
  }, [path]);
  return <p data-result>{result}</p>;
}
function Page({ path }: { path: string }) {
  const { me, error } = useMe();
  const session = useSession();
  return <><p data-user>{me?.privy_did ?? error?.message ?? "loading"}</p><p data-session>{String(session.authenticated)}</p><AuthGuard><Probe key={path} path={path} /></AuthGuard><button data-login onClick={session.login}>Login</button><button data-logout onClick={() => void session.logout()}>Logout</button></>;
}
async function render(path: string) {
  await act(async () => { root.render(<Providers><Page path={path} /></Providers>); });
}
async function settled(selector: string, text: string) {
  await vi.waitFor(async () => {
    await act(async () => {});
    expect(host.querySelector(selector)?.textContent).toBe(text);
  }, { timeout: 5_000 });
}
beforeAll(async () => { await import("@/components/auth/privy-bridge"); });
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  localStorage.clear(); setApiAuth(null); sdk.replace.mockClear(); sdk.churn = true; sdk.renders = 0;
  localStorage.setItem("dsuc.mockMe", JSON.stringify({ display_name: "Session test member", handle: "session_test", avatar_url: "https://images.example.test/session.jpg" }));
  sdk.value = { ...sdk.value, ready: true, authenticated: true, user: { id: "did:privy:first", email: { address: "first@example.test" }, linkedAccounts: [] }, getAccessToken: async () => "first-token", login: () => {}, logout: async () => {} };
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); setApiAuth(null); vi.restoreAllMocks(); });

describe("deferred login session and API stay synchronized", () => {
  it("settles when the SDK returns fresh login/logout/token callbacks on every provider render", async () => {
    sdk.churn = true;
    await render("/me/projects");
    await settled("[data-user]", "did:privy:first");
    await settled("[data-result]", "loaded");
    expect(sdk.renders).toBeLessThan(12);
  });

  it("keeps forwarding token/login/logout to the latest SDK actions without another session publication", async () => {
    await render("/me/projects");
    await settled("[data-result]", "loaded");
    const login = vi.fn();
    const logout = vi.fn(async () => {});
    await act(async () => {
      sdk.value = { ...sdk.value, getAccessToken: async () => "new-token", login, logout };
      sdk.listeners.forEach((notify) => notify());
    });
    await expect(currentAccessToken()).resolves.toBe("new-token");
    await act(async () => {
      host.querySelector<HTMLButtonElement>("[data-login]")!.click();
      host.querySelector<HTMLButtonElement>("[data-logout]")!.click();
    });
    expect(login).toHaveBeenCalledOnce();
    expect(logout).toHaveBeenCalledOnce();
    expect(sdk.renders).toBeLessThan(12);
  });

  it("stays bounded across repeated callback changes and protected page mounts", async () => {
    await render("/me/projects");
    await settled("[data-result]", "loaded");
    for (let index = 0; index < 20; index++) {
      await act(async () => {
        sdk.value = { ...sdk.value, getAccessToken: async () => `fresh-${index}`, logout: async () => {} };
        sdk.listeners.forEach((notify) => notify());
        root.render(<Providers><Page path={index % 2 ? "/members" : "/me/projects"} /></Providers>);
      });
      await settled("[data-result]", "loaded");
      await expect(currentAccessToken()).resolves.toBe(`fresh-${index}`);
    }
    expect(sdk.renders).toBeLessThan(50);
  });

  it("keeps transport auth stable when identity metadata changes within the same login", async () => {
    const installs = vi.spyOn(client, "setApiAuth");
    await render("/me/projects");
    await settled("[data-result]", "loaded");
    const auth = installs.mock.calls.at(-1)?.[0];
    expect(auth).toBeTruthy();
    await act(async () => {
      sdk.value = { ...sdk.value, user: { ...sdk.value.user, email: { address: "updated@example.test" } } };
      sdk.listeners.forEach((notify) => notify());
    });
    // Metadata updates must not look like an account switch to in-flight requests.
    expect(installs.mock.calls.at(-1)?.[0]).toBe(auth);
    await expect(apiFetch("/me")).resolves.toMatchObject({ email: "updated@example.test" });
  });

  it("loads the profile before rendering protected requests", async () => {
    await render("/me/projects");
    await settled("[data-user]", "did:privy:first");
    await settled("[data-result]", "loaded");
  });

  it("keeps API identity available while SDK callbacks refresh during navigation", async () => {
    await render("/me/projects");
    await settled("[data-result]", "loaded");
    await act(async () => {
      sdk.value = { ...sdk.value, getAccessToken: async () => "refreshed-token", logout: async () => {} };
      sdk.listeners.forEach((notify) => notify());
      root.render(<Providers><Page path="/members" /></Providers>);
    });
    await settled("[data-result]", "loaded");
  });

  it("bootstraps the new user when the SDK switches accounts", async () => {
    await render("/me/projects");
    await settled("[data-user]", "did:privy:first");
    await act(async () => {
      sdk.value = { ...sdk.value, user: { ...sdk.value.user, id: "did:privy:second" }, getAccessToken: async () => "second-token" };
      sdk.listeners.forEach((notify) => notify());
    });
    await settled("[data-user]", "did:privy:second");
    await expect(apiFetch("/me")).resolves.toMatchObject({ privy_did: "did:privy:second" });
  });

  it("clears API identity and protected content after logout", async () => {
    await render("/me/projects");
    await settled("[data-result]", "loaded");
    await act(async () => {
      sdk.value = { ...sdk.value, authenticated: false };
      sdk.listeners.forEach((notify) => notify());
    });
    await settled("[data-session]", "false");
    expect(host.querySelector("[data-result]")).toBeNull();
    await expect(apiFetch("/me")).rejects.toMatchObject({ status: 401 });
  });

  it("survives Strict Mode effect cleanup without losing the signed-in profile", async () => {
    await act(async () => { root.render(<StrictMode><Providers><Page path="/me/projects" /></Providers></StrictMode>); });
    await settled("[data-user]", "did:privy:first");
    await settled("[data-result]", "loaded");
  });

  it("blocks protected requests on bootstrap failure and recovers through retry", async () => {
    vi.spyOn(client, "apiFetch").mockRejectedValueOnce(new client.ApiError(503, "server_error", "Máy chủ đang bận."));
    await render("/me/projects");
    await vi.waitFor(() => expect(host.querySelector('[role="alert"]')?.textContent).toContain("Chưa tải được hồ sơ"));
    expect(host.querySelector("[data-result]")).toBeNull();
    await act(async () => { [...host.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent === "Thử lại")!.click(); });
    await settled("[data-user]", "did:privy:first");
    await settled("[data-result]", "loaded");
  });
});
