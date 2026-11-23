import type { IncomingMessage, ServerResponse } from "node:http";

/** Security headers every OAuth/MCP response carries. */
export function sendJson(res: ServerResponse, status: number, value: unknown, headers: Record<string, string> = {}) {
  if (res.destroyed || res.writableEnded) return;
  const bytes = Buffer.from(JSON.stringify(value));
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": String(bytes.length),
    "Cache-Control": "no-store",
    Pragma: "no-cache",
    "X-Content-Type-Options": "nosniff",
    ...headers,
  });
  res.end(bytes);
}

export class BodyError extends Error {}

/** Reads an already-bounded (replayed) request body, with its own smaller cap. */
export function readBody(req: IncomingMessage, max: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const timer = setTimeout(() => fail(), 5000);
    timer.unref();
    const cleanup = () => {
      clearTimeout(timer);
      req.off("data", data); req.off("end", end); req.off("error", fail); req.off("aborted", fail);
    };
    const fail = () => { cleanup(); reject(new BodyError()); };
    const data = (chunk: Buffer) => {
      size += chunk.length;
      if (size > max) { fail(); return; }
      chunks.push(chunk);
    };
    const end = () => { cleanup(); resolve(Buffer.concat(chunks)); };
    req.on("data", data); req.on("end", end); req.on("error", fail); req.on("aborted", fail);
    if (req.readableEnded) end();
  });
}

export async function readJsonBody(req: IncomingMessage, max: number): Promise<unknown> {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] ?? "")) throw new BodyError();
  try { return JSON.parse((await readBody(req, max)).toString("utf8")); } catch { throw new BodyError(); }
}

/** application/x-www-form-urlencoded with no repeated parameter. */
export async function readFormBody(req: IncomingMessage, max: number): Promise<Map<string, string>> {
  if (!/^application\/x-www-form-urlencoded(?:\s*;|$)/i.test(req.headers["content-type"] ?? "")) throw new BodyError();
  const params = new URLSearchParams((await readBody(req, max)).toString("utf8"));
  const out = new Map<string, string>();
  for (const [key, value] of params) {
    if (out.has(key)) throw new BodyError();
    out.set(key, value);
  }
  return out;
}
