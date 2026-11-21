"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useSession } from "@/lib/auth/session";
import { ApiError, apiFetch } from "./client";
import { API_MOCK } from "@/lib/env";
import type { Me } from "./types";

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
  const bootstrapped = useRef<string | null>(null);

  useEffect(() => {
    if (!key) {
      bootstrapped.current = null;
      return;
    }
    if (bootstrapped.current !== key) bootstrapped.current = null;
    let cancelled = false;
    const controller = new AbortController();
    async function load() {
      if (!API_MOCK && bootstrapped.current !== key) {
        await apiFetch("/auth/session", { method: "POST", signal: controller.signal });
        if (cancelled) return;
        bootstrapped.current = key;
      }
      // Re-read persisted state after bootstrap and after saves. A refresh must not
      // create another session or substitute the login service's profile for /me.
      const me = await apiFetch<Me>("/me", { signal: controller.signal });
      if (me.privy_did !== key) throw new ApiError(200, "invalid_response", "Dữ liệu tài khoản từ máy chủ không hợp lệ.");
      return me;
    }
    load().then(
      (me) => {
        if (!cancelled && me) setState({ key, me, error: null });
      },
      (e: unknown) => {
        if (!cancelled) setState({ key, me: null, error: e instanceof Error ? e : new Error(String(e)) });
      },
    );
    return () => {
      cancelled = true;
      controller.abort();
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
