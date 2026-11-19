"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useSession } from "@/lib/auth/session";
import { apiFetch } from "./client";
import { API_MOCK } from "@/lib/env";
import type { AuthSession, Me } from "./types";

export type MeState = {
  me: Me | null;
  loading: boolean;
  error: Error | null;
  /** Reload the backend profile after a change; `loading` stays true until it resolves. */
  refresh: () => void;
};

type FetchState = { key: string | null; me: Me | null; error: Error | null };

const MeContext = createContext<MeState | null>(null);

/** Bootstraps the signed-in backend user; mock mode reads /me. Shared by useMe(). */
export function MeProvider({ children }: { children: ReactNode }) {
  const { ready, authenticated, privyDid } = useSession();
  const key = ready && authenticated && privyDid ? privyDid : null;
  const [state, setState] = useState<FetchState>({ key: null, me: null, error: null });
  const [observedKey, setObservedKey] = useState(key);

  // Discard the previous login's profile before children render, including a return
  // to the same DID after logout or an unfinished account switch.
  if (observedKey !== key) {
    setObservedKey(key);
    setState({ key: null, me: null, error: null });
  }

  // Bumped by refresh() to refetch for the same user.
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const request = API_MOCK ? apiFetch<Me>("/me")
      : apiFetch<AuthSession>("/auth/session", { method: "POST" }).then((session) => session.user);
    request.then(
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
    loading: !ready || (authenticated && (!key || !current)),
    refresh,
  };

  return <MeContext.Provider value={value}>{children}</MeContext.Provider>;
}

export function useMe(): MeState {
  const ctx = useContext(MeContext);
  if (!ctx) throw new Error("useMe() must be used inside <MeProvider>.");
  return ctx;
}
