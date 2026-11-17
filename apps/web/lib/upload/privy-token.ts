// Verifies a Privy access token (ES256 JWT) against the app's public JWKS, with Web Crypto.
//
// NOTE: the brief asks for the `jose` library. Adding the dependency was blocked in the session that
// wrote this, so this is a small standards-based verifier instead; swapping in jose's
// createRemoteJWKSet + jwtVerify is a drop-in change (same inputs, same checks).
//
// Values below follow Privy's access-token documentation as remembered at the time of writing;
// they could not be re-checked online (docs host unreachable). See docs/DECISIONS.md, 2026-11-17.

export const PRIVY_ISSUER = "privy.io";

export function privyJwksUrl(appId: string): string {
  return `https://auth.privy.io/api/v1/apps/${encodeURIComponent(appId)}/jwks.json`;
}

type Jwk = JsonWebKey & { kid?: string };

export type TokenClaims = { sub: string; iss: string; aud: string | string[]; exp: number; iat?: number; nbf?: number };

const CLOCK_SKEW_S = 60;
const JWKS_TTL_MS = 10 * 60 * 1000;

function b64urlToBytes(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function decodeJson(part: string): Record<string, unknown> {
  const value: unknown = JSON.parse(new TextDecoder().decode(b64urlToBytes(part)));
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("bad json");
  return value as Record<string, unknown>;
}

export type KeySource = (kid: string | undefined) => Promise<Jwk[]>;

/** Minimum time between two JWKS fetches caused by an unknown key id. */
export const UNKNOWN_KID_REFETCH_MS = 60 * 1000;

/**
 * A cached JWKS fetcher. Keys are refreshed after JWKS_TTL_MS; a token naming an unknown key id
 * triggers at most one extra fetch per UNKNOWN_KID_REFETCH_MS, so junk tokens cannot make us
 * hammer the login service.
 */
export function remoteKeys(url: string, fetchImpl: typeof fetch = fetch, now: () => number = Date.now): KeySource {
  let cache: { keys: Jwk[]; at: number } | null = null;
  let lastUnknownKidFetch = -Infinity;
  let inflight: Promise<Jwk[]> | null = null;
  const load = () => {
    inflight ??= (async () => {
      try {
        const res = await fetchImpl(url, { headers: { Accept: "application/json" } });
        if (!res.ok) throw new Error(`jwks ${res.status}`);
        const body = (await res.json()) as { keys?: Jwk[] };
        cache = { keys: Array.isArray(body.keys) ? body.keys : [], at: now() };
        return cache.keys;
      } finally {
        inflight = null;
      }
    })();
    return inflight;
  };
  return async (kid) => {
    if (!cache || now() - cache.at > JWKS_TTL_MS) return load();
    if (kid && !cache.keys.some((k) => k.kid === kid) && now() - lastUnknownKidFetch >= UNKNOWN_KID_REFETCH_MS) {
      lastUnknownKidFetch = now();
      return load();
    }
    return cache.keys;
  };
}

/**
 * Resolves with the claims of a valid token; rejects for anything else: wrong shape, alg other
 * than ES256, unknown key, bad signature, wrong issuer or audience, expired or not yet valid.
 */
export async function verifyPrivyToken(
  token: string,
  opts: { appId: string; keys: KeySource; now?: () => number },
): Promise<TokenClaims> {
  if (!opts.appId) throw new Error("no app id");
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("malformed");
  const header = decodeJson(parts[0]);
  if (header.alg !== "ES256") throw new Error("alg");
  const kid = typeof header.kid === "string" ? header.kid : undefined;

  const candidates = (await opts.keys(kid)).filter(
    (k) => k.kty === "EC" && k.crv === "P-256" && (!kid || k.kid === kid) && (!k.use || k.use === "sig"),
  );
  if (candidates.length === 0) throw new Error("no key");

  const data = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  const signature = b64urlToBytes(parts[2]);
  let valid = false;
  for (const jwk of candidates) {
    const { kty, crv, x, y } = jwk;
    const key = await crypto.subtle.importKey("jwk", { kty, crv, x, y }, { name: "ECDSA", namedCurve: "P-256" }, false, [
      "verify",
    ]);
    if (await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, signature, data)) {
      valid = true;
      break;
    }
  }
  if (!valid) throw new Error("signature");

  const claims = decodeJson(parts[1]);
  const now = Math.floor((opts.now?.() ?? Date.now()) / 1000);
  const aud = claims.aud;
  const audOk = aud === opts.appId || (Array.isArray(aud) && aud.includes(opts.appId));
  if (claims.iss !== PRIVY_ISSUER || !audOk) throw new Error("iss/aud");
  if (typeof claims.exp !== "number" || claims.exp + CLOCK_SKEW_S < now) throw new Error("expired");
  if (typeof claims.nbf === "number" && claims.nbf - CLOCK_SKEW_S > now) throw new Error("not yet valid");
  if (typeof claims.sub !== "string" || !claims.sub) throw new Error("sub");
  return claims as unknown as TokenClaims;
}
