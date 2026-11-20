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
      <DrawerHeader title="Ví của bạn" onClose={close} titleId={titleId} />

      {/* Balance */}
      <section
        aria-label="Tổng số dư"
        className={`flex w-full flex-col gap-1.5 rounded-xl border border-line bg-surface p-5 ${empty ? "" : "shadow-glow-blue-m"}`}
      >
        <p className={sectionLabel}>Tổng số dư</p>
        {data.status === "error" && !balances ? (
          <div className="flex flex-col items-start gap-2 py-2">
            <p role="alert" className="type-body-s text-danger">Không tải được số dư. Dịch vụ dữ liệu Solana có thể chưa sẵn sàng; thử lại sau ít phút.</p>
            <Button variant="secondary" size="s" onClick={() => void refresh()}>
              Thử lại
            </Button>
          </div>
        ) : !balances ? (
          <p aria-busy="true" className="my-1 h-[54px] w-48 animate-pulse rounded-md bg-[var(--skeleton)]">
            <span className="sr-only">Đang tải số dư…</span>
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
            Nạp
          </Button>
          <Button
            variant={empty ? "secondary" : "primary"}
            className="flex-1 justify-start"
            icon={<SendIcon size={18} />}
            disabled={!balances || cannotWithdraw(balances)}
            onClick={onWithdraw}
          >
            Rút
          </Button>
        </div>
      </section>

      {showReceive && <ReceivePanel address={address} empty={empty} />}

      {balances && !empty && (
        <section aria-label="Token" className="flex flex-col gap-2">
          <p className={sectionLabel}>Token</p>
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
        <section aria-label="Địa chỉ ví nhúng" className="flex flex-col gap-2">
          <p className={sectionLabel}>Địa chỉ ví nhúng · Solana</p>
          <AddressBox address={address} />
          <p className="type-body-s text-soft">Chỉ bạn kiểm soát ví này. DSUC không giữ khoá và không giữ tiền.</p>
        </section>
      )}

      {(backend.linkedWallets.length > 0 || backend.linkExternal) && !empty && (
        <section aria-label="Ví ngoài đã liên kết" className="flex flex-col gap-2">
          <p className={sectionLabel}>Ví ngoài đã liên kết</p>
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
              Liên kết ví ngoài
            </button>
          )}
        </section>
      )}

      {!empty && <ActivitySection wallet={wallet} />}
    </div>
  );
}

function ReceivePanel({ address, empty }: { address: string; empty: boolean }) {
  return (
    <>
      <section
        aria-label="Nạp vào ví"
        className="flex w-full flex-col items-center gap-3.5 rounded-xl border border-line-subtle bg-surface p-5"
      >
        <p className="type-body-s text-center text-soft">
          {empty ? "Ví đang trống. " : ""}Gửi SOL hoặc USDC (mạng Solana) tới địa chỉ dưới đây.
        </p>
        <QrCode value={address} label={`Mã QR của địa chỉ ví ${address}`} />
        <AddressBox address={address} display={middleShort(address)} />
        <Notice tone="warning">Chỉ gửi token trên mạng Solana. Gửi từ mạng khác sẽ mất tiền.</Notice>
      </section>
      <p className="type-body-s text-dim">Nhận thưởng bounty ở Superteam Earn bằng địa chỉ này.</p>
    </>
  );
}

function activityTitle(a: Activity): string {
  if (a.failed) return "Giao dịch thất bại";
  if (a.kind === "in" && a.token) return `Nhận ${a.token}`;
  if (a.kind === "out" && a.token) return `Rút ${a.token}`;
  return "Giao dịch khác";
}

function ActivitySection({ wallet }: { wallet: Wallet }) {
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
    <section aria-label="Giao dịch gần đây" className="flex flex-col gap-1">
      <div className="flex items-start justify-between">
        <p className={sectionLabel}>Giao dịch gần đây</p>
        <a href={SOLSCAN_ACCOUNT_URL(address)} {...EXTERNAL_LINK_PROPS} className="type-micro inline-flex items-center gap-1 text-link hover:text-accent">
          Explorer
          <ExternalLinkIcon size={12} />
          <span className="sr-only"> (mở tab mới)</span>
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
          <p role="alert" className="type-body-s text-dim">Không tải được lịch sử giao dịch. {state.error}</p>
          <button type="button" onClick={load} className="type-micro rounded-sm text-link hover:text-accent">
            Thử lại
          </button>
        </div>
      ) : state.items.length === 0 ? (
        <p className="type-body-s py-2 text-dim">Chưa có giao dịch nào.</p>
      ) : (
        <ul className="flex flex-col">
          {state.items.map((a) => {
            const date = a.blockTime ? formatShortDate(new Date(a.blockTime * 1000)) : "";
            const who = a.counterparty
              ? `${a.kind === "in" ? "Từ" : "Đến"} ${shortAddress(a.counterparty)}`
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
                    <span className="type-label-s text-fg">{activityTitle(a)}</span>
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
