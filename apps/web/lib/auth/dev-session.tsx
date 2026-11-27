"use client";

import { useState, type ReactNode } from "react";
import { setApiAuth } from "@/lib/api/client";
import { MOCK_WALLET_ADDRESS } from "@/lib/wallet/constants";
import { MockWalletProvider } from "@/components/wallet/wallet-backends";
import { ProfileCompletionBoundary } from "@/components/profile/profile-completion-boundary";
import { MeProvider } from "@/lib/api/use-me";
import { SessionProvider, type Session } from "./session";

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

function DevSessionProvider({ children }: { children: ReactNode }) {
  // Registered during render and never cleared: children fetch /me in their own effects,
  // which run before (and, in Strict Mode, between) this component's effects. This provider
  // sits at the root for the whole life of the page, so there is nothing to clean up.
  useState(() => setApiAuth(devApiAuth));
  return <SessionProvider value={devSession}>{children}</SessionProvider>;
}

/** Loaded only when development mock login is explicitly enabled. */
export default function DevProviders({ children }: { children: ReactNode }) {
  return <DevSessionProvider><MeProvider><ProfileCompletionBoundary><MockWalletProvider>{children}</MockWalletProvider></ProfileCompletionBoundary></MeProvider></DevSessionProvider>;
}
