"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  ArrowLeftIcon,
  CheckCircleIcon,
  ExternalLinkIcon,
  PlusIcon,
  SendIcon,
  WalletIcon,
} from "@/components/ui/icons";
import { shortAddress } from "@/lib/auth/wallet";
import { useLocale } from "@/lib/i18n";
import { getCommonCopy } from "@/lib/i18n/common";
import { getWalletCopy, type WalletCopy } from "@/lib/i18n/wallet";
import { EXTERNAL_LINK_PROPS } from "@/lib/links";
import { SOLSCAN_ACCOUNT_URL, SOLSCAN_TX_URL, TOKEN_NAMES, type TokenSymbol } from "@/lib/wallet/constants";
import { describeWalletReadError } from "@/lib/wallet/errors";
import { formatShortDate, formatToken, formatUsd, usdValue } from "@/lib/wallet/format";
import type { Activity } from "@/lib/wallet/rpc";
import { cannotWithdraw, isEmptyWallet } from "@/lib/wallet/withdraw";
import { AddressBox, DrawerHeader, Notice, QrCode, SheetHandle, TokenIcon, labelM, middleShort } from "./wallet-parts";
import type { useWallet } from "./wallet-provider";

type Wallet = NonNullable<ReturnType<typeof useWallet>>;

const sectionLabel = "type-micro text-dim";

export function WalletOverview({ wallet, onWithdraw, titleId }: { wallet: Wallet; onWithdraw: () => void; titleId: string }) {
  const { locale } = useLocale();
  const walletCopy = getWalletCopy(locale);
  const copy = walletCopy.overview;
  const { backend, data, close, refresh } = wallet;
  const address = backend.address ?? "";
  const { balances, prices } = data;
  const empty = balances ? isEmptyWallet(balances) : false;
  const [receiveOpen, setReceiveOpen] = useState(false);
  const showReceive = empty || receiveOpen;

  const total =
    balances && prices ? usdValue(balances.sol, "SOL", prices.SOL) + usdValue(balances.usdc, "USDC", prices.USDC) : null;

  return (
    <div className="flex flex-col gap-5 px-4 pt-6 pb-7 md:px-6">
      <SheetHandle />
      <DrawerHeader title={walletCopy.drawerLabel} onClose={close} titleId={titleId} />

      {/* Balance */}
      <section
        aria-label={copy.totalBalance}
        className={`flex w-full flex-col gap-1.5 rounded-xl border border-line bg-surface p-5 ${empty ? "" : "shadow-glow-blue-m"}`}
      >
        <p className={sectionLabel}>{copy.totalBalance}</p>
        {data.status === "error" && !balances ? (
          <div className="flex flex-col items-start gap-2 py-2">
            <p role="alert" className="type-body-s text-danger">{copy.balanceLoadError}</p>
            <Button variant="secondary" size="s" onClick={() => void refresh()}>
              {copy.retry}
            </Button>
          </div>
        ) : !balances ? (
          <p aria-busy="true" className="my-1 h-[54px] w-48 animate-pulse rounded-md bg-[var(--skeleton)]">
            <span className="sr-only">{copy.loadingBalanceSr}</span>
          </p>
        ) : total !== null ? (
          <p className="type-h1 text-[40px] whitespace-nowrap text-fg md:text-[48px]">
            {empty ? "" : "≈ "}
            {formatUsd(total)}
          </p>
        ) : (
          <p className="font-display py-2 text-[24px] leading-[1.2] font-bold text-fg">
            {formatToken(balances.sol, "SOL", 4)} SOL · {formatToken(balances.usdc, "USDC", 2)} USDC
          </p>
        )}
        <div className="mt-1 flex w-full gap-2.5">
          <Button
            variant={empty ? "primary" : "secondary"}
            className="flex-1 justify-start"
            icon={<PlusIcon size={18} />}
            aria-expanded={empty ? undefined : receiveOpen}
            onClick={() => !empty && setReceiveOpen((o) => !o)}
          >
            {copy.deposit}
          </Button>
          <Button
            variant={empty ? "secondary" : "primary"}
            className="flex-1 justify-start"
            icon={<SendIcon size={18} />}
            disabled={!balances || cannotWithdraw(balances)}
            onClick={onWithdraw}
          >
            {copy.withdraw}
          </Button>
        </div>
      </section>

      {showReceive && <ReceivePanel address={address} empty={empty} copy={copy} />}

      {balances && !empty && (
        <section aria-label={copy.tokens} className="flex flex-col gap-2">
          <p className={sectionLabel}>{copy.tokens}</p>
          {(["USDC", "SOL"] as TokenSymbol[]).map((t) => {
            const amount = t === "SOL" ? balances.sol : balances.usdc;
            return (
              <div key={t} className="flex items-center gap-3 rounded-lg border border-line-subtle bg-surface px-3.5 py-3">
                <TokenIcon token={t} />
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className={`${labelM} text-fg`}>{t}</span>
                  <span className="type-micro text-dim">{TOKEN_NAMES[t]}</span>
                </div>
                <div className="flex flex-col items-end gap-0.5">
                  <span className={`${labelM} text-fg`}>{formatToken(amount, t, t === "SOL" ? 4 : 2)}</span>
                  {prices && <span className="type-micro text-dim">≈ {formatUsd(usdValue(amount, t, prices[t]))}</span>}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {!showReceive && (
        <section aria-label={copy.embeddedAddressAria} className="flex flex-col gap-2">
          <p className={sectionLabel}>{copy.embeddedAddressLabel}</p>
          <AddressBox address={address} />
          <p className="type-body-s text-soft">{copy.custodyNote}</p>
        </section>
      )}

      {(backend.linkedWallets.length > 0 || backend.linkExternal) && !empty && (
        <section aria-label={copy.linkedWallets} className="flex flex-col gap-2">
          <p className={sectionLabel}>{copy.linkedWallets}</p>
          {backend.linkedWallets.map((w) => (
            <div key={w.address} className="flex items-center gap-2.5 rounded-md border border-line-subtle px-3 py-2.5">
              <WalletIcon size={16} className="text-soft" />
              <span className="type-label-s text-fg">{w.name}</span>
              <code className="type-code min-w-0 flex-1 truncate text-soft" title={w.address}>
                {shortAddress(w.address)}
              </code>
              <CheckCircleIcon size={16} className="text-success" />
            </div>
          ))}
          {backend.linkExternal && (
            <button
              type="button"
              onClick={backend.linkExternal}
              className="type-body-s inline-flex items-center gap-1.5 self-start rounded-sm text-link hover:text-accent"
            >
              <PlusIcon size={14} />
              {copy.linkExternal}
            </button>
          )}
        </section>
      )}

      {!empty && <ActivitySection wallet={wallet} copy={copy} />}
    </div>
  );
}

function ReceivePanel({ address, empty, copy }: { address: string; empty: boolean; copy: WalletCopy["overview"] }) {
  return (
    <>
      <section
        aria-label={copy.receiveAria}
        className="flex w-full flex-col items-center gap-3.5 rounded-xl border border-line-subtle bg-surface p-5"
      >
        <p className="type-body-s text-center text-soft">
          {empty ? copy.emptyPrefix : ""}{copy.receivePrompt}
        </p>
        <QrCode value={address} label={copy.qrAria(address)} />
        <AddressBox address={address} display={middleShort(address)} />
        <Notice tone="warning">{copy.solanaOnlyWarning}</Notice>
      </section>
      <p className="type-body-s text-dim">{copy.bountyTip}</p>
    </>
  );
}

function activityTitle(a: Activity, copy: WalletCopy["overview"]): string {
  if (a.failed) return copy.txFailed;
  if (a.kind === "in" && a.token) return copy.received(a.token);
  if (a.kind === "out" && a.token) return copy.withdrew(a.token);
  return copy.otherTx;
}

function ActivitySection({ wallet, copy }: { wallet: Wallet; copy: WalletCopy["overview"] }) {
  const { locale } = useLocale();
  const common = getCommonCopy(locale);
  const { backend } = wallet;
  const [state, setState] = useState<{ status: "loading" | "ready" | "error"; items: Activity[]; error?: string }>({
    status: "loading",
    items: [],
  });

  const load = useCallback(() => {
    setState((s) => ({ ...s, status: "loading" }));
    backend.activity().then(
      (items) => setState({ status: "ready", items }),
      (error) => setState({ status: "error", items: [], error: describeWalletReadError(error) }),
    );
  }, [backend]);

  useEffect(() => {
    let cancelled = false;
    backend.activity().then(
      (items) => !cancelled && setState({ status: "ready", items }),
      (error) => !cancelled && setState({ status: "error", items: [], error: describeWalletReadError(error) }),
    );
    return () => {
      cancelled = true;
    };
  }, [backend]);

  const address = backend.address ?? "";

  return (
    <section aria-label={copy.recentActivity} className="flex flex-col gap-1">
      <div className="flex items-start justify-between">
        <p className={sectionLabel}>{copy.recentActivity}</p>
        <a href={SOLSCAN_ACCOUNT_URL(address)} {...EXTERNAL_LINK_PROPS} className="type-micro inline-flex items-center gap-1 text-link hover:text-accent">
          {copy.explorer}
          <ExternalLinkIcon size={12} />
          <span className="sr-only"> {common.newTabSr}</span>
        </a>
      </div>

      {state.status === "loading" ? (
        <ul aria-busy="true" className="flex flex-col">
          {[0, 1, 2].map((i) => (
            <li key={i} className="flex items-center gap-3 px-1 py-2.5">
              <span className="size-[30px] animate-pulse rounded-full bg-[var(--skeleton)]" />
              <span className="h-8 flex-1 animate-pulse rounded-md bg-[var(--skeleton)]" />
            </li>
          ))}
        </ul>
      ) : state.status === "error" ? (
        <div className="flex items-center justify-between gap-3 py-2">
          <p role="alert" className="type-body-s text-dim">{copy.activityLoadError(state.error ?? "")}</p>
          <button type="button" onClick={load} className="type-micro rounded-sm text-link hover:text-accent">
            {copy.retry}
          </button>
        </div>
      ) : state.items.length === 0 ? (
        <p className="type-body-s py-2 text-dim">{copy.noActivity}</p>
      ) : (
        <ul className="flex flex-col">
          {state.items.map((a) => {
            const date = a.blockTime ? formatShortDate(new Date(a.blockTime * 1000)) : "";
            const who = a.counterparty
              ? `${a.kind === "in" ? copy.from : copy.to} ${shortAddress(a.counterparty)}`
              : a.signature.startsWith("mock-")
                ? ""
                : shortAddress(a.signature, 6);
            const sub = [who, date].filter(Boolean).join(" · ");
            return (
              <li key={a.signature}>
                <a
                  href={a.signature.startsWith("mock-") ? SOLSCAN_ACCOUNT_URL(address) : SOLSCAN_TX_URL(a.signature)}
                  {...EXTERNAL_LINK_PROPS}
                  className="flex items-center gap-3 rounded-md px-1 py-2.5 transition-colors hover:bg-surface-hover"
                >
                  <span className="flex shrink-0 items-center justify-center rounded-full bg-surface p-2 text-soft">
                    {a.kind === "out" ? <SendIcon size={14} /> : <ArrowLeftIcon size={14} />}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="type-label-s text-fg">{activityTitle(a, copy)}</span>
                    {sub && <span className="type-micro truncate text-dim">{sub}</span>}
                  </span>
                  {a.token && a.amount > 0n && (
                    <span
                      className={`type-label-s whitespace-nowrap ${a.kind === "in" ? "text-[var(--success-text)]" : "text-fg"} ${a.failed ? "line-through opacity-60" : ""}`}
                    >
                      {a.kind === "in" ? "+" : "−"}
                      {formatToken(a.amount, a.token, a.token === "SOL" ? 4 : 2)} {a.token}
                    </span>
                  )}
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
