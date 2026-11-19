import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { consistentBootstrap, membersHref, permitsApiRequest, readStagingSettings, sessionPath, validateSession, validHealth } from "./settings.cjs";

const health = { DSUC_STAGING_CONFIRM: "staging", DSUC_STAGING_API_URL: "https://api.staging.example.invalid" };
const publicEnv = {
  ...health, DSUC_STAGING_MODE: "public", NEXT_PUBLIC_API_MOCK: "0",
  DSUC_STAGING_FE_URL: "https://web.staging.example.invalid",
  DSUC_STAGING_CERT_VALID: "DSUC-ST-000001", DSUC_STAGING_CERT_REVOKED: "DSUC-ST-000002",
  DSUC_STAGING_CERT_MISSING: "DSUC-ST-000003",
};
const authEnv = {
  ...health, DSUC_STAGING_MODE: "auth", NEXT_PUBLIC_API_MOCK: "0",
  DSUC_STAGING_FE_URL: "https://web.staging.example.invalid", DSUC_STAGING_TEST_ACCOUNT: "dedicated",
  DSUC_STAGING_STORAGE_STATE: ".env.staging-auth/operator.json", DSUC_STAGING_USER_ID: "dedicated-test-user",
};
const learner = {
  ...publicEnv, DSUC_STAGING_MODE: "learner", DSUC_STAGING_TEST_ACCOUNT: "dedicated",
  DSUC_STAGING_STORAGE_STATE: ".env.staging-auth/operator.json", DSUC_STAGING_USER_ID: "dedicated-test-user",
  DSUC_STAGING_MEMBER_HANDLE: "provided_member", DSUC_STAGING_DEPARTMENT_KEY: "provided_department",
  DSUC_STAGING_COURSE_SLUG: "provided-course", DSUC_STAGING_LESSON_ID: "provided-lesson", DSUC_STAGING_TEST_ID: "provided-test",
};

test("missing staging targets fail before tests can be skipped", () => {
  assert.throws(() => readStagingSettings({}), /NOT RUN.*DSUC_STAGING_CONFIRM/);
  assert.throws(() => readStagingSettings({ DSUC_STAGING_CONFIRM: "staging" }), /NOT RUN.*DSUC_STAGING_API_URL/);
  assert.equal(readStagingSettings(health).mode, "health");
  assert.equal(readStagingSettings(health).learner, undefined);
});

test("remote targets reject production, loopback, HTTP and embedded credentials without printing them", () => {
  for (const url of ["https://api.dsuc.website", "https://api.dsuc.website.", "https://dsuc.website", "http://staging.example.invalid", "https://localhost", "https://127.0.0.1", "https://[::1]", "https://name:private-value@staging.example.invalid", "https://staging.example.invalid?private-value=1"]) {
    assert.throws(() => readStagingSettings({ ...health, DSUC_STAGING_API_URL: url }), (error) =>
      /NOT RUN/.test(error.message) && !error.message.includes("private-value"));
  }
});

test("public scope requires mock0, FE origin and declared certificate fixtures", () => {
  assert.throws(() => readStagingSettings({ ...publicEnv, NEXT_PUBLIC_API_MOCK: "1" }), /mock/i);
  assert.throws(() => readStagingSettings({ ...publicEnv, DSUC_STAGING_FE_URL: "" }), /DSUC_STAGING_FE_URL/);
  assert.throws(() => readStagingSettings({ ...publicEnv, DSUC_STAGING_FE_URL: health.DSUC_STAGING_API_URL }), /Separate/);
  assert.throws(() => readStagingSettings({ ...publicEnv, DSUC_STAGING_CERT_VALID: "" }), /DSUC_STAGING_CERT_VALID/);
  assert.throws(() => readStagingSettings({ ...publicEnv, DSUC_STAGING_CERT_REVOKED: publicEnv.DSUC_STAGING_CERT_VALID }), /distinct/);
  assert.equal(readStagingSettings(publicEnv).publicFixtures.revoked, publicEnv.DSUC_STAGING_CERT_REVOKED);
});

test("B2 auth configuration never reads B3/B4 fixture settings", () => {
  const forbidden = new Set([
    "DSUC_STAGING_CERT_VALID", "DSUC_STAGING_CERT_REVOKED", "DSUC_STAGING_CERT_MISSING",
    "DSUC_STAGING_MEMBER_HANDLE", "DSUC_STAGING_DEPARTMENT_KEY", "DSUC_STAGING_COURSE_SLUG",
    "DSUC_STAGING_LESSON_ID", "DSUC_STAGING_TEST_ID", "DSUC_STAGING_SUBMIT_TEST_ID",
  ]);
  const env = new Proxy(authEnv, { get(target, key) {
    assert.equal(forbidden.has(key), false, "B2 must not consult feature fixtures");
    return target[key];
  } });
  const config = readStagingSettings(env, { requireSession: false });
  assert.equal(config.auth.userId, authEnv.DSUC_STAGING_USER_ID);
  assert.equal(config.publicFixtures, undefined);
  assert.equal(config.learner, undefined);
  assert.equal(config.submit, undefined);
  assert.throws(() => readStagingSettings({ ...authEnv, DSUC_STAGING_STORAGE_STATE: "" }), /DSUC_STAGING_STORAGE_STATE/);
  assert.throws(() => readStagingSettings({ ...authEnv, DSUC_STAGING_USER_ID: "" }, { requireSession: false }), /DSUC_STAGING_USER_ID/);
});

test("B2 bootstrap verifies the account and all role-position admin combinations", () => {
  for (const role of ["community", "member", "mentor"]) {
    for (const position of [null, "president", "vice_president", "corelead", "media_lead", "other"]) {
      const isAdmin = role === "member" && ["president", "vice_president", "corelead"].includes(position);
      const body = { user: { id: "dedicated-test-user", role, position, status: "active" }, isAdmin };
      assert.equal(consistentBootstrap(body, "dedicated-test-user"), true);
      assert.equal(consistentBootstrap({ ...body, isAdmin: !isAdmin }, "dedicated-test-user"), false);
      assert.equal(consistentBootstrap(body, "another-user"), false);
      assert.equal(consistentBootstrap({ ...body, user: { ...body.user, status: "locked" } }, "dedicated-test-user"), false);
    }
  }
  for (const body of [null, {}, { user: { id: "dedicated-test-user", role: "unknown", position: null }, isAdmin: false }]) {
    assert.equal(consistentBootstrap(body, "dedicated-test-user"), false);
  }
});

test("department keys retain exact UTF-8 bytes and cannot inject query parameters", () => {
  for (const key of [" Ban Nghiên cứu / R&D?x=1&role=mentor#%+ ", "Truyền thông", " ", "%2F&dept=other"]) {
    const settings = readStagingSettings({ ...learner, DSUC_STAGING_DEPARTMENT_KEY: key }, { requireSession: false });
    assert.deepEqual(Buffer.from(settings.learner.department, "utf8"), Buffer.from(key, "utf8"));
    const url = new URL(membersHref(settings.learner.department), publicEnv.DSUC_STAGING_FE_URL);
    assert.equal(url.searchParams.get("dept"), key);
    assert.deepEqual([...url.searchParams.keys()], ["dept"]);
    assert.equal(url.hash, "");
  }
  assert.throws(() => readStagingSettings({ ...learner, DSUC_STAGING_DEPARTMENT_KEY: "" }, { requireSession: false }), /DSUC_STAGING_DEPARTMENT_KEY/);
});

test("dedicated login cannot use a user browser profile or dev login bypass", () => {
  assert.throws(() => readStagingSettings({ ...learner, DSUC_STAGING_TEST_ACCOUNT: "" }), /DSUC_STAGING_TEST_ACCOUNT/);
  assert.throws(() => readStagingSettings({ ...learner, NEXT_PUBLIC_E2E_AUTH: "1" }), /login flags/);
  assert.throws(() => sessionPath("../../user-profile.json"), /staging-auth/);
  assert.throws(() => sessionPath(".env.staging-auth/../../profile.json"), /staging-auth/);
  assert.equal(readStagingSettings(learner, { requireSession: false }).learner.userId, learner.DSUC_STAGING_USER_ID);
});

test("saved state must exist, be private, nonempty and contain no fixture login state", () => {
  const root = fileURLToPath(new URL("../../.env.staging-auth/", import.meta.url));
  mkdirSync(root, { recursive: true });
  const own = mkdtempSync(join(root, "harness-"));
  const path = join(own, "state.json");
  try {
    assert.throws(() => validateSession(path), /Missing/);
    writeFileSync(path, JSON.stringify({ cookies: [], origins: [] }), { mode: 0o600 });
    assert.throws(() => validateSession(path), /legitimate/);
    writeFileSync(path, JSON.stringify({ cookies: [], origins: [{ origin: publicEnv.DSUC_STAGING_FE_URL, localStorage: [{ name: "dsuc.e2e.token", value: "local-only" }] }] }));
    assert.throws(() => validateSession(path), /legitimate/);
    writeFileSync(path, JSON.stringify({ cookies: [{ name: "local-shape-only", value: "local-only" }], origins: [] }));
    chmodSync(path, 0o644);
    assert.throws(() => validateSession(path), /unsafe/);
    chmodSync(path, 0o600);
    validateSession(path);
    assert.equal(sessionPath(path), path);
    const auth = readStagingSettings({ ...authEnv, DSUC_STAGING_STORAGE_STATE: path });
    assert.equal(auth.auth.storageState, path);
    assert.equal(auth.learner, undefined);
    assert.equal(auth.publicFixtures, undefined);
  } finally { rmSync(own, { recursive: true }); }
});

test("read policy blocks mutations, admin and fixture control; bootstrap is explicit", () => {
  assert.equal(permitsApiRequest("GET", "/courses/course"), true);
  assert.equal(permitsApiRequest("POST", "/auth/session"), false);
  assert.equal(permitsApiRequest("POST", "/auth/session", { allowBootstrap: true }), true);
  for (const [method, path] of [["PATCH", "/me"], ["GET", "/admin/users"], ["POST", "/__test/reset"], ["POST", "/lessons/lesson/complete"], ["POST", "/tests/test/attempts"], ["POST", "/exercises/exercise/submissions"]]) {
    assert.equal(permitsApiRequest(method, path), false);
  }
});

test("submit mode requires explicit consent and permits only its disposable attempt", () => {
  const env = { ...learner, DSUC_STAGING_MODE: "submit", DSUC_STAGING_SUBMIT_TEST_ID: "disposable-test" };
  assert.throws(() => readStagingSettings(env, { requireSession: false }), /DSUC_STAGING_ALLOW_SUBMIT/);
  const approved = { ...env, DSUC_STAGING_ALLOW_SUBMIT: "consume-disposable-attempt" };
  assert.equal(readStagingSettings(approved, { requireSession: false }).submit.testId, "disposable-test");
  assert.throws(() => readStagingSettings({ ...approved, DSUC_STAGING_SUBMIT_TEST_ID: learner.DSUC_STAGING_TEST_ID }, { requireSession: false }), /separate disposable/);
  const policy = { submitTestId: "disposable-test", attemptId: "new-attempt" };
  assert.equal(permitsApiRequest("POST", "/tests/disposable-test/attempts", policy), true);
  assert.equal(permitsApiRequest("POST", "/tests/attempts/new-attempt/submit", policy), true);
  assert.equal(permitsApiRequest("POST", "/tests/attempts/other-attempt/submit", policy), false);
  assert.equal(permitsApiRequest("PATCH", "/tests/attempts/new-attempt", policy), false);
});

test("health rejects extra secret fields and incorrect service/status", () => {
  assert.equal(validHealth({ status: "ok", service: "dsuc-api" }), true);
  for (const body of [null, [], {}, { status: "ok", service: "other" }, { status: "error", service: "dsuc-api" }, { status: "ok", service: "dsuc-api", database_url: "must-not-leak" }]) assert.equal(validHealth(body), false);
});
