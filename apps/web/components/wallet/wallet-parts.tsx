"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AlertCircleIcon, ArrowLeftIcon, CheckIcon, CloseIcon, CopyIcon, InfoIcon } from "@/components/ui/icons";
import { useLocale } from "@/lib/i18n";
import { getWalletCopy } from "@/lib/i18n/wallet";
import type { TokenSymbol } from "@/lib/wallet/constants";
import { encodeQr } from "@/lib/wallet/qr";

/** Grab bar shown on the mobile bottom sheet. */
export function SheetHandle() {
  return <div aria-hidden="true" className="mx-auto -mt-2 mb-1 h-1 w-10 shrink-0 rounded-full bg-line md:hidden" />;
}

const iconButton =
  "inline-flex shrink-0 items-center justify-center rounded-md border border-line-subtle p-2 text-soft transition-colors hover:border-line hover:text-fg";

/** Title row: optional back arrow, title + step line, close button. */
export function DrawerHeader({
  title,
  subtitle,
  onBack,
  onClose,
  titleId,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  onClose: () => void;
  titleId?: string;
}) {
  const { locale } = useLocale();
  const copy = getWalletCopy(locale);
  return (
    <div className="flex w-full items-center gap-2.5">
      {onBack && (
        <button type="button" onClick={onBack} className={iconButton} aria-label={copy.backAria}>
          <ArrowLeftIcon size={16} />
        </button>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <h2 id={titleId} className="type-h3 truncate text-fg">
          {title}
        </h2>
        {subtitle && <p className="type-micro text-dim">{subtitle}</p>}
      </div>
      <button type="button" onClick={onClose} className={iconButton} aria-label={copy.closeWalletAria}>
        <CloseIcon size={16} />
      </button>
    </div>
  );
}

/** Four-segment progress bar for the withdraw steps. */
export function StepBar({ step }: { step: 1 | 2 | 3 | 4 }) {
  return (
    <div className="flex w-full gap-1.5" aria-hidden="true">
      {[1, 2, 3, 4].map((i) => (
        <span key={i} className={`h-[3px] flex-1 rounded-[2px] ${i <= step ? "bg-accent" : "bg-surface-hover"}`} />
      ))}
    </div>
  );
}

export function TokenIcon({ token }: { token: TokenSymbol }) {
  return token === "USDC" ? (
    <span
      aria-hidden="true"
      className="flex size-[36px] shrink-0 items-center justify-center rounded-full bg-[var(--blue-muted)] text-[15px] leading-[1.3] font-medium text-link"
    >
      $
    </span>
  ) : (
    <span
      aria-hidden="true"
      className="flex size-[36px] shrink-0 items-center justify-center rounded-full bg-surface-selected text-[15px] leading-[1.3] font-medium text-fg"
    >
      ◎
    </span>
  );
}

/** Label/M from Figma (Be Vietnam Pro 15 / 500). */
export const labelM = "text-[15px] leading-[1.3] font-medium";

export function Notice({ tone, children }: { tone: "warning" | "info"; children: ReactNode }) {
  const warning = tone === "warning";
  return (
    <div
      className={`flex w-full items-start gap-2 rounded-md p-3 ${warning ? "bg-[var(--warning-bg)] text-[var(--warning)]" : "bg-[var(--blue-muted)] text-fg"}`}
    >
      {warning ? <AlertCircleIcon size={16} className="mt-0.5" /> : <InfoIcon size={16} className="mt-0.5 text-link" />}
      <p className="type-body-s flex-1">{children}</p>
    </div>
  );
}

/** Key/value rows in a bordered box (amount summary, confirmation, result). */
export function InfoRows({ rows, className = "" }: { rows: { label: string; value: ReactNode; mono?: boolean; tone?: "success" | "danger" }[]; className?: string }) {
  return (
    <dl className={`flex w-full flex-col gap-2.5 rounded-lg border border-line-subtle bg-surface p-4 ${className}`}>
      {rows.map((r) => (
        <div key={r.label} className="flex items-start justify-between gap-3">
          <dt className="type-body-s shrink-0 text-dim">{r.label}</dt>
          <dd
            className={`min-w-0 text-right break-words ${r.mono ? "type-code" : "type-label-s pt-0.5"} ${
              r.tone === "success" ? "text-[var(--success-text)]" : r.tone === "danger" ? "font-mono text-danger" : "text-fg"
            }`}
          >
            {r.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Small bordered "Copy" button; says "Đã chép" for two seconds. */
export function CopyButton({ text, label }: { text: string; label: string }) {
  const { locale } = useLocale();
  const copy = getWalletCopy(locale);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          navigator.clipboard.writeText(text).then(
            () => setCopied(true),
            () => setCopied(false),
          );
        }}
        className="type-micro inline-flex shrink-0 items-center gap-1 rounded-sm border border-line px-2 py-1 text-soft transition-colors hover:border-accent hover:text-accent"
      >
        {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
        {copied ? copy.copied : copy.copy}
        <span className="sr-only"> {label}</span>
      </button>
      <span role="status" className="sr-only">
        {copied ? copy.copiedStatus(label) : ""}
      </span>
    </>
  );
}

/** Address in a dark box with a copy button. `display` may shorten what is shown. */
export function AddressBox({ address, display }: { address: string; display?: string }) {
  const { locale } = useLocale();
  const copy = getWalletCopy(locale);
  return (
    <div className="flex w-full items-center gap-2 rounded-md border border-line-subtle bg-bg px-3 py-2.5">
      <code className="type-code min-w-0 flex-1 break-all text-fg" title={address}>
        {display ?? address}
      </code>
      <CopyButton text={address} label={copy.walletAddressLabel} />
    </div>
  );
}

/** QR code drawn as one SVG path (black on white, 176px as in Figma). */
export function QrCode({ value, label }: { value: string; label: string }) {
  const { path, size } = useMemo(() => {
    const m = encodeQr(value);
    let d = "";
    m.forEach((row, y) => row.forEach((dark, x) => dark && (d += `M${x} ${y}h1v1h-1z`)));
    return { path: d, size: m.length };
  }, [value]);
  return (
    <div className="rounded-[12px] bg-white p-[14px]">
      <svg
        role="img"
        aria-label={label}
        viewBox={`0 0 ${size} ${size}`}
        width={148}
        height={148}
        shapeRendering="crispEdges"
        className="block"
      >
        <path d={path} fill="#080a0d" />
      </svg>
    </div>
  );
}

/** "7xKXtg…JosgAsU" (Figma: 6 + 7 characters). */
export function middleShort(address: string, head = 6, tail = 7): string {
  return address.length <= head + tail + 1 ? address : `${address.slice(0, head)}…${address.slice(-tail)}`;
}
