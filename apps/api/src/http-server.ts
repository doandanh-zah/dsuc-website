import { createServer, type RequestListener } from "node:http";

export interface HttpServerLimits {
  headersTimeoutMs?: number;
  requestTimeoutMs?: number;
  idleTimeoutMs?: number;
  keepAliveTimeoutMs?: number;
  checkingIntervalMs?: number;
  maxHeaderBytes?: number;
}

/** Native parser limits also cover sockets that never reach the app listener. */
export function createHttpServer(listener: RequestListener, limits: HttpServerLimits = {}) {
  const config = {
    headersTimeoutMs: 10_000, requestTimeoutMs: 20_000, idleTimeoutMs: 10_000,
    keepAliveTimeoutMs: 5000, checkingIntervalMs: 250, maxHeaderBytes: 16384, ...limits
  };
  for (const value of Object.values(config)) {
    if (!Number.isSafeInteger(value) || value < 1) throw new Error("Invalid HTTP server configuration");
  }
  const server = createServer({
    headersTimeout: config.headersTimeoutMs, requestTimeout: config.requestTimeoutMs,
    keepAliveTimeout: config.keepAliveTimeoutMs, connectionsCheckingInterval: config.checkingIntervalMs,
    maxHeaderSize: config.maxHeaderBytes, insecureHTTPParser: false
  }, listener);
  // Do not silently truncate headers: the app rejects >64 complete header pairs.
  server.maxHeadersCount = 0;
  server.maxRequestsPerSocket = 100;
  server.maxConnections = 256;
  server.setTimeout(config.idleTimeoutMs, socket => socket.destroy());
  server.on("clientError", (cause, socket) => {
    if (!socket.writable || socket.destroyed || socket.writableEnded) return;
    const code = (cause as NodeJS.ErrnoException).code;
    const status = code === "HPE_HEADER_OVERFLOW" ? 431 : code === "ERR_HTTP_REQUEST_TIMEOUT" ? 408 : 400;
    const reason = status === 431 ? "Request Header Fields Too Large" : status === 408 ? "Request Timeout" : "Bad Request";
    const body = JSON.stringify({ error: { code: "invalid_request", message: "Invalid request" } });
    socket.end(`HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nContent-Length: ${Buffer.byteLength(body)}\r\n\r\n${body}`);
  });
  return server;
}
