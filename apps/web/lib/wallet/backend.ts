import { MOCK_WALLET_ADDRESS, USDC_MINT, type TokenSymbol } from "./constants";
import { fetchPrices, type Prices } from "./prices";
import {
  TxError,
  fetchActivity,
  fetchBalances,
  fetchLatestBlockhash,
  fetchRecipientInfo,
  waitForConfirmation,
  type Activity,
} from "./rpc";
import { buildWithdrawTransaction, type WithdrawRequest } from "./transaction";
import { TOKEN_PROGRAMS, type Balances, type RecipientInfo } from "./withdraw";

export type LinkedWallet = { name: string; address: string };

/** Everything the wallet drawer needs. Real: RPC + the user's own wallet; mock: canned data, no network. */
export type WalletBackend = {
  address: string | null;
  linkedWallets: LinkedWallet[];
  /** Opens the login service's "link a wallet" flow; absent when not available. */
  linkExternal?: () => void;
  balances(): Promise<Balances>;
  prices(): Promise<Prices | null>;
  activity(): Promise<Activity[]>;
  recipientInfo(address: string): Promise<RecipientInfo>;
  /**
   * Builds the transaction, has the user sign and send it in the browser, then waits for
   * confirmation. `onSent` receives the signature as soon as it exists.
   */
  withdraw(req: Omit<WithdrawRequest, "from">, onSent: (signature: string) => void): Promise<string>;
};

/** Signs and broadcasts wire bytes with the user's embedded wallet; returns the base58 signature. */
export type SignAndSend = (transaction: Uint8Array) => Promise<string>;

export function rpcBackend(
  address: string | null,
  signAndSend: SignAndSend,
  linkedWallets: LinkedWallet[],
  linkExternal?: () => void,
): WalletBackend {
  const need = () => {
    if (!address) throw new Error("Ví chưa sẵn sàng.");
    return address;
  };
  return {
    address,
    linkedWallets,
    linkExternal,
    balances: () => fetchBalances(need()),
    prices: fetchPrices,
    activity: () => fetchActivity(need(), 10),
    recipientInfo: fetchRecipientInfo,
    async withdraw(req, onSent) {
      const from = need();
      const latest = await fetchLatestBlockhash();
      const tx = await buildWithdrawTransaction({ ...req, from }, latest);
      const signature = await signAndSend(tx);
      onSent(signature);
      await waitForConfirmation(signature, latest.lastValidBlockHeight);
      return signature;
    },
  };
}

// ---------- Mock (NEXT_PUBLIC_API_MOCK=1 + NEXT_PUBLIC_DEV_LOGIN=1) ----------

/**
 * localStorage "dsuc.mockWallet" (JSON, all optional):
 * {"sol": "0.052", "usdc": "25", "result": "success" | "fail" | "reject", "empty": true}
 */
export const MOCK_WALLET_STORAGE_KEY = "dsuc.mockWallet";

export const MOCK_PHANTOM_ADDRESS = "4F3a8vQmZ1pX7cRnT5wYbHdK9eLsG6uJ3oVfQYt2kL9P";
const MOCK_SENDER_ADDRESS = "9aQpW3mXk7RtYb2HcN5eLs8uGdJfV4oZx6TnPqC2Lm1";
const MOCK_SIGNATURE = "5Kx9mRvT3pLq8WzNcY2hJd6fBsGk4uXa7eQnVt1oMy9rHw5ZcP2jLb8xDs3fNk7gTq4WvR6pYm1EhAz9uCo7pqW3e";

type MockConfig = { sol?: string; usdc?: string; result?: "success" | "fail" | "reject"; empty?: boolean };

function readMockConfig(): MockConfig {
  try {
    const raw = globalThis.localStorage?.getItem(MOCK_WALLET_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as MockConfig) : {};
  } catch {
    return {};
  }
}

function toUnits(text: string | undefined, decimals: number, fallback: bigint): bigint {
  if (!text || !/^\d+(\.\d+)?$/.test(text)) return fallback;
  const [int, frac = ""] = text.split(".");
  return BigInt(int) * 10n ** BigInt(decimals) + BigInt(frac.slice(0, decimals).padEnd(decimals, "0") || "0");
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const day = (iso: string) => Math.floor(Date.parse(iso) / 1000);

export function mockBackend(): WalletBackend {
  const config = readMockConfig();
  // Figma sample: "0,052 SOL · 25,00 USDC".
  let balances: Balances = config.empty
    ? { sol: 0n, usdc: 0n }
    : { sol: toUnits(config.sol, 9, 52_000_000n), usdc: toUnits(config.usdc, 6, 25_000_000n) };
  const history: Activity[] = config.empty
    ? []
    : [
        { signature: "mock-1", blockTime: day("2026-11-12T03:00:00Z"), kind: "in", token: "USDC", amount: 25_000_000n, counterparty: MOCK_SENDER_ADDRESS, failed: false },
        { signature: "mock-2", blockTime: day("2026-11-08T03:00:00Z"), kind: "out", token: "SOL", amount: 100_000_000n, counterparty: MOCK_PHANTOM_ADDRESS, failed: false },
        { signature: "mock-3", blockTime: day("2026-11-01T03:00:00Z"), kind: "in", token: "SOL", amount: 150_000_000n, counterparty: MOCK_SENDER_ADDRESS, failed: false },
      ];

  return {
    address: MOCK_WALLET_ADDRESS,
    linkedWallets: [{ name: "Phantom", address: MOCK_PHANTOM_ADDRESS }],
    balances: async () => {
      await wait(250);
      return balances;
    },
    prices: async () => ({ SOL: 194.6, USDC: 1 }),
    activity: async () => {
      await wait(300);
      return history;
    },
    // Mock: the USDC mint (a token-program account) is rejected like on mainnet; anything else is a wallet.
    recipientInfo: async (to) => {
      await wait(150);
      if (to === USDC_MINT) {
        return { exists: true, hasUsdcAccount: false, owner: TOKEN_PROGRAMS[0], executable: false, offCurve: true };
      }
      return { exists: true, hasUsdcAccount: true, owner: "11111111111111111111111111111111", executable: false, offCurve: false };
    },
    async withdraw(req, onSent) {
      const result = readMockConfig().result ?? "success";
      await wait(700);
      if (result === "reject") throw new Error("User rejected the request.");
      onSent(MOCK_SIGNATURE);
      await wait(1_800);
      if (result === "fail") throw new TxError("Giao dịch đã hết hạn.", "BlockhashNotFound");
      const fee = 5_000n;
      const key: Record<TokenSymbol, keyof Balances> = { SOL: "sol", USDC: "usdc" };
      balances = { ...balances, [key[req.token]]: balances[key[req.token]] - req.amount };
      balances = { ...balances, sol: balances.sol - fee };
      history.unshift({
        signature: MOCK_SIGNATURE,
        blockTime: Math.floor(Date.now() / 1000),
        kind: "out",
        token: req.token,
        amount: req.amount,
        counterparty: req.to,
        failed: false,
      });
      return MOCK_SIGNATURE;
    },
  };
}
