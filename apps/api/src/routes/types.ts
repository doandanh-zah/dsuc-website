import type { IncomingMessage, ServerResponse } from "node:http";
import type { Account } from "../accounts.ts";
import type { HealthDatabase } from "../app.ts";

/** Stable interface shared by separately owned Backend modules.
 * Only the coordinator edits app.ts, server.ts, this file and routes/index.ts.
 */
export interface RouteContext {
  req: IncomingMessage;
  res: ServerResponse;
  url: URL;
  path: string;
  method: string;
  account: Account | null;
  db: HealthDatabase;
  send(status: number, body: unknown): void;
  fail(status: number, code: string, message: string, field?: string): void;
  empty(status: number): void;
}
export type RouteHandler = (ctx: RouteContext) => Promise<boolean>;
