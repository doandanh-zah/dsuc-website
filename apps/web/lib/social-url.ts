import { PUBLIC_ORIGIN, isPublicHost } from "@/lib/admin-url";

/** Fixed origin: never derive cross-origin destinations from request headers or query values. */
export const SOCIAL_ORIGIN = "https://social.dsuc.website";

export function isSocialHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === "social.dsuc.website" || lower === "social.localhost";
}

function socialPrefix(path: string): string | null {
  const first = /^\/[^/?#]+/.exec(path)?.[0];
  if (!first) return null;
  try {
    return decodeURIComponent(first) === "/social" ? first : null;
  } catch {
    return null;
  }
}

export function isInternalSocialPath(path: string): boolean {
  return socialPrefix(path) !== null;
}

/** Browser-facing path on social.dsuc.website, retaining search/hash when supplied by a link. */
export function socialPath(path: string): string {
  const prefix = socialPrefix(path);
  if (!prefix) return path;
  const result = path.slice(prefix.length);
  return !result || result.startsWith("?") || result.startsWith("#") ? `/${result}` : `/${result.replace(/^\/+/, "")}`;
}

/** Keep /social/* prefix on localhost/preview hosts; strip it on social.dsuc.website / social.localhost. */
export function socialUiHref(path: string, currentPath: string): string {
  return isInternalSocialPath(currentPath) ? path : socialPath(path);
}

/** Normalize any browser pathname (clean host path or /social/*) back to internal /social/* key. */
export function socialInternalPath(path: string): string {
  if (isInternalSocialPath(path)) {
    const cleaned = path.replace(/\/+$/, "");
    return cleaned || "/social";
  }
  if (path === "/" || path === "") return "/social";
  return `/social${path.startsWith("/") ? path : `/${path}`}`;
}

export function canonicalSocialUrl(path: string, search = ""): URL {
  const target = new URL(SOCIAL_ORIGIN);
  target.pathname = socialPath(path);
  target.search = search;
  return target;
}

/** Leave the Social host cleanly to reach the public dsuc.website app. */
export function socialToPublicHref(path: string, hostname: string, port = ""): string {
  const lower = hostname.toLowerCase();
  if (lower === "social.dsuc.website") return `${PUBLIC_ORIGIN}${path}`;
  if (lower === "social.localhost") {
    const localPort = /^\d+$/.test(port) && Number(port) > 0 && Number(port) <= 65535 ? `:${port}` : "";
    return `http://localhost${localPort}${path}`;
  }
  return path;
}

export function socialEntryHref(hostname: string): string {
  return isPublicHost(hostname) ? SOCIAL_ORIGIN : isSocialHost(hostname) ? "/" : "/social";
}
