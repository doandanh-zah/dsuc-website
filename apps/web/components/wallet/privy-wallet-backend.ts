"use client";

import { usePrivy } from "@privy-io/react-auth";
import { useSignAndSendTransaction, useWallets } from "@privy-io/react-auth/solana";
import { getBase58Decoder } from "@solana/kit";
import { useEffect, useMemo } from "react";
import { rpcBackend, type LinkedWallet, type WalletBackend } from "@/lib/wallet/backend";
import { SOLANA_CHAIN } from "@/lib/wallet/constants";

type LinkedAccount = { type: string; chainType?: string; walletClientType?: string; address?: string };

function walletName(client: string | undefined): string {
  if (!client) return "Ví ngoài";
  return client.charAt(0).toUpperCase() + client.slice(1);
}

type LiveSdk = {
  wallets: ReturnType<typeof useWallets>["wallets"];
  signAndSendTransaction: ReturnType<typeof useSignAndSendTransaction>["signAndSendTransaction"];
  linkWallet: ReturnType<typeof usePrivy>["linkWallet"];
};

// The SDK may hand out new function and array identities on every render. The backend reads
// the latest ones from here (updated after each render) so it, and the data loaded for it,
// stays stable. There is one PrivyProvider per page, so one holder is enough.
const live: { current: LiveSdk | null } = { current: null };

/**
 * Real wallet: balances from RPC, signing by the user's embedded wallet in this browser.
 * Must be called inside <PrivyProvider>; `null` until signed in with an embedded wallet.
 */
export function usePrivyWalletBackend(solanaAddress: string | null): WalletBackend | null {
  const { authenticated, user, linkWallet } = usePrivy();
  const { wallets } = useWallets();
  const { signAndSendTransaction } = useSignAndSendTransaction();

  useEffect(() => {
    live.current = { wallets, signAndSendTransaction, linkWallet };
  });

  const linkedKey = JSON.stringify(
    ((user?.linkedAccounts ?? []) as LinkedAccount[])
      .filter((a) => a.type === "wallet" && a.chainType === "solana" && a.walletClientType && !a.walletClientType.startsWith("privy") && a.address)
      .map((a) => [walletName(a.walletClientType), a.address]),
  );

  return useMemo(() => {
    if (!authenticated || !solanaAddress) return null;
    const linked: LinkedWallet[] = (JSON.parse(linkedKey) as [string, string][]).map(([name, address]) => ({ name, address }));
    return rpcBackend(
      solanaAddress,
      async (transaction) => {
        const wallet = (live.current?.wallets ?? []).find((w) => w.address === solanaAddress);
        if (!wallet) throw new Error("Ví nhúng chưa sẵn sàng trên trình duyệt này. Tải lại trang rồi thử lại.");
        const sdk = live.current;
        if (!sdk) throw new Error("Ví nhúng chưa sẵn sàng. Tải lại trang rồi thử lại.");
        const { signature } = await sdk.signAndSendTransaction({
          transaction,
          wallet,
          chain: SOLANA_CHAIN,
          // Return once broadcast; we poll for confirmation ourselves to show progress.
          options: { optimisticBroadcast: true },
        });
        return getBase58Decoder().decode(signature);
      },
      linked,
      () => live.current?.linkWallet({ walletChainType: "solana-only" }),
    );
  }, [authenticated, solanaAddress, linkedKey]);
}
