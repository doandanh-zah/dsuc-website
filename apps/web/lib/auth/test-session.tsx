"use client";

import { startTransition, useCallback, useEffect, useState, type ReactNode } from "react";
import { setApiAuth } from "@/lib/api/client";
import { SessionProvider, type Session } from "./session";

const KEY = "dsuc.e2e.token";
const EXPIRED = "dsuc.e2e.expired";

/** Selected only by the development + loopback guard in env.ts. No wallet is attached. */
export function TestSessionProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const logout = useCallback(async () => {
    sessionStorage.removeItem(KEY);
    setApiAuth(null);
    setAuthenticated(false);
  }, []);
  const activate = useCallback((token: string | null) => {
    setApiAuth(token ? {
      getAccessToken: async () => sessionStorage.getItem(KEY),
      onSessionExpired: async () => { sessionStorage.setItem(EXPIRED, "1"); await logout(); },
    } : null);
    setAuthenticated(Boolean(token));
  }, [logout]);
  useEffect(() => {
    startTransition(() => { activate(sessionStorage.getItem(KEY)); setReady(true); });
    return () => setApiAuth(null);
  }, [activate]);
  const login = () => {
    if (sessionStorage.getItem(EXPIRED)) return;
    sessionStorage.setItem(KEY, "dsuc-e2e-token");
    activate("dsuc-e2e-token");
  };
  const value: Session = {
    configured: true, ready, authenticated, privyDid: authenticated ? "did:privy:e2e" : null,
    email: null, solanaAddress: null, login, logout,
  };
  return <SessionProvider value={value}>{children}</SessionProvider>;
}
