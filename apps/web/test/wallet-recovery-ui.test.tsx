// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WalletOverview } from "@/components/wallet/wallet-overview";
import { WalletProvider, useWalletSummary } from "@/components/wallet/wallet-provider";
import type { WalletBackend } from "@/lib/wallet/backend";
import { MOCK_WALLET_ADDRESS } from "@/lib/wallet/constants";
import { fetchPrices, PRICE_TIMEOUT_MS } from "@/lib/wallet/prices";
import { RpcError } from "@/lib/wallet/rpc";

let host: HTMLDivElement;
let root: Root;
const signed = vi.fn();
function Overview() {
  const wallet = useWalletSummary();
  return wallet ? <WalletOverview wallet={wallet} onWithdraw={signed} titleId="wallet-title" /> : null;
}
function button(text: string) {
  return Array.from(host.querySelectorAll("button")).find((node) => node.textContent === text)!;
}
function backend(overrides: Partial<WalletBackend> = {}): WalletBackend {
  return {
    address: MOCK_WALLET_ADDRESS, linkedWallets: [],
    balances: async () => ({ sol: 52_000_000n, usdc: 25_000_000n }),
    prices: fetchPrices, activity: async () => [],
    recipientInfo: vi.fn(), withdraw: signed,
    ...overrides,
  };
}
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  signed.mockClear();
});
afterEach(async () => {
  await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); vi.unstubAllGlobals();
});

describe("wallet read recovery UI (fixture backend)", () => {
  it("keeps raw token balances usable after an optional price timeout", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
    await act(async () => root.render(<WalletProvider backend={backend()}><Overview /></WalletProvider>));
    expect(button("Rút").disabled).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(PRICE_TIMEOUT_MS); });
    expect(host.textContent).toContain("0,052 SOL · 25,00 USDC");
    expect(host.textContent).not.toContain("≈");
    expect(button("Rút").disabled).toBe(false);
    expect(signed).not.toHaveBeenCalled();
  });

  it("recovers history independently while balance remains unavailable", async () => {
    let historyReady = false;
    const b = backend({
      balances: vi.fn(async () => { throw new RpcError("blocked", "AccessDenied"); }),
      prices: async () => null,
      activity: vi.fn(async () => {
        if (!historyReady) throw new RpcError("busy", "RateLimited");
        return [];
      }),
    });
    await act(async () => root.render(<WalletProvider backend={b}><Overview /></WalletProvider>));
    expect(host.textContent).toContain("giới hạn truy cập");
    historyReady = true;
    await act(async () => host.querySelector('[aria-label="Giao dịch gần đây"]')!.querySelector<HTMLButtonElement>("button")!.click());
    expect(host.textContent).toContain("Chưa có giao dịch nào");
    expect(b.balances).toHaveBeenCalledTimes(1);
    expect(button("Rút").disabled).toBe(true);
    expect(signed).not.toHaveBeenCalled();
  });

  it("keeps withdraw disabled on RPC failure, announces the history cause and recovers each retry independently", async () => {
    let recovered = false;
    const b = backend({
      balances: vi.fn(async () => {
        if (!recovered) throw new RpcError("blocked", "AccessDenied");
        return { sol: 0n, usdc: 0n };
      }),
      prices: async () => null,
      activity: vi.fn(async () => { throw new RpcError("blocked", "AccessDenied"); }),
    });
    await act(async () => root.render(<WalletProvider backend={b}><Overview /></WalletProvider>));
    expect(button("Rút").disabled).toBe(true);
    expect(host.textContent).not.toContain("$0,00");
    expect(host.textContent).not.toContain("Chưa có giao dịch nào");
    expect(Array.from(host.querySelectorAll('[role="alert"]')).some((node) => node.textContent?.includes("từ chối truy cập"))).toBe(true);
    const history = host.querySelector('[aria-label="Giao dịch gần đây"]')!;
    await act(async () => history.querySelector<HTMLButtonElement>("button")!.click());
    expect(b.activity).toHaveBeenCalledTimes(2);
    expect(b.balances).toHaveBeenCalledTimes(1);
    expect(button("Rút").disabled).toBe(true);
    recovered = true;
    await act(async () => button("Thử lại").click());
    expect(b.balances).toHaveBeenCalledTimes(2);
    expect(host.textContent).toContain("0 SOL · 0,00 USDC");
    expect(host.textContent).toContain("Ví đang trống");
    expect(button("Rút").disabled).toBe(true);
    expect(signed).not.toHaveBeenCalled();
  });
});
