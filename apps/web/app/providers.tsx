"use client";

import { PrivyProvider } from "@privy-io/react-auth";
import { toSolanaWalletConnectors } from "@privy-io/react-auth/solana";
import type { ReactNode } from "react";
import { MeProvider } from "@/lib/api/use-me";
import { PrivySessionProvider, UnconfiguredSessionProvider } from "@/lib/auth/session";
import { PRIVY_APP_ID } from "@/lib/env";

// Phantom, Solflare, Backpack… are found through the Solana wallet standard.
const solanaConnectors = toSolanaWalletConnectors();

export function Providers({ children }: { children: ReactNode }) {
  if (!PRIVY_APP_ID) {
    return (
      <UnconfiguredSessionProvider>
        <MeProvider>{children}</MeProvider>
      </UnconfiguredSessionProvider>
    );
  }

  return (
    <PrivyProvider
      appId={PRIVY_APP_ID}
      config={{
        loginMethods: ["google", "twitter", "github", "wallet"],
        appearance: {
          theme: "dark",
          walletChainType: "solana-only",
          walletList: ["detected_solana_wallets", "phantom", "solflare", "backpack"],
        },
        externalWallets: {
          solana: { connectors: solanaConnectors },
        },
        embeddedWallets: {
          ethereum: { createOnLogin: "off" },
          solana: { createOnLogin: "users-without-wallets" },
        },
      }}
    >
      <PrivySessionProvider>
        <MeProvider>{children}</MeProvider>
      </PrivySessionProvider>
    </PrivyProvider>
  );
}
