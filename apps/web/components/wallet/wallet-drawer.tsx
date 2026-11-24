"use client";

import { useEffect, useId, useState } from "react";
import { Sheet } from "@/components/ui/sheet";
import { useLocale } from "@/lib/i18n";
import { getWalletCopy } from "@/lib/i18n/wallet";
import { WalletOverview } from "./wallet-overview";
import { useWallet } from "./wallet-provider";
import { WithdrawFlow } from "./withdraw-flow";

/**
 * Figma "Ví · Desktop / Mobile" (79:3868, 79:3976) and the withdraw steps (79:4606 → 80:2427):
 * a right-hand drawer from 768px, a bottom sheet below. Mounted by WalletProvider while open.
 */
export function WalletDrawer() {
  const { locale } = useLocale();
  const copy = getWalletCopy(locale);
  const wallet = useWallet();
  const [view, setView] = useState<"overview" | "withdraw">("overview");
  const titleId = useId();
  const ensure = wallet?.ensureLoaded;
  useEffect(() => ensure?.(), [ensure]);

  if (!wallet) return null;
  const balances = wallet.data.balances;

  return (
    <Sheet open={wallet.isOpen} onClose={wallet.close} label={copy.drawerLabel} variant="responsive">
      <div className="wallet-sheet md:min-h-full">
        {view === "withdraw" && balances ? (
          <WithdrawFlow
            // A fresh flow every time the user starts a withdrawal.
            key="withdraw"
            wallet={wallet}
            balances={balances}
            onExit={() => setView("overview")}
            titleId={titleId}
          />
        ) : (
          <WalletOverview wallet={wallet} onWithdraw={() => setView("withdraw")} titleId={titleId} />
        )}
      </div>
    </Sheet>
  );
}
