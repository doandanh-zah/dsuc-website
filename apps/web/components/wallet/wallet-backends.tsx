"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { WalletBackend } from "@/lib/wallet/backend";
import { WalletProvider } from "./wallet-provider";

/**
 * Mock + dev-login: sample wallet, no network calls. The real wallet: privy-wallet-backend.ts.
 * The backend module (and @solana/kit with it) is imported on demand so it stays out of the
 * page bundle of production builds, which never use this provider.
 */
export function MockWalletProvider({ children }: { children: ReactNode }) {
  const [backend, setBackend] = useState<WalletBackend | null>(null);
  useEffect(() => {
    let active = true;
    void import("@/lib/wallet/backend").then((m) => active && setBackend(m.mockBackend()));
    return () => {
      active = false;
    };
  }, []);
  return <WalletProvider backend={backend}>{children}</WalletProvider>;
}
