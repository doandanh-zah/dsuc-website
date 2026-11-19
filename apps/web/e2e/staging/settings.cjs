/* eslint-disable @typescript-eslint/no-require-imports -- Shared by the config loader and the standalone Node harness. */
const { existsSync, readFileSync, realpathSync, statSync } = require("node:fs");
const { dirname, isAbsolute, relative, resolve } = require("node:path");

const webRoot = resolve(__dirname, "../..");
const authRoot = resolve(webRoot, ".env.staging-auth");
const productionHosts = new Set(["dsuc.website", "www.dsuc.website", "api.dsuc.website", "dsuc-website.vercel.app"]);

function required(env, key) {
  const value = env[key]?.trim();
  if (!value) throw new Error(`[staging: NOT RUN] Missing ${key}. No staging acceptance has run.`);
  return value;
}

function target(env, key) {
  const raw = required(env, key);
  let url;
  try { url = new URL(raw); } catch { throw new Error(`[staging: NOT RUN] ${key} must be a remote HTTPS URL.`); }
  const host = url.hostname.toLowerCase().replace(/\.$/, "");
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash ||
      productionHosts.has(host) || host === "localhost" || host.endsWith(".localhost") ||
      host.endsWith(".local") || host.includes(":") || /^[\d.]+$/.test(host)) {
    throw new Error(`[staging: NOT RUN] ${key} must identify confirmed remote staging, without credentials, query or fragment.`);
  }
  return url.href.replace(/\/+$/, "");
}

function segment(env, key) {
  const value = required(env, key);
  if (value.length > 160 || !/^[a-zA-Z0-9_-]+$/.test(value)) throw new Error(`[staging: NOT RUN] ${key} must be one path segment.`);
  return value;
}

function opaque(env, key) {
  const value = env[key];
  if (typeof value !== "string" || value.length === 0) throw new Error(`[staging: NOT RUN] Missing ${key}.`);
  return value;
}

function membersHref(department) {
  return `/members?dept=${encodeURIComponent(department)}`;
}

/** Check response identity and derived permissions without exposing personal fields. */
function consistentBootstrap(body, expectedUserId) {
  const user = body?.user;
  if (!user || user.id !== expectedUserId || !["community", "member", "mentor"].includes(user.role) ||
      !(user.position === null || typeof user.position === "string") ||
      (user.status !== undefined && user.status !== "active")) return false;
  const expectedAdmin = user.role === "member" && ["president", "vice_president", "corelead"].includes(user.position);
  return typeof body.isAdmin === "boolean" && body.isAdmin === expectedAdmin;
}

function certificate(env, key) {
  const value = segment(env, key);
  if (!/^DSUC-[A-Z0-9]{2}-[A-Z0-9]{6}$/.test(value)) throw new Error(`[staging: NOT RUN] ${key} must be a certificate code supplied by Backend.`);
  return value;
}

function sessionPath(raw) {
  const path = resolve(webRoot, raw);
  const child = relative(authRoot, path);
  if (!child || child.startsWith("..") || isAbsolute(child) || !path.endsWith(".json")) {
    throw new Error("[staging: NOT RUN] Store the dedicated test session under apps/web/.env.staging-auth/*.json only.");
  }
  let parent = dirname(path);
  while (!existsSync(parent)) parent = dirname(parent);
  if (realpathSync(parent) !== parent || (existsSync(path) && realpathSync(path) !== path)) {
    throw new Error("[staging: NOT RUN] Session paths must not traverse symbolic links.");
  }
  return path;
}

function validateSession(path) {
  let state;
  try {
    const info = statSync(path);
    if (!info.isFile() || (info.mode & 0o077) !== 0) throw new Error();
    state = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new Error("[staging: NOT RUN] Missing, unreadable or unsafe session file. Manually sign in with the dedicated test browser; use mode 0600.");
  }
  if (!Array.isArray(state.cookies) || !Array.isArray(state.origins) ||
      (!state.cookies.length && !state.origins.some((origin) => origin.localStorage?.length || origin.indexedDB?.length)) ||
      state.origins.some((origin) => origin.localStorage?.some((item) => /^dsuc\.(mock|e2e)/i.test(item.name)))) {
    throw new Error("[staging: NOT RUN] Session must contain a legitimate operator login, without mock or test-login storage.");
  }
}

/** Validate before test discovery, so missing configuration cannot produce an all-skipped pass. */
function readStagingSettings(env = process.env, { requireSession = true } = {}) {
  const mode = env.DSUC_STAGING_MODE || "health";
  if (!["health", "auth", "public", "learner", "submit"].includes(mode)) throw new Error("[staging: NOT RUN] Invalid DSUC_STAGING_MODE.");
  if (required(env, "DSUC_STAGING_CONFIRM") !== "staging") throw new Error("[staging: NOT RUN] Confirm owner-provided staging targets with DSUC_STAGING_CONFIRM=staging.");
  if (env.NEXT_PUBLIC_E2E_AUTH === "1" || env.NEXT_PUBLIC_DEV_LOGIN === "1") throw new Error("[staging: NOT RUN] Disable test and development login flags.");
  const apiURL = target(env, "DSUC_STAGING_API_URL");
  const feURL = env.DSUC_STAGING_FE_URL ? target(env, "DSUC_STAGING_FE_URL") : undefined;
  if (feURL && new URL(feURL).pathname !== "/") throw new Error("[staging: NOT RUN] FE URL must be an origin.");
  if (feURL && new URL(feURL).origin === new URL(apiURL).origin) throw new Error("[staging: NOT RUN] Separate FE/API staging origins are required to verify real CORS.");
  if (mode !== "health" && !feURL) throw new Error("[staging: NOT RUN] Missing DSUC_STAGING_FE_URL.");
  if (feURL && env.NEXT_PUBLIC_API_MOCK !== "0") throw new Error("[staging: NOT RUN] NEXT_PUBLIC_API_MOCK=0 is required; the deployed FE must also have been built with mock disabled.");
  const publicFixtures = ["public", "learner", "submit"].includes(mode) ? {
    valid: certificate(env, "DSUC_STAGING_CERT_VALID"),
    revoked: certificate(env, "DSUC_STAGING_CERT_REVOKED"),
    missing: certificate(env, "DSUC_STAGING_CERT_MISSING"),
  } : undefined;
  if (publicFixtures && new Set(Object.values(publicFixtures)).size !== 3) throw new Error("[staging: NOT RUN] Certificate fixture codes must be distinct.");
  let auth;
  if (["auth", "learner", "submit"].includes(mode)) {
    if (required(env, "DSUC_STAGING_TEST_ACCOUNT") !== "dedicated") throw new Error("[staging: NOT RUN] Confirm a pre-provisioned dedicated staging account.");
    const storageState = sessionPath(required(env, "DSUC_STAGING_STORAGE_STATE"));
    if (requireSession) validateSession(storageState);
    auth = { storageState, userId: required(env, "DSUC_STAGING_USER_ID") };
  }
  let learner;
  if (mode === "learner" || mode === "submit") {
    learner = {
      ...auth,
      memberHandle: segment(env, "DSUC_STAGING_MEMBER_HANDLE"),
      department: opaque(env, "DSUC_STAGING_DEPARTMENT_KEY"),
      courseSlug: segment(env, "DSUC_STAGING_COURSE_SLUG"),
      lessonId: segment(env, "DSUC_STAGING_LESSON_ID"),
      testId: segment(env, "DSUC_STAGING_TEST_ID"),
    };
  }
  let submit;
  if (mode === "submit") {
    if (required(env, "DSUC_STAGING_ALLOW_SUBMIT") !== "consume-disposable-attempt") throw new Error("[staging: NOT RUN] Explicit approval to consume a disposable attempt is required.");
    submit = { testId: segment(env, "DSUC_STAGING_SUBMIT_TEST_ID") };
    if (submit.testId === learner.testId) throw new Error("[staging: NOT RUN] Submission needs a separate disposable non-final test.");
  }
  return { mode, apiURL, feURL, publicFixtures, auth, learner, submit };
}

/**
 * Only the existing app bootstrap can write in the default learner scope.
 * @param {string} method
 * @param {string} path
 * @param {{ submitTestId?: string, attemptId?: string, allowBootstrap?: boolean }} options
 */
function permitsApiRequest(method, path, options = {}) {
  const { submitTestId, attemptId, allowBootstrap = false } = options;
  if (path.startsWith("/admin/") || path === "/admin" || path.startsWith("/__test/") || path.startsWith("/api/mock")) return false;
  if (["GET", "HEAD", "OPTIONS"].includes(method)) return true;
  if (method === "POST" && path === "/auth/session") return allowBootstrap;
  return method === "POST" && Boolean(submitTestId) &&
    (path === `/tests/${encodeURIComponent(submitTestId)}/attempts` ||
      (Boolean(attemptId) && path === `/tests/attempts/${encodeURIComponent(attemptId)}/submit`));
}

function validHealth(body) {
  return body !== null && typeof body === "object" && !Array.isArray(body) &&
    Object.keys(body).sort().join(",") === "service,status" && body.status === "ok" && body.service === "dsuc-api";
}

exports.sessionPath = sessionPath;
exports.validateSession = validateSession;
exports.readStagingSettings = readStagingSettings;
exports.permitsApiRequest = permitsApiRequest;
exports.validHealth = validHealth;
exports.consistentBootstrap = consistentBootstrap;
exports.membersHref = membersHref;
