import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { approvedBundle, bundle, digest, programAddress, safePath, validateSubmission } from "./features/playground/model.ts";
import { configuredGrader, gradeRequest, signature, type GradeRequest } from "./features/playground/grader.ts";

const program = "11111111111111111111111111111111"; // Local protocol fixture, never a deployed exercise.
function fixture() {
  return bundle({ version: 1, program_id: program, public_config: {
    title: "Protocol fixture", question_id: randomUUID(), description: "Local tests only",
    program: { name: "fixture", idl: {} }, files: [
      { path: "client/index.ts", content: "export const main = () => 1", readonly: false, language: "typescript" },
      { path: "tests/public.ts", content: "PUBLIC_TEST", readonly: true, language: "typescript" },
      { path: "program/src/lib.rs", content: "READ_ONLY_RUST", readonly: true, language: "rust" }
    ], entry: "client/index.ts", test_files: ["tests/public.ts"], tests: [{ name: "expected behavior" }], hints: [] },
    official_tests: [{ name: "expected behavior", source: "PRIVATE_OFFICIAL_TEST" }] });
}
const unavailable = (e: unknown) => (e as { code?: string }).code === "grader_unavailable";
function settings(request: GradeRequest) {
  return { DSUC_PLAYGROUND_GRADER_URL: "https://grader.example.test/v1/grade", DSUC_PLAYGROUND_GRADER_KEY: "unit-protocol-secret-32-characters-minimum",
    DSUC_PLAYGROUND_PROGRAM_ALLOWLIST: program, DSUC_PLAYGROUND_TEST_DIGEST_ALLOWLIST: request.test_digest };
}
function result(request: GradeRequest) {
  return { version: 1, nonce: request.nonce, submission_id: request.submission_id, exercise_id: request.exercise_id,
    user_id: request.user_id, bundle_digest: request.bundle_digest, source_digest: request.source_digest, test_digest: request.test_digest,
    program_id: request.program_id, genesis_hash: request.genesis_hash, passed: 1, total: 1, message: null };
}
function response(body: unknown, key: string) {
  const raw = JSON.stringify(body);
  return new Response(raw, { status: 200, headers: { "Content-Type": "application/json", "X-DSUC-Signature": signature(key, raw) } });
}
function request() { return gradeRequest(randomUUID(), randomUUID(), randomUUID(), { "client/index.ts": "UNTRUSTED_SOURCE" }, fixture()); }

test("published exercise bundle validates immutable metadata, exact program address and private tests", () => {
  const original = fixture();
  assert.equal(bundle(original), original);
  assert.equal(programAddress(program), true);
  for (const bad of ["", "0OIl", "1".repeat(33), "z".repeat(44)]) assert.equal(programAddress(bad), false);
  for (const update of [ { version: 2 }, { official_tests: [] }, { program_id: "mock-counter" },
    { public_config: { ...original.public_config, title: "" } },
    { public_config: { ...original.public_config, test_files: ["../secret"] } },
    { public_config: { ...original.public_config, files: original.public_config.files.map(f => ({ ...f, readonly: false })) } },
    { public_config: { ...original.public_config, files: [...original.public_config.files, original.public_config.files[0]] } }
  ]) assert.throws(() => bundle({ ...original, ...update }), (e: unknown) => (e as {code: string}).code === "exercise_unavailable");
});

test("submission whitelist rejects tests, readonly files, prototype paths, oversized and invalid Unicode sources", () => {
  const exercise = fixture();
  const source = "while(true){}; process.env.DATABASE_URL";
  const out = validateSubmission({ files: { "client/index.ts": source }, client_results: [{ name: "invented pass", passed: true }] }, exercise);
  assert.equal(out["client/index.ts"], source);
  assert.equal(Object.getPrototypeOf(out), null);
  for (const path of ["../secret", "/etc/passwd", "client\\index.ts", "client/../x", "__proto__", "a/constructor", "client/%2e%2e"]) assert.equal(safePath(path), false);
  for (const files of [{}, { "tests/public.ts": "replaced" }, { "client/index.ts": "ok", "program/src/lib.rs": "replaced" },
    { "client/index.ts": "x".repeat(32769) }, { "client/index.ts": "\ud800" }, { "client/index.ts": "\0" }])
    assert.throws(() => validateSubmission({ files }, exercise));
  assert.throws(() => validateSubmission({ files: out, accepted: true }, exercise));
  assert.throws(() => validateSubmission({ files: out, client_results: [{ name: "x", passed: "true" }] }, exercise));
});

test("canonical digests bind source and immutable official tests independently of key insertion order", () => {
  assert.equal(digest({ b: 2, a: 1 }), digest({ a: 1, b: 2 }));
  assert.notEqual(digest({ a: 1 }), digest({ a: 2 }));
  assert.notEqual(request().nonce, request().nonce);
});

test("grader refuses absent configuration, unapproved program/test manifest and unsafe endpoint before network", async () => {
  const r = request(); let calls = 0;
  const transport = (async () => { calls++; throw new Error("must not reach transport"); }) as typeof fetch;
  const env = settings(r);
  for (const config of [{}, { ...env, DSUC_PLAYGROUND_GRADER_KEY: "short" }, { ...env, DSUC_PLAYGROUND_PROGRAM_ALLOWLIST: "" },
    { ...env, DSUC_PLAYGROUND_TEST_DIGEST_ALLOWLIST: "" }, { ...env, DSUC_PLAYGROUND_GRADER_URL: "http://grader.example.test/v1/grade" },
    { ...env, DSUC_PLAYGROUND_GRADER_URL: "https://secret@grader.example.test/v1/grade" }, { ...env, DSUC_PLAYGROUND_GRADER_URL: "https://localhost/v1/grade" }
  ]) await assert.rejects(configuredGrader(config, transport)(r), unavailable);
  assert.equal(calls, 0);
});

test("authenticated control-plane response binds identity/source/tests/nonce/genesis; client pass hints cannot set acceptance", async () => {
  const r = request(), env = settings(r), key = env.DSUC_PLAYGROUND_GRADER_KEY;
  const transport = (async (url, options) => {
    assert.equal(String(url), env.DSUC_PLAYGROUND_GRADER_URL);
    assert.equal(options!.redirect, "error");
    assert.equal(new Headers(options!.headers).get("X-DSUC-Signature"), signature(key, String(options!.body)));
    assert.ok(!String(options!.body).includes(key));
    const actual = JSON.parse(String(options!.body)) as GradeRequest;
    assert.equal(actual.files["client/index.ts"], "UNTRUSTED_SOURCE");
    assert.equal(actual.genesis_hash, "EtWTRABZaYq6iMfeYKouRu166VU2xqa1");
    assert.equal(actual.budget.network, "devnet-broker-only");
    return response(result(actual), key);
  }) as typeof fetch;
  const good = await configuredGrader(env, transport)(r);
  assert.deepEqual(good, { accepted: true, passed: 1, total: 1, message: null });
  const failed = (async () => response({ ...result(r), passed: 0 }, key)) as typeof fetch;
  assert.equal((await configuredGrader(env, failed)(r)).accepted, false);
  for (const changed of [ { nonce: randomUUID() }, { submission_id: randomUUID() }, { exercise_id: randomUUID() }, { user_id: randomUUID() },
    { bundle_digest: "0".repeat(64) }, { source_digest: "0".repeat(64) }, { test_digest: "0".repeat(64) }, { program_id: "other" }, { genesis_hash: "mainnet" },
    { total: 0, passed: 0 }, { total: 1, passed: 2 }, { total: 2, passed: 2 }, { accepted: true } ]) {
    const forged = (async () => response({ ...result(r), ...changed }, key)) as typeof fetch;
    await assert.rejects(configuredGrader(env, forged)(r), unavailable);
  }
});

test("grader rejects unsigned, oversized, redirected, non-JSON and transport-error responses", async () => {
  const r = request(), env = settings(r);
  const cases = [
    () => new Response(JSON.stringify(result(r)), { headers: { "Content-Type": "application/json" } }),
    () => new Response("x".repeat(16385), { headers: { "Content-Type": "application/json" } }),
    () => new Response(null, { status: 302, headers: { Location: "https://attacker.example" } }),
    () => new Response("<html/>", { headers: { "Content-Type": "text/html" } }),
    () => { throw new Error("network credential details must not escape"); }
  ];
  for (const make of cases) await assert.rejects(configuredGrader(env, (async () => make()) as typeof fetch)(r), unavailable);
});

test("grader deadline rejects even when the control-plane transport never resolves", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const r = request(); let signal: AbortSignal | undefined;
  const transport = (async (_url, options) => { signal = options!.signal as AbortSignal; return new Promise<Response>(() => {}); }) as typeof fetch;
  const pending = configuredGrader(settings(r), transport)(r);
  const rejection = assert.rejects(pending, unavailable);
  t.mock.timers.tick(17000);
  await rejection;
  assert.equal(signal?.aborted, true);
});


test("publisher and grader share program/test approval without credential or network dependency", async () => {
  const r = request(), env = settings(r);
  assert.equal(approvedBundle(r.exercise, {}), false);
  const manifest = { DSUC_PLAYGROUND_PROGRAM_ALLOWLIST: env.DSUC_PLAYGROUND_PROGRAM_ALLOWLIST,
    DSUC_PLAYGROUND_TEST_DIGEST_ALLOWLIST: env.DSUC_PLAYGROUND_TEST_DIGEST_ALLOWLIST };
  assert.equal(approvedBundle(r.exercise, manifest), true);
  assert.equal(approvedBundle({ ...r.exercise, official_tests: [{ name: "changed" }] }, manifest), false);
  let calls = 0;
  const transport = (async () => { calls++; throw new Error("No network for inconsistent job bindings"); }) as typeof fetch;
  for (const altered of [{ program_id: "other" }, { genesis_hash: "mainnet" }, { source_digest: "0".repeat(64) },
    { test_digest: "0".repeat(64) }, { bundle_digest: "0".repeat(64) }])
    await assert.rejects(configuredGrader(env, transport)({ ...r, ...altered }), unavailable);
  assert.equal(calls, 0);
});
