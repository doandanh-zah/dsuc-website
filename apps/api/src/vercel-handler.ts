import { attachDatabasePool, waitUntil } from "@vercel/functions";
import { createApp, type AwaitableRequestListener } from "./app.ts";
import { createAccountStore } from "./accounts.ts";
import { makePool } from "./db.ts";
import { createPrivyIdentityVerifier } from "./identity.ts";
import { vercelPilotConfig, type VercelPilotConfig } from "./vercel-config.ts";
import { createPostgresRateGate } from "./shared-rate-limit.ts";

function initialize(config: VercelPilotConfig): AwaitableRequestListener {
  const identity = createPrivyIdentityVerifier({
    appId: config.appId,
    appSecret: config.appSecret,
  });
  const pool = createVercelPool(config.databaseUrl);
  return createApp(
    pool,
    {
      identity,
      accounts: createAccountStore(pool),
      corsOrigins: config.corsOrigins,
    },
    { database: pool, hardening: { sharedRateLimit: createPostgresRateGate(pool) } },
  );
}
export function createVercelPool(databaseUrl: string) {
  const pool = makePool(databaseUrl, {
    max: 1,
    idleTimeoutMillis: 5000,
    connectionTimeoutMillis: 5000,
  });
  pool.on("error", () => {
    process.stderr.write("Pilot database background connection failed\n");
  });
  attachDatabasePool(pool);
  return pool;
}
/** One lazily initialized app/pool per warm module, never a fleet-wide singleton. */
export function createVercelHandler(
  initializeApp: (
    config: VercelPilotConfig,
  ) => AwaitableRequestListener = initialize,
  env: NodeJS.ProcessEnv = process.env,
  hold: (task: Promise<void>) => void = waitUntil,
): AwaitableRequestListener {
  let app: AwaitableRequestListener | undefined;
  return async (req, res) => {
    let configured = false;
    try {
      // Check both switches on every invocation, including after initialization.
      const config = vercelPilotConfig(env);
      app ??= initializeApp(config);
      configured = true;
      // Preserve the original request URL, raw bytes, socket and headers verbatim.
      const task = app(req, res);
      // Also retain work after a response deadline ends the HTTP response.
      try {
        hold(task);
      } finally {
        await task;
      }
    } catch {
      if (res.destroyed || res.writableEnded) return;
      if (res.headersSent) {
        res.destroy();
        return;
      }
      const body = Buffer.from(
        JSON.stringify({
          error: {
            code: "service_unavailable",
            message: "Service unavailable",
          },
        }),
      );
      res.writeHead(configured ? 500 : 503, {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Length": String(body.length),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(body);
    }
  };
}
export const vercelHandler = createVercelHandler();
