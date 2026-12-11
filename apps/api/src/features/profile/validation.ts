import type { IncomingMessage } from "node:http";
import { AdminInputError } from "../admin-users/common.ts";
import { validateAvatarImageUrl, validateNftMint } from "../admin-users/nft.ts";

export class ProfileInputError extends Error {
  readonly status: number;
  readonly code: string;
  readonly field?: string;
  constructor(status: number, code: string, message: string, field?: string) {
    super(message);
    this.status = status; this.code = code; this.field = field;
  }
}

const invalid = (field: string, code = "invalid_field"): never => {
  throw new ProfileInputError(422, code, "Invalid field", field);
};
const length = (value: string) => [...value].length;
const profileFields = new Set(["display_name", "handle", "avatar_url", "nft_avatar_url", "nft_mint", "socials", "department", "title", "bio", "skills", "show_wallet"]);
const projectFields = new Set(["title", "result", "description", "image_url", "tags", "repo_url", "demo_url", "sort_order"]);
const socialFields = ["x", "github", "telegram", "website"] as const;

function checkUnicode(value: string, field: string) {
  for (let index = 0; index < value.length; index++) {
    const unit = value.charCodeAt(index);
    if (unit === 0 || (unit >= 0xdc00 && unit <= 0xdfff)) invalid(field);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = value.charCodeAt(++index);
      if (!(next >= 0xdc00 && next <= 0xdfff)) invalid(field);
    }
  }
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ProfileInputError(400, "invalid_request", "Expected a JSON object");
  }
  return value as Record<string, unknown>;
}
function whitelist(value: Record<string, unknown>, allowed: ReadonlySet<string>) {
  for (const key of Object.keys(value)) if (!allowed.has(key)) invalid(key, "unknown_field");
}
function text(value: unknown, field: string, maximum?: number, required = false): string | null {
  if (value === null && !required) return null;
  if (typeof value !== "string") return invalid(field);
  checkUnicode(value, field);
  const clean = value.trim();
  if ((required && !clean) || (maximum !== undefined && length(clean) > maximum)) return invalid(field);
  return clean;
}
function url(value: unknown, field: string, httpsOnly = false): string | null {
  if (value === null) return null;
  if (typeof value !== "string") return invalid(field);
  checkUnicode(value, field);
  try {
    const parsed = new URL(value.trim());
    if (!(httpsOnly ? parsed.protocol === "https:" : ["http:", "https:"].includes(parsed.protocol)) ||
        !parsed.hostname || parsed.username || parsed.password) return invalid(field);
    return parsed.toString();
  } catch { return invalid(field); }
}
function strings(value: unknown, field: string, count: number, itemLength: number): string[] {
  if (!Array.isArray(value)) return invalid(field);
  if (value.length > count) return invalid(field, field === "skills" ? "skills_too_many" : "invalid_tags");
  return value.map(item => {
    if (typeof item !== "string") return invalid(field);
    checkUnicode(item, field);
    const clean = item.trim().replace(/\s+/g, " ");
    if (!clean || length(clean) > itemLength) return invalid(field);
    return clean;
  });
}
function socials(value: unknown): Record<string, string | null> | null {
  if (value === null) return null;
  if (!value || typeof value !== "object" || Array.isArray(value)) return invalid("socials");
  const source = value as Record<string, unknown>;
  if (Object.keys(source).length !== socialFields.length || socialFields.some(key => !Object.hasOwn(source, key))) return invalid("socials");
  const result: Record<string, string | null> = {};
  for (const key of socialFields) {
    const item = source[key];
    if (item === null) { result[key] = null; continue; }
    if (typeof item !== "string") return invalid(`socials.${key}`);
    checkUnicode(item, `socials.${key}`);
    const clean = item.trim();
    if (key !== "website" && /^@?[A-Za-z0-9_][A-Za-z0-9_.-]{0,38}$/.test(clean) && !clean.includes(".")) {
      result[key] = clean; continue;
    }
    const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(clean) ? clean : `https://${clean}`;
    const parsed = url(withScheme, `socials.${key}`);
    if (!parsed || !new URL(parsed).hostname.includes(".")) return invalid(`socials.${key}`);
    result[key] = clean;
  }
  return result;
}

/** Bound memory and time before any mutation. The caller closes rejected bodies. */
export async function readProfileJson(req: IncomingMessage): Promise<unknown> {
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers["content-type"] ?? "")) {
    throw new ProfileInputError(400, "invalid_request", "Expected application/json");
  }
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const timeout = setTimeout(() => fail("Request body timed out"), 5000);
    timeout.unref();
    const cleanup = () => {
      clearTimeout(timeout);
      req.off("data", data); req.off("end", end); req.off("error", fail); req.off("aborted", abort);
    };
    const fail = (_cause?: unknown) => { cleanup(); reject(new ProfileInputError(400, "invalid_request", "Invalid request body")); };
    const abort = () => fail();
    const data = (chunk: Buffer) => {
      size += chunk.length;
      if (size > 16384) { fail(); req.resume(); return; }
      chunks.push(chunk);
    };
    const end = () => {
      cleanup();
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); }
      catch { reject(new ProfileInputError(400, "invalid_request", "Invalid JSON")); }
    };
    req.on("data", data); req.on("end", end); req.on("error", fail); req.on("aborted", abort);
  });
}

export function validateMePatch(input: unknown): Record<string, unknown> {
  const source = object(input); whitelist(source, profileFields);
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    if (typeof value === "string") checkUnicode(value, key);
    if (key === "handle") {
      if (value === null) out[key] = null;
      else if (typeof value !== "string" || !/^[a-z0-9_]{3,20}$/.test(value.trim().toLowerCase()) || value.trim().toLowerCase() === "featured") invalid(key, "invalid_handle");
      else out[key] = value.trim().toLowerCase();
    } else if (key === "display_name") {
      if (value !== null && (typeof value !== "string" || !value.trim() || length(value.trim()) > 60)) invalid(key, "invalid_display_name");
      out[key] = value === null ? null : (value as string).trim();
    } else if (key === "bio") {
      if (typeof value === "string" && length(value.trim()) > 160) invalid(key, "bio_too_long");
      out[key] = text(value, key, 160);
    } else if (key === "department") {
      if (value !== null && typeof value !== "string") invalid(key);
      out[key] = value; // A department key is opaque, including surrounding whitespace.
    } else if (key === "title") out[key] = text(value, key);
    else if (key === "avatar_url") out[key] = url(value, key);
    else if (key === "nft_avatar_url") {
      try { out[key] = validateAvatarImageUrl(value, key); }
      catch (e) {
        if (e instanceof AdminInputError) throw new ProfileInputError(e.status, e.code, e.message, e.field);
        throw e;
      }
    } else if (key === "nft_mint") {
      try { out[key] = validateNftMint(value, key); }
      catch (e) {
        if (e instanceof AdminInputError) throw new ProfileInputError(e.status, e.code, e.message, e.field);
        throw e;
      }
    } else if (key === "skills") out[key] = strings(value, key, 10, 30);
    else if (key === "socials") out[key] = socials(value);
    else if (key === "show_wallet") {
      if (typeof value !== "boolean") invalid(key);
      out[key] = value;
    }
  }
  if (Object.hasOwn(out, "nft_avatar_url") && out.nft_avatar_url === null && !Object.hasOwn(out, "nft_mint")) {
    out.nft_mint = null;
  }
  return out;
}

export function validateProjectPatch(input: unknown, create = false): Record<string, unknown> {
  const source = object(input); whitelist(source, projectFields);
  if (create && (!Object.hasOwn(source, "title") || !Object.hasOwn(source, "tags"))) invalid(!Object.hasOwn(source, "title") ? "title" : "tags");
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(source)) {
    if (typeof value === "string") checkUnicode(value, key);
    if (key === "title") out[key] = text(value, key, 80, true);
    else if (key === "result") out[key] = text(value, key, 40);
    else if (key === "description") out[key] = text(value, key, 160);
    else if (key === "tags") out[key] = strings(value, key, 6, 24);
    else if (key === "image_url") out[key] = url(value, key);
    else if (key === "repo_url" || key === "demo_url") out[key] = url(value, key, true);
    else if (key === "sort_order") {
      if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > 2147483647) invalid(key);
      out[key] = value;
    }
  }
  return out;
}
