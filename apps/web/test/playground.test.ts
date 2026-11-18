import vm from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createKeyPairSignerFromPrivateKeyBytes } from "@solana/kit";
import { mockPlaygroundFetch, MOCK_EXERCISE_ID, COUNTER_IDL, COUNTER_PROGRAM_ID } from "@/lib/api/mock-playground";
import { createMockPlaygroundChain } from "@/lib/api/mock-playground-chain";
import { createBridge, type TxRecord } from "@/lib/playground/bridge";
import { addressCodec, devnetRpcUrl, DEVNET_RPC_URL, createDevnetChain, TxError } from "@/lib/playground/chain";
import { compileFiles } from "@/lib/playground/compile";
import { draftKey, readDraft, writeDraft } from "@/lib/playground/drafts";
import { parseExercise, requiredProgress, safePath, submissionFiles, type Exercise } from "@/lib/playground/exercise";
import { buildInstruction, decodeAccount, encodeAccount, parseIdl, parseProgramError } from "@/lib/playground/idl";
import { RUNTIME_SOURCE, SANDBOX_CSP, sandboxDocument } from "@/lib/playground/runtime";
import { runInSandbox, type RunRequest, type SandboxEnv } from "@/lib/playground/sandbox";
import { parseCommand } from "@/lib/playground/terminal";
import { createPlaygroundWallet, loadPlaygroundWallet, walletStorageKey } from "@/lib/playground/wallet";

function memoryStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    map: m,
  };
}

function mockExercise(): Exercise {
  const ex = parseExercise(mockPlaygroundFetch("GET", `/exercises/${MOCK_EXERCISE_ID}`));
  if (!ex) throw new Error("mock exercise does not parse");
  return ex;
}

/** Runs the sandbox runtime (worker scope) in a Node vm, wired to the page side through fake postMessage (the iframe relay is skipped). */
type Handler = (e: { source: unknown; data: unknown }) => void;

function vmSandboxEnv(opts: { hang?: boolean } = {}): SandboxEnv & { destroyed: number; hostHandlers: Set<Handler> } {
  const env = {
    destroyed: 0,
    hostHandlers: new Set<(e: { source: unknown; data: unknown }) => void>(),
    createFrame(srcdoc: string) {
      expect(srcdoc).toContain(SANDBOX_CSP);
      const frameListeners: ((e: { source: unknown; data: unknown }) => void)[] = [];
      const parent = {
        postMessage: (data: unknown) =>
          queueMicrotask(() => env.hostHandlers.forEach((h) => h({ source: frameWindow, data: structuredClone(data) }))),
      };
      const frameWindow = {
        postMessage: (data: unknown) =>
          queueMicrotask(() => frameListeners.forEach((l) => l({ source: parent, data: structuredClone(data) }))),
      };
      if (!opts.hang) {
        const context = vm.createContext({
          setTimeout,
          clearTimeout,
          queueMicrotask,
          console: { log() {}, info() {}, warn() {}, error() {}, debug() {} },
          Uint8Array,
          TextEncoder,
        });
        // Worker scope: `self`, a global postMessage to the iframe relay, message events without source.
        context.self = context;
        context.postMessage = (data: unknown) => parent.postMessage(data);
        context.addEventListener = (type: string, fn: (e: { source: unknown; data: unknown }) => void) => {
          if (type === "message") frameListeners.push(fn);
        };
        vm.runInContext(RUNTIME_SOURCE, context);
      }
      return {
        source: frameWindow,
        post: (m: unknown) => frameWindow.postMessage(m),
        destroy: () => {
          env.destroyed++;
          frameListeners.length = 0;
        },
      };
    },
    listen(handler: (e: { source: unknown; data: unknown }) => void) {
      env.hostHandlers.add(handler);
      return () => env.hostHandlers.delete(handler);
    },
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
    clearTimeout: (id: unknown) => clearTimeout(id as ReturnType<typeof setTimeout>),
  };
  return env;
}

async function signer() {
  return createKeyPairSignerFromPrivateKeyBytes(new Uint8Array(32).fill(7));
}

function request(ex: Exercise, files: Record<string, string>, mode: "test" | "start", wallet: string): RunRequest {
  const { modules, errors } = compileFiles(Object.entries(files).map(([path, content]) => ({ path, content })));
  expect(errors).toEqual([]);
  return {
    mode,
    modules,
    entry: ex.entry,
    testFiles: ex.test_files,
    sdk: {
      wallet,
      programId: ex.program.id,
      idl: { instructions: ex.program.idl.instructions.map((i) => ({ name: i.name })), accounts: ex.program.idl.accounts },
    },
  };
}

const SOLUTION = `import { AnchorError, program, wallet } from "@dsuc/playground";
export async function incrementCounter(counter: string) {
  try {
    const signature = await program.methods.increment().accounts({ counter, authority: wallet.publicKey }).rpc();
    return { ok: true as const, signature };
  } catch (err) {
    if (err instanceof AnchorError && err.code === "CounterFull") return { ok: false as const, error: "CounterFull" as const };
    throw err;
  }
}
`;

describe("terminal", () => {
  it("parses supported commands", () => {
    expect(parseCommand("npm test")).toEqual({ kind: "test" });
    expect(parseCommand("  npm   run test ")).toEqual({ kind: "test" });
    expect(parseCommand("npm start")).toEqual({ kind: "start" });
    expect(parseCommand("solana airdrop 1")).toEqual({ kind: "airdrop", sol: 1 });
    expect(parseCommand("solana airdrop 0,5")).toEqual({ kind: "airdrop", sol: 0.5 });
    expect(parseCommand("solana airdrop")).toEqual({ kind: "airdrop", sol: 1 });
    expect(parseCommand("solana balance")).toEqual({ kind: "balance" });
    expect(parseCommand("clear")).toEqual({ kind: "clear" });
    expect(parseCommand("help")).toEqual({ kind: "help" });
    expect(parseCommand("   ")).toEqual({ kind: "empty" });
  });

  it("refuses everything else with a hint", () => {
    for (const line of ["rm -rf /", "solana airdrop 5", "solana airdrop -1", "solana airdrop 1 SomeoneElse", "npm install", "anchor build"]) {
      expect(parseCommand(line).kind).toBe("error");
    }
  });
});

describe("devnet only", () => {
  it("never uses a mainnet RPC override", () => {
    expect(devnetRpcUrl(undefined)).toBe(DEVNET_RPC_URL);
    expect(devnetRpcUrl("https://api.mainnet-beta.solana.com")).toBe(DEVNET_RPC_URL);
    expect(devnetRpcUrl("http://insecure.example")).toBe(DEVNET_RPC_URL);
    expect(devnetRpcUrl("https://devnet.helius-rpc.com/?api-key=x")).toBe("https://devnet.helius-rpc.com/?api-key=x");
  });

  it("refuses to send when the RPC genesis hash is not devnet", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d" })));
    const chain = createDevnetChain("https://rpc.example", fetchImpl);
    await expect(chain.send([], await signer())).rejects.toMatchObject({ reason: "not_devnet" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});

describe("playground wallet", () => {
  it("is generated once per user and restored from storage", async () => {
    const s = memoryStorage();
    const a = await loadPlaygroundWallet("did:privy:alice", s);
    const again = await loadPlaygroundWallet("did:privy:alice", s);
    const bob = await loadPlaygroundWallet("did:privy:bob", s);
    expect(again.address).toBe(a.address);
    expect(bob.address).not.toBe(a.address);
    expect(s.map.has(walletStorageKey("did:privy:alice"))).toBe(true);
  });

  it("can be replaced by a new wallet", async () => {
    const s = memoryStorage();
    const a = await loadPlaygroundWallet("u", s);
    const b = await createPlaygroundWallet("u", s);
    expect(b.address).not.toBe(a.address);
    expect((await loadPlaygroundWallet("u", s)).address).toBe(b.address);
  });

  it("starts over when the stored value is broken", async () => {
    const s = memoryStorage();
    s.setItem(walletStorageKey("u"), "{nope");
    const w = await loadPlaygroundWallet("u", s);
    expect(w.address).toMatch(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/);
  });
});

describe("idl", () => {
  it("encodes instructions with the discriminator and borsh args", () => {
    const ix = buildInstruction(
      COUNTER_IDL,
      COUNTER_PROGRAM_ID,
      "initialize",
      [1n, 999],
      { counter: COUNTER_PROGRAM_ID, authority: COUNTER_PROGRAM_ID },
      addressCodec,
    );
    expect(Array.from(ix.data.slice(0, 8))).toEqual(COUNTER_IDL.instructions[0].discriminator);
    expect(Array.from(ix.data.slice(8))).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 231, 3, 0, 0, 0, 0, 0, 0]);
    expect(ix.accounts.map((a) => a.address)[2]).toBe("11111111111111111111111111111111");
    expect(() => buildInstruction(COUNTER_IDL, COUNTER_PROGRAM_ID, "increment", [], { counter: COUNTER_PROGRAM_ID }, addressCodec)).toThrow(
      /authority/,
    );
  });

  it("round-trips accounts and parses anchor errors", () => {
    const acc = COUNTER_IDL.accounts[0];
    const data = encodeAccount(acc, { authority: COUNTER_PROGRAM_ID, count: 1000n, bump: 254 }, addressCodec);
    expect(decodeAccount(COUNTER_IDL, "counter", data, addressCodec)).toEqual({ authority: COUNTER_PROGRAM_ID, count: 1000, bump: 254 });
    expect(
      parseProgramError(COUNTER_IDL, [
        "Program log: AnchorError thrown in programs/counter/src/lib.rs:24. Error Code: CounterFull. Error Number: 6000. Error Message: Counter đã đạt giới hạn 1000.",
      ]),
    ).toEqual({ code: "CounterFull", number: 6000, message: "Counter đã đạt giới hạn 1000" });
    expect(parseProgramError(COUNTER_IDL, ["Program x failed: custom program error: 0x1770"])?.code).toBe("CounterFull");
    expect(parseIdl({ instructions: [{ name: "x", discriminator: [1], accounts: [] }] })).toBeNull();
  });
});

describe("exercise contract", () => {
  it("parses the mock exercise and rejects unsafe paths", () => {
    const ex = mockExercise();
    expect(ex.files.find((f) => f.path.endsWith("lib.rs"))?.readonly).toBe(true);
    expect(ex.tests).toHaveLength(3);
    expect(safePath("../etc/passwd")).toBeNull();
    expect(safePath("/abs.ts")).toBeNull();
    expect(safePath("client/a.ts")).toBe("client/a.ts");
    expect(submissionFiles(ex, {})).not.toHaveProperty("programs/counter/src/lib.rs");
  });

  it("counts only the exercise's tests, by name", () => {
    const ex = mockExercise();
    expect(
      requiredProgress(ex, [
        { name: ex.tests[0].name, passed: true },
        { name: "test tự viết", passed: true },
        { name: ex.tests[1].name, passed: false },
      ]),
    ).toEqual({ passed: 1, total: 3 });
  });

  it("keeps drafts of editable files only", () => {
    const ex = mockExercise();
    const s = memoryStorage();
    const key = draftKey("u", ex.id);
    writeDraft(ex, key, { "client/counter.ts": "// mới", "programs/counter/src/lib.rs": "hack" }, 1, s);
    const d = readDraft(ex, key, s);
    expect(d.files["client/counter.ts"]).toBe("// mới");
    expect(d.files["programs/counter/src/lib.rs"]).toContain("declare_id!");
    expect(d.hints).toBe(1);
  });
});

describe("compile", () => {
  it("reports syntax errors with the line", () => {
    const r = compileFiles([{ path: "client/a.ts", content: "const x: number = ;\n" }]);
    expect(r.errors[0]).toMatchObject({ path: "client/a.ts", line: 1 });
  });
});

describe("sandbox", () => {
  afterEach(() => vi.useRealTimers());

  it("puts the runtime in a document whose CSP blocks the network", () => {
    const doc = sandboxDocument();
    expect(doc).toContain("default-src 'none'");
    expect(doc).not.toMatch(/connect-src/);
    expect(doc).toContain('type="text/plain" id="runtime"');
    expect(RUNTIME_SOURCE).not.toMatch(/<\/script/i);
  });

  it("stops a run that does not finish in time and removes the frame", async () => {
    vi.useFakeTimers();
    const env = vmSandboxEnv({ hang: true });
    const ex = mockExercise();
    const run = runInSandbox(request(ex, {}, "test", COUNTER_PROGRAM_ID), { handleCall: async () => null }, env, 15_000);
    await vi.advanceTimersByTimeAsync(15_000);
    const out = await run.promise;
    expect(out.status).toBe("timeout");
    expect(env.destroyed).toBe(1);
  });

  it("stops an infinite loop in user code (frame removed on timeout)", async () => {
    const env = vmSandboxEnv({ hang: true });
    const run = runInSandbox(
      { mode: "start", modules: {}, entry: "client/index.ts", testFiles: [], sdk: { wallet: "x", programId: "y", idl: { instructions: [], accounts: [] } } },
      { handleCall: async () => null },
      env,
      50,
    );
    expect((await run.promise).status).toBe("timeout");
    expect(env.destroyed).toBe(1);
  });

  it("ignores messages that do not come from its own frame", async () => {
    const env = vmSandboxEnv({ hang: true });
    const run = runInSandbox(
      { mode: "start", modules: {}, entry: "x.ts", testFiles: [], sdk: { wallet: "x", programId: "y", idl: { instructions: [], accounts: [] } } },
      { handleCall: async () => null },
      env,
      100,
    );
    env.hostHandlers.forEach((h) => h({ source: {}, data: { type: "done", ok: true, summary: null } }));
    expect((await run.promise).status).toBe("timeout");
  });

  it("can be cancelled", async () => {
    const env = vmSandboxEnv({ hang: true });
    const run = runInSandbox(
      { mode: "start", modules: {}, entry: "x.ts", testFiles: [], sdk: { wallet: "x", programId: "y", idl: { instructions: [], accounts: [] } } },
      { handleCall: async () => null },
      env,
    );
    run.cancel();
    expect((await run.promise).status).toBe("cancelled");
    expect(env.destroyed).toBe(1);
  });
});

describe("test runner + mock devnet (end to end)", () => {
  async function setup(airdrop = true) {
    const ex = mockExercise();
    const chain = createMockPlaygroundChain(null, 0);
    const wallet = await signer();
    if (airdrop) await chain.requestAirdrop(wallet.address, 1_000_000_000n);
    const txs: TxRecord[] = [];
    const handleCall = createBridge({ chain, signer: wallet, programId: ex.program.id, idl: ex.program.idl, onTransaction: (t) => txs.push(t) });
    const files = Object.fromEntries(ex.files.map((f) => [f.path, f.content]));
    return { ex, chain, wallet, txs, handleCall, files };
  }

  it("starter code passes 2 of 3 tests; the CounterFull case fails with a clear message", async () => {
    const { ex, wallet, handleCall, files, txs } = await setup();
    const out = await runInSandbox(request(ex, files, "test", wallet.address), { handleCall }, vmSandboxEnv()).promise;
    expect(out.status).toBe("done");
    expect(out.tests.map((t) => t.passed)).toEqual([true, false, true]);
    expect(out.tests[1].error).toMatch(/AnchorError: CounterFull \(6000\)/);
    expect(requiredProgress(ex, out.tests)).toEqual({ passed: 2, total: 3 });
    expect(txs.some((t) => !t.ok && t.instruction === "increment")).toBe(true);
  });

  it("a correct solution passes all tests", async () => {
    const { ex, wallet, handleCall, files } = await setup();
    const out = await runInSandbox(
      request(ex, { ...files, "client/counter.ts": SOLUTION }, "test", wallet.address),
      { handleCall },
      vmSandboxEnv(),
    ).promise;
    expect(out.tests.every((t) => t.passed)).toBe(true);
    expect(out.summary).toEqual({ passed: 3, failed: 0, total: 3 });
  });

  it("npm start runs main() and forwards console output", async () => {
    const { ex, wallet, handleCall, files } = await setup();
    const logs: string[] = [];
    const out = await runInSandbox(
      request(ex, { ...files, "client/counter.ts": SOLUTION }, "start", wallet.address),
      { handleCall, onLog: (_l, t) => logs.push(t) },
      vmSandboxEnv(),
    ).promise;
    expect(out.status).toBe("done");
    expect(logs.join("\n")).toMatch(/count = 1000[\s\S]*Dừng: CounterFull/);
  });

  it("without devnet SOL the tests fail and tell the user to airdrop", async () => {
    const { ex, wallet, handleCall, files } = await setup(false);
    const out = await runInSandbox(request(ex, files, "test", wallet.address), { handleCall }, vmSandboxEnv()).promise;
    expect(out.tests.every((t) => !t.passed)).toBe(true);
    expect(out.tests[0].error).toMatch(/airdrop/i);
  });

  it("refuses operations outside the bridge API", async () => {
    const { handleCall } = await setup();
    await expect(handleCall("signMessage", {})).rejects.toThrow(/không hỗ trợ/);
    await expect(handleCall("getBalance", { address: "not-an-address" })).rejects.toBeInstanceOf(TxError);
  });

  it("mock submission requires every test and marks the lesson question done", async () => {
    const store = memoryStorage();
    vi.stubGlobal("localStorage", store);
    try {
      const ex = mockExercise();
      const partial = mockPlaygroundFetch("POST", `/exercises/${ex.id}/submissions`, {
        body: JSON.stringify({ files: {}, client_results: [{ name: ex.tests[0].name, passed: true }] }),
      });
      expect(partial).toMatchObject({ accepted: false, passed: 1 });
      const ok = mockPlaygroundFetch("POST", `/exercises/${ex.id}/submissions`, {
        body: JSON.stringify({ files: {}, client_results: ex.tests.map((t) => ({ name: t.name, passed: true })) }),
      });
      expect(ok).toMatchObject({ accepted: true, passed: 3, total: 3 });
      expect(mockExercise().submission).toMatchObject({ passed: 3, total: 3 });
      const academy = JSON.parse(store.getItem("dsuc.mockAcademy") ?? "{}");
      expect(academy.answers["l-2-2"].q3.correct).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
