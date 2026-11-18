// Simulated devnet for the Playground in mock mode: the sample counter program (same behaviour as
// programs/counter/src/lib.rs in ./mock-playground.ts). Loaded only by the Playground page.

import { addressCodec, type PlaygroundChain } from "@/lib/playground/chain";
import { findPda } from "@/lib/playground/bridge";
import { decodeFields, encodeAccount } from "@/lib/playground/idl";
import { createMockChain, SimulatedFailure, type ProgramSimulator } from "@/lib/playground/mock-chain";
import { COUNTER_IDL, COUNTER_MAX, COUNTER_PROGRAM_ID, MOCK_PLAYGROUND_CHAIN_KEY } from "./mock-playground";

const COUNTER_ACCOUNT = COUNTER_IDL.accounts[0];
const [IX_INIT, IX_INC] = COUNTER_IDL.instructions;

const sameBytes = (a: Uint8Array, b: number[]) => b.every((x, i) => a[i] === x);

function anchorFail(line: string, programId: string, code: string, number: number, message: string): never {
  throw new SimulatedFailure(`${code}: ${message}`, [
    `Program log: AnchorError ${line}. Error Code: ${code}. Error Number: ${number}. Error Message: ${message}.`,
    `Program ${programId} failed: custom program error: 0x${number.toString(16)}`,
  ]);
}

export const counterSimulator: ProgramSimulator = async (ctx) => {
  const { ix, programId } = ctx;
  if (sameBytes(ix.data, IX_INIT.discriminator)) {
    ctx.log("Instruction: Initialize");
    const args = decodeFields(IX_INIT.args, ix.data, addressCodec, 8);
    const [counter, authority] = ix.accounts.map((a) => a.address);
    const start = BigInt(args.start as number | bigint);
    const [pda, bump] = await findPda(
      [
        { kind: "utf8", value: "counter" },
        { kind: "address", value: authority },
        { kind: "u64", value: String(args.id) },
      ],
      programId,
    );
    if (pda !== counter) {
      anchorFail("caused by account: counter", programId, "ConstraintSeeds", 2006, "A seeds constraint was violated");
    }
    if (ctx.get(counter)) {
      throw new SimulatedFailure("Counter này đã tồn tại.", [
        `Allocate: account Address { address: ${counter}, base: None } already in use`,
        `Program ${programId} failed: custom program error: 0x0`,
      ]);
    }
    if (start > BigInt(COUNTER_MAX)) {
      anchorFail("thrown in programs/counter/src/lib.rs:13", programId, "CounterFull", 6000, "Counter đã đạt giới hạn 1000");
    }
    const data = encodeAccount(COUNTER_ACCOUNT, { authority, count: start, bump }, addressCodec);
    ctx.put(counter, { lamports: 0n, owner: programId, data });
    return;
  }
  if (sameBytes(ix.data, IX_INC.discriminator)) {
    ctx.log("Instruction: Increment");
    const [counter, authority] = ix.accounts.map((a) => a.address);
    const acc = ctx.get(counter);
    if (!acc || acc.owner !== programId) {
      anchorFail("caused by account: counter", programId, "AccountNotInitialized", 3012, "The program expected this account to be already initialized");
    }
    const state = decodeFields(COUNTER_ACCOUNT.fields, acc.data, addressCodec, 8);
    if (state.authority !== authority) {
      anchorFail("caused by account: counter", programId, "ConstraintHasOne", 2001, "A has one constraint was violated");
    }
    const count = BigInt(state.count as number | bigint);
    if (count >= BigInt(COUNTER_MAX)) {
      anchorFail("thrown in programs/counter/src/lib.rs:24", programId, "CounterFull", 6000, "Counter đã đạt giới hạn 1000");
    }
    ctx.put(counter, { ...acc, data: encodeAccount(COUNTER_ACCOUNT, { ...state, count: count + 1n }, addressCodec) });
    return;
  }
  throw new SimulatedFailure("Lệnh không có trong chương trình.", [
    `Program ${programId} failed: custom program error: 0x65`,
  ]);
};

/** Simulated devnet with the sample program deployed; state persists in localStorage. */
export function createMockPlaygroundChain(storage: Pick<Storage, "getItem" | "setItem"> | null = safeStorage(), latencyMs = 250): PlaygroundChain {
  return createMockChain({
    programs: { [COUNTER_PROGRAM_ID]: counterSimulator },
    storageKey: MOCK_PLAYGROUND_CHAIN_KEY,
    storage,
    latencyMs,
  });
}

function safeStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
