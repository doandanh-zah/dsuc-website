"use client";

import { PrivyProvider, usePrivy } from "@privy-io/react-auth";
import { toSolanaWalletConnectors } from "@privy-io/react-auth/solana";
import { createSolanaRpc, createSolanaRpcSubscriptions } from "@solana/kit";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { usePrivyWalletBackend } from "@/components/wallet/privy-wallet-backend";
import type { ApiAuth } from "@/lib/api/client";
import type { Session } from "@/lib/auth/session";
import { embeddedSolanaAddress } from "@/lib/auth/wallet";
import { PRIVY_APP_ID } from "@/lib/env";
import type { WalletBackend } from "@/lib/wallet/backend";
import { SOLANA_CHAIN, SOLANA_RPC_URL, rpcSubscriptionsUrl } from "@/lib/wallet/constants";

// Everything that needs the login SDK lives in this module, which app/providers.tsx loads
// with a dynamic import, so the SDK stays out of the first load of the landing page.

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

export type PrivyBridgeProps = {
  /** Called with the session each time it changes, once the SDK is ready. */
  onSession: (session: Session, auth: ApiAuth | null) => void;
  onWallet: (backend: WalletBackend | null) => void;
  /** "Đăng nhập" was pressed before the SDK was ready: open the modal as soon as it is. */
  loginRequested: boolean;
  onLoginHandled: () => void;
};

/** Mounts the login SDK beside the page (not around it) and reports its state upward. */
export default function PrivyBridge(props: PrivyBridgeProps) {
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
      <Bridge {...props} />
    </PrivyProvider>
  );
}

function Bridge({ onSession, onWallet, loginRequested, onLoginHandled }: PrivyBridgeProps) {
  const { ready, authenticated, user, login, logout, getAccessToken } = usePrivy();

  const privyDid = user?.id ?? null;
  const email = user?.email?.address ?? null;
  const solanaAddress = embeddedSolanaAddress(user);
  const backend = usePrivyWalletBackend(solanaAddress);

  // SDK actions can get new identities on every provider render. Publish only
  // session changes, while stable forwarding callbacks use the latest actions.
  const actions = useRef({ login, logout, getAccessToken });
  const identity = useRef({ email, solanaAddress });
  useLayoutEffect(() => {
    actions.current = { login, logout, getAccessToken };
    identity.current = { email, solanaAddress };
  });

  const auth = useMemo<ApiAuth | null>(
    () => authenticated && privyDid ? {
      getAccessToken: () => actions.current.getAccessToken(),
      onSessionExpired: () => actions.current.logout(),
      identity: () => ({ did: privyDid, ...identity.current }),
    } : null,
    // Email / wallet updates belong to the same login. Only a different DID or
    // logout invalidates transport work already in flight.
    [authenticated, privyDid],
  );

  const session = useMemo<Session>(
    () => ({ configured: true, ready, authenticated, privyDid, email, solanaAddress, login: () => actions.current.login(), logout: () => actions.current.logout() }),
    [ready, authenticated, privyDid, email, solanaAddress],
  );

  useEffect(() => {
    if (ready) onSession(session, auth);
  }, [ready, session, auth, onSession]);

  useEffect(() => {
    onWallet(backend);
  }, [backend, onWallet]);

  useEffect(() => {
    if (!ready || !loginRequested) return;
    onLoginHandled();
    if (!authenticated) login();
  }, [ready, authenticated, login, loginRequested, onLoginHandled]);

  return null;
}
