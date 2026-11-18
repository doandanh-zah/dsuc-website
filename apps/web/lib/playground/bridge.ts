import { address, getAddressEncoder, getProgramDerivedAddress, getUtf8Encoder, type KeyPairSigner } from "@solana/kit";
import { TxError, addressCodec, type PlaygroundChain } from "./chain";
import { IdlEncodeError, buildInstruction, decodeAccount, findInstruction, parseProgramError, type Idl } from "./idl";

// The narrow API the sandbox may call (via postMessage). Everything else is refused. Signing is
// done here, with the playground wallet, and transactions only go to the devnet chain.

export const BRIDGE_OPS = ["getBalance", "getAccountInfo", "findProgramAddress", "invoke", "fetchAccount"] as const;
export type BridgeOp = (typeof BRIDGE_OPS)[number];

export type TxRecord = {
  signature: string | null;
  instruction: string;
  ok: boolean;
  error: string | null;
  at: number;
};

export type BridgeOptions = {
  chain: PlaygroundChain;
  signer: KeyPairSigner;
  programId: string;
  idl: Idl;
  onTransaction?: (tx: TxRecord) => void;
  /** Upper bound on transactions per run, so a loop cannot drain the devnet faucet balance. */
  maxTransactions?: number;
};

/** An error the sandbox turns into an Error with this name (AnchorError, SendTransactionError…). */
export class BridgeError extends Error {
  constructor(
    name: string,
    message: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = name;
    Object.assign(this, extra);
  }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function str(v: unknown, what: string): string {
  if (typeof v !== "string" || !v) throw new BridgeError("TypeError", `${what} phải là chuỗi.`);
  return v;
}

function validAddress(v: unknown, what = "Địa chỉ"): string {
  const s = str(v, what);
  addressCodec.encode(s);
  return s;
}

function u64le(v: unknown): Uint8Array {
  const n = BigInt(String(v));
  if (n < 0n || n >= 1n << 64n) throw new BridgeError("RangeError", "seed.u64 nằm ngoài khoảng u64.");
  const out = new Uint8Array(8);
  let x = n;
  for (let i = 0; i < 8; i++) {
    out[i] = Number(x & 0xffn);
    x >>= 8n;
  }
  return out;
}

export function seedBytes(seed: unknown): Uint8Array {
  if (typeof seed === "string") return Uint8Array.from(getUtf8Encoder().encode(seed));
  if (!isRecord(seed)) throw new BridgeError("TypeError", "Seed không hợp lệ: dùng seed.utf8 / seed.address / seed.u64 / seed.bytes.");
  switch (seed.kind) {
    case "utf8":
      return Uint8Array.from(getUtf8Encoder().encode(str(seed.value, "seed.utf8")));
    case "address":
      return Uint8Array.from(getAddressEncoder().encode(address(validAddress(seed.value))));
    case "u64":
      return u64le(seed.value);
    case "bytes":
      if (!Array.isArray(seed.value) || seed.value.length > 32) throw new BridgeError("TypeError", "seed.bytes tối đa 32 byte.");
      return Uint8Array.from(seed.value as number[]);
    default:
      throw new BridgeError("TypeError", "Seed không hợp lệ.");
  }
}

export async function findPda(seeds: unknown, programId: string): Promise<[string, number]> {
  if (!Array.isArray(seeds) || seeds.length > 16) throw new BridgeError("TypeError", "seeds phải là mảng (tối đa 16).");
  const bytes = seeds.map(seedBytes);
  if (bytes.some((b) => b.length > 32)) throw new BridgeError("RangeError", "Mỗi seed tối đa 32 byte.");
  const [pda, bump] = await getProgramDerivedAddress({ programAddress: address(validAddress(programId)), seeds: bytes });
  return [pda, bump];
}

function bigintToNumber(v: bigint): number {
  return Number(v);
}

/** Maps a failed transaction to what the exercise code should see. */
export function toSandboxError(e: unknown, idl: Idl): BridgeError {
  if (e instanceof TxError) {
    const prog = parseProgramError(idl, e.logs);
    if (prog) {
      return new BridgeError("AnchorError", `${prog.code} (${prog.number}): ${prog.message}`, {
        code: prog.code,
        number: prog.number,
        errorMessage: prog.message,
        logs: e.logs,
      });
    }
    return new BridgeError("SendTransactionError", e.message, { logs: e.logs, signature: e.signature });
  }
  if (e instanceof BridgeError) return e;
  if (e instanceof IdlEncodeError) return new BridgeError("TypeError", e.message);
  return new BridgeError("Error", e instanceof Error ? e.message : String(e));
}

export function createBridge(opts: BridgeOptions): (op: string, args: unknown) => Promise<unknown> {
  const max = opts.maxTransactions ?? 50;
  let sent = 0;

  return async (op, rawArgs) => {
    const args = isRecord(rawArgs) ? rawArgs : {};
    switch (op as BridgeOp) {
      case "getBalance":
        return bigintToNumber(await opts.chain.getBalance(validAddress(args.address)));

      case "getAccountInfo": {
        const info = await opts.chain.getAccountInfo(validAddress(args.address));
        return info ? { lamports: Number(info.lamports), owner: info.owner, executable: info.executable, data: info.data } : null;
      }

      case "findProgramAddress":
        return findPda(args.seeds, typeof args.programId === "string" ? args.programId : opts.programId);

      case "fetchAccount": {
        const addr = validAddress(args.address);
        const info = await opts.chain.getAccountInfo(addr);
        if (!info || info.owner !== opts.programId) {
          if (args.nullable === true) return null;
          throw new BridgeError("Error", `Account ${addr} không tồn tại hoặc không thuộc chương trình.`);
        }
        try {
          return decodeAccount(opts.idl, str(args.account, "Tên account"), info.data, addressCodec);
        } catch (e) {
          throw toSandboxError(e, opts.idl);
        }
      }

      case "invoke": {
        const name = str(args.instruction, "Tên lệnh");
        let label = name;
        try {
          label = findInstruction(opts.idl, name).name;
          if (sent >= max) throw new BridgeError("Error", `Mỗi lần chạy gửi tối đa ${max} giao dịch.`);
          sent++;
          const ix = buildInstruction(
            opts.idl,
            opts.programId,
            name,
            Array.isArray(args.args) ? args.args : [],
            isRecord(args.accounts) ? args.accounts : {},
            addressCodec,
          );
          const { signature } = await opts.chain.send([ix], opts.signer);
          opts.onTransaction?.({ signature, instruction: label, ok: true, error: null, at: Date.now() });
          return signature;
        } catch (e) {
          const err = toSandboxError(e, opts.idl);
          opts.onTransaction?.({
            signature: e instanceof TxError ? e.signature : null,
            instruction: label,
            ok: false,
            error: err.message,
            at: Date.now(),
          });
          throw err;
        }
      }

      default:
        throw new BridgeError("Error", `Playground không hỗ trợ thao tác "${op}".`);
    }
  };
}
