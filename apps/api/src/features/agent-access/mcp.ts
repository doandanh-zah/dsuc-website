import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ErrorCode, ListToolsRequestSchema, McpError } from "@modelcontextprotocol/sdk/types.js";
import type { RouteContext } from "../../routes/types.ts";
import { auditVia } from "../admin-users/audit.ts";
import { AdminInputError } from "../admin-users/common.ts";
import { ADMIN_SCOPE, scopeAllows, type AgentAccessConfig, type AgentScope } from "./config.ts";
import { BodyError, readJsonBody, sendJson } from "./http.ts";
import type { AgentPrincipal } from "./store.ts";
import { checkArguments, toolByName, toolsForScope } from "./tools.ts";

const academyInstructions =
  "Author and publish DSUC Academy courses. Typical flow: list_tracks, create_course, update_course (structure with client-generated UUIDs), " +
  "set_lesson_content per lesson, create_question / set_test_policy for quizzes and tests, validate_course, then publish_course. " +
  "Every write is audited under the administrator who granted this connection and labelled with your client name. Images must be https URLs.";

const adminInstructions =
  "Full DSUC Website Admin MCP server. You can manage everything an Admin can: Academy courses/tracks/questions/exercises/approvals, " +
  "users & pre-provisioned members (create_user by email auto-links on first Privy sign-in), role requests, departments, badges & awards, " +
  "landing site_stats & partners, Resend email broadcasts (list_email_broadcasts, preview_email_audience, send_email_broadcast), " +
  "allowlisted CRUD tables, audit log, and agent connections. " +
  "Every write enforces the granting administrator's live role/position and is audited with your client name.";

function instructionsFor(scope: AgentScope): string {
  return scope === ADMIN_SCOPE ? adminInstructions : academyInstructions;
}

export interface McpOptions {
  /** Spends the granting admin's expensive budget; true means a 429 was already sent. */
  spendExpensive(): Promise<boolean>;
}

const rpcError = (res: RouteContext["res"], status: number, code: number, message: string) =>
  sendJson(res, status, { jsonrpc: "2.0", error: { code, message }, id: null });

function toolFailure(e: unknown) {
  const body = e instanceof AdminInputError
    ? { error: { code: e.code, message: e.message, ...(e.field !== undefined ? { field: e.field } : {}) } }
    // Never leak SQL, stack traces or driver messages to an agent.
    : { error: { code: "service_unavailable", message: "Service unavailable" } };
  return { isError: true, content: [{ type: "text" as const, text: JSON.stringify(body) }] };
}

function buildServer(ctx: RouteContext, principal: AgentPrincipal, config: AgentAccessConfig) {
  const allowedTools = toolsForScope(principal.scope);
  const server = new Server(
    { name: "dsuc-admin", version: "2.0.0" },
    { capabilities: { tools: {} }, instructions: instructionsFor(principal.scope) },
  );
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: allowedTools.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema as { type: "object"; [k: string]: unknown },
      annotations: {
        readOnlyHint: t.readOnly,
        destructiveHint: Boolean(t.destructive),
        openWorldHint: false,
      },
    })),
  }));
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const tool = toolByName.get(request.params.name);
    if (!tool) throw new McpError(ErrorCode.InvalidParams, "Unknown tool");
    if (!scopeAllows(principal.scope, tool.scope)) {
      return toolFailure(new AdminInputError(403, "insufficient_scope", `This tool requires ${tool.scope} scope`));
    }
    try {
      const args = checkArguments(tool, request.params.arguments);
      const result = await auditVia.run({ clientId: principal.clientId }, () =>
        tool.run({ db: ctx.db, actor: principal.account.id, account: principal.account, scope: principal.scope, config }, args));
      return { content: [{ type: "text" as const, text: JSON.stringify(result) }] };
    } catch (e) {
      return toolFailure(e);
    }
  });
  return server;
}

/** Stateless Streamable HTTP: a fresh server and transport per request, JSON responses only. */
export async function handleMcp(
  ctx: RouteContext,
  principal: AgentPrincipal,
  options: McpOptions,
  config: AgentAccessConfig,
): Promise<void> {
  if (ctx.method !== "POST") {
    ctx.res.setHeader("Allow", "POST");
    rpcError(ctx.res, 405, -32000, "Method not allowed: this MCP server is stateless and accepts POST only");
    return;
  }
  let body: unknown;
  try { body = await readJsonBody(ctx.req, 262144); } catch (e) {
    if (e instanceof BodyError) { rpcError(ctx.res, 400, -32700, "Parse error"); return; }
    throw e;
  }
  const message = body as { method?: unknown; params?: { name?: unknown } } | null;
  if (!message || typeof message !== "object" || Array.isArray(message)) {
    rpcError(ctx.res, 400, -32600, "Invalid Request: send one JSON-RPC message per POST");
    return;
  }
  if (message.method === "tools/call" && typeof message.params?.name === "string" &&
      toolByName.get(message.params.name)?.expensive && (await options.spendExpensive())) return;
  const server = buildServer(ctx, principal, config);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  ctx.res.once("close", () => { void transport.close().catch(() => undefined); void server.close().catch(() => undefined); });
  await server.connect(transport);
  await transport.handleRequest(ctx.req, ctx.res, body);
}
