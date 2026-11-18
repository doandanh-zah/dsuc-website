import { sandboxDocument } from "./runtime";

// Page side of the sandbox: one fresh iframe per run, removed when the run ends, times out or is
// cancelled (removing the iframe stops any code still running in it, infinite loops included).

export const RUN_TIMEOUT_MS = 15_000;
export const PER_TEST_TIMEOUT_MS = 10_000;

export type SdkConfig = {
  wallet: string;
  programId: string;
  /** Names only: the sandbox builds program.methods / program.account from them. */
  idl: { instructions: { name: string }[]; accounts: { name: string }[] };
};

export type RunRequest = {
  mode: "test" | "start";
  modules: Record<string, string>;
  entry: string;
  testFiles: string[];
  sdk: SdkConfig;
};

export type TestOutcome = { name: string; passed: boolean; error: string | null; ms: number };

export type RunOutcome = {
  status: "done" | "error" | "timeout" | "cancelled";
  error: string | null;
  tests: TestOutcome[];
  summary: { passed: number; failed: number; total: number } | null;
};

export type LogLevel = "info" | "warn" | "error";

export type RunHandlers = {
  onLog?: (level: LogLevel, text: string) => void;
  onTestStart?: (name: string) => void;
  onTest?: (result: TestOutcome) => void;
  /** Answers an operation from the sandbox; throw (or reject) to send an error back. */
  handleCall: (op: string, args: unknown) => Promise<unknown>;
};

export type SandboxFrame = {
  /** The iframe's window: messages are accepted only when event.source is this object. */
  source: unknown;
  /** Posts to the iframe (target origin "*": a sandboxed iframe has an opaque origin). */
  post: (message: unknown) => void;
  destroy: () => void;
};

export type SandboxEnv = {
  createFrame: (srcdoc: string) => SandboxFrame;
  /** Subscribes to messages posted to the page; returns an unsubscribe function. */
  listen: (handler: (event: { source: unknown; data: unknown }) => void) => () => void;
  setTimeout: (fn: () => void, ms: number) => unknown;
  clearTimeout: (id: unknown) => void;
};

/** Browser implementation: a hidden iframe with sandbox="allow-scripts" only. */
export function browserSandboxEnv(): SandboxEnv {
  return {
    createFrame(srcdoc) {
      const iframe = document.createElement("iframe");
      // allow-scripts only: no allow-same-origin (opaque origin, no storage or cookies),
      // no allow-top-navigation, no allow-popups, no allow-forms.
      iframe.setAttribute("sandbox", "allow-scripts");
      iframe.setAttribute("aria-hidden", "true");
      iframe.setAttribute("tabindex", "-1");
      iframe.title = "Playground sandbox";
      iframe.style.cssText = "position:fixed;width:0;height:0;border:0;opacity:0;pointer-events:none;";
      iframe.srcdoc = srcdoc;
      document.body.appendChild(iframe);
      const win = iframe.contentWindow;
      return {
        source: win,
        post: (m) => win?.postMessage(m, "*"),
        destroy: () => iframe.remove(),
      };
    },
    listen(handler) {
      const fn = (e: MessageEvent) => handler({ source: e.source, data: e.data });
      window.addEventListener("message", fn);
      return () => window.removeEventListener("message", fn);
    },
    setTimeout: (fn, ms) => window.setTimeout(fn, ms),
    clearTimeout: (id) => window.clearTimeout(id as number),
  };
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Serializable error for the sandbox (Error objects lose their extra fields in postMessage). */
export function toWireError(e: unknown): Record<string, unknown> {
  if (isRecord(e) && typeof e.message === "string") {
    const out: Record<string, unknown> = { name: typeof e.name === "string" ? e.name : "Error", message: e.message };
    for (const k of ["code", "number", "errorMessage", "logs", "signature"]) if (k in e) out[k] = e[k];
    return out;
  }
  return { name: "Error", message: String(e) };
}

/**
 * Runs `req` in a new sandbox. Messages are accepted only from that iframe's window, and only
 * while the run is live. The returned `cancel` stops the run at once.
 */
export function runInSandbox(
  req: RunRequest,
  handlers: RunHandlers,
  env: SandboxEnv = browserSandboxEnv(),
  timeoutMs = RUN_TIMEOUT_MS,
): { promise: Promise<RunOutcome>; cancel: () => void } {
  const tests: TestOutcome[] = [];
  let finish: (o: Omit<RunOutcome, "tests">) => void = () => {};
  let live = true;

  const promise = new Promise<RunOutcome>((resolve) => {
    finish = (o) => {
      if (!live) return;
      live = false;
      env.clearTimeout(timer);
      unlisten();
      frame.destroy();
      resolve({ ...o, tests });
    };
  });

  const frame = env.createFrame(sandboxDocument());
  const reply = (m: Record<string, unknown>) => {
    if (live) frame.post(m);
  };

  const unlisten = env.listen(({ source: from, data }) => {
    if (!live || from !== frame.source || from == null || !isRecord(data)) return;
    switch (data.type) {
      case "ready":
        reply({ type: "run", ...req, perTestMs: PER_TEST_TIMEOUT_MS });
        break;
      case "log":
        handlers.onLog?.(data.level === "warn" || data.level === "error" ? data.level : "info", String(data.text ?? ""));
        break;
      case "test-start":
        handlers.onTestStart?.(String(data.name ?? ""));
        break;
      case "test": {
        const t: TestOutcome = {
          name: String(data.name ?? ""),
          passed: data.passed === true,
          error: typeof data.error === "string" ? data.error : null,
          ms: typeof data.ms === "number" ? data.ms : 0,
        };
        tests.push(t);
        handlers.onTest?.(t);
        break;
      }
      case "call": {
        const id = data.id;
        const op = String(data.op ?? "");
        Promise.resolve()
          .then(() => handlers.handleCall(op, data.args))
          .then(
            (value) => reply({ type: "reply", id, ok: true, value }),
            (e) => reply({ type: "reply", id, ok: false, error: toWireError(e) }),
          );
        break;
      }
      case "done": {
        const s = isRecord(data.summary) ? data.summary : null;
        finish({
          status: data.ok === true ? "done" : "error",
          error: typeof data.error === "string" ? data.error : null,
          summary: s
            ? { passed: Number(s.passed) || 0, failed: Number(s.failed) || 0, total: Number(s.total) || 0 }
            : null,
        });
        break;
      }
    }
  });

  const timer = env.setTimeout(
    () => finish({ status: "timeout", error: `Chạy quá ${Math.round(timeoutMs / 1000)} giây, đã dừng.`, summary: null }),
    timeoutMs,
  );

  return { promise, cancel: () => finish({ status: "cancelled", error: "Đã dừng.", summary: null }) };
}
