"use client";

import type { KeyPairSigner } from "@solana/kit";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api/client";
import { useSession } from "@/lib/auth/session";
import { API_MOCK } from "@/lib/env";
import { createBridge, type TxRecord } from "@/lib/playground/bridge";
import { LAMPORTS_PER_SOL, createDevnetChain, formatSol, type PlaygroundChain } from "@/lib/playground/chain";
import { draftKey, readDraft, templateFiles, writeDraft } from "@/lib/playground/drafts";
import {
  EXERCISE_PATHS,
  parseSubmissionResult,
  requiredProgress,
  submissionFiles,
  type Exercise,
  type ExerciseSubmission,
} from "@/lib/playground/exercise";
import { runInSandbox, type TestOutcome } from "@/lib/playground/sandbox";
import { HELP_LINES, commandLine, parseCommand } from "@/lib/playground/terminal";
import { createPlaygroundWallet, loadPlaygroundWallet } from "@/lib/playground/wallet";

export type TermKind = "cmd" | "out" | "ok" | "err" | "warn" | "dim";
export type TermLine = { id: number; kind: TermKind; text: string };
export type RunKind = "test" | "start" | "airdrop";
export type TestRow = { name: string; state: "idle" | "running" | "passed" | "failed"; error: string | null };

const MAX_LINES = 400;

async function makeChain(): Promise<PlaygroundChain> {
  if (API_MOCK) {
    const { createMockPlaygroundChain } = await import("@/lib/api/mock-playground-chain");
    return createMockPlaygroundChain();
  }
  return createDevnetChain();
}

export function usePlayground(exercise: Exercise) {
  const session = useSession();
  const userId = session.privyDid ?? "anonymous";
  const key = draftKey(userId, exercise.id);

  const initial = useMemo(() => readDraft(exercise, key), [exercise, key]);
  const [files, setFiles] = useState<Record<string, string>>(initial.files);
  const [hints, setHints] = useState(initial.hints);
  const firstFile = exercise.files.find((f) => !f.readonly)?.path ?? exercise.files[0].path;
  const [openTabs, setOpenTabs] = useState<string[]>(() =>
    [firstFile, ...exercise.test_files, exercise.files.find((f) => f.readonly)?.path].filter(
      (p, i, all): p is string => !!p && all.indexOf(p) === i,
    ),
  );
  const [active, setActive] = useState(firstFile);

  const [lines, setLines] = useState<TermLine[]>([
    { id: 0, kind: "dim", text: `Playground · devnet · chương trình ${exercise.program.name} (${exercise.program.id})` },
    { id: 1, kind: "dim", text: "Gõ help để xem lệnh. Test: npm test · Chạy client: npm start." },
  ]);
  const lineId = useRef(2);
  const [tests, setTests] = useState<TestOutcome[] | null>(null);
  const [runningTest, setRunningTest] = useState<string | null>(null);
  const [testedFiles, setTestedFiles] = useState<string | null>(null);
  const [txs, setTxs] = useState<TxRecord[]>([]);
  const [running, setRunning] = useState<RunKind | null>(null);
  const cancelRef = useRef<(() => void) | null>(null);

  const [signer, setSigner] = useState<KeyPairSigner | null>(null);
  const [chain, setChain] = useState<PlaygroundChain | null>(null);
  const [balance, setBalance] = useState<bigint | null>(null);
  const [walletError, setWalletError] = useState<string | null>(null);

  const [submission, setSubmission] = useState<ExerciseSubmission | null>(exercise.submission);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const print = useCallback((kind: TermKind, text: string) => {
    const rows = text.split("\n").map((t) => ({ id: lineId.current++, kind, text: t }));
    setLines((prev) => [...prev, ...rows].slice(-MAX_LINES));
  }, []);

  // ---- wallet + chain ----
  const refreshBalance = useCallback(async (c = chain, s = signer) => {
    if (!c || !s) return null;
    try {
      const b = await c.getBalance(s.address);
      setBalance(b);
      setWalletError(null);
      return b;
    } catch (e) {
      setWalletError(e instanceof Error ? e.message : "Không đọc được số dư.");
      return null;
    }
  }, [chain, signer]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadPlaygroundWallet(userId), makeChain()]).then(
      async ([s, c]) => {
        if (cancelled) return;
        setSigner(s);
        setChain(c);
        try {
          const b = await c.getBalance(s.address);
          if (!cancelled) setBalance(b);
        } catch (e) {
          if (!cancelled) setWalletError(e instanceof Error ? e.message : "Không đọc được số dư.");
        }
      },
      (e: unknown) => {
        if (!cancelled) setWalletError(e instanceof Error ? e.message : "Không tạo được ví playground.");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const newWallet = useCallback(async () => {
    const s = await createPlaygroundWallet(userId);
    setSigner(s);
    setBalance(null);
    print("dim", `Đã tạo ví playground mới: ${s.address}`);
    if (chain) void refreshBalance(chain, s);
  }, [userId, chain, print, refreshBalance]);

  // ---- files ----
  useEffect(() => {
    const t = setTimeout(() => writeDraft(exercise, key, files, hints), 400);
    return () => clearTimeout(t);
  }, [exercise, key, files, hints]);

  const editFile = useCallback(
    (path: string, content: string) => {
      if (exercise.files.find((f) => f.path === path)?.readonly) return;
      setFiles((prev) => (prev[path] === content ? prev : { ...prev, [path]: content }));
    },
    [exercise],
  );

  const openFile = useCallback((path: string) => {
    setOpenTabs((prev) => (prev.includes(path) ? prev : [...prev, path]));
    setActive(path);
  }, []);

  const closeTab = useCallback(
    (path: string) => {
      setOpenTabs((prev) => {
        if (prev.length <= 1) return prev;
        const next = prev.filter((p) => p !== path);
        if (active === path) setActive(next[Math.max(0, prev.indexOf(path) - 1)]);
        return next;
      });
    },
    [active],
  );

  const resetFiles = useCallback(() => {
    setFiles(templateFiles(exercise));
    setTests(null);
    setTestedFiles(null);
    print("dim", "Đã khôi phục file mẫu.");
  }, [exercise, print]);

  const modified = useMemo(
    () => new Set(exercise.files.filter((f) => !f.readonly && files[f.path] !== f.content).map((f) => f.path)),
    [exercise, files],
  );

  // ---- running code ----
  const snapshot = useMemo(() => JSON.stringify(files), [files]);

  const runCode = useCallback(
    async (mode: "test" | "start") => {
      if (running) {
        print("warn", "Đang chạy, đợi xong hoặc bấm Dừng.");
        return;
      }
      if (!chain || !signer) {
        print("err", walletError ?? "Ví playground đang khởi tạo, thử lại sau giây lát.");
        return;
      }
      setRunning(mode);
      const filesAtRun = snapshot;
      try {
        const { compileFiles } = await import("@/lib/playground/compile");
        const { modules, errors } = compileFiles(exercise.files.map((f) => ({ path: f.path, content: files[f.path] ?? f.content })));
        if (errors.length) {
          for (const e of errors) print("err", `Lỗi cú pháp ở ${e.path}${e.line ? `:${e.line}` : ""}: ${e.message}`);
          if (mode === "test") setTests([]);
          return;
        }
        if (mode === "test") {
          setTests([]);
          setRunningTest(null);
        }
        const handleCall = createBridge({
          chain,
          signer,
          programId: exercise.program.id,
          idl: exercise.program.idl,
          onTransaction: (tx) => setTxs((prev) => [tx, ...prev].slice(0, 50)),
        });
        const run = runInSandbox(
          {
            mode,
            modules,
            entry: exercise.entry,
            testFiles: exercise.test_files,
            sdk: {
              wallet: signer.address,
              programId: exercise.program.id,
              idl: {
                instructions: exercise.program.idl.instructions.map((i) => ({ name: i.name })),
                accounts: exercise.program.idl.accounts.map((a) => ({ name: a.name })),
              },
            },
          },
          {
            handleCall,
            onLog: (level, text) => print(level === "error" ? "err" : level === "warn" ? "warn" : "out", text),
            onTestStart: (name) => setRunningTest(name),
            onTest: (t) => {
              setTests((prev) => [...(prev ?? []), t]);
              print(t.passed ? "ok" : "err", t.passed ? `✓ ${t.name}` : `✗ ${t.name} — ${t.error ?? "lỗi"}`);
            },
          },
        );
        cancelRef.current = run.cancel;
        const out = await run.promise;
        if (out.status === "timeout" || out.status === "cancelled") print("warn", out.error ?? "Đã dừng.");
        else if (out.status === "error") print("err", out.error ?? "Lỗi khi chạy.");
        if (mode === "test") {
          const failed = out.tests.filter((t) => !t.passed).length;
          print("dim", `${out.tests.length - failed} passed · ${failed} failed`);
          setTestedFiles(filesAtRun);
        } else if (out.status === "done") {
          print("dim", "Xong.");
        }
      } finally {
        cancelRef.current = null;
        setRunningTest(null);
        setRunning(null);
        void refreshBalance();
      }
    },
    [running, chain, signer, walletError, snapshot, exercise, files, print, refreshBalance],
  );

  const stop = useCallback(() => cancelRef.current?.(), []);

  const airdrop = useCallback(
    async (sol = 1) => {
      if (running) {
        print("warn", "Đang chạy, đợi xong hoặc bấm Dừng.");
        return;
      }
      if (!chain || !signer) return;
      setRunning("airdrop");
      try {
        await chain.requestAirdrop(signer.address, BigInt(Math.round(sol * 1e9)));
        const b = await refreshBalance();
        print("ok", `Đã nhận ${sol} SOL devnet. Số dư: ${b === null ? "?" : formatSol(b)} SOL`);
      } catch (e) {
        print("err", e instanceof Error ? e.message : "Airdrop lỗi.");
      } finally {
        setRunning(null);
      }
    },
    [running, chain, signer, refreshBalance, print],
  );

  const clearTerminal = useCallback(() => setLines([]), []);

  /** Runs a terminal line (also used by the toolbar buttons, which echo their command). */
  const exec = useCallback(
    async (line: string) => {
      print("cmd", `$ ${line}`);
      const cmd = parseCommand(line);
      switch (cmd.kind) {
        case "empty":
          return;
        case "help":
          print("out", HELP_LINES.join("\n"));
          return;
        case "clear":
          clearTerminal();
          return;
        case "error":
          print("err", cmd.message);
          return;
        case "test":
        case "start":
          await runCode(cmd.kind);
          return;
        case "airdrop":
          await airdrop(cmd.sol);
          return;
        case "address":
          print("out", signer?.address ?? "Ví đang khởi tạo.");
          return;
        case "balance": {
          const b = await refreshBalance();
          print("out", b === null ? "Không đọc được số dư." : `${formatSol(b, 4)} SOL (devnet)`);
          return;
        }
      }
    },
    [print, clearTerminal, runCode, airdrop, signer, refreshBalance],
  );

  const runTests = useCallback(() => exec(commandLine("test")), [exec]);
  const runClient = useCallback(() => exec(commandLine("start")), [exec]);
  const requestAirdrop = useCallback(() => exec(commandLine("airdrop", 1)), [exec]);

  // ---- grading ----
  const testRows: TestRow[] = exercise.tests.map(({ name }) => {
    const r = tests?.find((t) => t.name === name);
    if (r) return { name, state: r.passed ? "passed" : "failed", error: r.error };
    if (running === "test" && (runningTest === name || tests !== null)) return { name, state: "running", error: null };
    return { name, state: "idle", error: null };
  });
  const progress = requiredProgress(exercise, tests ?? []);
  const allPassed = progress.passed === progress.total;
  const stale = testedFiles !== null && testedFiles !== snapshot;
  const canSubmit = allPassed && !stale && !running && !submitting;

  const submit = useCallback(async () => {
    if (!canSubmit || !tests) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const raw = await apiFetch<unknown>(EXERCISE_PATHS.submissions(exercise.id), {
        method: "POST",
        body: JSON.stringify({
          files: submissionFiles(exercise, files),
          client_results: tests.map((t) => ({ name: t.name, passed: t.passed })),
        }),
      });
      const result = parseSubmissionResult(raw);
      if (!result) throw new Error("Phản hồi không hợp lệ.");
      if (!result.accepted) {
        setSubmitError(result.message ?? `Chưa đạt: ${result.passed}/${result.total} test.`);
        return;
      }
      setSubmission({ passed: result.passed, total: result.total, submitted_at: result.submitted_at });
      print("ok", `Đã nộp bài · ${result.passed}/${result.total} test.`);
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : "Nộp bài lỗi, thử lại.");
    } finally {
      setSubmitting(false);
    }
  }, [canSubmit, tests, exercise, files, print]);

  return {
    exercise,
    files,
    editFile,
    modified,
    openTabs,
    active,
    openFile,
    closeTab,
    setActive,
    resetFiles,
    hints,
    revealHint: () => setHints((h) => Math.min(exercise.hints.length, h + 1)),
    lines,
    clearTerminal,
    exec,
    tests,
    testRows,
    progress,
    allPassed,
    stale,
    txs,
    running,
    runTests,
    runClient,
    stop,
    wallet: {
      address: signer?.address ?? null,
      balance,
      balanceSol: balance === null ? null : Number(balance) / Number(LAMPORTS_PER_SOL),
      error: walletError,
      simulated: chain?.simulated ?? API_MOCK,
      requestAirdrop,
      newWallet,
      refresh: () => void refreshBalance(),
    },
    submission,
    submitting,
    submitError,
    canSubmit,
    submit,
  };
}

export type PlaygroundState = ReturnType<typeof usePlayground>;
