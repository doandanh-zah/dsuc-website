"use client";

import { PrivyProvider } from "@privy-io/react-auth";
import { toSolanaWalletConnectors } from "@privy-io/react-auth/solana";
import { createSolanaRpc, createSolanaRpcSubscriptions } from "@solana/kit";
import type { ReactNode } from "react";
import { MockWalletProvider, PrivyWalletProvider } from "@/components/wallet/wallet-backends";
import { MeProvider } from "@/lib/api/use-me";
import { DevSessionProvider, PrivySessionProvider, UnconfiguredSessionProvider } from "@/lib/auth/session";
import { DEV_LOGIN, PRIVY_APP_ID } from "@/lib/env";
import { SOLANA_CHAIN, SOLANA_RPC_URL, rpcSubscriptionsUrl } from "@/lib/wallet/constants";

// Phantom, Solflare, Backpack… are found through the Solana wallet standard.
const solanaConnectors = toSolanaWalletConnectors();

// The user's embedded wallet signs and sends on mainnet through this RPC (NEXT_PUBLIC_SOLANA_RPC_URL).
const solanaRpcs = {
  [SOLANA_CHAIN]: {
    rpc: createSolanaRpc(SOLANA_RPC_URL),
    rpcSubscriptions: createSolanaRpcSubscriptions(rpcSubscriptionsUrl(SOLANA_RPC_URL)),
    blockExplorerUrl: "https://solscan.io",
  },
};

export function Providers({ children }: { children: ReactNode }) {
  if (DEV_LOGIN) {
    return (
      <DevSessionProvider>
        <MeProvider>
          <MockWalletProvider>{children}</MockWalletProvider>
        </MeProvider>
      </DevSessionProvider>
    );
  }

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
        solana: { rpcs: solanaRpcs },
      }}
    >
      <PrivySessionProvider>
        <MeProvider>
          <PrivyWalletProvider>{children}</PrivyWalletProvider>
        </MeProvider>
      </PrivySessionProvider>
    </PrivyProvider>
  );
}
