import { getCompiledTransactionMessageDecoder, getTransactionDecoder } from "@solana/kit";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MOCK_PHANTOM_ADDRESS, MOCK_WALLET_STORAGE_KEY, mockBackend } from "@/lib/wallet/backend";
import { MOCK_WALLET_ADDRESS, USDC_MINT, rpcSubscriptionsUrl } from "@/lib/wallet/constants";
import { describeWithdrawError } from "@/lib/wallet/errors";
import { amountInputText, formatToken, formatUnits, formatUsd, parseAmount } from "@/lib/wallet/format";
import { parsePrices } from "@/lib/wallet/prices";
import { encodeQr } from "@/lib/wallet/qr";
import { TxError, parseActivity, txErrorCode, type ParsedTx } from "@/lib/wallet/rpc";
import { buildWithdrawTransaction, usdcAccountOf } from "@/lib/wallet/transaction";
import {
  amountError,
  cannotWithdraw,
  feePlan,
  isEmptyWallet,
  maxWithdrawable,
  recipientProblem,
  validateRecipient,
} from "@/lib/wallet/withdraw";

vi.mock("@/lib/api/client", () => ({ currentAccessToken: vi.fn(async () => "wallet-test-token") }));

afterEach(() => vi.unstubAllGlobals());

const OWN = MOCK_WALLET_ADDRESS;
const OTHER = MOCK_PHANTOM_ADDRESS;
const known = { exists: true, hasUsdcAccount: true };

it("uses Circle's published native USDC mainnet mint", () => {
  expect(USDC_MINT).toBe("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
});

describe("format (vi-VN)", () => {
  it("formats token amounts like the Figma samples", () => {
    expect(formatToken(52_000_000n, "SOL")).toBe("0,052");
    expect(formatToken(100_000_000n, "SOL")).toBe("0,10");
    expect(formatToken(5_000n, "SOL")).toBe("0,000005");
    expect(formatToken(25_000_000n, "USDC")).toBe("25,00");
    expect(formatToken(1_234_500_000n, "USDC")).toBe("1.234,50");
    // Cut, never rounded up.
    expect(formatToken(52_999_999n, "SOL", 4)).toBe("0,0529");
    expect(formatUnits(-1_500n, 3)).toBe("-1,5");
  });

  it("formats USD", () => {
    expect(formatUsd(35.124)).toBe("$35,12");
    expect(formatUsd(0)).toBe("$0,00");
    expect(formatUsd(1234.5)).toBe("$1.234,50");
  });

  it("parses typed amounts with , or . as decimal mark", () => {
    expect(parseAmount("12", "USDC")).toEqual({ ok: true, value: 12_000_000n });
    expect(parseAmount("12,5", "USDC")).toEqual({ ok: true, value: 12_500_000n });
    expect(parseAmount(" 0.052 ", "SOL")).toEqual({ ok: true, value: 52_000_000n });
    expect(parseAmount(",5", "USDC")).toEqual({ ok: true, value: 500_000n });
    expect(parseAmount("", "USDC").ok).toBe(false);
    expect(parseAmount("0", "USDC").ok).toBe(false);
    expect(parseAmount("1.000,5", "USDC").ok).toBe(false);
    expect(parseAmount("abc", "SOL").ok).toBe(false);
    expect(parseAmount("0,1234567", "USDC")).toEqual({ ok: false, error: "USDC chỉ có tối đa 6 chữ số sau dấu phẩy." });
  });

  it("round-trips the Max amount into the input", () => {
    expect(amountInputText(25_000_000n, "USDC")).toBe("25");
    expect(amountInputText(1_234_560_000n, "USDC")).toBe("1234,56");
    expect(parseAmount(amountInputText(51_104_120n, "SOL"), "SOL")).toEqual({ ok: true, value: 51_104_120n });
  });
});

describe("validateRecipient", () => {
  it("accepts a Solana address", () => {
    expect(validateRecipient(` ${OTHER} `, OWN)).toEqual({ ok: true, address: OTHER });
  });
  it("explains Ethereum addresses, bad input and the user's own wallet", () => {
    expect(validateRecipient("0x71C7656EC7ab88b098defB751B7401B5f6d8976F", OWN)).toEqual({
      ok: false,
      error: "Không phải địa chỉ Solana hợp lệ (có vẻ là địa chỉ Ethereum).",
    });
    expect(validateRecipient("", OWN).ok).toBe(false);
    expect(validateRecipient("not-an-address", OWN)).toEqual({ ok: false, error: "Không phải địa chỉ Solana hợp lệ." });
    expect(validateRecipient("0OIl" + OTHER.slice(4), OWN).ok).toBe(false);
    expect(validateRecipient(OWN, OWN)).toEqual({
      ok: false,
      error: "Đây là địa chỉ ví nhúng của chính bạn. Hãy nhập một ví khác.",
    });
  });
});

describe("recipientProblem", () => {
  const SYSTEM = "11111111111111111111111111111111";
  const wallet = { exists: true, hasUsdcAccount: true, owner: SYSTEM, executable: false, offCurve: false };

  it("accepts a normal wallet, existing or new", () => {
    expect(recipientProblem("USDC", wallet)).toBeNull();
    expect(recipientProblem("SOL", { ...wallet, exists: false, owner: null })).toBeNull();
  });

  it("blocks token accounts and mints (classic and Token-2022) for SOL and USDC", () => {
    for (const owner of ["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb"]) {
      for (const token of ["SOL", "USDC"] as const) {
        expect(recipientProblem(token, { ...wallet, owner })).toEqual({
          error: "Đây là địa chỉ tài khoản token, không phải địa chỉ ví. Hãy nhập địa chỉ ví Solana của người nhận.",
        });
      }
    }
  });

  it("blocks programs", () => {
    const problem = recipientProblem("SOL", { ...wallet, owner: "BPFLoaderUpgradeab1e11111111111111111111111", executable: true });
    expect(problem && "error" in problem && problem.error).toMatch(/địa chỉ chương trình/);
  });

  it("warns (USDC only) about an off-curve address that does not exist yet", () => {
    const pda = { exists: false, hasUsdcAccount: false, owner: null, executable: false, offCurve: true };
    const usdc = recipientProblem("USDC", pda);
    expect(usdc && "warning" in usdc && usdc.warning).toMatch(/không phải ví thông thường/);
    expect(recipientProblem("SOL", pda)).toBeNull();
    // An existing off-curve account owned by another program is allowed (e.g. a multisig vault).
    expect(recipientProblem("USDC", { ...pda, exists: true, owner: "SMPLecH534NA9acpos4G6x7uf3LWbCAwZQE9e8ZekMu" })).toBeNull();
  });
});

describe("fees and maximum", () => {
  const balances = { sol: 52_000_000n, usdc: 25_000_000n };

  it("keeps fee + rent back on SOL", () => {
    expect(maxWithdrawable("SOL", balances, known)).toBe(52_000_000n - 5_000n - 890_880n);
    expect(maxWithdrawable("SOL", { sol: 100n, usdc: 0n }, known)).toBe(0n);
    expect(maxWithdrawable("USDC", balances, known)).toBe(25_000_000n);
  });

  it("adds the recipient's token account rent when it has none", () => {
    expect(feePlan("USDC", known)).toEqual({ networkFee: 5_000n, accountRent: 0n, totalSolCost: 5_000n });
    expect(feePlan("USDC", { exists: true, hasUsdcAccount: false }).accountRent).toBe(2_039_280n);
    expect(feePlan("SOL", { exists: false, hasUsdcAccount: false }).accountRent).toBe(0n);
  });

  it("explains amount problems", () => {
    expect(amountError("USDC", 12_000_000n, balances, known)).toBeNull();
    expect(amountError("USDC", 40_000_000n, balances, known)).toBe("Không đủ số dư. Tối đa 25,00 USDC.");
    expect(amountError("USDC", 1_000_000n, { sol: 1_000_000n, usdc: 25_000_000n }, { exists: true, hasUsdcAccount: false })).toMatch(
      /Không đủ SOL để trả phí/,
    );
    expect(amountError("SOL", 52_000_000n, balances, known)).toMatch(/^Không đủ số dư\. Tối đa 0,05110412 SOL/);
    expect(amountError("SOL", 100_000n, balances, { exists: false, hasUsdcAccount: false })).toMatch(/ít nhất 0,00089088 SOL/);
    expect(amountError("SOL", 0n, balances, known)).toBe("Số lượng phải lớn hơn 0.");
  });

  it("knows an empty wallet", () => {
    expect(isEmptyWallet({ sol: 0n, usdc: 0n })).toBe(true);
    expect(isEmptyWallet(balances)).toBe(false);
    expect(cannotWithdraw({ sol: 500_000n, usdc: 0n })).toBe(true);
    expect(cannotWithdraw(balances)).toBe(false);
  });
});

describe("buildWithdrawTransaction", () => {
  const latest = { blockhash: "EETubP5AKHgjPAhzPAFcb8BAY1hMH639CWCFTqi3hq1k", lastValidBlockHeight: 100n };
  type Decoded = {
    header: { numSignerAccounts: number };
    staticAccounts: string[];
    lifetimeToken: string;
    instructions: { programAddressIndex: number; data?: Uint8Array }[];
  };
  const decode = (bytes: Uint8Array) =>
    getCompiledTransactionMessageDecoder().decode(getTransactionDecoder().decode(bytes).messageBytes) as unknown as Decoded;

  it("builds a SOL transfer signed only by the sender", async () => {
    const tx = await buildWithdrawTransaction(
      { token: "SOL", from: OWN, to: OTHER, amount: 1_000n, createRecipientAccount: false },
      latest,
    );
    const msg = decode(tx);
    expect(msg.header.numSignerAccounts).toBe(1);
    expect(msg.staticAccounts[0]).toBe(OWN);
    expect(msg.lifetimeToken).toBe(latest.blockhash);
    expect(msg.instructions).toHaveLength(1);
    expect(msg.staticAccounts[msg.instructions[0].programAddressIndex]).toBe("11111111111111111111111111111111");
  });

  it("builds a USDC transfer, creating the recipient's account when asked", async () => {
    const ata = await usdcAccountOf(OTHER);
    const tx = await buildWithdrawTransaction(
      { token: "USDC", from: OWN, to: OTHER, amount: 12_000_000n, createRecipientAccount: true },
      latest,
    );
    const msg = decode(tx);
    expect(msg.header.numSignerAccounts).toBe(1);
    const programs = msg.instructions.map((i) => msg.staticAccounts[i.programAddressIndex]);
    expect(programs).toEqual([
      "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL",
      "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
    ]);
    expect(msg.staticAccounts).toContain(ata);
    expect(msg.staticAccounts).toContain(USDC_MINT);
    // transferChecked data: discriminator 12, u64 amount, u8 decimals.
    const data = msg.instructions[1].data!;
    expect(data[0]).toBe(12);
    expect(new DataView(data.buffer, data.byteOffset).getBigUint64(1, true)).toBe(12_000_000n);
    expect(data[9]).toBe(6);

    const plain = decode(
      await buildWithdrawTransaction(
        { token: "USDC", from: OWN, to: OTHER, amount: 1n, createRecipientAccount: false },
        latest,
      ),
    );
    expect(plain.instructions).toHaveLength(1);
  });
});

describe("parseActivity", () => {
  const base = (over: Partial<NonNullable<ParsedTx["meta"]>>, keys: string[]): ParsedTx => ({
    blockTime: 1_762_000_000,
    meta: { err: null, fee: 5000, preBalances: [], postBalances: [], ...over },
    transaction: { message: { accountKeys: keys.map((pubkey) => ({ pubkey })) } },
  });

  it("reads an outgoing SOL transfer without the fee", () => {
    const a = parseActivity("s1", base({ preBalances: [1_000_000, 0], postBalances: [895_000, 100_000] }, [OWN, OTHER]), OWN);
    expect(a).toMatchObject({ kind: "out", token: "SOL", amount: 100_000n, counterparty: OTHER, failed: false });
  });

  it("reads incoming USDC from token balances", () => {
    const tb = (owner: string, amount: string) => ({ owner, mint: USDC_MINT, uiTokenAmount: { amount } });
    const a = parseActivity(
      "s2",
      base(
        {
          preBalances: [1, 1],
          postBalances: [1, 1],
          preTokenBalances: [tb(OTHER, "30000000"), tb(OWN, "0")],
          postTokenBalances: [tb(OTHER, "5000000"), tb(OWN, "25000000")],
        },
        [OTHER, OWN],
      ),
      OWN,
    );
    expect(a).toMatchObject({ kind: "in", token: "USDC", amount: 25_000_000n, counterparty: OTHER });
  });

  it("marks failed and unrelated transactions", () => {
    const a = parseActivity("s3", base({ err: { InstructionError: [0, "x"] }, preBalances: [10_000], postBalances: [5_000] }, [OWN]), OWN);
    expect(a).toMatchObject({ kind: "other", failed: true });
  });
});

describe("errors", () => {
  it("maps failures to Vietnamese messages", () => {
    expect(describeWithdrawError(new Error("User rejected the request."))).toMatchObject({
      code: "UserRejected",
      fundsUnchanged: true,
    });
    expect(describeWithdrawError(new TxError("x", "BlockhashNotFound"), "sig")).toMatchObject({
      code: "BlockhashNotFound",
      fundsUnchanged: true,
      signature: "sig",
    });
    expect(describeWithdrawError(new TxError("x", "ConfirmTimeout"), "sig")).toMatchObject({ uncertain: true });
    expect(describeWithdrawError(new TxError("x", "InstructionError"), "sig")).toMatchObject({
      code: "InstructionError",
      uncertain: false,
      fundsUnchanged: false,
    });
    expect(describeWithdrawError(new Error("boom")).message).toMatch(/Tiền chưa bị trừ/);
    expect(txErrorCode({ InstructionError: [0, { Custom: 1 }] })).toBe("InstructionError");
  });
});

describe("misc", () => {
  it("parses prices and rejects junk", () => {
    expect(parsePrices({ solana: { usd: 194.6 }, "usd-coin": { usd: 1 } })).toEqual({ SOL: 194.6, USDC: 1 });
    expect(parsePrices({ solana: { usd: "x" } })).toBeNull();
    expect(parsePrices(null)).toBeNull();
  });

  it("rejects the USDC mint in the mock like on mainnet", async () => {
    vi.useFakeTimers();
    try {
      const b = mockBackend();
      const info = b.recipientInfo(USDC_MINT);
      await vi.runAllTimersAsync();
      expect(recipientProblem("USDC", await info)).toHaveProperty("error");
    } finally {
      vi.useRealTimers();
    }
  });

  it("derives the websocket RPC URL", () => {
    expect(rpcSubscriptionsUrl("https://api.mainnet-beta.solana.com")).toBe("wss://api.mainnet-beta.solana.com");
    expect(rpcSubscriptionsUrl("http://localhost:8899")).toBe("ws://localhost:8899");
  });

  it("encodes a QR matrix with finder patterns", () => {
    const m = encodeQr(OWN);
    expect(m).toHaveLength(33); // version 4-M fits 44 bytes
    const finder = (r: number, c: number) => m[r][c] && m[r + 6][c + 6] && !m[r + 1][c + 1] && m[r + 3][c + 3];
    expect(finder(0, 0) && finder(0, 26) && finder(26, 0)).toBe(true);
    expect(() => encodeQr("x".repeat(300))).toThrow();
  });
});

describe("mock backend", () => {
  it("shows the Figma sample and simulates success or failure", async () => {
    vi.useFakeTimers();
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => store.get(k) ?? null });
    try {
      const b = mockBackend();
      const balances = b.balances();
      await vi.runAllTimersAsync();
      expect(await balances).toEqual({ sol: 52_000_000n, usdc: 25_000_000n });

      const onSent = vi.fn();
      const ok = b.withdraw({ token: "USDC", to: OTHER, amount: 12_000_000n, createRecipientAccount: false }, onSent);
      await vi.runAllTimersAsync();
      await expect(ok).resolves.toMatch(/^5Kx9/);
      expect(onSent).toHaveBeenCalledOnce();
      const after = b.balances();
      await vi.runAllTimersAsync();
      expect((await after).usdc).toBe(13_000_000n);

      store.set(MOCK_WALLET_STORAGE_KEY, JSON.stringify({ result: "fail" }));
      const failed = b.withdraw({ token: "SOL", to: OTHER, amount: 1n, createRecipientAccount: false }, () => {});
      const assertion = expect(failed).rejects.toMatchObject({ code: "BlockhashNotFound" });
      await vi.runAllTimersAsync();
      await assertion;
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("fetchRecipientInfo", () => {
  it("reads owner, executable and curve from getMultipleAccounts", async () => {
    const { fetchRecipientInfo } = await import("@/lib/wallet/rpc");
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          result: {
            context: { slot: 1 },
            value: [{ owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", executable: false, lamports: 1, data: ["", "base64"] }, null],
          },
        }),
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const info = await fetchRecipientInfo(USDC_MINT);
    expect(info).toEqual({
      exists: true,
      hasUsdcAccount: false,
      owner: "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
      executable: false,
      offCurve: false,
    });
    expect(recipientProblem("SOL", info)).toHaveProperty("error");
  });
});
