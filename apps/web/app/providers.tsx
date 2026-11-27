"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { startTransition, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { WalletProvider } from "@/components/wallet/wallet-provider";
import { ProfileCompletionBoundary } from "@/components/profile/profile-completion-boundary";
import { MeProvider } from "@/lib/api/use-me";
import { setApiAuth, wakeApi, type ApiAuth } from "@/lib/api/client";
import { SessionProvider, UnconfiguredSessionProvider, type Session } from "@/lib/auth/session";
import { privyLoadPlan } from "@/lib/auth/privy-loading";
import { DEV_LOGIN, TEST_AUTH, PRIVY_APP_ID } from "@/lib/env";
import { LocaleProvider } from "@/lib/i18n";
import type { WalletBackend } from "@/lib/wallet/backend";

// The login SDK (and the Solana libraries it brings) is about two thirds of the JavaScript of
// the landing page, so it is loaded on demand. See docs/DECISIONS.md (2026-11-18, hiệu năng).
const PrivyBridge = dynamic(() => import("@/components/auth/privy-bridge"), { ssr: false });

// Keep these imports behind a literal environment guard so production builds omit
// test credentials and the development wallet, even if a test flag is set by mistake.
const DevProviders = process.env.NODE_ENV !== "production"
  ? dynamic(() => import("@/lib/auth/dev-session")) : null;
const TestSessionProvider = process.env.NODE_ENV !== "production"
  ? dynamic(() => import("@/lib/auth/test-session").then((m) => m.TestSessionProvider)) : null;

export function Providers({ children }: { children: ReactNode }) {
  // One non-blocking GET /health per page load so a sleeping API starts booting early.
  useEffect(() => { wakeApi(); }, []);

  let content: ReactNode;
  if (TEST_AUTH && TestSessionProvider) {
    content = <TestSessionProvider><MeProvider><ProfileCompletionBoundary>{children}</ProfileCompletionBoundary></MeProvider></TestSessionProvider>;
  } else if (DEV_LOGIN && DevProviders) {
    content = <DevProviders>{children}</DevProviders>;
  } else if (!PRIVY_APP_ID) {
    content = (
      <UnconfiguredSessionProvider>
        <MeProvider><ProfileCompletionBoundary>{children}</ProfileCompletionBoundary></MeProvider>
      </UnconfiguredSessionProvider>
    );
  } else {
    content = <DeferredPrivyProviders>{children}</DeferredPrivyProviders>;
  }

  return <LocaleProvider>{content}</LocaleProvider>;
}

/** True when the login service has a stored session in this browser (same keys as AUTH_HINT_SCRIPT). */
function hasStoredLogin(): boolean {
  try {
    return !!(localStorage.getItem("privy:token") || localStorage.getItem("privy:refresh_token"));
  } catch {
    return false;
  }
}

/**
 * Loads the login SDK right away on every page except the landing, and on the landing when a
 * stored session means the visitor is probably signed in. A guest on the landing gets it once
 * the page has loaded and the browser is idle, or as soon as they press "Đăng nhập".
 * Until it reports, a guest on the landing is "ready, signed out" so the button stays usable;
 * everyone else is "not ready yet", exactly as while the SDK starts up.
 */
function DeferredPrivyProviders({ children }: { children: ReactNode }) {
  // Both null while hydrating (the server cannot know): the pathname comes from <PathnameReporter>,
  // the stored login is read once from localStorage.
  const [pathname, setPathname] = useState<string | null>(null);
  const [storedLogin, setStoredLogin] = useState<boolean | null>(null);
  const [idle, setIdle] = useState(false);
  const [loginRequested, setLoginRequested] = useState(false);
  const [reported, setReported] = useState<Session | null>(null);
  const [wallet, setWallet] = useState<WalletBackend | null>(null);

  const { guestOnLanding, eager } = privyLoadPlan(pathname ?? "", pathname === null ? null : storedLogin);
  const wantedNow = loginRequested || idle || eager;
  // Once mounted, the SDK stays mounted (navigating back to the landing must not drop the session).
  const [mounted, setMounted] = useState(false);
  if (wantedNow && !mounted) setMounted(true);

  // Every change to the session before the SDK reports goes through a transition: an urgent
  // context update that reaches a part of the page still hydrating makes React drop its server
  // HTML and render it again (seen on slow phones as the landing being re-created).
  useEffect(() => {
    startTransition(() => setStoredLogin(hasStoredLogin()));
  }, []);

  useEffect(() => {
    if (!guestOnLanding || mounted) return;
    let handle: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      if (typeof window.requestIdleCallback === "function") {
        handle = window.requestIdleCallback(() => startTransition(() => setIdle(true)), { timeout: 4000 });
      } else {
        timer = setTimeout(() => startTransition(() => setIdle(true)), 1500);
      }
    };
    if (document.readyState === "complete") schedule();
    else window.addEventListener("load", schedule, { once: true });
    return () => {
      window.removeEventListener("load", schedule);
      if (handle !== undefined) window.cancelIdleCallback(handle);
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [guestOnLanding, mounted]);

  const requestLogin = useCallback(() => setLoginRequested(true), []);
  const onLoginHandled = useCallback(() => setLoginRequested(false), []);
  const onSession = useCallback((value: Session, auth: ApiAuth | null) => {
    // Install transport auth before publishing the session. Effect cleanup in a sibling
    // must never clear it while newly mounted pages start their requests.
    setApiAuth(auth);
    startTransition(() => setReported(value));
  }, []);
  const onPathname = useCallback((value: string) => startTransition(() => setPathname(value)), []);
  const pending = useMemo(() => pendingSession(guestOnLanding, requestLogin), [guestOnLanding, requestLogin]);

  return (
    <SessionProvider value={reported ?? pending}>
      <Suspense fallback={null}>
        <PathnameReporter onChange={onPathname} />
      </Suspense>
      <MeProvider>
        <ProfileCompletionBoundary><WalletProvider backend={wallet}>{children}</WalletProvider></ProfileCompletionBoundary>
      </MeProvider>
      {mounted && (
        <PrivyBridge onSession={onSession} onWallet={setWallet} loginRequested={loginRequested} onLoginHandled={onLoginHandled} />
      )}
    </SessionProvider>
  );
}

/**
 * Reports the pathname after hydration and on every navigation. Kept in its own Suspense boundary:
 * on a route with URL params (/verify/[code]) the pathname is request data, and reading it in the
 * provider itself would block prerendering of the whole page.
 */
function PathnameReporter({ onChange }: { onChange: (pathname: string) => void }) {
  const pathname = usePathname();
  useEffect(() => onChange(pathname), [pathname, onChange]);
  return null;
}

/** Session before the SDK reports: `guest` = signed out but usable (login loads the SDK first). */
function pendingSession(guest: boolean, login: () => void): Session {
  return {
    configured: true,
    ready: guest,
    authenticated: false,
    privyDid: null,
    email: null,
    solanaAddress: null,
    login,
    logout: async () => {},
  };
}
