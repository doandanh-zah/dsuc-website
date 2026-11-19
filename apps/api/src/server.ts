import { createServer } from "node:http";
import { createApp } from "./app.ts";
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
const server = createServer(createApp(pool, {
  identity: createPrivyIdentityVerifier({ appId, appSecret }),
  accounts: createAccountStore(pool),
  corsOrigins
}, { database: pool }));
server.listen(portValue, "0.0.0.0", () => {
  process.stdout.write("API listening on configured port\n");
});
async function stop() {
  server.close();
  await pool.end();
}
process.once("SIGTERM", () => { void stop(); });
process.once("SIGINT", () => { void stop(); });
