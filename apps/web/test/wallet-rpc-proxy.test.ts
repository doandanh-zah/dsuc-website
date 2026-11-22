import { afterEach, describe, expect, it, vi } from "vitest";
import { currentAccessToken } from "@/lib/api/client";
import { USDC_MINT } from "@/lib/wallet/constants";
import { rpcCall, WALLET_READ_RPC_PATH } from "@/lib/wallet/rpc";
import { handleWalletRpc, PROXY_TIMEOUT_MS, validWalletRead, walletReadLimiter } from "@/lib/wallet/rpc-proxy";

vi.mock("@/lib/api/client", () => ({ currentAccessToken: vi.fn(async () => "access-token") }));
const owner = "11111111111111111111111111111111";
const sig = "1".repeat(88);
const confirmed = { commitment: "confirmed" };
const payload = { jsonrpc: "2.0", id: 1, method: "getBalance", params: [owner, confirmed] };
const secretUrl = "https://rpc.example/?api-key=private-test-credential";
const req = (body: unknown = payload, headers: Record<string, string> = {}) => new Request("https://dsuc.website/api/wallet/rpc", {
  method: "POST", headers: { "content-type": "application/json", authorization: "Bearer access-token", ...headers }, body: JSON.stringify(body),
});
const deps = () => ({
  url: secretUrl,
  verifyToken: vi.fn(async () => ({ sub: "did:privy:test" })),
  admit: vi.fn(() => true),
  fetch: vi.fn(async () => Response.json({ jsonrpc: "2.0", id: 1, result: { value: 123 } })),
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.mocked(currentAccessToken).mockResolvedValue("access-token"); });

describe("wallet read proxy", () => {
  it("verifies the token and forwards only JSON to the private HTTPS endpoint", async () => {
    const d = deps();
    const response = await handleWalletRpc(req(payload, { origin: "https://dsuc.website" }), d);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(d.verifyToken).toHaveBeenCalledWith("access-token");
    expect(d.admit).toHaveBeenCalledWith("did:privy:test");
    expect(d.fetch).toHaveBeenCalledWith(secretUrl, expect.objectContaining({ redirect: "error", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) }));
    expect(await response.json()).toEqual({ jsonrpc: "2.0", id: 1, result: { value: 123 } });
  });

  it.each([
    [{ authorization: "" }, 401], [{ origin: "https://attacker.example" }, 403],
    [{ "sec-fetch-site": "cross-site" }, 403], [{ "content-type": "text/plain" }, 415],
  ])("rejects unauthorized or cross-origin requests before upstream (%j)", async (headers, status) => {
    const d = deps();
    expect((await handleWalletRpc(req(payload, headers), d)).status).toBe(status);
    expect(d.fetch).not.toHaveBeenCalled();
  });

  it("fails closed on token verification or quota failure", async () => {
    const d = deps();
    d.verifyToken.mockRejectedValueOnce(new Error(secretUrl));
    expect((await handleWalletRpc(req(), d)).status).toBe(401);
    d.admit.mockReturnValue(false);
    expect((await handleWalletRpc(req(), d)).status).toBe(429);
    expect(d.fetch).not.toHaveBeenCalled();
  });

  it.each([payload.params, [payload], { ...payload, method: "sendTransaction" }, { ...payload, extra: "x" }, { ...payload, params: [owner, { commitment: "confirmed", minContextSlot: 999 }] }, { ...payload, id: null }])("rejects batches, writes and extra parameters", async (body) => {
    const d = deps();
    expect((await handleWalletRpc(req(body), d)).status).toBe(400);
    expect(d.fetch).not.toHaveBeenCalled();
  });

  it("caps request bytes even without Content-Length", async () => {
    const d = deps();
    expect((await handleWalletRpc(req({ ...payload, padding: "x".repeat(4096) }), d)).status).toBe(400);
    expect(d.fetch).not.toHaveBeenCalled();
  });

  it.each([undefined, "http://rpc.example", "https://user:password@rpc.example"]) ("fails closed without a safe configured endpoint", async (url) => {
    const d = { ...deps(), url };
    expect((await handleWalletRpc(req(), d)).status).toBe(503);
    expect(d.fetch).not.toHaveBeenCalled();
  });

  it.each([403, 429, 500])("sanitizes upstream HTTP %s", async (status) => {
    const d = deps();
    d.fetch.mockResolvedValue(new Response(secretUrl, { status }));
    const response = await handleWalletRpc(req(), d);
    expect(response.status).toBe(status === 429 ? 429 : 502);
    expect(await response.text()).not.toContain("private-test-credential");
  });

  it("sanitizes upstream RPC error text and drops extra fields", async () => {
    const d = deps();
    d.fetch.mockResolvedValue(Response.json({ jsonrpc: "2.0", id: 1, error: { code: -32005, message: secretUrl, data: secretUrl }, debug: secretUrl }));
    const response = await handleWalletRpc(req(), d);
    expect(await response.json()).toEqual({ jsonrpc: "2.0", id: 1, error: { code: -32005, message: "Dịch vụ dữ liệu ví chưa xử lý được yêu cầu." } });
  });

  it.each([{}, { jsonrpc: "2.0", id: 2, result: 0 }])("rejects invalid upstream envelopes", async (body) => {
    const d = deps();
    d.fetch.mockResolvedValue(Response.json(body));
    expect((await handleWalletRpc(req(), d)).status).toBe(502);
  });

  it("caps upstream response bytes", async () => {
    const d = deps();
    d.fetch.mockResolvedValue(Response.json({ jsonrpc: "2.0", id: 1, result: "x".repeat(1_048_576) }));
    expect((await handleWalletRpc(req(), d)).status).toBe(502);
  });

  it.each(["auth", "headers", "body"])("bounds a stalled %s without exposing error details", async (stage) => {
    vi.useFakeTimers();
    const d = deps();
    let upstreamSignal: AbortSignal | null | undefined;
    const cancel = vi.fn();
    if (stage === "auth") d.verifyToken.mockImplementation(() => new Promise(() => {}));
    else if (stage === "headers") d.fetch.mockImplementation(async (_url?: unknown, init?: RequestInit) => {
      upstreamSignal = init?.signal;
      return new Promise(() => {});
    });
    else d.fetch.mockResolvedValue(new Response(new ReadableStream({ cancel })));
    const response = handleWalletRpc(req(), d);
    await vi.advanceTimersByTimeAsync(PROXY_TIMEOUT_MS);
    expect((await response).status).toBe(504);
    if (stage === "headers") expect(upstreamSignal?.aborted).toBe(true);
    if (stage === "body") expect(cancel).toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("limits each verified user and recovers after the window", () => {
    let time = 0;
    const admit = walletReadLimiter(() => time);
    for (let i = 0; i < 120; i++) expect(admit("a")).toBe(true);
    expect(admit("a")).toBe(false);
    expect(admit("b")).toBe(true);
    time = 60_000;
    expect(admit("a")).toBe(true);
  });

  it.each([
    ["getBalance", [owner, confirmed]],
    ["getTokenAccountsByOwner", [owner, { mint: USDC_MINT }, { ...confirmed, encoding: "jsonParsed" }]],
    ["getMultipleAccounts", [[owner, owner], { ...confirmed, encoding: "base64", dataSlice: { offset: 0, length: 0 } }]],
    ["getLatestBlockhash", [confirmed]], ["getBlockHeight", [confirmed]],
    ["getSignatureStatuses", [[sig], { searchTransactionHistory: false }]],
    ["getSignaturesForAddress", [owner, { limit: 10, ...confirmed }]],
    ["getTransaction", [sig, { ...confirmed, encoding: "jsonParsed", maxSupportedTransactionVersion: 0 }]],
  ])("accepts the actual drawer read %s", (method, params) => expect(validWalletRead(method, params)).toBe(true));

  it("bounds history, signatures, accounts and mint", () => {
    expect(validWalletRead("getSignaturesForAddress", [owner, { limit: 1000, ...confirmed }])).toBe(false);
    expect(validWalletRead("getSignatureStatuses", [Array(11).fill(sig), { searchTransactionHistory: false }])).toBe(false);
    expect(validWalletRead("getMultipleAccounts", [[owner, owner, owner], { ...confirmed, encoding: "base64", dataSlice: { offset: 0, length: 0 } }])).toBe(false);
    expect(validWalletRead("getTokenAccountsByOwner", [owner, { mint: owner }, { ...confirmed, encoding: "jsonParsed" }])).toBe(false);
  });
});

describe("wallet browser transport", () => {
  it("uses the same-origin proxy with a Privy token", async () => {
    const fetcher = vi.fn(async () => Response.json({ result: 12 }));
    vi.stubGlobal("fetch", fetcher);
    expect(await rpcCall("getBalance", [owner, confirmed])).toBe(12);
    expect(fetcher).toHaveBeenCalledWith(WALLET_READ_RPC_PATH, expect.objectContaining({ headers: { "content-type": "application/json", authorization: "Bearer access-token" } }));
  });
  it("never sends the access token to an explicit external RPC override", async () => {
    const fetcher = vi.fn(async () => Response.json({ result: 12 }));
    vi.stubGlobal("fetch", fetcher);
    await rpcCall("getBalance", [owner, confirmed], "https://keyless.example");
    expect(fetcher).toHaveBeenCalledWith("https://keyless.example", expect.objectContaining({ headers: { "content-type": "application/json" } }));
  });
  it("does not fetch when signed out", async () => {
    vi.mocked(currentAccessToken).mockResolvedValue(null);
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    await expect(rpcCall("getBalance", [owner, confirmed])).rejects.toMatchObject({ code: "Unauthorized" });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("bounds access-token retrieval before any request", async () => {
    vi.useFakeTimers();
    vi.mocked(currentAccessToken).mockImplementationOnce(() => new Promise(() => {}));
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    const assertion = expect(rpcCall("getBalance", [owner, confirmed], WALLET_READ_RPC_PATH, 100)).rejects.toMatchObject({ code: "Timeout" });
    await vi.advanceTimersByTimeAsync(100);
    await assertion;
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("shows a session error without retrying a rejected proxy token", async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 401 }));
    vi.stubGlobal("fetch", fetcher);
    await expect(rpcCall("getBalance", [owner, confirmed])).rejects.toMatchObject({ code: "Unauthorized" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});
