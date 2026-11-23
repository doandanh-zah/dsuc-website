/** Fixed origins: never derive cross-origin destinations from request headers or query values. */
export const ADMIN_ORIGIN = "https://admin.dsuc.website";
export const PUBLIC_ORIGIN = "https://dsuc.website";

export function isAdminHost(hostname: string): boolean {
  return hostname.toLowerCase() === "admin.dsuc.website" || hostname.toLowerCase() === "admin.localhost";
}

function adminPrefix(path: string): string | null {
  const first = /^\/[^/?#]+/.exec(path)?.[0];
  if (!first) return null;
  try {
    return decodeURIComponent(first) === "/admin" ? first : null;
  } catch {
    return null;
  }
}

export function isInternalAdminPath(path: string): boolean {
  return adminPrefix(path) !== null;
}

/** Browser-facing path, retaining search/hash when supplied by a link. */
export function adminPath(path: string): string {
  const prefix = adminPrefix(path);
  if (!prefix) return path;
  const result = path.slice(prefix.length);
  return !result || result.startsWith("?") || result.startsWith("#") ? `/${result}` : `/${result.replace(/^\/+/, "")}`;
}

/** Legacy prefix remains available on isolated development/preview hosts. */
export function adminUiHref(path: string, currentPath: string): string {
  return isInternalAdminPath(currentPath) ? path : adminPath(path);
}

/** Keep nav/count keys internal while the address bar uses the admin host's clean paths. */
export function adminInternalPath(path: string): string {
  return isInternalAdminPath(path) ? path : path === "/" ? "/admin/content" : `/admin${path}`;
}

/** Agent consent page (#166, Backend ADMIN_APP_URL + /oauth/consent). Served as-is on the admin host, never rewritten under /admin. */
export const OAUTH_CONSENT_PATH = "/oauth/consent";

export function isOAuthConsentPath(path: string): boolean {
  return path === OAUTH_CONSENT_PATH || path === `${OAUTH_CONSENT_PATH}/`;
}

export function canonicalAdminUrl(path: string, search = ""): URL {
  const target = new URL(ADMIN_ORIGIN);
  target.pathname = adminPath(path);
  target.search = search;
  return target;
}


export function isPublicHost(hostname: string): boolean {
  return hostname.toLowerCase() === "dsuc.website" || hostname.toLowerCase() === "www.dsuc.website";
}

/** Only the identified admin host needs to leave its origin to reach the public app. */
export function publicSiteHref(path: string, hostname: string, port = ""): string {
  if (hostname.toLowerCase() === "admin.dsuc.website") return `${PUBLIC_ORIGIN}${path}`;
  if (hostname.toLowerCase() === "admin.localhost") {
    const localPort = /^\d+$/.test(port) && Number(port) > 0 && Number(port) <= 65535 ? `:${port}` : "";
    return `http://localhost${localPort}${path}`;
  }
  return path;
}

export function adminEntryHref(hostname: string): string {
  return isPublicHost(hostname) ? ADMIN_ORIGIN : isAdminHost(hostname) ? "/" : "/admin";
}
