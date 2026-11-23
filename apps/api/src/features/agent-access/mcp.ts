import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ErrorCode, ListToolsRequestSchema, McpError } from "@modelcontextprotocol/sdk/types.js";
import type { RouteContext } from "../../routes/types.ts";
import { auditVia } from "../admin-users/audit.ts";
import { AdminInputError } from "../admin-users/common.ts";
import { BodyError, readJsonBody, sendJson } from "./http.ts";
import type { AgentPrincipal } from "./store.ts";
import { checkArguments, toolByName, tools } from "./tools.ts";

const instructions =
  "Author and publish DSUC Academy courses. Typical flow: list_tracks, create_course, update_course (structure with client-generated UUIDs), " +
  "set_lesson_content per lesson, create_question / set_test_policy for quizzes and tests, validate_course, then publish_course. " +
  "Every write is audited under the administrator who granted this connection and labelled with your client name. Images must be https URLs.";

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

function buildServer(ctx: RouteContext, principal: AgentPrincipal) {
  const server = new Server({ name: "dsuc-academy", version: "1.0.0" }, { capabilities: { tools: {} }, instructions });
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema as { type: "object"; [k: string]: unknown },
      annotations: {
        readOnlyHint: t.readOnly,
        // Replacing structure, deleting questions and (un)publishing change what learners see.
        destructiveHint: ["update_course", "delete_question", "delete_exercise", "publish_course", "unpublish_course"].includes(t.name),
        openWorldHint: false,
      },
    })),
  }));
  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const tool = toolByName.get(request.params.name);
    if (!tool) throw new McpError(ErrorCode.InvalidParams, "Unknown tool");
    try {
      const args = checkArguments(tool, request.params.arguments);
      const result = await auditVia.run({ clientId: principal.clientId }, () =>
        tool.run({ db: ctx.db, actor: principal.account.id, account: principal.account }, args));
      return { content: [{ type: "text" as const, text: JSON.stringify(result) }] };
    } catch (e) {
      return toolFailure(e);
    }
  });
  return server;
}

/** Stateless Streamable HTTP: a fresh server and transport per request, JSON responses only. */
export async function handleMcp(ctx: RouteContext, principal: AgentPrincipal, options: McpOptions): Promise<void> {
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
  const server = buildServer(ctx, principal);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  ctx.res.once("close", () => { void transport.close().catch(() => undefined); void server.close().catch(() => undefined); });
  await server.connect(transport);
  await transport.handleRequest(ctx.req, ctx.res, body);
}
