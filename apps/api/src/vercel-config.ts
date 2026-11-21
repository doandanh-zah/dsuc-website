import { configuredOrigins } from "./security.ts";

export interface VercelPilotConfig {
  databaseUrl: string;
  appId: string;
  appSecret: string;
  corsOrigins: ReadonlySet<string>;
}
/** No secret values appear in configuration errors. Both switches are mandatory. */
export function vercelPilotConfig(env: NodeJS.ProcessEnv): VercelPilotConfig {
  if (env.DSUC_VERCEL_PILOT !== "enabled" || env.NODEJS_HELPERS !== "0") {
    throw new Error("Vercel pilot is not explicitly configured");
  }
  const databaseUrl = env.DATABASE_URL,
    appId = env.PRIVY_APP_ID,
    appSecret = env.PRIVY_APP_SECRET;
  if (!databaseUrl || !appId || !appSecret)
    throw new Error("Vercel pilot configuration is incomplete");
  let corsOrigins: Set<string>;
  try {
    const database = new URL(databaseUrl);
    if (
      !["postgres:", "postgresql:"].includes(database.protocol) ||
      !database.hostname ||
      database.hash
    )
      throw new Error();
    corsOrigins = configuredOrigins(env.CORS_ORIGINS);
  } catch {
    throw new Error("Vercel pilot configuration is invalid");
  }
  if (!corsOrigins.size) throw new Error("Vercel pilot origins are required");
  return { databaseUrl, appId, appSecret, corsOrigins };
}
