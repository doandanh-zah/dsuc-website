import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { installRequestBoundary, requestDecision } from "./request-boundary.cjs";

const staging = { apiURL: "https://api.staging.example.invalid/v1", feURL: "https://web.staging.example.invalid" };

function routeContext() {
  let intercept;
  let init;
  let initArgs;
  const context = {
    async addInitScript(fn, args) { init = fn; initArgs = args; },
    async route(_pattern, callback) { intercept = callback; },
  };
  return {
    context,
    script() { return { init, initArgs }; },
    async request(metadata) {
      const result = { continued: false, aborted: false };
      await intercept({
        request: () => ({
          url: () => metadata.url, method: () => metadata.method || "POST",
          resourceType: () => metadata.resourceType || "fetch",
          // Only the header name exists; no token or fake token is constructed.
          headers: () => ({ ...(metadata.hasAuthorization ? { Authorization: undefined } : {}),
            ...(metadata.contentType ? { "Content-Type": metadata.contentType } : {}) }),
          frame: () => ({ url: () => metadata.frameOrigin || staging.feURL }),
        }),
        async continue() { result.continued = true; },
        async abort() { result.aborted = true; },
      });
      return result;
    },
  };
}

test("business/auth traffic to production, another host or base is aborted before network", async () => {
  for (const url of [
    "https://api.dsuc.website/auth/session", "https://api.dsuc.website./auth/session",
    "https://other.example.invalid/auth/session", "https://other.example.invalid/v1/auth/session",
    "https://api.staging.example.invalid/auth/session", "https://api.staging.example.invalid/v2/auth/session",
    "https://api.staging.example.invalid/v10/auth/session", "https://api.staging.example.invalid:444/v1/auth/session",
    "https://api.staging.example.invalid/v1/../auth/session", "https://api.staging.example.invalid/v1/%2e%2e%2fauth/session",
    "https://web.staging.example.invalid/auth/session",
  ]) {
    const fake = routeContext();
    const boundary = await installRequestBoundary(fake.context, staging, () => ({ allowBootstrap: true }));
    assert.deepEqual(await fake.request({ url, hasAuthorization: true }), { continued: false, aborted: true });
    assert.throws(() => boundary.assertAllowed(), /Staging request blocked before send/);
  }
});

test("unknown reads cannot send business data or auth headers through a static/FE exception", async () => {
  for (const metadata of [
    { url: "https://other.example.invalid/v1/members", method: "GET" },
    { url: "https://web.staging.example.invalid/public/stats", method: "GET" },
    { url: "https://other.example.invalid/unclassified", method: "GET" },
    { url: "https://assets.example.invalid/app.js", method: "GET", resourceType: "script", hasAuthorization: true },
    { url: "https://api.staging.example.invalid/v1/auth/session", method: "POST", resourceType: "xhr" },
    { url: "https://api.staging.example.invalid/v1/auth/session", method: "POST", resourceType: "document" },
  ]) {
    assert.equal(requestDecision(metadata, staging, { allowBootstrap: true }).allowed, false);
  }
});

test("only the confirmed staging bootstrap may write; later request failure rejects a waiting auth/login operation", async () => {
  const fake = routeContext();
  const boundary = await installRequestBoundary(fake.context, staging, () => ({ allowBootstrap: true }));
  assert.deepEqual(await fake.request({ url: `${staging.apiURL}/auth/session`, hasAuthorization: true }), { continued: true, aborted: false });
  const pending = boundary.guard(new Promise(() => {}));
  const rejected = assert.rejects(pending, (error) => {
    assert.match(error.message, /Staging request blocked before send/);
    assert.doesNotMatch(error.message, /https:|Authorization|request body/i);
    return true;
  });
  assert.deepEqual(await fake.request({ url: "https://other.example.invalid/auth/session" }), { continued: false, aborted: true });
  await rejected;
});

test("manual login and smoke share the boundary, including exact SDK origins and paths", async () => {
  for (const metadata of [
    { url: "https://auth.privy.io/api/v1/oauth/init", method: "POST" },
    { url: "https://auth.privy.io/api/v1/oauth/authenticate", method: "POST", hasAuthorization: true },
    { url: "https://auth.privy.io/api/v1/sessions", method: "POST", hasAuthorization: true },
    { url: "https://auth.privy.io/api/v1/apps/public-app-id", method: "GET" },
    { url: "https://auth.privy.io/apps/public-app-id/embedded-wallets", method: "GET", resourceType: "document" },
    { url: "https://auth.privy.io/api/v1/oauth/callback", method: "GET", resourceType: "document" },
  ]) {
    const fake = routeContext();
    const boundary = await installRequestBoundary(fake.context, staging, () => ({ allowBootstrap: true }));
    assert.deepEqual(await fake.request(metadata), { continued: true, aborted: false });
    boundary.assertAllowed();
  }
  for (const url of [
    "https://auth.privy.io.evil.example.invalid/api/v1/sessions", "https://auth.privy.io:444/api/v1/sessions",
    "https://auth.privy.io/auth/session", "https://auth.privy.io/api/v1/auth/session",
    "https://auth.privy.io/api/v1/wallets/wallet-id/rpc",
  ]) assert.equal(requestDecision({ url, method: "POST", hasAuthorization: true }, staging).allowed, false);
  assert.equal(requestDecision({ url: "https://auth.privy.io/api/v1/oauth/callback", method: "GET", resourceType: "document", hasAuthorization: true }, staging).allowed, false);
});

test("OAuth provider self-frame cannot be used by an FE-origin business request", () => {
  assert.equal(requestDecision({ url: "https://accounts.google.com/o/oauth2/v2/auth", method: "GET", resourceType: "document" }, staging).allowed, true);
  assert.equal(requestDecision({ url: "https://accounts.google.com/signin/submit", method: "POST", frameOrigin: "https://accounts.google.com" }, staging).allowed, true);
  for (const metadata of [
    { url: "https://accounts.google.com/auth/session", method: "POST", frameOrigin: staging.feURL },
    { url: "https://accounts.google.com/auth/session", method: "GET", resourceType: "document" },
    { url: "https://github.com/login", method: "POST", frameOrigin: staging.feURL },
    { url: "https://accounts.google.com/signin/submit", method: "POST", frameOrigin: "https://accounts.google.com", hasAuthorization: true },
  ]) assert.equal(requestDecision(metadata, staging).allowed, false);
});

test("official login challenge has a bounded path and never receives FE business or Authorization requests", () => {
  const url = "https://challenges.cloudflare.com/cdn-cgi/challenge-platform/widget";
  assert.equal(requestDecision({ url, method: "GET", resourceType: "document" }, staging).allowed, true);
  assert.equal(requestDecision({ url, method: "POST", frameOrigin: "https://challenges.cloudflare.com" }, staging).allowed, true);
  assert.equal(requestDecision({ url, method: "POST", frameOrigin: staging.feURL }, staging).allowed, false);
  assert.equal(requestDecision({ url, method: "POST", frameOrigin: "https://challenges.cloudflare.com", hasAuthorization: true }, staging).allowed, false);
  assert.equal(requestDecision({ url: "https://challenges.cloudflare.com/cdn-cgi/challenge-platform/auth/session", method: "POST", frameOrigin: staging.feURL }, staging).allowed, false);
});

test("lesson embed allowance matches read-only FE providers and never allows Authorization", () => {
  for (const url of [
    "https://www.youtube-nocookie.com/embed/abcdefghijk?autoplay=1&rel=0&cc_lang_pref=vi",
    "https://www.youtube-nocookie.com/embed/abcdef", "https://www.youtube-nocookie.com/embed/abcdefghijklmnopqrst",
    "https://player.vimeo.com/video/123456?autoplay=1",
  ]) {
    assert.equal(requestDecision({ url, method: "GET", resourceType: "document" }, staging).allowed, true);
    assert.equal(requestDecision({ url, method: "HEAD", resourceType: "document" }, staging).allowed, true);
    assert.equal(requestDecision({ url, method: "POST", resourceType: "document" }, staging).allowed, false);
    assert.equal(requestDecision({ url, method: "GET", resourceType: "document", hasAuthorization: true }, staging).allowed, false);
    assert.equal(requestDecision({ url, method: "GET", resourceType: "fetch" }, staging).allowed, false);
  }
  for (const url of [
    "https://www.youtube-nocookie.com.evil.example.invalid/embed/abcdefghijk",
    "https://www.youtube-nocookie.com/arbitrary", "https://player.vimeo.com/arbitrary",
    "https://www.youtube.com/embed/abcdefghijk", "https://other.example.invalid/embed/abcdefghijk",
    "https://www.youtube-nocookie.com/embed/abcde", "https://www.youtube-nocookie.com/embed/abcdefghijklmnopqrstu",
  ]) assert.equal(requestDecision({ url, method: "GET", resourceType: "document" }, staging).allowed, false);
});

test("FE navigation/static reads stay allowed and fixture/admin/write requests stay blocked", () => {
  for (const metadata of [
    { url: `${staging.feURL}/profile`, method: "GET", resourceType: "document" },
    { url: `${staging.feURL}/members/person`, method: "GET", resourceType: "document" },
    { url: `${staging.feURL}/members?_rsc=1`, method: "GET" },
    { url: "https://assets.example.invalid/app.js", method: "GET", resourceType: "script" },
  ]) assert.equal(requestDecision(metadata, staging).allowed, true);
  for (const metadata of [
    { url: `${staging.apiURL}/admin/users`, method: "GET" },
    { url: `${staging.apiURL}/me`, method: "PATCH" },
    { url: `${staging.feURL}/api/upload`, method: "POST" },
    { url: `${staging.feURL}/api/mock-academy`, method: "GET" },
  ]) assert.equal(requestDecision(metadata, staging, { allowBootstrap: true }).allowed, false);
});

test("renderer guard forbids API fetch redirects without replacing body, response or auth", async () => {
  const fake = routeContext();
  await installRequestBoundary(fake.context, staging);
  const { init, initArgs } = fake.script();
  const calls = [];
  const originalFetch = async (input, options) => { calls.push({ input, options }); return "actual-response-placeholder"; };
  const window = { fetch: originalFetch, location: { href: `${staging.feURL}/profile` } };
  runInNewContext(`(${init.toString()})(args)`, { window, URL, args: initArgs });
  const original = { method: "POST", body: "", signal: new AbortController().signal, redirect: "follow" };
  await window.fetch(`${staging.apiURL}/auth/session`, original);
  assert.equal(calls[0].options.redirect, "error");
  assert.equal(calls[0].options.body, original.body);
  assert.equal(calls[0].options.signal, original.signal);
  assert.equal(original.redirect, "follow");
  const sdk = { method: "POST", redirect: "follow" };
  await window.fetch("https://auth.privy.io/api/v1/oauth/init", sdk);
  assert.equal(calls[1].options, sdk);
});

test("observed guest SDK catalog permits only its exact read from the confirmed FE frame", async () => {
  const catalog = {
    url: "https://explorer-api.walletconnect.com/v3/wallets?projectId=public-project",
    method: "GET", resourceType: "fetch", frameOrigin: staging.feURL,
  };
  const fake = routeContext();
  const boundary = await installRequestBoundary(fake.context, staging);
  assert.deepEqual(await fake.request(catalog), { continued: true, aborted: false });
  boundary.assertAllowed();
  for (const metadata of [
    { ...catalog, method: "POST" }, { ...catalog, method: "HEAD" }, { ...catalog, method: "OPTIONS" },
    { ...catalog, resourceType: "xhr" },
    { ...catalog, hasAuthorization: true }, { ...catalog, resourceType: "document" },
    { ...catalog, frameOrigin: "https://other.example.invalid" }, { ...catalog, frameOrigin: undefined },
    { ...catalog, url: "https://explorer-api.walletconnect.com:444/v3/wallets" },
    { ...catalog, url: "https://explorer-api.walletconnect.com.evil.example.invalid/v3/wallets" },
    { ...catalog, url: "https://explorer-api.walletconnect.com/v3/wallets/extra" },
    { ...catalog, url: "https://explorer-api.walletconnect.com/auth/session" },
    { ...catalog, url: "https://explorer-api.walletconnect.com/v3/wallets/wallet-id/rpc" },
    { ...catalog, url: "https://api.dsuc.website/v3/wallets" },
  ]) assert.equal(requestDecision(metadata, staging).allowed, false);
});

test("unclassified report POST stays aborted and fails the policy before or after successful API work", async () => {
  const report = {
    url: "https://csp-report.browser-intake-datadoghq.com/api/v2/logs?public=metadata",
    method: "POST", resourceType: "other", frameOrigin: staging.feURL,
  };
  for (const arrivesAfterWork of [false, true]) {
    const fake = routeContext();
    const boundary = await installRequestBoundary(fake.context, staging);
    assert.deepEqual(await fake.request({ url: `${staging.apiURL}/health`, method: "GET" }), { continued: true, aborted: false });
    if (arrivesAfterWork) assert.equal(await boundary.guard(Promise.resolve("API finished")), "API finished");
    const pending = boundary.guard(new Promise(() => {}));
    const rejected = assert.rejects(pending, /outside_staging_target/);
    assert.deepEqual(await fake.request(report), { continued: false, aborted: true });
    await rejected;
    assert.throws(() => boundary.assertAllowed(), /outside_staging_target/);
  }
});


test("verified browser CSP reporting is exact and remains clean before or after API completion", async () => {
  const report = {
    url: "https://csp-report.browser-intake-datadoghq.com/api/v2/logs?public=metadata",
    method: "POST", resourceType: "other", frameOrigin: staging.feURL, contentType: "application/csp-report",
  };
  for (const arrivesAfterWork of [false, true]) {
    const fake = routeContext();
    const boundary = await installRequestBoundary(fake.context, staging);
    if (arrivesAfterWork) assert.equal(await boundary.guard(Promise.resolve("API finished")), "API finished");
    assert.deepEqual(await fake.request(report), { continued: true, aborted: false });
    assert.equal(await boundary.guard(Promise.resolve("API finished")), "API finished");
    boundary.assertAllowed();
  }
  assert.equal(requestDecision({ ...report, contentType: "Application/CSP-Report; charset=utf-8" }, staging).allowed, true);
  for (const metadata of [
    { ...report, hasAuthorization: true }, { ...report, method: "GET" }, { ...report, method: "OPTIONS" },
    { ...report, resourceType: "fetch" }, { ...report, resourceType: "xhr" }, { ...report, resourceType: "ping" },
    { ...report, resourceType: "document" }, { ...report, frameOrigin: undefined },
    { ...report, frameOrigin: "https://other.example.invalid" },
    { ...report, url: "https://csp-report.browser-intake-datadoghq.com.evil.example.invalid/api/v2/logs" },
    { ...report, url: "https://csp-report.browser-intake-datadoghq.com:444/api/v2/logs" },
    { ...report, url: "https://csp-report.browser-intake-datadoghq.com/api/v2/logs/extra" },
    { ...report, url: "https://csp-report.browser-intake-datadoghq.com/auth/session" },
    { ...report, url: "https://api.dsuc.website/api/v2/logs" },
    { ...report, contentType: undefined }, { ...report, contentType: "application/json" },
    { ...report, contentType: "application/reports+json" },
  ]) assert.equal(requestDecision(metadata, staging).allowed, false);
});
