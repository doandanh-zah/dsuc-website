"use client";

import dynamic from "next/dynamic";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { WalletBackend } from "@/lib/wallet/backend";
import type { Prices } from "@/lib/wallet/prices";
import type { Balances } from "@/lib/wallet/withdraw";

// The drawer (and @solana/kit with it) loads only when the wallet is first opened.
const WalletDrawer = dynamic(() => import("./wallet-drawer").then((m) => m.WalletDrawer), { ssr: false });

export type WalletData = {
  status: "idle" | "loading" | "ready" | "error";
  balances: Balances | null;
  /** null when the price source failed: the UI hides the ≈ $ lines. */
  prices: Prices | null;
};

type WalletContextValue = {
  backend: WalletBackend;
  data: WalletData;
  /** Loads balances and prices if not loaded yet. */
  ensureLoaded: () => void;
  refresh: () => Promise<void>;
  isOpen: boolean;
  open: () => void;
  close: () => void;
};

const WalletContext = createContext<WalletContextValue | null>(null);

/** Null when the wallet is unavailable (login not configured, or no embedded wallet yet). */
export function useWallet(): WalletContextValue | null {
  return useContext(WalletContext);
}

/** Same as useWallet(), and starts loading balances on mount. */
export function useWalletSummary(): WalletContextValue | null {
  const wallet = useContext(WalletContext);
  const ensure = wallet?.ensureLoaded;
  useEffect(() => ensure?.(), [ensure]);
  return wallet;
}

const EMPTY: WalletData = { status: "idle", balances: null, prices: null };

export function WalletProvider({ backend, children }: { backend: WalletBackend | null; children: ReactNode }) {
  // Data is tagged with the backend it was loaded for, so another user or a new wallet starts empty.
  const [state, setState] = useState<{ for: WalletBackend | null; data: WalletData }>({ for: null, data: EMPTY });
  const [isOpen, setOpen] = useState(false);
  const requestedFor = useRef<WalletBackend | null>(null);
  const data = state.for === backend ? state.data : EMPTY;

  const refresh = useCallback(async () => {
    const b = backend;
    if (!b?.address) return;
    setState((s) => {
      const d = s.for === b ? s.data : EMPTY;
      return { for: b, data: { ...d, status: d.balances ? d.status : "loading" } };
    });
    const [balances, prices] = await Promise.all([b.balances().catch(() => null), b.prices().catch(() => null)]);
    setState((s) => {
      if (s.for !== b) return s;
      const d = s.data;
      return {
        for: b,
        data: balances
          ? { status: "ready", balances, prices }
          : { ...d, status: d.balances ? d.status : "error", prices: prices ?? d.prices },
      };
    });
  }, [backend]);

  const ensureLoaded = useCallback(() => {
    if (!backend?.address || requestedFor.current === backend) return;
    requestedFor.current = backend;
    void refresh();
  }, [backend, refresh]);

  const open = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);

  const value = useMemo<WalletContextValue | null>(
    () => (backend?.address ? { backend, data, ensureLoaded, refresh, isOpen, open, close } : null),
    [backend, data, ensureLoaded, refresh, isOpen, open, close],
  );

  return (
    <WalletContext.Provider value={value}>
      {children}
      {backend?.address && isOpen && <WalletDrawer />}
    </WalletContext.Provider>
  );
}
