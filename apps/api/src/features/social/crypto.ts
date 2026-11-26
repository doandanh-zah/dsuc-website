import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { SocialInputError, type SocialChannelKey } from "./validation.ts";

const ENVELOPE_VERSION = 1;
const IV_BYTES = 12;
const TAG_BYTES = 16;

export interface StoredChannelCredentials {
  access_token: string;
  refresh_token?: string | null;
  token_type?: string | null;
  scope?: string | null;
  account_id?: string | null;
  account_name?: string | null;
  obtained_at: string;
  expires_at?: string | null;
}

function resolveKey(): Buffer {
  const raw = process.env.SOCIAL_TOKEN_ENCRYPTION_KEY?.trim() ?? "";
  if (!raw) {
    throw new SocialInputError(
      503,
      "encryption_key_missing",
      "Chưa cấu hình khóa mã hóa SOCIAL_TOKEN_ENCRYPTION_KEY trên máy chủ.",
    );
  }
  let key: Buffer;
  if (/^[0-9a-f]{64}$/i.test(raw)) {
    key = Buffer.from(raw, "hex");
  } else {
    key = Buffer.from(raw, "base64");
  }
  if (key.length !== 32) {
    throw new SocialInputError(
      503,
      "encryption_key_invalid",
      "SOCIAL_TOKEN_ENCRYPTION_KEY phải đủ 32 byte (64 ký tự hex hoặc base64).",
    );
  }
  return key;
}

export function hasEncryptionKey(): boolean {
  try {
    resolveKey();
    return true;
  } catch {
    return false;
  }
}

function aadFor(channelKey: SocialChannelKey): Buffer {
  return Buffer.from(`dsuc:social:channel:${channelKey}`, "utf8");
}

/**
 * Encrypts channel OAuth credentials with AES-256-GCM bound to the channel key via AAD.
 * Binary format: [version:1][iv:12][authTag:16][ciphertext:N].
 */
export function encryptChannelCredentials(
  channelKey: SocialChannelKey,
  creds: StoredChannelCredentials,
): Buffer {
  const key = resolveKey();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(aadFor(channelKey));
  const plaintext = Buffer.from(JSON.stringify(creds), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([Buffer.from([ENVELOPE_VERSION]), iv, tag, encrypted]);
}

export function decryptChannelCredentials(
  channelKey: SocialChannelKey,
  blob: Buffer | Uint8Array,
): StoredChannelCredentials {
  const buf = Buffer.isBuffer(blob) ? blob : Buffer.from(blob);
  if (buf.length < 1 + IV_BYTES + TAG_BYTES + 2 || buf[0] !== ENVELOPE_VERSION) {
    throw new SocialInputError(500, "credentials_corrupt", "Encrypted channel credentials are invalid");
  }
  const key = resolveKey();
  const iv = buf.subarray(1, 1 + IV_BYTES);
  const tag = buf.subarray(1 + IV_BYTES, 1 + IV_BYTES + TAG_BYTES);
  const ciphertext = buf.subarray(1 + IV_BYTES + TAG_BYTES);
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(aadFor(channelKey));
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  return JSON.parse(decrypted) as StoredChannelCredentials;
}

export interface SignedOAuthState {
  channel: SocialChannelKey;
  actor_id: string;
  code_verifier: string;
  redirect_uri: string;
  exp: number;
}

export function signOAuthState(payload: SignedOAuthState): string {
  const key = resolveKey();
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = createHmac("sha256", key).update(encoded).digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyOAuthState(state: string): SignedOAuthState {
  const key = resolveKey();
  const parts = state.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) {
    throw new SocialInputError(422, "invalid_oauth_state", "Invalid OAuth state token", "state");
  }
  const expectedSig = createHmac("sha256", key).update(parts[0]).digest();
  const actualSig = Buffer.from(parts[1], "base64url");
  if (expectedSig.length !== actualSig.length || !timingSafeEqual(expectedSig, actualSig)) {
    throw new SocialInputError(422, "invalid_oauth_state", "OAuth state signature verification failed", "state");
  }
  let parsed: SignedOAuthState;
  try {
    parsed = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")) as SignedOAuthState;
  } catch {
    throw new SocialInputError(422, "invalid_oauth_state", "Malformed OAuth state payload", "state");
  }
  if (!parsed || typeof parsed.exp !== "number" || parsed.exp <= Date.now()) {
    throw new SocialInputError(422, "oauth_state_expired", "OAuth state has expired; start authorization again", "state");
  }
  return parsed;
}
