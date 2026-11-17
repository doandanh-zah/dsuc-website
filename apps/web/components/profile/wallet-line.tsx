"use client";

import { useEffect, useState } from "react";
import { CheckIcon, CopyIcon } from "@/components/ui/icons";
import { shortAddress } from "@/lib/auth/wallet";

/**
 * One line for the embedded Solana wallet: "Ví Solana: 7xKX…9fQ2 · copy".
 * The full wallet block (balance, withdraw, external wallets) waits for its new design.
 */
export function WalletLine({ address, className = "" }: { address: string | null; className?: string }) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  if (!address) {
    return <p className={`type-body-s text-dim ${className}`}>Ví Solana: đang tạo ví…</p>;
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <p className={`type-body-s flex flex-wrap items-center gap-x-2 gap-y-1 text-soft ${className}`}>
      <span>Ví Solana:</span>
      <code className="type-code text-fg" title={address}>
        {shortAddress(address)}
      </code>
      <span aria-hidden="true" className="text-dim">
        ·
      </span>
      <button
        type="button"
        onClick={() => void copy()}
        className="type-micro inline-flex items-center gap-1 rounded-sm text-link transition-colors hover:text-accent"
      >
        {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
        {copied ? "Đã chép" : "Copy"}
        <span className="sr-only"> địa chỉ ví</span>
      </button>
      <span role="status" className="sr-only">
        {copied ? "Đã chép địa chỉ ví" : ""}
      </span>
    </p>
  );
}
