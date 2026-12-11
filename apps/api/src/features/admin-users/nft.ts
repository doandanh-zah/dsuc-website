import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { AdminInputError, object } from "./common.ts";

export const SOLANA_MINT_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const METAPLEX_METADATA_PROGRAM = "metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s";
const DEFAULT_SOLANA_RPC = "https://api.mainnet-beta.solana.com";
const RPC_TIMEOUT_MS = 6_000;
const METADATA_TIMEOUT_MS = 6_000;
const MAX_METADATA_BYTES = 512 * 1024;
const MAX_IMAGE_URL_LEN = 2048;
const CONTROL_RE = /[\u0000-\u001f\u007f]/;

const BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const BASE58_MAP = new Map<string, number>(
  [...BASE58_ALPHABET].map((ch, idx) => [ch, idx]),
);

export function base58Decode(input: string): Buffer | null {
  if (!input || !SOLANA_MINT_RE.test(input)) return null;
  let num = 0n;
  for (const ch of input) {
    const val = BASE58_MAP.get(ch);
    if (val === undefined) return null;
    num = num * 58n + BigInt(val);
  }
  const bytes: number[] = [];
  while (num > 0n) {
    bytes.push(Number(num & 0xffn));
    num >>= 8n;
  }
  bytes.reverse();
  let leadingZeros = 0;
  for (const ch of input) {
    if (ch === "1") leadingZeros++;
    else break;
  }
  return Buffer.concat([Buffer.alloc(leadingZeros), Buffer.from(bytes)]);
}

export function base58Encode(buf: Buffer): string {
  let num = 0n;
  for (const byte of buf) num = (num << 8n) + BigInt(byte);
  const chars: string[] = [];
  while (num > 0n) {
    chars.push(BASE58_ALPHABET[Number(num % 58n)]!);
    num /= 58n;
  }
  for (const byte of buf) {
    if (byte === 0) chars.push("1");
    else break;
  }
  return chars.reverse().join("") || "1";
}

// Ed25519 curve constants for Solana PDA off-curve check
const ED25519_P = (1n << 255n) - 19n;
const ED25519_D =
  37095705934669439343138083508754565189542113879843219016388785533085940283555n;

function modPow(base: bigint, exp: bigint, mod: bigint): bigint {
  let result = 1n;
  let b = ((base % mod) + mod) % mod;
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % mod;
    b = (b * b) % mod;
    e >>= 1n;
  }
  return result;
}

/** Returns true if a 32-byte compressed point lies on the Ed25519 curve. */
function isOnEd25519Curve(point: Buffer): boolean {
  if (point.length !== 32) return false;
  let y = 0n;
  for (let i = 31; i >= 0; i--) {
    const byte = i === 31 ? point[i]! & 0x7f : point[i]!;
    y = (y << 8n) + BigInt(byte);
  }
  if (y >= ED25519_P) return false;
  const y2 = (y * y) % ED25519_P;
  const u = (y2 - 1n + ED25519_P) % ED25519_P;
  const v = (ED25519_D * y2 + 1n) % ED25519_P;
  const vInv = modPow(v, ED25519_P - 2n, ED25519_P);
  const x2 = (u * vInv) % ED25519_P;
  if (x2 === 0n) return true;
  // Euler's criterion: x2^((p-1)/2) === 1 (mod p) iff x2 is a quadratic residue
  return modPow(x2, (ED25519_P - 1n) / 2n, ED25519_P) === 1n;
}

/** Derive Metaplex Token Metadata PDA for a Solana mint address. */
export function deriveMetaplexMetadataPda(mint: string): string {
  const programBytes = base58Decode(METAPLEX_METADATA_PROGRAM);
  const mintBytes = base58Decode(mint);
  if (!programBytes || programBytes.length !== 32 || !mintBytes || mintBytes.length !== 32) {
    throw new AdminInputError(422, "invalid_nft_input", "Invalid Solana mint address", "input");
  }
  const prefix = Buffer.from("metadata", "utf8");
  const marker = Buffer.from("ProgramDerivedAddress", "utf8");
  for (let bump = 255; bump >= 0; bump--) {
    const candidate = createHash("sha256")
      .update(prefix)
      .update(programBytes)
      .update(mintBytes)
      .update(Buffer.from([bump]))
      .update(programBytes)
      .update(marker)
      .digest();
    if (!isOnEd25519Curve(candidate)) {
      return base58Encode(candidate);
    }
  }
  throw new AdminInputError(502, "nft_metadata_unavailable", "Unable to derive metadata PDA");
}

/** Validate an avatar/NFT image URL (https:// only, <= 2048 chars, no userinfo, no .svg). */
export function validateAvatarImageUrl(value: unknown, field: string): string | null {
  if (value === null) return null;
  if (typeof value !== "string" || CONTROL_RE.test(value)) {
    throw new AdminInputError(422, "invalid_field", `Invalid ${field}`, field);
  }
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_IMAGE_URL_LEN) {
    throw new AdminInputError(422, "invalid_field", `Invalid ${field}`, field);
  }
  let u: URL;
  try {
    u = new URL(trimmed);
  } catch {
    throw new AdminInputError(422, "invalid_field", `Invalid ${field}`, field);
  }
  if (u.protocol !== "https:" || u.username || u.password) {
    throw new AdminInputError(
      422,
      "invalid_field",
      `${field} must be an https URL without credentials`,
      field,
    );
  }
  try {
    if (/\.svg$/i.test(decodeURIComponent(u.pathname))) {
      throw new AdminInputError(422, "invalid_field", `${field} cannot be an SVG image`, field);
    }
  } catch (e) {
    if (e instanceof AdminInputError) throw e;
    throw new AdminInputError(422, "invalid_field", `Invalid ${field}`, field);
  }
  return trimmed;
}

export function validateNftMint(value: unknown, field = "nft_mint"): string | null {
  if (value === null) return null;
  if (typeof value !== "string") {
    throw new AdminInputError(422, "invalid_field", `Invalid ${field}`, field);
  }
  const trimmed = value.trim();
  const decoded = base58Decode(trimmed);
  if (!decoded || decoded.length !== 32) {
    throw new AdminInputError(422, "invalid_field", `Invalid Solana mint address`, field);
  }
  return trimmed;
}

/** Normalize ipfs:// and ar:// URIs to public HTTPS gateways. */
export function normalizeMetadataUri(raw: string): string {
  const trimmed = raw.trim();
  if (/^ipfs:\/\//i.test(trimmed)) {
    const rest = trimmed.replace(/^ipfs:\/\//i, "").replace(/^ipfs\//i, "");
    return `https://ipfs.io/ipfs/${rest}`;
  }
  if (/^ar:\/\//i.test(trimmed)) {
    const rest = trimmed.replace(/^ar:\/\//i, "");
    return `https://arweave.net/${rest}`;
  }
  return trimmed;
}

/** Extract a 32-byte Solana mint address from a raw mint or Solscan/Tensor/Magic Eden/Explorer URL. */
export function extractSolanaMint(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed.length > 2048 || CONTROL_RE.test(trimmed)) {
    throw new AdminInputError(422, "invalid_nft_input", "Invalid NFT mint or URL", "input");
  }
  const direct = base58Decode(trimmed);
  if (direct && direct.length === 32) return trimmed;

  let u: URL;
  try {
    u = new URL(trimmed);
  } catch {
    throw new AdminInputError(
      422,
      "invalid_nft_input",
      "Expected a Solana mint address or Solscan / Tensor / Magic Eden / Explorer URL",
      "input",
    );
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") {
    throw new AdminInputError(422, "invalid_nft_input", "Invalid URL protocol", "input");
  }
  const host = u.hostname.toLowerCase();
  const segments = u.pathname.split("/").filter(Boolean);
  let candidate: string | null = null;

  if (host === "solscan.io" || host.endsWith(".solscan.io")) {
    const idx = segments.findIndex((s) => s === "token" || s === "account");
    if (idx >= 0 && segments[idx + 1]) candidate = segments[idx + 1]!;
  } else if (host === "tensor.trade" || host.endsWith(".tensor.trade")) {
    const idx = segments.findIndex((s) => s === "item");
    if (idx >= 0 && segments[idx + 1]) candidate = segments[idx + 1]!;
  } else if (
    host === "magiceden.io" ||
    host.endsWith(".magiceden.io") ||
    host === "magiceden.us" ||
    host.endsWith(".magiceden.us")
  ) {
    const idx = segments.findIndex((s) => s === "item-details");
    if (idx >= 0 && segments[idx + 1]) candidate = segments[idx + 1]!;
  } else if (host === "explorer.solana.com" || host === "solana.fm" || host.endsWith(".solana.fm")) {
    const idx = segments.findIndex((s) => s === "address" || s === "token");
    if (idx >= 0 && segments[idx + 1]) candidate = segments[idx + 1]!;
  }

  if (candidate) {
    const decoded = base58Decode(candidate);
    if (decoded && decoded.length === 32) return candidate;
  }
  throw new AdminInputError(
    422,
    "invalid_nft_input",
    "Could not extract a valid Solana mint from the provided link",
    "input",
  );
}

function isPrivateIp(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) {
    const parts = ip.split(".").map(Number);
    const [a, b] = [parts[0]!, parts[1]!];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true; // multicast / reserved
    return false;
  }
  if (family === 6) {
    const lower = ip.toLowerCase();
    if (lower === "::" || lower === "::1") return true;
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // ULA
    if (lower.startsWith("fe8") || lower.startsWith("fe9") || lower.startsWith("fea") || lower.startsWith("feb")) return true; // link-local
    const v4Mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(lower);
    if (v4Mapped) return isPrivateIp(v4Mapped[1]!);
    return false;
  }
  return true;
}

export async function assertSafePublicHttpsUrl(
  rawUrl: string,
  skipDns = false,
): Promise<URL> {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    throw new AdminInputError(502, "nft_metadata_unavailable", "Invalid metadata URI");
  }
  if (u.protocol !== "https:" || u.username || u.password) {
    throw new AdminInputError(502, "nft_metadata_unavailable", "Metadata URI must use https without credentials");
  }
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    throw new AdminInputError(502, "nft_metadata_unavailable", "Blocked private metadata host");
  }
  if (isIP(host)) {
    if (isPrivateIp(host)) {
      throw new AdminInputError(502, "nft_metadata_unavailable", "Blocked private metadata IP");
    }
    return u;
  }
  if (!skipDns) {
    try {
      const addrs = await lookup(host, { all: true });
      if (addrs.length === 0 || addrs.some((a) => isPrivateIp(a.address))) {
        throw new AdminInputError(502, "nft_metadata_unavailable", "Blocked private metadata destination");
      }
    } catch (e) {
      if (e instanceof AdminInputError) throw e;
      throw new AdminInputError(502, "nft_metadata_unavailable", "Could not resolve metadata host");
    }
  }
  return u;
}

/** Decode name, symbol, and uri from a Metaplex Token Metadata account buffer. */
export function decodeMetaplexMetadataAccount(data: Buffer): {
  name: string;
  symbol: string;
  uri: string;
} {
  // Layout: key (1) + update_authority (32) + mint (32) = 65 bytes
  let offset = 65;
  const readBorshString = (): string => {
    if (offset + 4 > data.length) {
      throw new AdminInputError(502, "nft_metadata_unavailable", "Malformed Metaplex metadata account");
    }
    const len = data.readUInt32LE(offset);
    offset += 4;
    if (len > 2048 || offset + len > data.length) {
      throw new AdminInputError(502, "nft_metadata_unavailable", "Malformed Metaplex metadata string");
    }
    const str = data
      .subarray(offset, offset + len)
      .toString("utf8")
      .replace(/\0+$/g, "")
      .trim();
    offset += len;
    return str;
  };
  const name = readBorshString();
  const symbol = readBorshString();
  const uri = readBorshString();
  return { name, symbol, uri };
}

export type NftFetchFn = typeof fetch;
let activeFetch: NftFetchFn | null = null;

/** Test seam to mock Solana RPC and off-chain metadata JSON fetches. */
export function setNftFetch(fn: NftFetchFn | null) {
  activeFetch = fn;
}

async function fetchBoundedJson(rawUrl: string): Promise<Record<string, unknown>> {
  const isMocked = activeFetch !== null;
  const doFetch = activeFetch ?? fetch;
  let currentUrl = rawUrl;

  for (let hop = 0; hop <= 2; hop++) {
    await assertSafePublicHttpsUrl(currentUrl, isMocked);
    let res: Response;
    try {
      res = await doFetch(currentUrl, {
        method: "GET",
        headers: { Accept: "application/json" },
        redirect: "manual",
        signal: AbortSignal.timeout(METADATA_TIMEOUT_MS),
      });
    } catch {
      throw new AdminInputError(502, "nft_metadata_unavailable", "Failed to fetch NFT metadata JSON");
    }
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc || hop === 2) {
        throw new AdminInputError(502, "nft_metadata_unavailable", "Too many metadata redirects");
      }
      currentUrl = new URL(loc, currentUrl).toString();
      continue;
    }
    if (!res.ok) {
      throw new AdminInputError(502, "nft_metadata_unavailable", `Metadata URI returned HTTP ${res.status}`);
    }
    const contentLength = Number(res.headers.get("content-length") ?? 0);
    if (Number.isFinite(contentLength) && contentLength > MAX_METADATA_BYTES) {
      throw new AdminInputError(502, "nft_metadata_unavailable", "NFT metadata JSON exceeds size limit");
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_METADATA_BYTES) {
      throw new AdminInputError(502, "nft_metadata_unavailable", "NFT metadata JSON exceeds size limit");
    }
    try {
      const parsed = JSON.parse(buf.toString("utf8"));
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("not object");
      }
      return parsed as Record<string, unknown>;
    } catch {
      throw new AdminInputError(502, "nft_metadata_unavailable", "NFT metadata is not valid JSON");
    }
  }
  throw new AdminInputError(502, "nft_metadata_unavailable", "Failed to fetch NFT metadata JSON");
}

export interface ResolvedNft {
  mint: string;
  name: string;
  image_url: string;
  collection: string | null;
}

function finalizeResolvedImage(rawImage: string): string {
  const normalized = normalizeMetadataUri(rawImage);
  try {
    const valid = validateAvatarImageUrl(normalized, "image_url");
    if (!valid) throw new Error("empty");
    return valid;
  } catch {
    throw new AdminInputError(
      502,
      "nft_metadata_unavailable",
      "Resolved NFT image URL is missing, unsafe, or an SVG",
    );
  }
}

export async function resolveSolanaNft(rawBody: unknown): Promise<ResolvedNft> {
  const body = object(rawBody, ["input"], ["input"]);
  if (typeof body.input !== "string") {
    throw new AdminInputError(422, "invalid_nft_input", "input must be a string", "input");
  }
  const mint = extractSolanaMint(body.input);
  const rpcUrl = (
    process.env.SOLANA_NFT_RPC_URL ||
    process.env.SOLANA_RPC_URL ||
    DEFAULT_SOLANA_RPC
  ).trim();
  const doFetch = activeFetch ?? fetch;

  const rpcCall = async (method: string, params: unknown): Promise<{ result?: unknown; error?: { code?: number; message?: string } }> => {
    let res: Response;
    try {
      res = await doFetch(rpcUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
      });
    } catch {
      throw new AdminInputError(502, "nft_metadata_unavailable", "Solana RPC request timed out or failed");
    }
    if (!res.ok) {
      throw new AdminInputError(502, "nft_metadata_unavailable", `Solana RPC returned HTTP ${res.status}`);
    }
    try {
      return (await res.json()) as { result?: unknown; error?: { code?: number; message?: string } };
    } catch {
      throw new AdminInputError(502, "nft_metadata_unavailable", "Invalid JSON from Solana RPC");
    }
  };

  // 1. Try DAS getAsset first (supports cNFTs, Token-2022, and cached CDN images)
  try {
    const das = await rpcCall("getAsset", { id: mint });
    if (das.result && typeof das.result === "object") {
      const asset = das.result as {
        content?: {
          json_uri?: string;
          links?: { image?: string };
          files?: Array<{ cdn_uri?: string; uri?: string; mime?: string }>;
          metadata?: { name?: string; symbol?: string };
        };
        grouping?: Array<{ group_key?: string; group_value?: string; collection_metadata?: { name?: string } }>;
      };
      const dasName = asset.content?.metadata?.name?.trim() || "";
      const colGroup = asset.grouping?.find((g) => g.group_key === "collection");
      const dasCollection =
        colGroup?.collection_metadata?.name?.trim() ||
        colGroup?.group_value?.trim() ||
        null;
      const directImage =
        asset.content?.links?.image?.trim() ||
        asset.content?.files?.find((f) => !f.mime || !f.mime.includes("svg"))?.cdn_uri?.trim() ||
        asset.content?.files?.find((f) => !f.mime || !f.mime.includes("svg"))?.uri?.trim() ||
        "";
      if (directImage) {
        return {
          mint,
          name: dasName || mint.slice(0, 8),
          image_url: finalizeResolvedImage(directImage),
          collection: dasCollection,
        };
      }
      if (asset.content?.json_uri) {
        const meta = await fetchBoundedJson(normalizeMetadataUri(asset.content.json_uri));
        const img = typeof meta.image === "string" ? meta.image : "";
        if (img) {
          const metaCol =
            meta.collection && typeof meta.collection === "object" && typeof (meta.collection as Record<string, unknown>).name === "string"
              ? String((meta.collection as Record<string, unknown>).name).trim()
              : null;
          return {
            mint,
            name: (typeof meta.name === "string" && meta.name.trim()) || dasName || mint.slice(0, 8),
            image_url: finalizeResolvedImage(img),
            collection: metaCol || dasCollection,
          };
        }
      }
    }
  } catch (e) {
    // Fall through to Metaplex PDA when DAS is unsupported or errored
    if (e instanceof AdminInputError && e.code === "invalid_nft_input") throw e;
  }

  // 2. Fallback: Metaplex Token Metadata PDA getAccountInfo + off-chain JSON URI
  const pda = deriveMetaplexMetadataPda(mint);
  const accRes = await rpcCall("getAccountInfo", [pda, { encoding: "base64" }]);
  const value = (accRes.result as { value?: { data?: [string, string] } | null } | undefined)?.value;
  if (!value || !Array.isArray(value.data) || typeof value.data[0] !== "string") {
    throw new AdminInputError(404, "nft_not_found", "NFT metadata account not found on Solana");
  }
  const decoded = decodeMetaplexMetadataAccount(Buffer.from(value.data[0], "base64"));
  if (!decoded.uri) {
    throw new AdminInputError(502, "nft_metadata_unavailable", "NFT has no metadata URI");
  }
  const metaJson = await fetchBoundedJson(normalizeMetadataUri(decoded.uri));
  const rawImage = typeof metaJson.image === "string" ? metaJson.image : "";
  if (!rawImage) {
    throw new AdminInputError(502, "nft_metadata_unavailable", "NFT metadata JSON does not include an image");
  }
  const collectionName =
    metaJson.collection &&
    typeof metaJson.collection === "object" &&
    typeof (metaJson.collection as Record<string, unknown>).name === "string"
      ? String((metaJson.collection as Record<string, unknown>).name).trim() || null
      : null;

  return {
    mint,
    name: (typeof metaJson.name === "string" && metaJson.name.trim()) || decoded.name || mint.slice(0, 8),
    image_url: finalizeResolvedImage(rawImage),
    collection: collectionName,
  };
}
