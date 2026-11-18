import type { KeyPairSigner } from "@solana/kit";
import { getBase58Decoder } from "@solana/kit";
import { NO_FUNDS_MESSAGE, TxError, type AccountInfo, type PlaygroundChain } from "./chain";
import type { ChainInstruction } from "./idl";

// Simulated devnet for mock mode (NEXT_PUBLIC_API_MOCK=1): balances and program accounts live in
// memory (and in localStorage when given), programs are plain functions. No network calls.

export const MOCK_FEE_LAMPORTS = 5000n;
export const SYSTEM_PROGRAM = "11111111111111111111111111111111";

export type MockAccount = { lamports: bigint; owner: string; data: Uint8Array };

/** What a simulated program sees: the instruction plus read/write access to accounts. */
export type ProgramContext = {
  programId: string;
  ix: ChainInstruction;
  signer: string;
  get(addr: string): MockAccount | null;
  /** Creates or replaces an account (rent is charged to the signer on creation). */
  put(addr: string, account: MockAccount): void;
  log(line: string): void;
};

export type ProgramSimulator = (ctx: ProgramContext) => void | Promise<void>;

/** Thrown by a simulator to fail the transaction; `logs` are appended as program logs. */
export class SimulatedFailure extends Error {
  constructor(
    message: string,
    readonly logs: string[] = [],
  ) {
    super(message);
  }
}

export type MockChainState = {
  balances: Record<string, bigint>;
  accounts: Record<string, MockAccount>;
};

type Stored = {
  balances: Record<string, string>;
  accounts: Record<string, { lamports: string; owner: string; data: string }>;
};

export type MockChainOptions = {
  programs: Record<string, ProgramSimulator>;
  /** localStorage key; omit to keep everything in memory. */
  storageKey?: string;
  storage?: Pick<Storage, "getItem" | "setItem"> | null;
  /** Artificial latency in ms (0 in tests). */
  latencyMs?: number;
  /** Rent charged when an account is created. */
  rentLamports?: (dataLength: number) => bigint;
};

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function load(opts: MockChainOptions): MockChainState {
  const empty: MockChainState = { balances: {}, accounts: {} };
  if (!opts.storageKey || !opts.storage) return empty;
  try {
    const raw = opts.storage.getItem(opts.storageKey);
    if (!raw) return empty;
    const s = JSON.parse(raw) as Stored;
    return {
      balances: Object.fromEntries(Object.entries(s.balances ?? {}).map(([k, v]) => [k, BigInt(v)])),
      accounts: Object.fromEntries(
        Object.entries(s.accounts ?? {}).map(([k, a]) => [k, { lamports: BigInt(a.lamports), owner: a.owner, data: unb64(a.data) }]),
      ),
    };
  } catch {
    return empty;
  }
}

function save(opts: MockChainOptions, state: MockChainState) {
  if (!opts.storageKey || !opts.storage) return;
  const s: Stored = {
    balances: Object.fromEntries(Object.entries(state.balances).map(([k, v]) => [k, v.toString()])),
    accounts: Object.fromEntries(
      Object.entries(state.accounts).map(([k, a]) => [k, { lamports: a.lamports.toString(), owner: a.owner, data: b64(a.data) }]),
    ),
  };
  try {
    opts.storage.setItem(opts.storageKey, JSON.stringify(s));
  } catch {
    // Storage full or blocked: state lasts until reload.
  }
}

function fakeSignature(): string {
  return getBase58Decoder().decode(crypto.getRandomValues(new Uint8Array(64)));
}

/** Solana's rent-exempt minimum for `len` bytes of data. */
export const rentExempt = (len: number) => BigInt((128 + len) * 3480 * 2);

export function createMockChain(opts: MockChainOptions): PlaygroundChain & { state: MockChainState } {
  const state = load(opts);
  const wait = () => (opts.latencyMs ? new Promise((r) => setTimeout(r, opts.latencyMs)) : Promise.resolve());
  const rent = opts.rentLamports ?? rentExempt;

  return {
    cluster: "devnet",
    simulated: true,
    state,

    async getBalance(owner) {
      await wait();
      return state.balances[owner] ?? 0n;
    },

    async getAccountInfo(addr): Promise<AccountInfo | null> {
      await wait();
      const a = state.accounts[addr];
      if (a) return { lamports: a.lamports, owner: a.owner, executable: false, data: a.data.slice() };
      const bal = state.balances[addr];
      return bal ? { lamports: bal, owner: SYSTEM_PROGRAM, executable: false, data: new Uint8Array() } : null;
    },

    async requestAirdrop(owner, lamports) {
      await wait();
      if (lamports <= 0n || lamports > 2n * 1_000_000_000n) throw new TxError("Mỗi lần airdrop tối đa 2 SOL.", [], "failed");
      state.balances[owner] = (state.balances[owner] ?? 0n) + lamports;
      save(opts, state);
      return fakeSignature();
    },

    async send(instructions, signer: KeyPairSigner) {
      await wait();
      const payer = signer.address;
      if ((state.balances[payer] ?? 0n) < MOCK_FEE_LAMPORTS) throw new TxError(NO_FUNDS_MESSAGE, [], "no_funds");

      // Work on a copy so a failed transaction changes nothing but the fee.
      const accounts: Record<string, MockAccount> = { ...state.accounts };
      const afterFee = (state.balances[payer] ?? 0n) - MOCK_FEE_LAMPORTS;
      let balance = afterFee;
      const logs: string[] = [];

      for (const ix of instructions) {
        for (const a of ix.accounts) {
          if (a.signer && a.address !== payer) {
            throw new TxError("Playground chỉ ký được bằng ví playground; account cần ký phải là wallet.publicKey.");
          }
        }
        const program = opts.programs[ix.programAddress];
        logs.push(`Program ${ix.programAddress} invoke [1]`);
        if (!program) {
          logs.push(`Program ${ix.programAddress} failed: program not found`);
          state.balances[payer] = afterFee;
          save(opts, state);
          throw new TxError("Chương trình chưa được deploy trên devnet (mock).", logs, "failed");
        }
        const ctx: ProgramContext = {
          programId: ix.programAddress,
          ix,
          signer: payer,
          get: (addr) => accounts[addr] ?? null,
          put: (addr, account) => {
            if (!accounts[addr]) {
              const cost = rent(account.data.length);
              if (balance < cost) throw new SimulatedFailure(NO_FUNDS_MESSAGE, ["Transfer: insufficient lamports"]);
              balance -= cost;
              account = { ...account, lamports: cost };
            }
            accounts[addr] = account;
          },
          log: (line) => logs.push(`Program log: ${line}`),
        };
        try {
          await program(ctx);
          logs.push(`Program ${ix.programAddress} consumed 3412 of 200000 compute units`, `Program ${ix.programAddress} success`);
        } catch (e) {
          state.balances[payer] = afterFee;
          save(opts, state);
          if (e instanceof SimulatedFailure) {
            logs.push(...e.logs);
            if (e.message === NO_FUNDS_MESSAGE) throw new TxError(NO_FUNDS_MESSAGE, logs, "no_funds");
            throw new TxError(e.message, logs, "failed");
          }
          throw e;
        }
      }

      state.accounts = accounts;
      state.balances[payer] = balance;
      save(opts, state);
      return { signature: fakeSignature(), logs };
    },
  };
}
