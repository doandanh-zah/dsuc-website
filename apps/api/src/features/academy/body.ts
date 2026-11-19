import type { IncomingMessage } from "node:http";
import { AcademyError } from "./model.ts";
export async function readAcademyJson(req: IncomingMessage): Promise<unknown> {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] ?? ""))
    throw new AcademyError(400, "invalid_request", "Expected application/json");
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const timeout = setTimeout(() => fail(), 5000);
    timeout.unref();
    const cleanup = () => {
      clearTimeout(timeout);
      req.off("data", data);
      req.off("end", end);
      req.off("error", fail);
      req.off("aborted", fail);
    };
    const fail = () => {
      cleanup();
      reject(new AcademyError(400, "invalid_request", "Invalid request body"));
    };
    const data = (chunk: Buffer) => {
      size += chunk.length;
      if (size > 65536) {
        fail();
        req.resume();
        return;
      }
      chunks.push(chunk);
    };
    const end = () => {
      cleanup();
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new AcademyError(400, "invalid_request", "Invalid JSON"));
      }
    };
    req.on("data", data);
    req.on("end", end);
    req.on("error", fail);
    req.on("aborted", fail);
  });
}
