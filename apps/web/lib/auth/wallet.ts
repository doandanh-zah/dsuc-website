// Structural subset of Privy's linked account, so this stays testable without the SDK.
type LinkedAccountLike = {
  type: string;
  chainType?: string;
  walletClientType?: string;
  address?: string;
};

/** Address of the user's Privy embedded Solana wallet, if any. */
export function embeddedSolanaAddress(
  user: { linkedAccounts?: readonly LinkedAccountLike[] } | null | undefined,
): string | null {
  const wallet = user?.linkedAccounts?.find(
    (a) =>
      a.type === "wallet" &&
      a.chainType === "solana" &&
      (a.walletClientType === "privy" || a.walletClientType === "privy-v2"),
  );
  return wallet?.address ?? null;
}

export function shortAddress(address: string, chars = 4): string {
  return address.length <= chars * 2 + 1 ? address : `${address.slice(0, chars)}…${address.slice(-chars)}`;
}
