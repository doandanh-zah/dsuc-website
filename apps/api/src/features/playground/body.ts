import type { IncomingMessage } from "node:http";
import { AcademyError } from "../academy/model.ts";

/** Bound JSON overhead separately from the stricter decoded source-file limits. */
export async function readPlaygroundJson(req: IncomingMessage): Promise<unknown> {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] ?? "")) throw new AcademyError(400, "invalid_request", "Expected application/json");
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []; let bytes = 0;
    const cleanup = () => { clearTimeout(timer); req.off("data", data); req.off("end", end); req.off("error", fail); req.off("aborted", fail); };
    const fail = () => { cleanup(); req.resume(); reject(new AcademyError(400, "invalid_request", "Invalid submission body")); };
    const data = (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > 262144) { fail(); return; }
      chunks.push(chunk);
    };
    const end = () => {
      cleanup();
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
      catch { reject(new AcademyError(400, "invalid_request", "Invalid JSON")); }
    };
    const timer = setTimeout(fail, 5000); timer.unref();
    req.on("data", data); req.on("end", end); req.on("error", fail); req.on("aborted", fail);
  });
}
