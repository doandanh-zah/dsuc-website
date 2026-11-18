import {
  AccountRole,
  appendTransactionMessageInstructions,
  address,
  createTransactionMessage,
  getAddressDecoder,
  getAddressEncoder,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Blockhash,
  type Instruction,
  type KeyPairSigner,
} from "@solana/kit";
import type { AddressCodec, ChainInstruction } from "./idl";

// The Playground only ever talks to devnet. The wallet that signs is the separate playground
// keypair (lib/playground/wallet.ts), never the user's embedded Privy wallet.

export const DEVNET_RPC_URL = "https://api.devnet.solana.com";
/** Genesis hash of devnet: checked before the first transaction, so an RPC override cannot point at mainnet. */
export const DEVNET_GENESIS_HASH = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
export const LAMPORTS_PER_SOL = 1_000_000_000n;
/** Devnet faucet refuses more than this per request. */
export const MAX_AIRDROP_SOL = 2;

/** RPC URL for the Playground: the env override if it is not a mainnet URL, else public devnet. */
export function devnetRpcUrl(override = process.env.NEXT_PUBLIC_SOLANA_DEVNET_RPC_URL): string {
  const url = (override ?? "").trim();
  if (!url || /mainnet/i.test(url) || !/^https:\/\//.test(url)) return DEVNET_RPC_URL;
  return url;
}

export type AccountInfo = { lamports: bigint; owner: string; executable: boolean; data: Uint8Array };

export type SendResult = { signature: string; logs: string[] };

/** A transaction that failed (simulation or on chain), with the program logs when there are any. */
export class TxError extends Error {
  constructor(
    message: string,
    readonly logs: string[] = [],
    readonly reason: "no_funds" | "failed" | "network" | "not_devnet" | "timeout" = "failed",
    readonly signature: string | null = null,
  ) {
    super(message);
    this.name = "TxError";
  }
}

export const NO_FUNDS_MESSAGE = "Ví playground chưa đủ SOL devnet để trả phí. Bấm Airdrop hoặc chạy `solana airdrop 1`.";

export interface PlaygroundChain {
  readonly cluster: "devnet";
  /** True in mock mode: nothing leaves the browser. */
  readonly simulated: boolean;
  getBalance(owner: string): Promise<bigint>;
  getAccountInfo(addr: string): Promise<AccountInfo | null>;
  requestAirdrop(owner: string, lamports: bigint): Promise<string>;
  send(instructions: ChainInstruction[], signer: KeyPairSigner): Promise<SendResult>;
}

export const addressCodec: AddressCodec = {
  encode: (a) => {
    try {
      return Uint8Array.from(getAddressEncoder().encode(address(a)));
    } catch {
      throw new TxError(`"${a}" không phải địa chỉ Solana hợp lệ.`);
    }
  },
  decode: (b) => getAddressDecoder().decode(b),
};

function base64ToBytes(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function toKitInstruction(ix: ChainInstruction, signer: KeyPairSigner): Instruction {
  return {
    programAddress: address(ix.programAddress),
    accounts: ix.accounts.map((a) => {
      if (a.signer && a.address !== signer.address) {
        throw new TxError("Playground chỉ ký được bằng ví playground; account cần ký phải là wallet.publicKey.");
      }
      const role = a.signer
        ? a.writable
          ? AccountRole.WRITABLE_SIGNER
          : AccountRole.READONLY_SIGNER
        : a.writable
          ? AccountRole.WRITABLE
          : AccountRole.READONLY;
      return a.signer ? { address: address(a.address), role, signer } : { address: address(a.address), role };
    }),
    data: ix.data,
  };
}

type RpcErrorBody = { code: number; message: string; data?: { logs?: string[] | null; err?: unknown } };

class RpcFailure extends Error {
  constructor(readonly body: RpcErrorBody) {
    super(body.message);
  }
}

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function isNoFunds(err: unknown, message = ""): boolean {
  return (
    err === "AccountNotFound" ||
    err === "InsufficientFundsForFee" ||
    /AccountNotFound|insufficient (funds|lamports)|no record of a prior credit/i.test(message)
  );
}

/** Devnet over JSON-RPC (fetch). Transactions are built and signed with @solana/kit. */
export function createDevnetChain(rpcUrl = devnetRpcUrl(), fetchImpl: FetchLike = (u, i) => fetch(u, i)): PlaygroundChain {
  let id = 1;
  let checked: Promise<void> | null = null;

  async function rpc<T>(method: string, params: unknown[]): Promise<T> {
    let res: Response;
    try {
      res = await fetchImpl(rpcUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: id++, method, params }),
      });
    } catch {
      throw new TxError("Không kết nối được devnet.", [], "network");
    }
    if (res.status === 429) throw new TxError("Devnet đang giới hạn truy cập, thử lại sau ít phút.", [], "network");
    if (!res.ok) throw new TxError(`RPC devnet trả về lỗi ${res.status}.`, [], "network");
    const body = (await res.json()) as { result?: T; error?: RpcErrorBody };
    if (body.error) throw new RpcFailure(body.error);
    return body.result as T;
  }

  function ensureDevnet(): Promise<void> {
    checked ??= rpc<string>("getGenesisHash", []).then((hash) => {
      if (hash !== DEVNET_GENESIS_HASH) {
        throw new TxError("RPC không phải devnet. Playground chỉ gửi giao dịch tới devnet.", [], "not_devnet");
      }
    });
    checked.catch(() => {
      checked = null;
    });
    return checked;
  }

  async function waitConfirmed(signature: string, timeoutMs = 30_000): Promise<{ err: unknown } | null> {
    const until = Date.now() + timeoutMs;
    while (Date.now() < until) {
      const st = await rpc<{ value: ({ err: unknown; confirmationStatus: string | null } | null)[] }>(
        "getSignatureStatuses",
        [[signature]],
      );
      const s = st.value[0];
      if (s && (s.err || s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized")) return { err: s.err };
      await sleep(600);
    }
    return null;
  }

  return {
    cluster: "devnet",
    simulated: false,

    async getBalance(owner) {
      const r = await rpc<{ value: number }>("getBalance", [owner, { commitment: "confirmed" }]);
      return BigInt(r.value);
    },

    async getAccountInfo(addr) {
      const r = await rpc<{
        value: { lamports: number; owner: string; executable: boolean; data: [string, string] } | null;
      }>("getAccountInfo", [addr, { encoding: "base64", commitment: "confirmed" }]);
      if (!r.value) return null;
      return {
        lamports: BigInt(r.value.lamports),
        owner: r.value.owner,
        executable: r.value.executable,
        data: base64ToBytes(r.value.data[0]),
      };
    },

    async requestAirdrop(owner, lamports) {
      await ensureDevnet();
      let signature: string;
      try {
        signature = await rpc<string>("requestAirdrop", [owner, Number(lamports), { commitment: "confirmed" }]);
      } catch (e) {
        if (e instanceof RpcFailure) {
          throw new TxError(
            /limit|429|faucet/i.test(e.message)
              ? "Faucet devnet đã hết lượt cho bạn hôm nay. Thử lại sau hoặc dùng faucet.solana.com."
              : `Airdrop lỗi: ${e.message}`,
            [],
            "network",
          );
        }
        throw e;
      }
      const st = await waitConfirmed(signature);
      if (!st) throw new TxError("Airdrop chưa xác nhận sau 30 giây.", [], "timeout", signature);
      return signature;
    },

    async send(instructions, signer) {
      await ensureDevnet();
      const { value: latest } = await rpc<{ value: { blockhash: string; lastValidBlockHeight: number } }>(
        "getLatestBlockhash",
        [{ commitment: "confirmed" }],
      );
      const message = pipe(
        createTransactionMessage({ version: 0 }),
        (m) => setTransactionMessageFeePayerSigner(signer, m),
        (m) =>
          setTransactionMessageLifetimeUsingBlockhash(
            { blockhash: latest.blockhash as Blockhash, lastValidBlockHeight: BigInt(latest.lastValidBlockHeight) },
            m,
          ),
        (m) => appendTransactionMessageInstructions(instructions.map((ix) => toKitInstruction(ix, signer)), m),
      );
      const signed = await signTransactionMessageWithSigners(message);
      const signature = getSignatureFromTransaction(signed);
      try {
        await rpc<string>("sendTransaction", [
          getBase64EncodedWireTransaction(signed),
          { encoding: "base64", preflightCommitment: "confirmed" },
        ]);
      } catch (e) {
        if (e instanceof RpcFailure) {
          const logs = e.body.data?.logs ?? [];
          if (isNoFunds(e.body.data?.err, e.message)) throw new TxError(NO_FUNDS_MESSAGE, logs, "no_funds");
          throw new TxError(e.message.replace(/^Transaction simulation failed: /, ""), logs, "failed");
        }
        throw e;
      }
      const st = await waitConfirmed(signature);
      if (!st) throw new TxError("Giao dịch chưa xác nhận sau 30 giây.", [], "timeout", signature);
      if (st.err) {
        const tx = await rpc<{ meta: { logMessages: string[] | null } | null } | null>("getTransaction", [
          signature,
          { encoding: "json", commitment: "confirmed", maxSupportedTransactionVersion: 0 },
        ]).catch(() => null);
        throw new TxError("Giao dịch thất bại trên devnet.", tx?.meta?.logMessages ?? [], "failed", signature);
      }
      return { signature, logs: [] };
    },
  };
}

export function explorerTxUrl(signature: string): string {
  return `https://explorer.solana.com/tx/${encodeURIComponent(signature)}?cluster=devnet`;
}

export function formatSol(lamports: bigint, digits = 2): string {
  const whole = Number(lamports) / Number(LAMPORTS_PER_SOL);
  return whole.toLocaleString("vi-VN", { minimumFractionDigits: digits, maximumFractionDigits: Math.max(digits, 4) });
}
