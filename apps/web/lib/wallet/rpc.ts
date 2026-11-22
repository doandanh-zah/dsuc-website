import { address, isOffCurveAddress } from "@solana/kit";
import { currentAccessToken } from "@/lib/api/client";
import { USDC_MINT, type TokenSymbol } from "./constants";
import type { LatestBlockhash } from "./transaction";
import { usdcAccountOf } from "./transaction";
import type { Balances, RecipientInfo } from "./withdraw";

// Read-only Solana JSON-RPC calls made from the browser. Nothing here signs or sends.

export class RpcError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = "RpcError";
  }
}

let nextId = 1;

export const RPC_TIMEOUT_MS = 8_000;
const READ_DEADLINE_MS = 15_000;
export const WALLET_READ_RPC_PATH = "/api/wallet/rpc";

/** Bounds both the HTTP response and its body. Only read-only RPC is used here. */
export async function rpcCall<T>(
  method: string,
  params: unknown[],
  url: string = WALLET_READ_RPC_PATH,
  timeoutMs = RPC_TIMEOUT_MS,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new RpcError("Mạng Solana phản hồi quá lâu. Thử lại sau ít phút.", "Timeout"));
    }, timeoutMs);
  });
  try {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (url === WALLET_READ_RPC_PATH) {
      const token = await Promise.race([currentAccessToken(), timeout]);
      if (!token) throw new RpcError("Cần đăng nhập lại để xem dữ liệu ví.", "Unauthorized");
      headers.authorization = `Bearer ${token}`;
    }
    let res: Response;
    try {
      res = await Promise.race([
        fetch(url, {
          method: "POST",
          headers,
          body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
          signal: controller.signal,
        }),
        timeout,
      ]);
    } catch (error) {
      if (error instanceof RpcError) throw error;
      if (controller.signal.aborted) throw new RpcError("Mạng Solana phản hồi quá lâu. Thử lại sau ít phút.", "Timeout");
      throw new RpcError("Không kết nối được mạng Solana. Kiểm tra kết nối rồi thử lại.", "NetworkError");
    }
    if (res.status === 401) {
      throw new RpcError("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để xem dữ liệu ví.", "Unauthorized");
    }
    if (res.status === 403) {
      throw new RpcError("Dịch vụ dữ liệu Solana đang từ chối truy cập. Vui lòng thử lại sau hoặc xem trên Explorer.", "AccessDenied");
    }
    if (res.status === 429) {
      throw new RpcError("Dịch vụ dữ liệu Solana đang giới hạn truy cập. Chờ ít phút rồi thử lại.", "RateLimited");
    }
    if (!res.ok) throw new RpcError("Dịch vụ dữ liệu Solana đang gặp lỗi. Thử lại sau ít phút.", `Http${res.status}`);
    let body: { result?: T; error?: { code: number; message: string } } | null;
    try {
      body = await Promise.race([res.json(), timeout]);
    } catch (error) {
      if (error instanceof RpcError) throw error;
      if (controller.signal.aborted) throw new RpcError("Mạng Solana phản hồi quá lâu. Thử lại sau ít phút.", "Timeout");
      throw new RpcError("Dữ liệu Solana trả về không hợp lệ. Thử lại sau ít phút.", "InvalidResponse");
    }
    if (body?.error) throw new RpcError("Dịch vụ dữ liệu Solana chưa xử lý được yêu cầu. Thử lại sau ít phút.", `Rpc${body.error.code}`);
    if (!body || typeof body !== "object" || !("result" in body)) throw new RpcError("Dữ liệu Solana trả về không hợp lệ. Thử lại sau ít phút.", "InvalidResponse");
    return body.result as T;
  } catch (error) {
    controller.abort();
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** One retry for a transient read failure, sharing the resource's total deadline.
 * Access denials and quota responses need upstream recovery, not automatic retries.
 */
async function readCall<T>(method: string, params: unknown[], deadline: number): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new RpcError("Mạng Solana phản hồi quá lâu. Thử lại sau ít phút.", "Timeout");
    try {
      return await rpcCall<T>(method, params, WALLET_READ_RPC_PATH, Math.min(RPC_TIMEOUT_MS, remaining));
    } catch (error) {
      const transient = error instanceof RpcError && ["NetworkError", "Http502", "Http503", "Http504"].includes(error.code);
      if (attempt > 0 || !transient || deadline - Date.now() <= 250) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
}

type Ctx<T> = { context: { slot: number }; value: T };

type ParsedTokenAccount = {
  pubkey: string;
  account: { data: { parsed: { info: { tokenAmount: { amount: string } } } } };
};

export async function fetchBalances(owner: string): Promise<Balances> {
  const deadline = Date.now() + READ_DEADLINE_MS;
  const [sol, tokens, ata] = await Promise.all([
    readCall<Ctx<number>>("getBalance", [owner, { commitment: "confirmed" }], deadline),
    readCall<Ctx<ParsedTokenAccount[]>>("getTokenAccountsByOwner", [
      owner,
      { mint: USDC_MINT },
      { encoding: "jsonParsed", commitment: "confirmed" },
    ], deadline),
    usdcAccountOf(owner),
  ]);
  // Only the associated token account counts: that is the account a withdrawal sends from.
  if (!Number.isSafeInteger(sol?.value) || sol.value < 0 || !Array.isArray(tokens?.value)) {
    throw new RpcError("Dữ liệu số dư Solana không hợp lệ.", "InvalidResponse");
  }
  const account = tokens.value.find((t) => t.pubkey === ata);
  const usdc = account ? account.account?.data?.parsed?.info?.tokenAmount?.amount : "0";
  if (typeof usdc !== "string" || !/^\d+$/.test(usdc)) {
    throw new RpcError("Dữ liệu số dư Solana không hợp lệ.", "InvalidResponse");
  }
  return { sol: BigInt(sol.value), usdc: BigInt(usdc) };
}

type AccountMeta = { owner: string; executable: boolean } | null;

export async function fetchRecipientInfo(recipient: string): Promise<RecipientInfo> {
  const ata = await usdcAccountOf(recipient);
  const res = await rpcCall<Ctx<AccountMeta[]>>("getMultipleAccounts", [
    [recipient, ata],
    { encoding: "base64", dataSlice: { offset: 0, length: 0 }, commitment: "confirmed" },
  ]);
  const account = res.value[0];
  return {
    exists: account != null,
    hasUsdcAccount: res.value[1] != null,
    owner: account?.owner ?? null,
    executable: Boolean(account?.executable),
    offCurve: isOffCurveAddress(address(recipient)),
  };
}

export async function fetchLatestBlockhash(): Promise<LatestBlockhash> {
  const res = await rpcCall<Ctx<{ blockhash: string; lastValidBlockHeight: number }>>("getLatestBlockhash", [
    { commitment: "confirmed" },
  ]);
  return { blockhash: res.value.blockhash, lastValidBlockHeight: BigInt(res.value.lastValidBlockHeight) };
}

type SignatureStatus = { err: unknown; confirmationStatus: "processed" | "confirmed" | "finalized" | null } | null;

/** Error thrown when the network rejected or dropped a sent transaction. */
export class TxError extends Error {
  constructor(
    message: string,
    readonly code: string,
  ) {
    super(message);
    this.name = "TxError";
  }
}

/** Short code for an on-chain transaction error object, e.g. {"InstructionError":[0,{"Custom":1}]} → "InstructionError". */
export function txErrorCode(err: unknown): string {
  if (typeof err === "string") return err;
  if (err && typeof err === "object") return Object.keys(err)[0] ?? "TransactionError";
  return "TransactionError";
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Polls until `signature` is confirmed. Throws TxError "BlockhashNotFound" when the
 * blockhash expired before the network included it, or "ConfirmTimeout" after `timeoutMs`.
 */
export async function waitForConfirmation(
  signature: string,
  lastValidBlockHeight: bigint,
  timeoutMs = 90_000,
): Promise<void> {
  const started = Date.now();
  for (;;) {
    const res = await rpcCall<Ctx<SignatureStatus[]>>("getSignatureStatuses", [
      [signature],
      { searchTransactionHistory: false },
    ]).catch(() => null);
    const status = res?.value[0];
    if (status?.err) throw new TxError("Giao dịch bị mạng Solana từ chối.", txErrorCode(status.err));
    if (status?.confirmationStatus === "confirmed" || status?.confirmationStatus === "finalized") return;
    if (!status) {
      const height = await rpcCall<number>("getBlockHeight", [{ commitment: "confirmed" }]).catch(() => null);
      if (height !== null && BigInt(height) > lastValidBlockHeight) {
        throw new TxError("Giao dịch đã hết hạn.", "BlockhashNotFound");
      }
    }
    if (Date.now() - started > timeoutMs) throw new TxError("Chưa xác nhận được giao dịch.", "ConfirmTimeout");
    await sleep(1_500);
  }
}

// ---------- Recent activity ----------

export type Activity = {
  signature: string;
  /** Unix seconds, or null when the node does not know. */
  blockTime: number | null;
  kind: "in" | "out" | "other";
  token: TokenSymbol | null;
  /** Base units, always positive. */
  amount: bigint;
  /** The other side of the transfer, when it can be told from balance changes. */
  counterparty: string | null;
  failed: boolean;
};

type TokenBalance = { owner?: string; mint: string; uiTokenAmount: { amount: string } };

export type ParsedTx = {
  blockTime: number | null;
  meta: {
    err: unknown;
    fee: number;
    preBalances: number[];
    postBalances: number[];
    preTokenBalances?: TokenBalance[];
    postTokenBalances?: TokenBalance[];
  } | null;
  transaction: { message: { accountKeys: ({ pubkey: string } | string)[] } };
};

function tokenDeltas(tx: ParsedTx): Map<string, bigint> {
  const deltas = new Map<string, bigint>();
  const add = (list: TokenBalance[] | undefined, sign: bigint) => {
    for (const b of list ?? []) {
      if (b.mint !== USDC_MINT || !b.owner) continue;
      deltas.set(b.owner, (deltas.get(b.owner) ?? 0n) + sign * BigInt(b.uiTokenAmount.amount));
    }
  };
  add(tx.meta?.postTokenBalances, 1n);
  add(tx.meta?.preTokenBalances, -1n);
  return deltas;
}

/** Turns a jsonParsed transaction into one activity row from `owner`'s point of view. */
export function parseActivity(signature: string, tx: ParsedTx, owner: string): Activity {
  const keys = tx.transaction.message.accountKeys.map((k) => (typeof k === "string" ? k : k.pubkey));
  const meta = tx.meta;
  const base: Activity = {
    signature,
    blockTime: tx.blockTime,
    kind: "other",
    token: null,
    amount: 0n,
    counterparty: null,
    failed: Boolean(meta?.err),
  };
  if (!meta) return base;

  const usdc = tokenDeltas(tx);
  const mine = usdc.get(owner) ?? 0n;
  if (mine !== 0n) {
    const other = [...usdc.entries()].find(([who, d]) => who !== owner && (mine > 0n ? d < 0n : d > 0n));
    return {
      ...base,
      kind: mine > 0n ? "in" : "out",
      token: "USDC",
      amount: mine > 0n ? mine : -mine,
      counterparty: other?.[0] ?? null,
    };
  }

  const i = keys.indexOf(owner);
  if (i < 0) return base;
  const solDelta = BigInt(meta.postBalances[i] ?? 0) - BigInt(meta.preBalances[i] ?? 0);
  const paidFee = i === 0 ? BigInt(meta.fee) : 0n;
  const moved = solDelta + paidFee; // SOL change without the fee this wallet paid
  if (moved === 0n) return base;

  let counterparty: string | null = null;
  let best = 0n;
  keys.forEach((k, j) => {
    if (j === i) return;
    const d = BigInt(meta.postBalances[j] ?? 0) - BigInt(meta.preBalances[j] ?? 0);
    const opposite = moved > 0n ? -d : d;
    if (opposite > best) {
      best = opposite;
      counterparty = k;
    }
  });
  return { ...base, kind: moved > 0n ? "in" : "out", token: "SOL", amount: moved > 0n ? moved : -moved, counterparty };
}

/** Last `limit` transactions touching the wallet or its USDC account, newest first. */
export async function fetchActivity(owner: string, limit = 10): Promise<Activity[]> {
  const deadline = Date.now() + READ_DEADLINE_MS;
  // Bound callers as well as transaction hydration to the drawer's ten recent rows.
  limit = Math.max(1, Math.min(10, Math.trunc(limit) || 10));
  type Sig = { signature: string; blockTime: number | null; slot: number };
  const ata = await usdcAccountOf(owner);
  const [own, tokens] = await Promise.all([
    readCall<Sig[]>("getSignaturesForAddress", [owner, { limit, commitment: "confirmed" }], deadline),
    readCall<Sig[]>("getSignaturesForAddress", [ata, { limit, commitment: "confirmed" }], deadline),
  ]);
  const seen = new Set<string>();
  const sigs = [...own, ...tokens]
    .filter((s) => (seen.has(s.signature) ? false : (seen.add(s.signature), true)))
    .sort((a, b) => b.slot - a.slot)
    .slice(0, limit);

  // Two workers avoid a burst of ten getTransaction calls on a shared RPC.
  const txs: (ParsedTx | null)[] = new Array(sigs.length);
  let cursor = 0;
  let failure: unknown;
  let failed = false;
  await Promise.all(Array.from({ length: Math.min(2, sigs.length) }, async () => {
    while (!failed && cursor < sigs.length) {
      const i = cursor++;
      try {
        txs[i] = await readCall<ParsedTx | null>("getTransaction", [
          sigs[i].signature,
          { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" },
        ], deadline);
      } catch (error) {
        failed = true;
        failure = error;
      }
    }
  }));
  // A failed lookup is not an empty history or an unrelated successful transaction.
  if (failed) throw failure;
  return sigs.map((s, i) => {
    const tx = txs[i];
    return tx
      ? parseActivity(s.signature, { ...tx, blockTime: tx.blockTime ?? s.blockTime }, owner)
      : { signature: s.signature, blockTime: s.blockTime, kind: "other", token: null, amount: 0n, counterparty: null, failed: false };
  });
}
