import { randomBytes } from "node:crypto";

export const AGENT_SCOPE = "academy:write";

export interface AgentAccessConfig {
  /** OAuth issuer and API origin, e.g. https://api.dsuc.website (no trailing slash). */
  issuer: string;
  /** The protected resource: `${issuer}/mcp`. */
  resource: string;
  /** Admin consent page the authorize endpoint redirects to. */
  consentUrl: string;
  now: () => Date;
  randomBytes: (size: number) => Buffer;
  accessTtlMs: number;
  refreshTtlMs: number;
  codeTtlMs: number;
  requestTtlMs: number;
  maxClients: number;
  maxPendingRequests: number;
}

function origin(value: string, name: string): string {
  const url = new URL(value);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) ||
      url.origin !== value || url.username || url.password)
    throw new Error(`${name} must be an exact https origin (http only for loopback)`);
  return url.origin;
}

/** Base URLs come from configuration; the defaults are the production hosts. */
export function agentAccessConfig(
  env: NodeJS.ProcessEnv = process.env,
  overrides: Partial<AgentAccessConfig> = {},
): AgentAccessConfig {
  const issuer = origin(env.API_PUBLIC_URL?.trim() || "https://api.dsuc.website", "API_PUBLIC_URL");
  const admin = origin(env.ADMIN_APP_URL?.trim() || "https://admin.dsuc.website", "ADMIN_APP_URL");
  return {
    issuer,
    resource: `${issuer}/mcp`,
    consentUrl: `${admin}/oauth/consent`,
    now: () => new Date(),
    randomBytes: (size) => randomBytes(size),
    accessTtlMs: 60 * 60_000,
    refreshTtlMs: 30 * 24 * 60 * 60_000,
    codeTtlMs: 5 * 60_000,
    requestTtlMs: 10 * 60_000,
    maxClients: 5000,
    maxPendingRequests: 2000,
    ...overrides,
  };
}
