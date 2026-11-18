"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { setApiAuth } from "@/lib/api/client";
import { MOCK_WALLET_ADDRESS } from "@/lib/wallet/constants";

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

const DEV_DID = "did:privy:dev";

const devSession: Session = {
  configured: true,
  ready: true,
  authenticated: true,
  privyDid: DEV_DID,
  email: "dev@localhost",
  // Sample embedded wallet, the same one the mock wallet drawer shows.
  solanaAddress: MOCK_WALLET_ADDRESS,
  login: () => {},
  logout: async () => {},
};

/**
 * A fixed signed-in session for local development with the mock API (see DEV_LOGIN in
 * lib/env.ts, the only place that may select it). It never talks to the login service.
 */
const devApiAuth = {
  getAccessToken: async () => null,
  onSessionExpired: () => {},
  identity: () => ({ did: DEV_DID, email: devSession.email, solanaAddress: devSession.solanaAddress }),
};

export function DevSessionProvider({ children }: { children: ReactNode }) {
  // Registered during render and never cleared: children fetch /me in their own effects,
  // which run before (and, in Strict Mode, between) this component's effects. This provider
  // sits at the root for the whole life of the page, so there is nothing to clean up.
  useState(() => setApiAuth(devApiAuth));
  return <SessionContext.Provider value={devSession}>{children}</SessionContext.Provider>;
}

/** Provides a session computed elsewhere (the deferred login service in app/providers.tsx). */
export function SessionProvider({ value, children }: { value: Session; children: ReactNode }) {
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}
