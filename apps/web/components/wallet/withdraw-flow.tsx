"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Field } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import {
  AlertCircleIcon,
  ArrowRightIcon,
  CheckCircleIcon,
  CheckIcon,
  ExternalLinkIcon,
  RefreshIcon,
  WalletIcon,
} from "@/components/ui/icons";
import { shortAddress } from "@/lib/auth/wallet";
import { EXTERNAL_LINK_PROPS } from "@/lib/links";
import { SOLSCAN_TX_URL, TOKEN_NAMES, type TokenSymbol } from "@/lib/wallet/constants";
import { describeWithdrawError, type WithdrawFailure } from "@/lib/wallet/errors";
import { amountInputText, formatDateTime, formatToken, formatUsd, parseAmount, usdValue } from "@/lib/wallet/format";
import {
  amountError,
  feePlan,
  maxWithdrawable,
  recipientProblem,
  validateRecipient,
  type Balances,
  type RecipientInfo,
} from "@/lib/wallet/withdraw";
import { DrawerHeader, InfoRows, Notice, SheetHandle, StepBar, TokenIcon, labelM, middleShort } from "./wallet-parts";
import type { useWallet } from "./wallet-provider";

type Wallet = NonNullable<ReturnType<typeof useWallet>>;

type Step =
  | { kind: "token" }
  | { kind: "address" }
  | { kind: "amount" }
  | { kind: "confirm" }
  | { kind: "sending"; signature: string | null }
  | { kind: "done"; signature: string; at: Date }
  | { kind: "failed"; failure: WithdrawFailure };

const footer = "mt-auto flex w-full gap-3 pt-2";

function Frame({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-5 px-4 pt-6 pb-7 md:min-h-full md:px-6">{children}</div>;
}

export function WithdrawFlow({ wallet, balances, onExit, titleId }: { wallet: Wallet; balances: Balances; onExit: () => void; titleId: string }) {
  const { backend, close, data, refresh } = wallet;
  const prices = data.prices;
  const own = backend.address;

  const [step, setStep] = useState<Step>({ kind: "token" });
  const [token, setToken] = useState<TokenSymbol>(balances.usdc > 0n ? "USDC" : "SOL");
  const [to, setTo] = useState("");
  const [toTouched, setToTouched] = useState(false);
  const [recipient, setRecipient] = useState<RecipientInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  // Off-curve recipient for USDC: shown once, and the user must tick to go on.
  const [warning, setWarning] = useState<string | null>(null);
  const [warningAck, setWarningAck] = useState(false);
  const [amountText, setAmountText] = useState("");
  // Balances at the moment the user started, used for "Số dư mới" and "(không đổi)".
  const [startBalances] = useState(balances);

  const addressCheck = validateRecipient(to, own);
  const linked = backend.linkedWallets.find((w) => w.address === to.trim());
  const recipientLabel = () => {
    const addr = to.trim();
    const shown = shortAddress(addr);
    return linked ? `${shown} (${linked.name})` : shown;
  };

  const parsed = parseAmount(amountText, token);
  const fees = feePlan(token, recipient ?? { exists: true, hasUsdcAccount: true });
  const amountProblem = !parsed.ok
    ? amountText.trim()
      ? parsed.error
      : null
    : recipient
      ? amountError(token, parsed.value, balances, recipient)
      : null;
  const amount = parsed.ok ? parsed.value : 0n;
  const max = recipient ? maxWithdrawable(token, balances, recipient) : 0n;
  const title = step.kind === "token" ? "Rút" : `Rút ${token}`;

  const goAmount = async () => {
    setToTouched(true);
    if (!addressCheck.ok) return;
    setChecking(true);
    setCheckError(null);
    try {
      const info = await backend.recipientInfo(addressCheck.address);
      const problem = recipientProblem(token, info);
      if (problem && "error" in problem) {
        setCheckError(problem.error);
        return;
      }
      setRecipient(info);
      if (problem && "warning" in problem && !warningAck) {
        setWarning(problem.warning);
        return;
      }
      setStep({ kind: "amount" });
    } catch {
      setCheckError("Không kiểm tra được ví nhận. Kiểm tra kết nối rồi thử lại.");
    } finally {
      setChecking(false);
    }
  };

  const send = async () => {
    if (!addressCheck.ok || !parsed.ok || !recipient) return;
    const problem = recipientProblem(token, recipient);
    if (problem && "error" in problem) return;
    setStep({ kind: "sending", signature: null });
    let signature: string | undefined;
    try {
      const sig = await backend.withdraw(
        {
          token,
          to: addressCheck.address,
          amount: parsed.value,
          createRecipientAccount: token === "USDC" && !recipient.hasUsdcAccount,
        },
        (s) => {
          signature = s;
          setStep({ kind: "sending", signature: s });
        },
      );
      setStep({ kind: "done", signature: sig, at: new Date() });
    } catch (e) {
      setStep({ kind: "failed", failure: describeWithdrawError(e, signature) });
    } finally {
      void refresh();
    }
  };

  // ---------- Step 1: token ----------
  if (step.kind === "token") {
    return (
      <Frame>
        <SheetHandle />
        <DrawerHeader title={title} subtitle="Bước 1/4 · Chọn token" onBack={onExit} onClose={close} titleId={titleId} />
        <StepBar step={1} />
        <fieldset className="flex flex-col gap-2">
          <legend className="type-body-m mb-5 text-soft">Chọn token muốn rút</legend>
          {(["USDC", "SOL"] as TokenSymbol[]).map((t) => {
            const bal = t === "SOL" ? balances.sol : balances.usdc;
            const selected = token === t;
            const disabled = bal === 0n;
            return (
              <label
                key={t}
                className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3.5 py-3 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent ${
                  selected ? "border-blue-hover bg-[var(--blue-muted)]" : "border-line-subtle bg-surface hover:bg-surface-hover"
                } ${disabled ? "cursor-not-allowed opacity-50" : ""}`}
              >
                <input
                  type="radio"
                  name="withdraw-token"
                  value={t}
                  checked={selected}
                  disabled={disabled}
                  onChange={() => setToken(t)}
                  className="sr-only"
                />
                <TokenIcon token={t} />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className={`${labelM} text-fg`}>{t}</span>
                  <span className="type-micro text-dim">{TOKEN_NAMES[t]}</span>
                </span>
                <span className="flex flex-col items-end gap-0.5">
                  <span className={`${labelM} text-fg`}>{formatToken(bal, t, t === "SOL" ? 4 : 2)}</span>
                  {prices && <span className="type-micro text-dim">≈ {formatUsd(usdValue(bal, t, prices[t]))}</span>}
                </span>
                <span
                  aria-hidden="true"
                  className={`flex size-[18px] shrink-0 items-center justify-center rounded-full border ${selected ? "border-accent" : "border-dim"}`}
                >
                  {selected && <span className="size-[10px] rounded-full bg-accent" />}
                </span>
              </label>
            );
          })}
        </fieldset>
        <div className={footer}>
          <Button className="flex-1 justify-start" icon={<ArrowRightIcon size={18} />} onClick={() => setStep({ kind: "address" })}>
            Tiếp tục
          </Button>
        </div>
      </Frame>
    );
  }

  // ---------- Step 2: recipient address ----------
  if (step.kind === "address") {
    const error = (toTouched && !addressCheck.ok ? addressCheck.error : null) ?? checkError ?? undefined;
    return (
      <Frame>
        <SheetHandle />
        <DrawerHeader
          title={title}
          subtitle="Bước 2/4 · Địa chỉ nhận"
          onBack={() => setStep({ kind: "token" })}
          onClose={close}
          titleId={titleId}
        />
        <StepBar step={2} />
        <form
          className="flex flex-1 flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            void goAmount();
          }}
        >
          <Field
            label="Địa chỉ ví nhận (Solana)"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
              setCheckError(null);
              setWarning(null);
              setWarningAck(false);
              if (e.target.value.trim().length >= 32) setToTouched(true);
            }}
            onBlur={() => to.trim() && setToTouched(true)}
            error={error}
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            className="[&_input]:font-mono [&_input]:text-[14px]"
            data-autofocus
          />
          {backend.linkedWallets.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="type-micro text-dim">Chọn nhanh</p>
              {backend.linkedWallets.map((w) => (
                <button
                  key={w.address}
                  type="button"
                  onClick={() => {
                    setTo(w.address);
                    setToTouched(true);
                    setCheckError(null);
                    setWarning(null);
                    setWarningAck(false);
                  }}
                  className="flex items-center gap-2.5 rounded-md border border-line bg-surface px-3 py-2.5 text-left transition-colors hover:border-accent"
                >
                  <WalletIcon size={16} className="text-soft" />
                  <span className="type-label-s min-w-0 flex-1 text-fg">{w.name} · ví ngoài đã liên kết</span>
                  <code className="type-code text-soft">{shortAddress(w.address)}</code>
                </button>
              ))}
            </div>
          )}
          {warning && (
            <div className="flex flex-col gap-3">
              <Notice tone="warning">{warning}</Notice>
              <label className="type-body-s flex cursor-pointer items-start gap-2.5 text-soft">
                <input
                  type="checkbox"
                  checked={warningAck}
                  onChange={(e) => setWarningAck(e.target.checked)}
                  className="mt-0.5 size-4 shrink-0 accent-[var(--yellow)]"
                />
                Tôi đã kiểm tra, người nhận dùng được địa chỉ này.
              </label>
            </div>
          )}
          <Notice tone="info">Kiểm tra kỹ địa chỉ. Giao dịch trên blockchain không hoàn tác được.</Notice>
          <div className={footer}>
            <Button variant="ghost" onClick={() => setStep({ kind: "token" })}>
              Quay lại
            </Button>
            <Button
              type="submit"
              className="flex-1 justify-start"
              icon={<ArrowRightIcon size={18} />}
              disabled={!addressCheck.ok || checking || (warning !== null && !warningAck)}
            >
              {checking ? "Đang kiểm tra…" : "Tiếp tục"}
            </Button>
          </div>
        </form>
      </Frame>
    );
  }

  // ---------- Step 3: amount ----------
  if (step.kind === "amount" && recipient) {
    const ok = parsed.ok && !amountProblem;
    return (
      <Frame>
        <SheetHandle />
        <DrawerHeader
          title={title}
          subtitle="Bước 3/4 · Số lượng"
          onBack={() => setStep({ kind: "address" })}
          onClose={close}
          titleId={titleId}
        />
        <StepBar step={3} />
        <form
          className="flex flex-1 flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            if (ok) setStep({ kind: "confirm" });
          }}
        >
          <AmountInput
            token={token}
            value={amountText}
            onChange={setAmountText}
            onMax={() => setAmountText(amountInputText(max, token))}
            error={amountProblem}
            note={`${prices && parsed.ok ? `≈ ${formatUsd(usdValue(amount, token, prices[token]))} · ` : ""}Có thể rút ${formatToken(max, token)} ${token}`}
          />
          <InfoRows
            className="gap-2"
            rows={[
              { label: "Đến", value: recipientLabel(), mono: true },
              { label: "Phí mạng ước tính", value: `~${formatToken(fees.networkFee, "SOL")} SOL`, mono: true },
              ...(fees.accountRent > 0n
                ? [{ label: "Tạo tài khoản USDC cho ví nhận", value: `${formatToken(fees.accountRent, "SOL")} SOL`, mono: true }]
                : []),
              { label: "Bạn đang có", value: `${formatToken(balances.sol, "SOL")} SOL để trả phí`, mono: true },
            ]}
          />
          {fees.accountRent > 0n && (
            <Notice tone="info">
              Ví nhận chưa có tài khoản USDC. Bạn trả thêm {formatToken(fees.accountRent, "SOL")} SOL tiền thuê để tạo tài
              khoản này cho họ.
            </Notice>
          )}
          <div className={footer}>
            <Button variant="ghost" onClick={() => setStep({ kind: "address" })}>
              Quay lại
            </Button>
            <Button type="submit" className="flex-1 justify-start" disabled={!ok}>
              Xem lại
            </Button>
          </div>
        </form>
      </Frame>
    );
  }

  // ---------- Step 4: confirm ----------
  if (step.kind === "confirm" && recipient && parsed.ok) {
    const amountLabel = `${formatToken(amount, token)} ${token}`;
    return (
      <Frame>
        <SheetHandle />
        <DrawerHeader
          title="Xác nhận rút"
          subtitle="Bước 4/4 · Kiểm tra lại"
          onBack={() => setStep({ kind: "amount" })}
          onClose={close}
          titleId={titleId}
        />
        <StepBar step={4} />
        <p className="type-h1 text-[36px] break-words text-fg md:text-[48px]">{amountLabel}</p>
        <InfoRows
          rows={[
            { label: "Token", value: token },
            { label: "Số lượng", value: amountLabel },
            {
              label: "Đến",
              value: (
                <>
                  <span className="break-all">{to.trim()}</span>
                  {linked && <span className="block text-dim">({linked.name})</span>}
                </>
              ),
              mono: true,
            },
            { label: "Mạng", value: "Solana · mainnet" },
            { label: "Phí mạng", value: `~${formatToken(fees.networkFee, "SOL")} SOL`, mono: true },
            ...(fees.accountRent > 0n
              ? [{ label: "Tạo tài khoản USDC cho ví nhận", value: `${formatToken(fees.accountRent, "SOL")} SOL`, mono: true }]
              : []),
            { label: "Người nhận được", value: amountLabel, tone: "success" as const },
          ]}
        />
        <Notice tone="warning">
          Giao dịch trên blockchain không hoàn tác được. Bạn sẽ ký bằng ví nhúng (không cần mật khẩu riêng).
        </Notice>
        <div className={footer}>
          <Button variant="ghost" onClick={() => setStep({ kind: "amount" })}>
            Quay lại
          </Button>
          <Button className="flex-1 justify-start" icon={<CheckIcon size={18} />} onClick={() => void send()} data-autofocus>
            Xác nhận rút
          </Button>
        </div>
      </Frame>
    );
  }

  // ---------- Step 5: sending ----------
  if (step.kind === "sending") {
    return (
      <Frame>
        <SheetHandle />
        <DrawerHeader title="Đang gửi" onClose={close} titleId={titleId} />
        <ResultHero
          tone="progress"
          title={`Đang gửi ${formatToken(amount, token, 2).replace(/,00$/, "")} ${token}…`}
          text="Thường mất vài giây. Đừng đóng cửa sổ này."
        />
        <div className="h-1 w-full overflow-hidden rounded-full bg-surface-hover" role="progressbar" aria-label="Tiến trình gửi" aria-valuemin={0} aria-valuemax={100} aria-valuenow={step.signature ? 75 : 40}>
          <div className={`h-full rounded-full bg-accent transition-[width] duration-500 ${step.signature ? "w-3/4" : "w-2/5"}`} />
        </div>
        <InfoRows
          rows={[
            { label: "Trạng thái", value: step.signature ? "Đã ký · chờ xác nhận" : "Chờ ký trong ví…" },
            ...(step.signature ? [{ label: "Chữ ký", value: shortAddress(step.signature), mono: true }] : []),
          ]}
        />
        <p role="status" className="sr-only">
          {step.signature ? "Đã ký, đang chờ mạng Solana xác nhận." : "Đang chờ ký giao dịch."}
        </p>
      </Frame>
    );
  }

  // ---------- Step 6: success ----------
  if (step.kind === "done") {
    const before = token === "SOL" ? startBalances.sol : startBalances.usdc;
    const after = before - amount - (token === "SOL" ? fees.totalSolCost : 0n);
    return (
      <Frame>
        <SheetHandle />
        <DrawerHeader title="Đã gửi" onClose={close} titleId={titleId} />
        <ResultHero
          tone="success"
          title={`Đã gửi ${formatToken(amount, token, 2).replace(/,00$/, "")} ${token}`}
          text={`Tới ${linked ? `${linked.name} ` : ""}${shortAddress(to.trim())}. Số dư mới: ${formatToken(after > 0n ? after : 0n, token)} ${token}.`}
        />
        <InfoRows
          rows={[
            { label: "Chữ ký giao dịch", value: middleShort(step.signature, 6, 6), mono: true },
            { label: "Thời gian", value: formatDateTime(step.at) },
            { label: "Phí", value: `${formatToken(fees.totalSolCost, "SOL")} SOL`, mono: true },
          ]}
        />
        <a
          href={SOLSCAN_TX_URL(step.signature)}
          {...EXTERNAL_LINK_PROPS}
          className="type-body-s inline-flex items-center gap-1.5 self-start text-link hover:text-accent"
        >
          Xem giao dịch trên Solscan
          <ExternalLinkIcon size={14} />
          <span className="sr-only"> (mở tab mới)</span>
        </a>
        <p role="status" className="sr-only">
          Đã gửi thành công.
        </p>
        <Button variant="secondary" className="w-full justify-start" onClick={onExit} data-autofocus>
          Xong
        </Button>
      </Frame>
    );
  }

  // ---------- Step 6b: failure ----------
  if (step.kind === "failed") {
    const { failure } = step;
    const before = token === "SOL" ? startBalances.sol : startBalances.usdc;
    return (
      <Frame>
        <SheetHandle />
        <DrawerHeader title="Không gửi được" onClose={close} titleId={titleId} />
        <ResultHero tone="danger" title={failure.uncertain ? "Chưa rõ kết quả" : "Giao dịch thất bại"} text={failure.message} />
        <InfoRows
          rows={[
            { label: "Mã lỗi", value: failure.code, tone: "danger" },
            ...(failure.fundsUnchanged ? [{ label: "Số dư", value: `${formatToken(before, token)} ${token} (không đổi)` }] : []),
            ...(failure.signature ? [{ label: "Chữ ký", value: shortAddress(failure.signature), mono: true }] : []),
          ]}
        />
        {failure.signature && (
          <a
            href={SOLSCAN_TX_URL(failure.signature)}
            {...EXTERNAL_LINK_PROPS}
            className="type-body-s inline-flex items-center gap-1.5 self-start text-link hover:text-accent"
          >
            Xem giao dịch trên Solscan
            <ExternalLinkIcon size={14} />
            <span className="sr-only"> (mở tab mới)</span>
          </a>
        )}
        <p role="alert" className="sr-only">
          {failure.message}
        </p>
        <div className="flex w-full gap-3">
          <Button variant="ghost" onClick={onExit}>
            Đóng
          </Button>
          {!failure.uncertain && (
            <Button className="flex-1 justify-start" icon={<RefreshIcon size={18} />} onClick={() => setStep({ kind: "confirm" })}>
              Thử lại
            </Button>
          )}
        </div>
      </Frame>
    );
  }

  return null;
}

function ResultHero({ tone, title, text }: { tone: "progress" | "success" | "danger"; title: string; text: string }) {
  const ring =
    tone === "success"
      ? "border-success/60 text-success shadow-[0_0_24px_rgba(62,224,143,0.35)]"
      : tone === "danger"
        ? "border-danger/60 bg-danger/10 text-danger shadow-[0_0_24px_rgba(255,155,155,0.3)]"
        : "border-blue-hover bg-[var(--blue-muted)] text-link shadow-glow-blue-s";
  return (
    <div className="flex flex-col items-center gap-2 py-3 text-center">
      <span className={`mb-3 flex size-[60px] items-center justify-center rounded-full border ${ring}`} aria-hidden="true">
        {tone === "success" ? (
          <CheckCircleIcon size={24} />
        ) : tone === "danger" ? (
          <AlertCircleIcon size={24} />
        ) : (
          <RefreshIcon size={24} className="motion-safe:animate-spin" />
        )}
      </span>
      <p className="type-h2 text-[26px] text-fg md:text-[32px]">{title}</p>
      <p className="type-body-m text-soft">{text}</p>
    </div>
  );
}

function AmountInput({
  token,
  value,
  onChange,
  onMax,
  error,
  note,
}: {
  token: TokenSymbol;
  value: string;
  onChange: (v: string) => void;
  onMax: () => void;
  error: string | null;
  note: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div
      className={`flex w-full flex-col gap-2 rounded-xl border bg-bg p-5 transition-shadow focus-within:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)] ${
        error ? "border-danger focus-within:shadow-none" : "border-line focus-within:border-accent"
      }`}
    >
      <div className="flex items-center gap-2.5">
        <input
          ref={ref}
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          aria-label={`Số lượng ${token} muốn rút`}
          aria-invalid={error ? true : undefined}
          aria-describedby="withdraw-amount-note"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          // The card around the input draws the focus ring (Figma Focus/Ring).
          style={{ outline: "none" }}
          className="type-h1 min-w-0 flex-1 bg-transparent text-[40px] text-fg outline-none placeholder:text-disabled focus-visible:outline-none md:text-[48px]"
        />
        <span className="type-label text-soft">{token}</span>
        <button
          type="button"
          onClick={onMax}
          className="type-micro rounded-sm border border-accent px-2.5 py-1 text-accent transition-colors hover:bg-accent hover:text-on-accent"
        >
          Max
        </button>
      </div>
      <p id="withdraw-amount-note" className={`type-body-s ${error ? "text-danger" : "text-dim"}`}>
        {error ?? note}
      </p>
    </div>
  );
}
