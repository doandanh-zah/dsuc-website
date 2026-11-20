"use client";

import { createContext, useContext, type ReactNode } from "react";

/**
 * App-facing auth state. Components use this instead of Privy directly so the
 * app still renders (logged out, login disabled) when no Privy App ID is configured.
 */
export type Session = {
  /** False when NEXT_PUBLIC_PRIVY_APP_ID is missing: login is unavailable. */
  configured: boolean;
  ready: boolean;
  authenticated: boolean;
  privyDid: string | null;
  email: string | null;
  solanaAddress: string | null;
  login: () => void;
  logout: () => Promise<void>;
};

const unconfigured: Session = {
  configured: false,
  ready: true,
  authenticated: false,
  privyDid: null,
  email: null,
  solanaAddress: null,
  login: () => {},
  logout: async () => {},
};

const SessionContext = createContext<Session>(unconfigured);

export function useSession(): Session {
  return useContext(SessionContext);
}

export function UnconfiguredSessionProvider({ children }: { children: ReactNode }) {
  return <SessionContext.Provider value={unconfigured}>{children}</SessionContext.Provider>;
}

/** Provides a session computed elsewhere (the deferred login service in app/providers.tsx). */
export function SessionProvider({ value, children }: { value: Session; children: ReactNode }) {
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
