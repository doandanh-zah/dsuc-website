import { USDC_MINT } from "./constants";

const REQUEST_LIMIT = 4_096;
const RESPONSE_LIMIT = 1_048_576;
export const PROXY_TIMEOUT_MS = 7_000;
const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const SIGNATURE = /^[1-9A-HJ-NP-Za-km-z]{64,88}$/;
const record = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const exact = (v: unknown, expected: Record<string, unknown>) => record(v) &&
  Object.keys(v).length === Object.keys(expected).length && Object.entries(expected).every(([k, x]) => v[k] === x);
const address = (v: unknown) => typeof v === "string" && ADDRESS.test(v);
const signature = (v: unknown) => typeof v === "string" && SIGNATURE.test(v);
const confirmed = { commitment: "confirmed" };

/** Only the drawer's bounded reads; no batch, program scans, simulations or transaction writes. */
export function validWalletRead(method: unknown, p: unknown): boolean {
  if (!Array.isArray(p)) return false;
  switch (method) {
    case "getBalance": return p.length === 2 && address(p[0]) && exact(p[1], confirmed);
    case "getTokenAccountsByOwner": return p.length === 3 && address(p[0]) && exact(p[1], { mint: USDC_MINT }) &&
      exact(p[2], { ...confirmed, encoding: "jsonParsed" });
    case "getMultipleAccounts": return p.length === 2 && Array.isArray(p[0]) && p[0].length > 0 && p[0].length <= 2 &&
      p[0].every(address) && record(p[1]) && Object.keys(p[1]).length === 3 &&
      p[1].encoding === "base64" && p[1].commitment === "confirmed" && exact(p[1].dataSlice, { offset: 0, length: 0 });
    case "getLatestBlockhash":
    case "getBlockHeight": return p.length === 1 && exact(p[0], confirmed);
    case "getSignatureStatuses": return p.length === 2 && Array.isArray(p[0]) && p[0].length > 0 && p[0].length <= 10 &&
      p[0].every(signature) && exact(p[1], { searchTransactionHistory: false });
    case "getSignaturesForAddress": return p.length === 2 && address(p[0]) && record(p[1]) &&
      Object.keys(p[1]).length === 2 && p[1].commitment === "confirmed" && Number.isInteger(p[1].limit) &&
      Number(p[1].limit) >= 1 && Number(p[1].limit) <= 10;
    case "getTransaction": return p.length === 2 && signature(p[0]) &&
      exact(p[1], { ...confirmed, encoding: "jsonParsed", maxSupportedTransactionVersion: 0 });
    default: return false;
  }
}

/** Per-instance admission only, not a distributed quota. No database calls or persistent identifiers. */
export function walletReadLimiter(now: () => number = Date.now) {
  const windows = new Map<string, { at: number; count: number }>();
  return (subject: string) => {
    const time = now();
    for (const [key, value] of windows) if (time - value.at >= 60_000) windows.delete(key);
    let window = windows.get(subject);
    if (!window) {
      if (windows.size >= 1_000) return false;
      window = { at: time, count: 0 };
      windows.set(subject, window);
    }
    return ++window.count <= 120;
  };
}

async function boundedJson(body: ReadableStream<Uint8Array> | null, limit: number, signal: AbortSignal): Promise<unknown> {
  if (!body) throw new Error("empty body");
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    signal.throwIfAborted();
    for (;;) {
      const { done, value } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      size += value.length;
      if (size > limit) throw new Error("body too large");
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch (error) {
    void reader.cancel().catch(() => {});
    throw error;
  } finally {
    signal.removeEventListener("abort", cancel);
    reader.releaseLock();
  }
}

type ProxyDeps = {
  url: string | undefined;
  verifyToken: (token: string) => Promise<{ sub: string }>;
  admit: (subject: string) => boolean;
  fetch: typeof fetch;
};
const json = (status: number, body: unknown) => Response.json(body, {
  status, headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
});
const failure = (status: number, code: string, message: string) => json(status, { error: { code, message } });

export async function handleWalletRpc(req: Request, deps: ProxyDeps): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), PROXY_TIMEOUT_MS);
  const aborted = new Promise<never>((_, reject) => {
    controller.signal.addEventListener("abort", () => reject(new Error("timeout")), { once: true });
  });
  async function run(): Promise<Response> {
    const origin = req.headers.get("origin");
    if ((origin && origin !== new URL(req.url).origin) || req.headers.get("sec-fetch-site") === "cross-site") {
      return failure(403, "forbidden", "Yêu cầu không hợp lệ.");
    }
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type") ?? "")) {
      return failure(415, "invalid_content_type", "Cần gửi dữ liệu JSON.");
    }
    const token = /^Bearer\s+(\S{1,4096})$/i.exec(req.headers.get("authorization") ?? "")?.[1];
    if (!token) return failure(401, "unauthorized", "Cần đăng nhập để xem dữ liệu ví.");
    let subject: string;
    try { subject = (await deps.verifyToken(token)).sub; }
    catch { return failure(401, "unauthorized", "Phiên đăng nhập không hợp lệ."); }
    controller.signal.throwIfAborted();
    if (!subject) return failure(401, "unauthorized", "Phiên đăng nhập không hợp lệ.");
    if (!deps.admit(subject)) return failure(429, "rate_limited", "Vui lòng chờ rồi thử lại.");
    let body: unknown;
    try { body = await boundedJson(req.body, REQUEST_LIMIT, controller.signal); }
    catch { return failure(400, "invalid_request", "Yêu cầu dữ liệu ví không hợp lệ."); }
    controller.signal.throwIfAborted();
    if (!record(body) || Object.keys(body).length !== 4 || body.jsonrpc !== "2.0" ||
        !Number.isSafeInteger(body.id) || !validWalletRead(body.method, body.params)) {
      return failure(400, "invalid_request", "Yêu cầu dữ liệu ví không hợp lệ.");
    }
    let url: URL;
    try {
      url = new URL(deps.url ?? "");
      if (url.protocol !== "https:" || url.username || url.password || url.hash) throw new Error();
    } catch { return failure(503, "rpc_unconfigured", "Chưa cấu hình dịch vụ dữ liệu ví."); }
    const upstream = await deps.fetch(url.href, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body), signal: controller.signal, cache: "no-store", redirect: "error",
    });
    if (!upstream.ok) {
      void upstream.body?.cancel().catch(() => {});
      return failure(upstream.status === 429 ? 429 : 502, "rpc_unavailable", "Dịch vụ dữ liệu ví tạm thời không khả dụng.");
    }
    const result = await boundedJson(upstream.body, RESPONSE_LIMIT, controller.signal);
    if (!record(result) || result.jsonrpc !== "2.0" || result.id !== body.id) throw new Error("invalid envelope");
    // Never return upstream error text, headers or request URLs, which may contain credentials.
    if (record(result.error)) return json(200, { jsonrpc: "2.0", id: body.id, error: {
      code: typeof result.error.code === "number" ? result.error.code : -32000,
      message: "Dịch vụ dữ liệu ví chưa xử lý được yêu cầu.",
    } });
    if (!("result" in result)) throw new Error("missing result");
    return json(200, { jsonrpc: "2.0", id: body.id, result: result.result });
  }
  try { return await Promise.race([run(), aborted]); }
  catch { return failure(controller.signal.aborted ? 504 : 502, "rpc_unavailable", "Dịch vụ dữ liệu ví tạm thời không khả dụng."); }
  finally { controller.abort(); clearTimeout(timeout); }
}
