import { createKeyPairSignerFromPrivateKeyBytes, type KeyPairSigner } from "@solana/kit";

// The playground wallet: an Ed25519 keypair generated in the browser, stored in localStorage per
// user and used only for devnet in the Playground.
//
// It is deliberately NOT the user's embedded Privy wallet: that wallet has the same address on
// mainnet, so a signature requested by exercise code could be replayed there. Losing this key
// loses only devnet SOL.

export const PLAYGROUND_WALLET_PREFIX = "dsuc.playgroundWallet.";

export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

type Stored = { v: 1; seed: string; created_at: string };

export function walletStorageKey(userId: string): string {
  return `${PLAYGROUND_WALLET_PREFIX}${userId || "anonymous"}`;
}

const toB64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const fromB64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

function defaultStorage(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function readSeed(key: string, storage: StorageLike | null): Uint8Array | null {
  try {
    const raw = storage?.getItem(key);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<Stored>;
    if (s.v !== 1 || typeof s.seed !== "string") return null;
    const seed = fromB64(s.seed);
    return seed.length === 32 ? seed : null;
  } catch {
    return null;
  }
}

/** The 32-byte private key never leaves this module except into the signer (non-extractable). */
async function signerFrom(seed: Uint8Array): Promise<KeyPairSigner> {
  return createKeyPairSignerFromPrivateKeyBytes(seed, false);
}

/** Generates and stores a fresh wallet for `userId`, replacing any previous one. */
export async function createPlaygroundWallet(userId: string, storage = defaultStorage()): Promise<KeyPairSigner> {
  const seed = crypto.getRandomValues(new Uint8Array(32));
  const stored: Stored = { v: 1, seed: toB64(seed), created_at: new Date().toISOString() };
  try {
    storage?.setItem(walletStorageKey(userId), JSON.stringify(stored));
  } catch {
    // Storage blocked: the wallet lasts for this page only.
  }
  return signerFrom(seed);
}

/** The stored wallet for `userId`, created on first use. */
export async function loadPlaygroundWallet(userId: string, storage = defaultStorage()): Promise<KeyPairSigner> {
  const seed = readSeed(walletStorageKey(userId), storage);
  return seed ? signerFrom(seed) : createPlaygroundWallet(userId, storage);
}

export function shortAddress(addr: string): string {
  return addr.length > 10 ? `${addr.slice(0, 4)}…${addr.slice(-4)}` : addr;
}
