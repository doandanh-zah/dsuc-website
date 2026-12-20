/// <reference types="@cloudflare/workers-types" />
import { handleAsNodeRequest } from "cloudflare:node";
import { AsyncLocalStorage } from "node:async_hooks";
import { createServer } from "node:http";
import { createAccountStore } from "./accounts.ts";
import { createApp } from "./app.ts";
import { makePool, type Database } from "./db.ts";
import { createPrivyIdentityVerifier } from "./identity.ts";
import type { RouteDatabase } from "./routes/types.ts";
import { configuredOrigins } from "./security.ts";
import { createPostgresRateGate } from "./shared-rate-limit.ts";

interface WorkerEnv {
  HYPERDRIVE?: Hyperdrive;
}

interface RequestScope {
  pool: Database;
  task?: Promise<void>;
}

const requestScope = new AsyncLocalStorage<RequestScope>();
function currentRequest() {
  const scope = requestScope.getStore();
  if (!scope) throw new Error("API request context is unavailable");
  return scope;
}

// Keep the app's ingress limits per isolate. PostgreSQL sockets belong to one
// Worker invocation and must never be reused by another request.
const database: RouteDatabase = {
  query: (sql, values) => currentRequest().pool.query(sql, values),
  connect: () => currentRequest().pool.connect(),
};

const apiPort = 4000;

function startServer(appId: string, appSecret: string, corsOrigins: Set<string>) {
  const app = createApp(database, {
    identity: createPrivyIdentityVerifier({ appId, appSecret }),
    accounts: createAccountStore(database),
    corsOrigins,
  }, { database, hardening: { sharedRateLimit: createPostgresRateGate(database) } });
  const server = createServer((req, res) => {
    const scope = currentRequest();
    scope.task = app(req, res);
  });
  server.listen(apiPort);
}

let started = false;

async function serve(request: Request, env: WorkerEnv, ctx: ExecutionContext): Promise<Response> {
  const { DATABASE_URL, PRIVY_APP_ID, PRIVY_APP_SECRET, CORS_ORIGINS } = process.env;
  const connection = env.HYPERDRIVE?.connectionString ?? DATABASE_URL;
  try {
    const corsOrigins = configuredOrigins(CORS_ORIGINS);
    if (!connection || !PRIVY_APP_ID || !PRIVY_APP_SECRET || !corsOrigins.size) {
      throw new Error("Missing API configuration");
    }
    const pool = makePool(connection, { max: 1 }, env.HYPERDRIVE ? "hyperdrive" : "native");
    pool.on("error", () => console.error("API database connection failed"));
    const scope: RequestScope = { pool };
    if (!started) {
      startServer(PRIVY_APP_ID, PRIVY_APP_SECRET, corsOrigins);
      started = true;
    }
    try {
      return await requestScope.run(scope, () => handleAsNodeRequest(apiPort, request));
    } finally {
      ctx.waitUntil((async () => {
        try {
          await scope.task;
        } finally {
          await pool.end();
        }
      })());
    }
  } catch {
    console.error("API request failed in Worker");
    return Response.json(
      { error: { code: "service_unavailable", message: "Service unavailable" } },
      { status: 503, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } },
    );
  }
}

const scheduledJobs = [
  ["/internal/social/publish", "SOCIAL_CRON_SECRET"],
  ["/internal/meet/tick", "MEET_CRON_SECRET"],
  ["/internal/email/tick", "EMAIL_CRON_SECRET"],
] as const;

export default {
  fetch(request: Request, env: WorkerEnv, ctx: ExecutionContext) {
    return serve(request, env, ctx);
  },
  async scheduled(_event: ScheduledController, env: WorkerEnv, ctx: ExecutionContext) {
    const failed: string[] = [];
    for (const [path, secretName] of scheduledJobs) {
      const secret = (process.env[secretName] || process.env.CRON_SECRET || "").trim();
      if (!secret) {
        failed.push(path);
        continue;
      }
      const request = new Request(new URL(path, "https://api.dsuc.website"), {
        method: "POST",
        headers: { Host: "api.dsuc.website", Authorization: `Bearer ${secret}` },
      });
      const response = await serve(request, env, ctx);
      await response.arrayBuffer();
      if (!response.ok) failed.push(path);
    }
    if (failed.length) throw new Error(`Scheduled API jobs failed: ${failed.join(", ")}`);
  },
} satisfies ExportedHandler<WorkerEnv>;
