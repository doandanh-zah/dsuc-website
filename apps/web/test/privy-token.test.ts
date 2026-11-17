import { describe, expect, it, vi } from "vitest";
import { PRIVY_ISSUER, verifyPrivyToken, type KeySource } from "@/lib/upload/privy-token";

const APP = "app-123";
const enc = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");

async function keyPair(kid: string) {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const jwk = { ...(await crypto.subtle.exportKey("jwk", pair.publicKey)), kid, use: "sig" };
  return { pair, jwk };
}

async function sign(privateKey: CryptoKey, claims: Record<string, unknown>, header: Record<string, unknown>) {
  const input = `${enc(header)}.${enc(claims)}`;
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privateKey, new TextEncoder().encode(input));
  return `${input}.${Buffer.from(sig).toString("base64url")}`;
}

const now = Math.floor(Date.now() / 1000);
const good = { sub: "did:privy:abc", iss: PRIVY_ISSUER, aud: APP, iat: now, exp: now + 3600 };

describe("verifyPrivyToken", async () => {
  const a = await keyPair("k1");
  const b = await keyPair("k2");
  const keys: KeySource = async () => [a.jwk];
  const header = { alg: "ES256", typ: "JWT", kid: "k1" };

  it("accepts a token signed by the app's key", async () => {
    const t = await sign(a.pair.privateKey, good, header);
    await expect(verifyPrivyToken(t, { appId: APP, keys })).resolves.toMatchObject({ sub: "did:privy:abc" });
  });

  it("rejects another key, a tampered body, wrong issuer/audience, expiry and other algs", async () => {
    const reject = async (t: string) => expect(verifyPrivyToken(t, { appId: APP, keys })).rejects.toThrow();
    await reject(await sign(b.pair.privateKey, good, header));
    const t = await sign(a.pair.privateKey, good, header);
    const [h, , s] = t.split(".");
    await reject(`${h}.${enc({ ...good, sub: "did:privy:evil" })}.${s}`);
    await reject(await sign(a.pair.privateKey, { ...good, iss: "evil.io" }, header));
    await reject(await sign(a.pair.privateKey, { ...good, aud: "other-app" }, header));
    await reject(await sign(a.pair.privateKey, { ...good, exp: now - 3600 }, header));
    await reject(await sign(a.pair.privateKey, good, { ...header, alg: "none" }));
    await reject("not.a.jwt");
  });
});

describe("remoteKeys", () => {
  it("refetches for an unknown key id at most once a minute", async () => {
    const { remoteKeys, UNKNOWN_KID_REFETCH_MS } = await import("@/lib/upload/privy-token");
    let t = 1_000_000;
    const fetchImpl = vi.fn(async () => Response.json({ keys: [{ kty: "EC", crv: "P-256", kid: "k1", x: "x", y: "y" }] }));
    const keys = remoteKeys("https://example.test/jwks.json", fetchImpl as unknown as typeof fetch, () => t);
    await keys("k1");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await keys("k1");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await keys("junk-1");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    for (let i = 0; i < 20; i++) await keys(`junk-${i}`);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    t += UNKNOWN_KID_REFETCH_MS;
    await keys("junk-x");
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("shares one request between concurrent first calls", async () => {
    const { remoteKeys } = await import("@/lib/upload/privy-token");
    const fetchImpl = vi.fn(async () => Response.json({ keys: [] }));
    const keys = remoteKeys("https://example.test/jwks.json", fetchImpl as unknown as typeof fetch);
    await Promise.all([keys(undefined), keys(undefined), keys("a")]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
