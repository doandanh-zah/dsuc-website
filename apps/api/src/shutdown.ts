import type { Server } from "node:http";

export class ShutdownTimeoutError extends Error {
  constructor() { super("API shutdown deadline exceeded"); }
}

/**
 * Drain HTTP before ending DB admissions: an active request may await a grader
 * before its second transaction. The 25s default leaves headroom below Render
 * Free's 30s termination window. It cannot guarantee a 30s submission completes
 * during shutdown. Longer grader grace requires verified provider support and
 * approval; see docs/BE-FREE-DEPLOYMENT.md before changing this default.
 */
export async function drainServer(server: Server, pool: { end(): Promise<void> }, timeoutMs = 25_000): Promise<void> {
  if (!Number.isSafeInteger(timeoutMs) || timeoutMs < 1) throw new Error("Invalid shutdown deadline");
  let expired = false;
  let timer: ReturnType<typeof setTimeout>;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      expired = true;
      server.closeAllConnections();
      reject(new ShutdownTimeoutError());
    }, timeoutMs);
  });
  const drain = (async () => {
    await new Promise<void>((resolve, reject) => server.close(cause => cause ? reject(cause) : resolve()));
    if (!expired) await pool.end();
  })();
  try { await Promise.race([drain, deadline]); }
  finally { clearTimeout(timer!); }
}
