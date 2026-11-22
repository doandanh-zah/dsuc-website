import { privyJwksUrl, remoteKeys, verifyPrivyToken } from "@/lib/upload/privy-token";
import { handleWalletRpc, PROXY_TIMEOUT_MS, walletReadLimiter } from "@/lib/wallet/rpc-proxy";

const appId = (process.env.NEXT_PUBLIC_PRIVY_APP_ID ?? "").trim();
const keys = remoteKeys(privyJwksUrl(appId), (url, init) =>
  fetch(url, { ...init, signal: AbortSignal.timeout(PROXY_TIMEOUT_MS) }));
const admit = walletReadLimiter();

export async function POST(req: Request): Promise<Response> {
  return handleWalletRpc(req, {
    url: process.env.SOLANA_RPC_URL?.trim(),
    verifyToken: (token) => verifyPrivyToken(token, { appId, keys }),
    admit,
    fetch,
  });
}
