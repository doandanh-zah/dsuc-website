import type { RouteContext, RouteHandler } from "../../routes/types.ts";
import { agentAccessConfig, type AgentAccessConfig } from "./config.ts";
import { handleMcp, type McpOptions } from "./mcp.ts";
import { createAgentConnectionsHandler, handleOAuthPublic, oauthPublicRoute, oauthRouteBudgets } from "./oauth.ts";
import { authenticateAccessToken, type AgentPrincipal } from "./store.ts";

export { oauthRouteBudgets };
export interface AgentAccess {
  config: AgentAccessConfig;
  /** Route label for per-route in-instance budgets, or null. */
  publicRoute(path: string, method: string): string | null;
  handlePublic(ctx: RouteContext): Promise<boolean>;
  authenticate(ctx: Pick<RouteContext, "db">, token: string): Promise<AgentPrincipal | null>;
  handleMcp(ctx: RouteContext, principal: AgentPrincipal, options: McpOptions): Promise<void>;
  /** Privy-authenticated consent hand-off and admin connection management. */
  connections: RouteHandler;
  /** Value for WWW-Authenticate on 401 responses from /mcp. */
  challenge(invalidToken: boolean): string;
}

export function createAgentAccess(config: AgentAccessConfig = agentAccessConfig()): AgentAccess {
  return {
    config,
    publicRoute: oauthPublicRoute,
    handlePublic: (ctx) => handleOAuthPublic(ctx, config),
    authenticate: (ctx, token) => authenticateAccessToken(ctx.db, config, token),
    handleMcp: (ctx, principal, options) => handleMcp(ctx, principal, options, config),
    connections: createAgentConnectionsHandler(config),
    challenge: (invalidToken) =>
      `Bearer ${invalidToken ? 'error="invalid_token", ' : ""}resource_metadata="${config.issuer}/.well-known/oauth-protected-resource"`,
  };
}

let shared: AgentAccess | undefined;
/** Lazily built from the environment so importing the app never needs configuration. */
export function defaultAgentAccess(): AgentAccess {
  return (shared ??= createAgentAccess());
}
