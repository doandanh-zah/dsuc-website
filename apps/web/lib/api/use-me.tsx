"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useSession } from "@/lib/auth/session";
import { apiFetch } from "./client";
import type { Me } from "./types";

export type MeState = {
  me: Me | null;
  loading: boolean;
  error: Error | null;
  /** Refetch /me (e.g. after a profile change); `loading` turns true until it resolves. */
  refresh: () => void;
};

type FetchState = { key: string | null; me: Me | null; error: Error | null };

const MeContext = createContext<MeState | null>(null);

/** Loads GET /me once per signed-in Privy user and shares it with useMe(). */
export function MeProvider({ children }: { children: ReactNode }) {
  const { ready, authenticated, privyDid } = useSession();
  const key = ready && authenticated && privyDid ? privyDid : null;
  const [state, setState] = useState<FetchState>({ key: null, me: null, error: null });

  // Bumped by refresh() to refetch for the same user.
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    apiFetch<Me>("/me").then(
      (me) => {
        if (!cancelled) setState({ key, me, error: null });
      },
      (e: unknown) => {
        if (!cancelled) setState({ key, me: null, error: e instanceof Error ? e : new Error(String(e)) });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [key, nonce]);

  const refresh = useCallback(() => {
    setState((s) => ({ ...s, key: null }));
    setNonce((n) => n + 1);
  }, []);

  const current = state.key === key;
  const value: MeState = {
    me: key && current ? state.me : null,
    error: key && current ? state.error : null,
    // Loading while Privy initialises, or while /me for the current user has not resolved yet.
    loading: !ready || (key !== null && !current),
    refresh,
  };

  return <MeContext.Provider value={value}>{children}</MeContext.Provider>;
}

export function useMe(): MeState {
  const ctx = useContext(MeContext);
  if (!ctx) throw new Error("useMe() must be used inside <MeProvider>.");
  return ctx;
}
