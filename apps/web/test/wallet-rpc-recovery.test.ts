import { afterEach, describe, expect, it, vi } from "vitest";
import { MOCK_WALLET_ADDRESS, USDC_MINT } from "@/lib/wallet/constants";
import { describeWalletReadError } from "@/lib/wallet/errors";
import { fetchPrices, parsePrices, PRICE_TIMEOUT_MS } from "@/lib/wallet/prices";
import { fetchActivity, fetchBalances, rpcCall, RPC_TIMEOUT_MS, RpcError } from "@/lib/wallet/rpc";
import { usdcAccountOf } from "@/lib/wallet/transaction";

vi.mock("@/lib/api/client", () => ({ currentAccessToken: vi.fn(async () => "wallet-test-token") }));

const owner = MOCK_WALLET_ADDRESS;
const result = (value: unknown) => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: value }));
const request = (init: RequestInit) => JSON.parse(String(init.body)) as { method: string; params: unknown[] };

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("wallet RPC recovery", () => {
  it.each([[403, "AccessDenied"], [429, "RateLimited"], [503, "Http503"]])("keeps HTTP %s distinguishable", async (status, code) => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("private provider detail", { status: Number(status) })));
    await expect(rpcCall("getBalance", [])).rejects.toMatchObject({ code });
  });

  it.each([{}, null, "bad", { error: { code: -32005, message: "private provider detail" } }])("rejects invalid and RPC-error envelopes", async (body) => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body))));
    await expect(rpcCall("getBalance", [])).rejects.toBeInstanceOf(RpcError);
  });

  it("rejects non-JSON responses with a safe error", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>provider error</html>")));
    await expect(rpcCall("getBalance", [])).rejects.toMatchObject({ code: "InvalidResponse" });
  });

  it.each(["headers", "body"])("bounds a stalled RPC %s and aborts the request", async (stage) => {
    vi.useFakeTimers();
    let signal: AbortSignal | null | undefined;
    vi.stubGlobal("fetch", vi.fn((_url, init: RequestInit) => {
      signal = init.signal;
      return stage === "headers" ? new Promise(() => {}) : Promise.resolve({ ok: true, status: 200, json: () => new Promise(() => {}) });
    }));
    const assertion = expect(rpcCall("getBalance", [])).rejects.toMatchObject({ code: "Timeout" });
    await vi.advanceTimersByTimeAsync(RPC_TIMEOUT_MS);
    await assertion;
    expect(signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(["headers", "body"])("keeps the timeout code when fetch aborts during %s", async (stage) => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn((_url, init: RequestInit) => {
      const stalled = () => new Promise<never>((_, reject) => {
        init.signal!.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
      });
      return stage === "headers" ? stalled() : Promise.resolve({ ok: true, status: 200, json: stalled });
    }));
    const assertion = expect(rpcCall("getBalance", [])).rejects.toMatchObject({ code: "Timeout" });
    await vi.advanceTimersByTimeAsync(RPC_TIMEOUT_MS);
    await assertion;
  });

  it("retries one transient balance read and keeps exact base units from the ATA", async () => {
    vi.useFakeTimers();
    const ata = await usdcAccountOf(owner);
    let balanceCalls = 0;
    const fetchMock = vi.fn(async (_url, init: RequestInit) => {
      const req = request(init);
      if (req.method === "getBalance") {
        if (++balanceCalls === 1) return new Response("busy", { status: 503 });
        return result({ context: { slot: 1 }, value: 52_000_001 });
      }
      expect(req.params[1]).toEqual({ mint: USDC_MINT });
      const account = (pubkey: string, amount: string) => ({ pubkey, account: { data: { parsed: { info: { tokenAmount: { amount } } } } } });
      return result({ context: { slot: 1 }, value: [account("other-token-account", "999999999"), account(ata, "25000001")] });
    });
    vi.stubGlobal("fetch", fetchMock);
    const pending = fetchBalances(owner);
    await vi.runAllTimersAsync();
    await expect(pending).resolves.toEqual({ sol: 52_000_001n, usdc: 25_000_001n });
    expect(balanceCalls).toBe(2);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("aborts an unfinished HTTP503 body before the balance retry succeeds", async () => {
    vi.useFakeTimers();
    let firstSignal: AbortSignal | null | undefined;
    let abortedBeforeRetry = false;
    let cancelledBeforeRetry = false;
    let balanceCalls = 0;
    const cancel = vi.fn();
    vi.stubGlobal("fetch", vi.fn(async (_url, init: RequestInit) => {
      if (request(init).method !== "getBalance") return result({ value: [] });
      if (++balanceCalls === 1) {
        firstSignal = init.signal;
        const body = new ReadableStream<Uint8Array>({ cancel }); // Headers arrived; the body never ends.
        init.signal!.addEventListener("abort", () => { void body.cancel(); }, { once: true });
        return new Response(body, { status: 503 });
      }
      abortedBeforeRetry = firstSignal?.aborted === true;
      cancelledBeforeRetry = cancel.mock.calls.length === 1;
      return result({ value: 52_000_000 });
    }));
    const pending = fetchBalances(owner);
    await vi.runAllTimersAsync();
    await expect(pending).resolves.toEqual({ sol: 52_000_000n, usdc: 0n });
    expect(balanceCalls).toBe(2);
    expect(abortedBeforeRetry).toBe(true);
    expect(cancelledBeforeRetry).toBe(true);
    expect(cancel).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([403, 429, 500])("aborts the unread body on HTTP%s without losing the error code", async (status) => {
    let signal: AbortSignal | null | undefined;
    const cancel = vi.fn();
    vi.stubGlobal("fetch", vi.fn(async (_url, init: RequestInit) => {
      signal = init.signal;
      const body = new ReadableStream<Uint8Array>({ cancel });
      signal!.addEventListener("abort", () => { void body.cancel(); }, { once: true });
      return new Response(body, { status });
    }));
    await expect(rpcCall("getBalance", [])).rejects.toMatchObject({ code: status === 403 ? "AccessDenied" : status === 429 ? "RateLimited" : "Http500" });
    expect(signal?.aborted).toBe(true);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("aborts the request when reading the response body fails", async () => {
    let signal: AbortSignal | null | undefined;
    vi.stubGlobal("fetch", vi.fn(async (_url, init: RequestInit) => {
      signal = init.signal;
      return { ok: true, status: 200, json: async () => { throw new Error("body read failed"); } };
    }));
    await expect(rpcCall("getBalance", [])).rejects.toMatchObject({ code: "InvalidResponse" });
    expect(signal?.aborted).toBe(true);
  });

  it("reads a successful body without aborting its request", async () => {
    let signal: AbortSignal | null | undefined;
    let abortedWhileReading = true;
    vi.stubGlobal("fetch", vi.fn(async (_url, init: RequestInit) => {
      signal = init.signal;
      return { ok: true, status: 200, json: async () => {
        abortedWhileReading = signal!.aborted;
        return { result: { value: 52_000_000 } };
      } };
    }));
    await expect(rpcCall("getBalance", [])).resolves.toEqual({ value: 52_000_000 });
    expect(abortedWhileReading).toBe(false);
    expect(signal?.aborted).toBe(false);
  });

  it.each(["negative SOL", "unsafe SOL", "missing ATA amount"])("fails closed on malformed %s", async (invalid) => {
    const ata = await usdcAccountOf(owner);
    vi.stubGlobal("fetch", vi.fn(async (_url, init: RequestInit) => {
      const req = request(init);
      return req.method === "getBalance"
        ? result({ value: invalid === "negative SOL" ? -1 : invalid === "unsafe SOL" ? Number.MAX_SAFE_INTEGER + 1 : 10 })
        : result({ value: invalid === "missing ATA amount" ? [{ pubkey: ata }] : [] });
    }));
    await expect(fetchBalances(owner)).rejects.toMatchObject({ code: "InvalidResponse" });
  });

  it.each([403, 429])("does not automatically retry HTTP %s or turn missing balance into zero", async (status) => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => new Response("denied", { status }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchBalances(owner)).rejects.toBeInstanceOf(RpcError);
    await vi.runAllTimersAsync();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("stops after one transient retry", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => { throw new TypeError("fetch failed"); });
    vi.stubGlobal("fetch", fetchMock);
    const assertion = expect(fetchBalances(owner)).rejects.toMatchObject({ code: "NetworkError" });
    await vi.runAllTimersAsync();
    await assertion;
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("does not report an empty history when the USDC history request fails", async () => {
    const fetchMock = vi.fn(async (_url, init: RequestInit) => {
      const req = request(init);
      return req.params[0] === owner ? result([]) : new Response("blocked", { status: 403 });
    });
    vi.stubGlobal("fetch", fetchMock);
    await expect(fetchActivity(owner)).rejects.toMatchObject({ code: "AccessDenied" });
  });

  it("does not turn a failed transaction lookup into a successful unrelated transaction", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_url, init: RequestInit) => {
      const req = request(init);
      return req.method === "getSignaturesForAddress"
        ? result(req.params[0] === owner ? [{ signature: "known-signature", slot: 1, blockTime: 1 }] : [])
        : new Response("blocked", { status: 403 });
    }));
    await expect(fetchActivity(owner)).rejects.toMatchObject({ code: "AccessDenied" });
  });

  it("deduplicates and orders history with at most two transaction reads in flight", async () => {
    let active = 0;
    let peak = 0;
    const requested: string[] = [];
    const sig = (signature: string, slot: number) => ({ signature, slot, blockTime: slot });
    vi.stubGlobal("fetch", vi.fn(async (_url, init: RequestInit) => {
      const req = request(init);
      if (req.method === "getSignaturesForAddress") return result(req.params[0] === owner
        ? [sig("s1", 1), sig("s2", 2), sig("s3", 3)] : [sig("s3", 3), sig("s4", 4)]);
      active++;
      peak = Math.max(peak, active);
      requested.push(String(req.params[0]));
      await new Promise((resolve) => setTimeout(resolve, 5));
      active--;
      return result(null); // valid signature with no retained transaction details
    }));
    const history = await fetchActivity(owner);
    expect(history.map((row) => row.signature)).toEqual(["s4", "s3", "s2", "s1"]);
    expect(new Set(requested).size).toBe(4);
    expect(peak).toBe(2);
  });

  it("bounds total history duration instead of multiplying the timeout by ten rows", async () => {
    vi.useFakeTimers();
    let transactions = 0;
    let firstTransaction!: () => void;
    const startedTransaction = new Promise<void>((resolve) => { firstTransaction = resolve; });
    vi.stubGlobal("fetch", vi.fn(async (_url, init: RequestInit) => {
      const req = request(init);
      if (req.method === "getSignaturesForAddress") return result(Array.from({ length: 10 }, (_, i) => ({ signature: `s${i}`, slot: i, blockTime: i })));
      transactions++;
      firstTransaction();
      await new Promise((resolve) => setTimeout(resolve, 6_000));
      return result(null);
    }));
    const started = Date.now();
    const assertion = expect(fetchActivity(owner)).rejects.toMatchObject({ code: "Timeout" });
    await startedTransaction;
    await vi.advanceTimersByTimeAsync(15_000);
    await assertion;
    expect(Date.now() - started).toBe(15_000);
    expect(transactions).toBe(6);
  });

  it("shows only safe Vietnamese messages for known failures", () => {
    for (const code of ["AccessDenied", "RateLimited", "Timeout", "NetworkError", "Http503"]) {
      const message = describeWalletReadError(new RpcError("https://private-provider.invalid/?secret=redacted", code));
      expect(message).not.toContain("private-provider");
      expect(message).toMatch(/Solana/);
    }
  });
});

describe("optional wallet prices", () => {
  it.each(["headers", "body"])("does not hold up balances when price %s stall", async (stage) => {
    vi.useFakeTimers();
    let signal: AbortSignal | null | undefined;
    vi.stubGlobal("fetch", vi.fn((_url, init: RequestInit) => {
      signal = init.signal;
      return stage === "headers" ? new Promise(() => {}) : Promise.resolve({ ok: true, json: () => new Promise(() => {}) });
    }));
    const pending = fetchPrices();
    await vi.advanceTimersByTimeAsync(PRICE_TIMEOUT_MS);
    await expect(pending).resolves.toBeNull();
    expect(signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("rejects infinite prices instead of hiding exact token amounts behind invalid USD", () => {
    expect(parsePrices({ solana: { usd: Infinity }, "usd-coin": { usd: 1 } })).toBeNull();
  });
});
