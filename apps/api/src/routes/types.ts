import type { IncomingMessage, ServerResponse } from "node:http";
import type { PoolClient, QueryResult, QueryResultRow } from "pg";
import type { Account } from "../accounts.ts";

/** Modules receive the server pool, including a dedicated client for transactions. */
export interface RouteDatabase {
  query<Row extends QueryResultRow = QueryResultRow>(sql: string, values?: unknown[]): Promise<QueryResult<Row>>;
  connect(): Promise<PoolClient>;
}

/** Shared interface owned by the router coordinator. Modules own their handlers. */
export interface RouteContext {
  req: IncomingMessage;
  res: ServerResponse;
  url: URL;
  path: string;
  method: string;
  account: Account | null;
  db: RouteDatabase;
  send(status: number, body: unknown): void;
  fail(status: number, code: string, message: string, field?: string): void;
  empty(status: number): void;
}

/** Return false only when the module did not match or write a response. */
export type RouteHandler = (context: RouteContext) => Promise<boolean>;

export interface RouteRegistry {
  public: RouteHandler;
  authenticated: RouteHandler;
}
