"use client";

import { ChevronRightIcon, WalletIcon } from "@/components/ui/icons";
import { useLocale } from "@/lib/i18n";
import { getWalletCopy } from "@/lib/i18n/wallet";
import { formatToken, formatUsd, usdValue } from "@/lib/wallet/format";
import { useWalletSummary } from "./wallet-provider";

/** Figma "Menu người dùng (mở)" (80:2874), row "Ví ≈ $35,12": opens the wallet drawer. */
export function WalletMenuEntry({ onOpen }: { onOpen: () => void }) {
  const { locale } = useLocale();
  const copy = getWalletCopy(locale);
  const wallet = useWalletSummary();
  if (!wallet) return null;
  const { balances, prices } = wallet.data;
  const value = balances
    ? prices
      ? `≈ ${formatUsd(usdValue(balances.sol, "SOL", prices.SOL) + usdValue(balances.usdc, "USDC", prices.USDC))}`
      : `${formatToken(balances.sol, "SOL", 4)} SOL · ${formatToken(balances.usdc, "USDC", 2)} USDC`
    : "…";
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={() => {
        onOpen();
        wallet.open();
      }}
      className="mb-1 flex w-full items-center gap-2.5 rounded-lg border border-line-subtle bg-surface p-3 text-left transition-colors hover:border-line hover:bg-surface-hover"
    >
      <WalletIcon size={18} className="text-accent" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="type-micro text-dim">{copy.menuLabel}</span>
        <span className="truncate text-[15px] leading-[1.3] font-medium text-fg">{value}</span>
      </span>
      <ChevronRightIcon size={16} className="text-dim" />
    </button>
  );
}
