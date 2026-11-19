/* eslint-disable @typescript-eslint/no-require-imports -- Shared by browser tests and the manual Node login helper. */
const { permitsApiRequest } = require("./settings.cjs");

const readMethods = new Set(["GET", "HEAD", "OPTIONS"]);
const assetTypes = new Set(["script", "stylesheet", "image", "font", "media", "manifest"]);
const oauthOrigins = new Set(["https://accounts.google.com", "https://github.com", "https://twitter.com", "https://x.com"]);
const productionHosts = new Set(["dsuc.website", "www.dsuc.website", "api.dsuc.website", "dsuc-website.vercel.app"]);

function apiPath(staging, raw) {
  const base = new URL(`${staging.apiURL.replace(/\/+$/, "")}/`);
  const url = new URL(raw);
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return null;
  return `/${url.pathname.slice(base.pathname.length)}`;
}

function officialIdentityRequest(url, method, resourceType) {
  if (url.origin !== "https://auth.privy.io") return false;
  const path = url.pathname;
  // Login, refresh and app configuration routes in the pinned SDK; wallet writes are excluded.
  if (/^\/api\/v1\/apps\/[^/]+$/.test(path) || path === "/api/v1/users/me") return readMethods.has(method);
  if (path === "/api/v1/sessions") return readMethods.has(method) || method === "POST";
  if (/^\/api\/v1\/(oauth|siws)\/(init|authenticate)$/.test(path) ||
      path === "/api/v1/sessions/logout" || path === "/api/v1/analytics_events" ||
      /^\/api\/v1\/mfa_auth\/(passkeys|totp)\/(init|verify)$/.test(path)) {
    return method === "POST" || method === "OPTIONS";
  }
  return /^\/apps\/[^/]+\/embedded-wallets$/.test(path) &&
    ["GET", "HEAD"].includes(method) && resourceType === "document";
}

/**
 * Route metadata only: never inspect token values or request bodies.
 * @param {{ url: string, method: string, resourceType?: string, hasAuthorization?: boolean, frameOrigin?: string, contentType?: string }} request
 * @param {{ apiURL: string, feURL: string }} staging
 * @param {{ allowBootstrap?: boolean, submitTestId?: string, attemptId?: string }} policy
 */
function requestDecision(request, staging, policy = {}) {
  let url;
  try { url = new URL(request.url); } catch { return { allowed: false, reason: "invalid_url" }; }
  const method = request.method.toUpperCase();
  const resourceType = request.resourceType || "fetch";
  if (["data:", "blob:", "about:"].includes(url.protocol)) {
    return { allowed: ["GET", "HEAD"].includes(method) && !request.hasAuthorization, reason: "local_resource" };
  }
  if (url.protocol !== "https:" || url.username || url.password || /%(2f|5c|00)/i.test(url.pathname)) {
    return { allowed: false, reason: "unsafe_url" };
  }
  if (productionHosts.has(url.hostname.toLowerCase().replace(/\.$/, ""))) return { allowed: false, reason: "production_target" };
  if (/(^|\/)__test(?:\/|$)|(^|\/)api\/mock/.test(url.pathname)) return { allowed: false, reason: "fixture_request" };

  const path = apiPath(staging, url.href);
  if (path !== null) return {
    allowed: (resourceType === "fetch" || method === "OPTIONS") && permitsApiRequest(method, path, policy),
    reason: "staging_api_policy",
  };
  if (url.origin === new URL(staging.apiURL).origin) return { allowed: false, reason: "outside_staging_base" };
  if (officialIdentityRequest(url, method, resourceType)) return { allowed: true, reason: "identity_allowlist" };
  if (request.hasAuthorization) return { allowed: false, reason: "authorization_outside_staging" };
  if (url.origin === "https://auth.privy.io" && url.pathname === "/api/v1/oauth/callback" &&
      resourceType === "document" && ["GET", "HEAD"].includes(method)) return { allowed: true, reason: "oauth_callback" };
  // The pinned Privy SDK reads its wallet catalog on guest pages; no wallet RPC or writes.
  if (url.origin === "https://explorer-api.walletconnect.com" && url.pathname === "/v3/wallets" &&
      method === "GET" && resourceType === "fetch" && request.frameOrigin === new URL(staging.feURL).origin) {
    return { allowed: true, reason: "wallet_catalog_read" };
  }
  // The Privy embedded-wallet document declares this report-uri in its CSP.
  // Browser-generated CSP reports only; generic fetch/beacon telemetry is excluded.
  if (url.origin === "https://csp-report.browser-intake-datadoghq.com" && url.pathname === "/api/v2/logs" &&
      method === "POST" && resourceType === "other" && request.frameOrigin === new URL(staging.feURL).origin &&
      request.contentType?.split(";")[0].trim().toLowerCase() === "application/csp-report") {
    return { allowed: true, reason: "identity_csp_report" };
  }
  const lessonEmbed = (url.origin === "https://www.youtube-nocookie.com" && /^\/embed\/[a-zA-Z0-9_-]{6,20}$/.test(url.pathname)) ||
    (url.origin === "https://player.vimeo.com" && /^\/video\/\d+$/.test(url.pathname));
  if (lessonEmbed && resourceType === "document" && ["GET", "HEAD"].includes(method)) return { allowed: true, reason: "lesson_embed" };

  const businessPath = /(?:^|\/)auth\/session(?:\/|$)|(?:^|\/)(?:health|me|members|public|tracks|courses|lessons|tests|exercises|certificates|departments|admin)(?:\/|$)/.test(url.pathname);
  const frontendMemberNavigation = url.origin === new URL(staging.feURL).origin && /^\/members(?:\/|$)/.test(url.pathname) &&
    ["GET", "HEAD"].includes(method) && (resourceType === "document" || url.searchParams.has("_rsc"));
  if (businessPath && !frontendMemberNavigation) return { allowed: false, reason: "business_outside_staging" };

  if (url.origin === new URL(staging.feURL).origin) {
    return { allowed: readMethods.has(method), reason: "frontend_read_only" };
  }
  // OAuth provider pages may submit their own login forms, but FE-origin API calls cannot use this exception.
  if (oauthOrigins.has(url.origin) &&
      ((resourceType === "document" && ["GET", "HEAD"].includes(method)) || request.frameOrigin === url.origin)) {
    return { allowed: true, reason: "oauth_provider" };
  }
  if (url.origin === "https://challenges.cloudflare.com" && url.pathname.startsWith("/cdn-cgi/challenge-platform/") &&
      (readMethods.has(method) || (method === "POST" && request.frameOrigin === url.origin))) {
    return { allowed: true, reason: "login_challenge" };
  }
  const asset = assetTypes.has(resourceType) && ["GET", "HEAD"].includes(method) &&
    /\.(?:js|mjs|css|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|mp4|webm|ogg|webmanifest)$/i.test(url.pathname);
  return { allowed: asset, reason: asset ? "external_static_asset" : "outside_staging_target" };
}

/**
 * @param {object} context
 * @param {{ apiURL: string, feURL: string }} staging
 * @param {() => { allowBootstrap?: boolean, submitTestId?: string, attemptId?: string }} getPolicy
 */
async function installRequestBoundary(context, staging, getPolicy = () => ({})) {
  const reasons = new Set();
  let rejectRequest;
  const violation = new Promise((resolve) => { rejectRequest = resolve; });
  const failure = () => new Error(`Staging request blocked before send: ${[...reasons].join(", ")}. Confirm the FE API build target and explicit identity allowlist.`);
  const api = new URL(`${staging.apiURL.replace(/\/+$/, "")}/`);
  if (typeof context.addInitScript === "function") {
    await context.addInitScript(({ origin, prefix }) => {
      const originalFetch = window.fetch.bind(window);
      window.fetch = (input, init) => {
        const raw = typeof input === "string" || input instanceof URL ? String(input) : input.url;
        let scoped = false;
        try {
          const url = new URL(raw, window.location.href);
          scoped = url.origin === origin && url.pathname.startsWith(prefix);
        } catch { /* Native fetch retains responsibility for invalid input. */ }
        return originalFetch(input, scoped ? { ...init, redirect: "error" } : init);
      };
    }, { origin: api.origin, prefix: api.pathname });
  }
  await context.route("**/*", async (route) => {
    const request = route.request();
    let frameOrigin;
    try { frameOrigin = new URL(request.frame().url()).origin; } catch { /* Requests without a frame get no provider exception. */ }
    const headers = typeof request.headers === "function" ? request.headers() : {};
    const hasAuthorization = Object.keys(headers).some((name) => name.toLowerCase() === "authorization");
    const contentTypeName = Object.keys(headers).find((name) => name.toLowerCase() === "content-type");
    const contentType = contentTypeName ? headers[contentTypeName] : undefined;
    const decision = requestDecision({
      url: request.url(), method: request.method(), hasAuthorization, frameOrigin, contentType,
      resourceType: typeof request.resourceType === "function" ? request.resourceType() : "fetch",
    }, staging, getPolicy());
    if (!decision.allowed) {
      reasons.add(decision.reason);
      rejectRequest(decision.reason);
      await route.abort("blockedbyclient");
      return;
    }
    await route.continue();
  });
  return {
    assertAllowed() { if (reasons.size) throw failure(); },
    /** @template T @param {Promise<T>} work @returns {Promise<T>} */
    guard(work) { return Promise.race([work, violation.then(() => { throw failure(); })]); },
  };
}

exports.apiPath = apiPath;
exports.requestDecision = requestDecision;
exports.installRequestBoundary = installRequestBoundary;
