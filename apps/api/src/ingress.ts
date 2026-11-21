import { IncomingMessage, type ServerResponse } from "node:http";

export interface IngressOptions {
  bodyBytes?: number;
  bodyTimeoutMs?: number;
  operationTimeoutMs?: number;
  submissionTimeoutMs?: number;
  healthTimeoutMs?: number;
  maxInFlight?: number;
  maxHealthInFlight?: number;
}
export function ingressLimits(options: IngressOptions = {}) {
  const limits = {
    bodyBytes: 262144, bodyTimeoutMs: 10_000, operationTimeoutMs: 15_000,
    submissionTimeoutMs: 30_000, healthTimeoutMs: 3000,
    maxInFlight: 64, maxHealthInFlight: 4, ...options
  };
  for (const value of Object.values(limits)) {
    if (!Number.isSafeInteger(value) || value < 1) throw new Error("Invalid ingress configuration");
  }
  return limits;
}
export type IngressLimits = ReturnType<typeof ingressLimits>;
export class InvalidIngressError extends Error {}
export class HeaderBytesExceededError extends InvalidIngressError {}

/** Reject ambiguous request targets before URL normalization or domain dispatch. */
export function requestUrl(req: IncomingMessage): URL {
  // Canonical application-visible header bytes: UTF-8 name + ": " + value +
  // CRLF per pair, plus the final CRLF. Excludes the request line. Count parts
  // incrementally so an oversized value never requires a joined header string.
  let headerBytes = 2;
  for (const part of req.rawHeaders) {
    headerBytes += Buffer.byteLength(part, "utf8") + 2;
    if (headerBytes > 16384) throw new HeaderBytesExceededError();
  }
  const raw = req.url ?? "/";
  if (Buffer.byteLength(raw) > 8192 || !raw.startsWith("/") || raw.startsWith("//") || /[\\\u0000-\u0020\u007f]/.test(raw)) {
    throw new InvalidIngressError();
  }
  const url = new URL(raw, "http://localhost");
  if (/[\\\u0000-\u001f\u007f]/.test(decodeURIComponent(url.pathname))) throw new InvalidIngressError();
  const names = req.rawHeaders.filter((_, index) => index % 2 === 0).map(name => name.toLowerCase());
  if (names.length > 64 || ["authorization", "origin", "host"].some(name => names.filter(value => value === name).length > 1) ||
      (req.httpVersionMajor === 1 && req.httpVersionMinor >= 1 && !req.headers.host)) {
    throw new InvalidIngressError();
  }
  return url;
}

/**
 * Complete and bound ingress before identity lookups or mutations, then replay
 * bytes through a fresh IncomingMessage. Domain readers keep their JSON/content
 * type/size validation and event API; they never compete for the original stream.
 * At most bodyBytes are retained. No JSON is parsed or identity body trusted here.
 */
export async function boundedRequest(req: IncomingMessage, limits: IngressLimits): Promise<IncomingMessage> {
  const length = req.headers["content-length"];
  if (length !== undefined && (!/^\d+$/.test(length) || Number(length) > limits.bodyBytes)) throw new InvalidIngressError();
  const framed = length !== undefined || req.headers["transfer-encoding"] !== undefined;
  if (!framed) return req;
  const chunks = await new Promise<Buffer[]>((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    const timer = setTimeout(() => fail(), limits.bodyTimeoutMs);
    timer.unref();
    const cleanup = () => {
      clearTimeout(timer);
      req.off("data", data); req.off("end", end); req.off("aborted", fail); req.off("error", fail);
    };
    const fail = () => { cleanup(); req.pause(); reject(new InvalidIngressError()); };
    const data = (chunk: Buffer) => {
      size += chunk.length;
      if (size > limits.bodyBytes) { fail(); return; }
      chunks.push(chunk);
    };
    const end = () => { cleanup(); resolve(chunks); };
    if (req.aborted || req.destroyed) { fail(); return; }
    req.on("data", data); req.on("end", end); req.on("aborted", fail); req.on("error", fail);
    // Empty messages may already have ended before an asynchronous caller resumes.
    if (req.readableEnded) end();
  });
  const replay = new IncomingMessage(req.socket);
  replay.method = req.method; replay.url = req.url;
  replay.headers = req.headers; replay.rawHeaders = req.rawHeaders;
  replay.trailers = req.trailers; replay.rawTrailers = req.rawTrailers;
  replay.httpVersion = req.httpVersion; replay.httpVersionMajor = req.httpVersionMajor; replay.httpVersionMinor = req.httpVersionMinor;
  replay.complete = true;
  for (const chunk of chunks) replay.push(chunk);
  replay.push(null);
  return replay;
}

/** A response deadline stops later dispatch, but cannot cancel an already-started DB transaction. */
export function operationDeadline(res: ServerResponse, path: string, limits: IngressLimits, expire: () => void) {
  let expired = false;
  const delay = path === "/health" ? limits.healthTimeoutMs :
    /^\/exercises\/[^/]+\/submissions$/.test(path) ? limits.submissionTimeoutMs : limits.operationTimeoutMs;
  const timer = setTimeout(() => { expired = true; expire(); }, delay);
  timer.unref();
  const cleanup = () => clearTimeout(timer);
  res.once("finish", cleanup); res.once("close", cleanup);
  return () => !expired && !res.destroyed && !res.writableEnded;
}
