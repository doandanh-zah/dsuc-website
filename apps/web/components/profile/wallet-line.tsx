"use client";

import { useEffect, useState } from "react";
import { useWallet, useWalletSummary } from "@/components/wallet/wallet-provider";
import { CheckIcon, ChevronRightIcon, CopyIcon, WalletIcon } from "@/components/ui/icons";
import { shortAddress } from "@/lib/auth/wallet";
import { useLocale } from "@/lib/i18n";
import { getProfileCopy } from "@/lib/i18n/profile";
import { formatToken } from "@/lib/wallet/format";

/**
 * The wallet on a profile. For the signed-in user's own embedded wallet this is Figma
 * "Ví (dòng gọn)" (78:3273): balances and a "Mở ví" button that opens the wallet drawer.
 * Anyone else's address (public profile, `readOnly`) stays a plain line with a copy button.
 */
export function WalletLine({
  address,
  className = "",
  readOnly = false,
}: {
  address: string | null;
  className?: string;
  readOnly?: boolean;
}) {
  const wallet = useWallet();
  const own = !readOnly && wallet && address && wallet.backend.address === address;
  if (own) return <OwnWalletLine className={className} />;
  return <AddressLine address={address} className={className} />;
}

function OwnWalletLine({ className }: { className: string }) {
  const { locale } = useLocale();
  const copy = getProfileCopy(locale).walletLine;
  const wallet = useWalletSummary();
  if (!wallet) return null;
  const { balances, status } = wallet.data;
  const summary = balances
    ? `${formatToken(balances.sol, "SOL", 4)} SOL · ${formatToken(balances.usdc, "USDC", 2)} USDC`
    : status === "error"
      ? copy.balanceError
      : null;
  return (
    <div className={`flex w-full items-center gap-2.5 rounded-lg border border-line bg-surface px-3 py-2.5 ${className}`}>
      <span className="flex shrink-0 rounded-md bg-[var(--blue-muted)] p-1.5 text-link" aria-hidden="true">
        <WalletIcon size={16} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="type-micro text-dim">{copy.label}</p>
        {summary ? (
          <p className="truncate text-[15px] leading-[1.3] font-medium text-fg">{summary}</p>
        ) : (
          <p aria-busy="true" className="h-5 w-40 animate-pulse rounded-sm bg-[var(--skeleton)]">
            <span className="sr-only">{copy.loadingBalanceSr}</span>
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={wallet.open}
        aria-haspopup="dialog"
        className="type-micro inline-flex shrink-0 items-center gap-2 rounded-sm border border-line bg-graphite px-4 py-2 text-fg transition-colors hover:border-accent hover:text-accent"
      >
        {copy.openWallet}
        <ChevronRightIcon size={16} />
      </button>
    </div>
  );
}

/** "Ví Solana: 7xKX…9fQ2 · Copy". */
function AddressLine({ address, className }: { address: string | null; className: string }) {
  const { locale } = useLocale();
  const copy = getProfileCopy(locale).walletLine;
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  if (!address) {
    return <p className={`type-body-s text-dim ${className}`}>{copy.creating}</p>;
  }

  const copyAddr = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <p className={`type-body-s flex flex-wrap items-center gap-x-2 gap-y-1 text-soft ${className}`}>
      <span>{copy.label}:</span>
      <code className="type-code text-fg" title={address}>
        {shortAddress(address)}
      </code>
      <span aria-hidden="true" className="text-dim">
        ·
      </span>
      <button
        type="button"
        onClick={() => void copyAddr()}
        className="type-micro inline-flex items-center gap-1 rounded-sm text-link transition-colors hover:text-accent"
      >
        {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
        {copied ? copy.copied : copy.copy}
        <span className="sr-only">{copy.addressSr}</span>
      </button>
      <span role="status" className="sr-only">
        {copied ? copy.copiedStatus : ""}
      </span>
    </p>
  );
}
