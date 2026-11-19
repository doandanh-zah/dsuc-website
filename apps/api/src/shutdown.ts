import type { Server } from "node:http";

export class ShutdownTimeoutError extends Error {
  constructor() { super("API shutdown deadline exceeded"); }
}

/**
 * Drain HTTP before ending DB admissions: an active request may await a grader
 * before its second transaction. One 35s application grace covers the 30s
 * submission response budget. Providers can impose a shorter external deadline;
 * verify their configured termination grace separately before rollout.
 */
export async function drainServer(server: Server, pool: { end(): Promise<void> }, timeoutMs = 35_000): Promise<void> {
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
