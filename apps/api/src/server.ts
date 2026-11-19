import { createApp } from "./app.ts";
import { createHttpServer } from "./http-server.ts";
import { createAccountStore } from "./accounts.ts";
import { makePool } from "./db.ts";
import { createPrivyIdentityVerifier } from "./identity.ts";
import { configuredOrigins } from "./security.ts";

const portValue = Number(process.env.PORT ?? "4000");
if (!Number.isInteger(portValue) || portValue < 1 || portValue > 65535) {
  throw new Error("PORT must be a valid TCP port");
}

const appId = process.env.PRIVY_APP_ID;
const appSecret = process.env.PRIVY_APP_SECRET;
if (!appId || !appSecret) {
  throw new Error("PRIVY_APP_ID and PRIVY_APP_SECRET must be configured");
}
const corsOrigins = configuredOrigins(process.env.CORS_ORIGINS);
if (!corsOrigins.size && process.env.NODE_ENV !== "test") {
  throw new Error("CORS_ORIGINS must contain approved Frontend origins");
}

const pool = makePool();
const server = createHttpServer(createApp(pool, {
  identity: createPrivyIdentityVerifier({ appId, appSecret }),
  accounts: createAccountStore(pool),
  corsOrigins
}, { database: pool }));
server.listen(portValue, "0.0.0.0", () => {
  process.stdout.write("API listening on configured port\n");
  process.stdout.write("Rate limits are per instance; forwarded client headers are untrusted and proxy peers share transport budgets.\n");
});
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  const deadline = setTimeout(() => {
    server.closeAllConnections();
    process.exit(1);
  }, 10_000);
  deadline.unref();
  try {
    await Promise.all([
      new Promise<void>((resolve, reject) => server.close(cause => cause ? reject(cause) : resolve())),
      pool.end()
    ]);
  } catch {
    process.stderr.write("API shutdown did not complete cleanly\n");
    process.exitCode = 1;
  } finally { clearTimeout(deadline); }
}
process.once("SIGTERM", () => { void stop(); });
process.once("SIGINT", () => { void stop(); });
