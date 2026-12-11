import { createHash, createHmac, randomUUID } from "node:crypto";
import type { ImageKind } from "./rules";

export type R2Config = {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  /** Public base URL without trailing slash (e.g. "https://media.dsuc.website"). */
  publicUrl: string;
};

export type R2UploadResult = {
  url: string;
  width: number;
  height: number;
};

const CACHE_CONTROL = "public, max-age=31536000, immutable";
const REGION = "auto";
const SERVICE = "s3";

const KIND_META: Record<ImageKind, { ext: string; contentType: string }> = {
  jpeg: { ext: "jpg", contentType: "image/jpeg" },
  png: { ext: "png", contentType: "image/png" },
  webp: { ext: "webp", contentType: "image/webp" },
};

/** Reads all five R2 env vars; returns undefined unless every one is non-empty. */
export function readR2Config(env: Readonly<Record<string, string | undefined>>): R2Config | undefined {
  const accountId = env.R2_ACCOUNT_ID?.trim() ?? "";
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim() ?? "";
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim() ?? "";
  const bucket = env.R2_BUCKET?.trim() ?? "";
  const publicUrl = (env.R2_PUBLIC_URL?.trim() ?? "").replace(/\/+$/, "");
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket || !publicUrl) return undefined;
  return { accountId, accessKeyId, secretAccessKey, bucket, publicUrl };
}

function sha256Hex(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return createHmac("sha256", key).update(data).digest();
}

function encodePath(path: string): string {
  return path
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

function formatAmzDate(date: Date): { amzDate: string; dateStamp: string } {
  const amzDate = date.toISOString().replace(/[:-]|\.\d{3}/g, "");
  return { amzDate, dateStamp: amzDate.slice(0, 8) };
}

/** Extracts pixel dimensions from PNG, JPEG, or WebP headers; returns 0x0 if unknown. */
export function imageDimensions(bytes: Uint8Array, kind: ImageKind): { width: number; height: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  if (kind === "png") {
    if (
      bytes.length >= 24 &&
      bytes[12] === 0x49 &&
      bytes[13] === 0x48 &&
      bytes[14] === 0x44 &&
      bytes[15] === 0x52
    ) {
      return { width: view.getUint32(16, false), height: view.getUint32(20, false) };
    }
    return { width: 0, height: 0 };
  }

  if (kind === "jpeg") {
    let offset = 2;
    while (offset + 4 < bytes.length) {
      if (bytes[offset] !== 0xff) break;
      while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
      if (offset >= bytes.length) break;
      const marker = bytes[offset++];
      if (marker === 0xd9 || marker === 0xda) break;
      if ((marker >= 0xd0 && marker <= 0xd8) || marker === 0x01) continue;
      if (offset + 2 > bytes.length) break;
      const len = view.getUint16(offset, false);
      if (len < 2 || offset + len > bytes.length) break;
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && offset + 7 <= bytes.length) {
        return { height: view.getUint16(offset + 3, false), width: view.getUint16(offset + 5, false) };
      }
      offset += len;
    }
    return { width: 0, height: 0 };
  }

  if (kind === "webp" && bytes.length >= 16) {
    const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
    if (chunk === "VP8 " && bytes.length >= 30 && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
      return {
        width: view.getUint16(26, true) & 0x3fff,
        height: view.getUint16(28, true) & 0x3fff,
      };
    }
    if (chunk === "VP8L" && bytes.length >= 25 && bytes[20] === 0x2f) {
      const bits = view.getUint32(21, true);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === "VP8X" && bytes.length >= 30) {
      return {
        width: 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)),
        height: 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)),
      };
    }
  }

  return { width: 0, height: 0 };
}

export function buildObjectKey(kind: ImageKind, now: Date, id = randomUUID()): string {
  const year = String(now.getUTCFullYear());
  const month = String(now.getUTCMonth() + 1).padStart(2, "0");
  return `uploads/${year}/${month}/${id}.${KIND_META[kind].ext}`;
}

/** Signs and uploads an image object to Cloudflare R2 using AWS Signature Version 4. */
export async function uploadToR2({
  bytes,
  kind,
  config,
  fetch: fetchFn,
  now = new Date(),
  log,
}: {
  bytes: Uint8Array;
  kind: ImageKind;
  config: R2Config;
  fetch: typeof fetch;
  now?: Date;
  log?: (message: string) => void;
}): Promise<R2UploadResult | null> {
  const { contentType } = KIND_META[kind];
  const key = buildObjectKey(kind, now);
  const host = `${config.accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = `/${encodePath(config.bucket)}/${encodePath(key)}`;
  const endpoint = `https://${host}${canonicalUri}`;

  const { amzDate, dateStamp } = formatAmzDate(now);
  const payloadHash = sha256Hex(bytes);

  const signedHeaderEntries: [string, string][] = [
    ["cache-control", CACHE_CONTROL],
    ["content-type", contentType],
    ["host", host],
    ["x-amz-content-sha256", payloadHash],
    ["x-amz-date", amzDate],
  ];
  const canonicalHeaders = signedHeaderEntries.map(([k, v]) => `${k}:${v}\n`).join("");
  const signedHeaders = signedHeaderEntries.map(([k]) => k).join(";");

  const canonicalRequest = ["PUT", canonicalUri, "", canonicalHeaders, signedHeaders, payloadHash].join("\n");
  const credentialScope = `${dateStamp}/${REGION}/${SERVICE}/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, credentialScope, sha256Hex(canonicalRequest)].join("\n");

  const kDate = hmacSha256(`AWS4${config.secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, REGION);
  const kService = hmacSha256(kRegion, SERVICE);
  const kSigning = hmacSha256(kService, "aws4_request");
  const signature = createHmac("sha256", kSigning).update(stringToSign).digest("hex");

  const authorization = `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  let res: Response;
  try {
    res = await fetchFn(endpoint, {
      method: "PUT",
      headers: {
        Authorization: authorization,
        "Cache-Control": CACHE_CONTROL,
        "Content-Type": contentType,
        "x-amz-content-sha256": payloadHash,
        "x-amz-date": amzDate,
      },
      body: new Uint8Array(bytes),
    });
  } catch {
    log?.("upload: r2 unreachable");
    return null;
  }

  if (!res.ok) {
    log?.(`upload: r2 answered ${res.status}`);
    return null;
  }

  const publicUrl = config.publicUrl.replace(/\/+$/, "");
  const { width, height } = imageDimensions(bytes, kind);
  return { url: `${publicUrl}/${key}`, width, height };
}
