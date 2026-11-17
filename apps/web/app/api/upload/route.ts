import { handleUpload } from "@/lib/upload/handler";
import { privyJwksUrl, remoteKeys, verifyPrivyToken } from "@/lib/upload/privy-token";

// Image upload for avatars and other pictures (docs/DECISIONS.md, 2026-11-17: images live on imgbb).
// Needs a valid access token; IMGBB_API_KEY is read here only, on the server.
// Runs on the Node.js runtime (the default for route handlers). `export const runtime = "nodejs"` is not
// allowed here: Next.js rejects route segment config when `cacheComponents` is on. POST is never cached.

const appId = (process.env.NEXT_PUBLIC_PRIVY_APP_ID ?? "").trim();
const keys = remoteKeys(privyJwksUrl(appId));

/** Mock + dev-login in development only; a production build never takes this path. */
const devBypass =
  process.env.NODE_ENV !== "production" &&
  process.env.NEXT_PUBLIC_API_MOCK === "1" &&
  process.env.NEXT_PUBLIC_DEV_LOGIN === "1";

export async function POST(req: Request): Promise<Response> {
  return handleUpload(req, {
    verifyToken: (token) => verifyPrivyToken(token, { appId, keys }),
    fetch,
    apiKey: process.env.IMGBB_API_KEY?.trim() || undefined,
    devBypass,
    log: (message) => console.warn(message),
  });
}
