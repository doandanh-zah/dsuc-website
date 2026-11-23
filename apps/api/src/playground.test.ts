import { before, after, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import { once } from "node:events";
import pg from "pg";
import { makePool } from "./db.ts";
import { createApp } from "./app.ts";
import { createAccountStore } from "./accounts.ts";
import { InvalidSessionError } from "./identity.ts";
import { createRouteRegistry } from "./routes/index.ts";
import { createPlaygroundHandler } from "./routes/playground.ts";
import { handleAcademy } from "./routes/academy.ts";
import type { Grader } from "./features/playground/grader.ts";
import { gradedProof, pendingProof } from "./features/playground/proof.ts";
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
function request() { return gradeRequest(randomUUID(), randomUUID(), randomUUID(), { "client/index.ts": "UNTRUSTED_SOURCE" }, fixture(), { source: "operator" }); }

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

test("an admin-attested approval passes the grader pre-check without operator allowlists; operator source still needs them", async () => {
  const r = request(), env = settings(r);
  const bare = { DSUC_PLAYGROUND_GRADER_URL: env.DSUC_PLAYGROUND_GRADER_URL, DSUC_PLAYGROUND_GRADER_KEY: env.DSUC_PLAYGROUND_GRADER_KEY };
  let calls = 0;
  const transport = (async () => { calls++; throw new Error("stop after pre-check"); }) as typeof fetch;
  await assert.rejects(configuredGrader(bare, transport)(r), unavailable);
  assert.equal(calls, 0, "operator source without allowlists is refused before any network call");
  await assert.rejects(configuredGrader(bare, transport)({ ...r, approval: { source: "admin", id: "not-a-uuid" } }), unavailable);
  await assert.rejects(configuredGrader(bare, transport)({ ...r, approval: undefined as never }), unavailable);
  assert.equal(calls, 0);
  await assert.rejects(configuredGrader(bare, transport)({ ...r, approval: { source: "admin", id: randomUUID() } }), unavailable);
  assert.equal(calls, 1, "admin approval reaches the control plane");
});

// The following suite tests actual API/PostgreSQL persistence with a deliberately
// injected control-plane fixture. It does not execute code or prove isolation.
let administrative: ReturnType<typeof makePool> | undefined;
let databaseName: string | undefined;
let isolatedUrl: string | undefined;
before(async () => {
  if (!process.env.DATABASE_URL) return;
  const url = new URL(process.env.DATABASE_URL);
  assert.ok(["postgres:", "postgresql:"].includes(url.protocol), "PostgreSQL is required");
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname), "Only disposable loopback databases are permitted");
  administrative = makePool();
  databaseName = `playground_test_${randomUUID().replaceAll("-", "")}`;
  const locale = (await administrative.query<{lc_ctype: string}>("SELECT datctype AS lc_ctype FROM pg_database WHERE datname=current_database()")).rows[0]!.lc_ctype;
  const selected = ["C", "POSIX"].includes(locale) ? process.platform === "darwin" ? "en_US.UTF-8" : "C.UTF-8" : locale;
  await administrative.query(`CREATE DATABASE ${databaseName} TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE '${selected.replaceAll("'", "''")}'`);
  url.pathname = `/${databaseName}`; url.search = ""; isolatedUrl = url.toString();
  const migrated = spawnSync(process.env.SUPABASE_CLI_PATH ?? "supabase", ["db", "push", `--remote=${isolatedUrl}`, "--skip-vault", "--yes"], {
    cwd: fileURLToPath(new URL("../../../", import.meta.url)), stdio: ["ignore", "pipe", "pipe"], timeout: 90000,
    env: { ...process.env, SUPABASE_ACCESS_TOKEN: "", SUPABASE_DB_PASSWORD: "", SUPABASE_PROJECT_REF: "", PGSSLMODE: "disable" }
  });
  assert.equal(migrated.status, 0, "Canonical CLI must initialize the isolated Playground database");
  process.env.DSUC_PLAYGROUND_PROGRAM_ALLOWLIST = program;
  process.env.DSUC_PLAYGROUND_TEST_DIGEST_ALLOWLIST = digest(fixture().official_tests);
});
after(async () => {
  try { if (databaseName) await administrative!.query(`DROP DATABASE ${databaseName}`); }
  finally { await administrative?.end(); }
});
async function httpFixture(t: TestContext, run: (f: Awaited<ReturnType<typeof setupHttp>>) => Promise<void>, grader: Grader, sequential = false) {
  if (!process.env.DATABASE_URL) { t.skip("DATABASE_URL missing"); return; }
  const f = await setupHttp(grader, sequential);
  try { await run(f); } finally {
    f.server.closeAllConnections(); f.server.close(); await once(f.server, "close");
    await f.runtime.end(); await f.db.end();
  }
}
async function setupHttp(grader: Grader, sequential: boolean) {
  const db = makePool(isolatedUrl);
  const user = randomUUID(), other = randomUUID(), course = randomUUID(), lesson = randomUUID(), gate = randomUUID(),
    chapter = randomUUID(), firstChapter = randomUUID(), exerciseId = randomUUID(), exercise = fixture();
  const question = exercise.public_config.question_id, slug = `playground-${course}`;
  await db.query("INSERT INTO users(id,privy_did,display_name) VALUES($1,$2,'Learner'),($3,$4,'Other learner')",
    [user, `did:privy:playground-${user}`, other, `did:privy:playground-${other}`]);
  const snapshot = {
    slug, title: "Published course", track_key: null, description: "Publication", cover_url: null,
    certificate: false, sequential, members_only: false,
    chapters: [
      { id: firstChapter, title: "Preceding chapter", lessons: [{ id: gate, title: "Gate test", kind: "test", visible: true, duration_minutes: 1, question_count: 1 }] },
      { id: chapter, title: "Code chapter", lessons: [{ id: lesson, title: "Code lesson", kind: "quiz", visible: true, duration_minutes: 5, question_count: 1 }] }
    ],
    _academy: { version: 1, level: "beginner", mentor: null, tags: [], prerequisites: [],
      lessons: { [lesson]: { content: { type: "quiz", intro: null }, questions: [{ id: question, type: "code", prompt: "Implement the exercise", exercise_id: exerciseId, playground_url: `/playground?exercise=${exerciseId}`, test_count: 1 }] } },
      tests: { [gate]: { description: null, time_limit_minutes: 5, pass_percent: 70, max_attempts: 3, cooldown_minutes: 0, is_final: false,
        questions: [{ id: randomUUID(), type: "choice", prompt: "Gate", options: [{id: "yes",text: "Yes"},{id: "no",text: "No"}], correct_answer: "yes" }] } },
      exercises: { [exerciseId]: exercise }
    }
  };
  await db.query("INSERT INTO courses(id,slug,status,published) VALUES($1,$2,'published',$3::jsonb)", [course, slug, JSON.stringify(snapshot)]);
  await db.query("INSERT INTO chapters(id,course_id,title,sort_order,visible) VALUES($1,$2,'Preceding chapter',1,true),($3,$2,'Code chapter',2,true)", [firstChapter, course, chapter]);
  await db.query("INSERT INTO lessons(id,course_id,chapter_id,title,kind,sort_order,visible) VALUES($1,$2,$3,'Gate test','test',1,true),($4,$2,$5,'Code lesson','quiz',1,true)", [gate, course, firstChapter, lesson, chapter]);
  await db.query("INSERT INTO questions(id,lesson_id,prompt,kind) VALUES($1,$2,'Implement the exercise','code')", [question, lesson]);
  await db.query("INSERT INTO tests(id,course_id,chapter_id,title) VALUES($1,$2,$3,'Gate test')", [gate, course, firstChapter]);
  await db.query("INSERT INTO exercises(id,lesson_id,title,program_id,public_config,official_tests) VALUES($1,$2,'Mutable title',$3,$4::jsonb,$5::jsonb)", [exerciseId, lesson, program, JSON.stringify(exercise.public_config), JSON.stringify(exercise.official_tests)]);
  const runtime = new pg.Pool({ connectionString: isolatedUrl, options: "-c role=dsuc_api -c search_path=dsuc,pg_catalog,pg_temp", max: 10, connectionTimeoutMillis: 5000 });
  assert.equal((await runtime.query("SELECT current_user AS name")).rows[0].name, "dsuc_api");
  const ignored = async () => false;
  const server = createServer(createApp(runtime, {
    corsOrigins: new Set(), accounts: createAccountStore(runtime), identity: { async verify(token) {
      if (![user,other].includes(token)) throw new InvalidSessionError("Unknown fixture token");
      return { did: `did:privy:playground-${token}`, email: null, embeddedSolanaAddress: null, frozen: false };
    } }
  }, { database: runtime, routes: createRouteRegistry({ playground: createPlaygroundHandler(grader), academy: handleAcademy,
    publicContent: ignored, profile: ignored, members: ignored, adminUsers: ignored, badges: ignored, adminCourses: ignored }) }));
  server.listen(0, "127.0.0.1"); await once(server, "listening"); const address = server.address(); assert.ok(address && typeof address !== "string");
  const request = async (path: string, method = "GET", body?: unknown, token: string | null = user) => {
    const res = await fetch(`http://127.0.0.1:${address.port}${path}`, { method,
      headers: { ...(token ? {Authorization: `Bearer ${token}`} : {}), ...(body !== undefined ? {"Content-Type": "application/json"} : {}) },
      ...(body !== undefined ? {body: JSON.stringify(body)} : {}) });
    return { status: res.status, body: await res.json() as any, headers: res.headers };
  };
  return { db, runtime, server, request, user, other, course, lesson, gate, chapter, exerciseId, exercise, snapshot, question };
}
const allPass: Grader = async r => ({ accepted: true, passed: r.exercise.official_tests.length, total: r.exercise.official_tests.length, message: null });
const noPass: Grader = async r => ({ accepted: false, passed: 0, total: r.exercise.official_tests.length, message: null });
const files = { "client/index.ts": "while(true){};process.env.DATABASE_URL" };

test("exercise HTTP reads only approved immutable publication and exact public fields", async t => {
  await httpFixture(t, async f => {
    assert.equal((await f.request(`/exercises/${f.exerciseId}`, "GET", undefined, null)).status, 401);
    const read = await f.request(`/exercises/${f.exerciseId}`);
    assert.equal(read.status, 200); assert.equal(read.body.title, "Protocol fixture");
    assert.equal(read.body.lesson.id, f.lesson); assert.equal(read.body.question_id, f.question);
    assert.equal(JSON.stringify(read.body).includes("PRIVATE_OFFICIAL_TEST"), false);
    assert.deepEqual(Object.keys(read.body).sort(), ["id","title","description","course_slug","course_title","chapter","lesson","question_id","cluster","program","files","entry","test_files","tests","hints","submission"].sort());
    await f.db.query("UPDATE exercises SET title='Edited mutable title',official_tests='[]'::jsonb WHERE id=$1", [f.exerciseId]);
    assert.equal((await f.request(`/exercises/${f.exerciseId}`)).body.title, "Protocol fixture");
    process.env.DSUC_PLAYGROUND_PROGRAM_ALLOWLIST = "";
    try { assert.equal((await f.request(`/exercises/${f.exerciseId}`)).body.error.code, "exercise_unavailable"); }
    finally { process.env.DSUC_PLAYGROUND_PROGRAM_ALLOWLIST = program; }
    delete (f.snapshot._academy.exercises as Record<string, unknown>)[f.exerciseId];
    await f.db.query("UPDATE courses SET published=$2::jsonb WHERE id=$1", [f.course, JSON.stringify(f.snapshot)]);
    assert.equal((await f.request(`/exercises/${f.exerciseId}`)).body.error.code, "exercise_unavailable");
  }, allPass);
});

test("forged client results cannot pass and rejected editable-file inputs never invoke grader", async t => {
  let calls = 0;
  await httpFixture(t, async f => {
    for (const bad of [{ files: {"tests/public.ts": "replace"} }, {files: {...files,"program/src/lib.rs":"replace"}}, {files:{"client/index.ts":"x".repeat(32769)}}, { files, accepted: true }]) {
      assert.equal((await f.request(`/exercises/${f.exerciseId}/submissions`, "POST", bad)).status, 422);
    }
    assert.equal(calls, 0);
    const submitted = await f.request(`/exercises/${f.exerciseId}/submissions`, "POST", {files, client_results:[{name:"expected behavior",passed:true}]});
    assert.equal(submitted.status, 201); assert.equal(submitted.body.accepted, false); assert.equal(submitted.body.passed, 0);
    const stored = (await f.db.query("SELECT accepted,result FROM exercise_submissions WHERE user_id=$1", [f.user])).rows[0];
    assert.equal(stored.accepted, false); assert.equal(stored.result.status, "graded");
    assert.equal(calls, 1);
  }, async r => { calls++; return noPass(r); });
});

test("trusted protocol fixture persists exact private proof and owner-only progress without exposing it", async t => {
  await httpFixture(t, async f => {
    const submitted = await f.request(`/exercises/${f.exerciseId}/submissions`, "POST", {files});
    assert.equal(submitted.status, 201); assert.equal(submitted.body.accepted, true);
    const stored = (await f.db.query("SELECT accepted,result FROM exercise_submissions WHERE user_id=$1", [f.user])).rows[0];
    assert.equal(stored.result.bundle_digest, digest(f.exercise)); assert.equal(stored.result.test_digest, digest(f.exercise.official_tests));
    assert.equal(stored.result.lesson_id, f.lesson); assert.equal(stored.result.question_id, f.question);
    assert.equal((await f.request(`/lessons/${f.lesson}`)).body.answers[0].correct, true);
    assert.equal((await f.request(`/exercises/${f.exerciseId}`, "GET", undefined, f.other)).body.submission, null);
    assert.deepEqual((await f.request(`/lessons/${f.lesson}`, "GET", undefined, f.other)).body.answers, []);
    const summary = (await f.request(`/exercises/${f.exerciseId}`)).body.submission;
    assert.deepEqual(Object.keys(summary).sort(), ["passed","total","submitted_at"].sort());
    assert.equal((await f.db.query("SELECT count(*)::int AS n FROM audit_log WHERE table_name='exercise_submissions' AND actor_user_id=$1", [f.user])).rows[0].n, 2);
  }, allPass);
});

test("inflight duplicate and completed retry are idempotent without executing code twice", async t => {
  let release!: () => void, started!: () => void, calls = 0;
  const wait = new Promise<void>(resolve => { release = resolve; }), signal = new Promise<void>(resolve => { started = resolve; });
  await httpFixture(t, async f => {
    const first = f.request(`/exercises/${f.exerciseId}/submissions`, "POST", {files});
    await signal;
    const duplicate = await f.request(`/exercises/${f.exerciseId}/submissions`, "POST", {files});
    assert.equal(duplicate.status, 409); assert.equal(duplicate.body.error.code, "grading_in_progress");
    release(); const accepted = await first; assert.equal(accepted.status, 201);
    const retry = await f.request(`/exercises/${f.exerciseId}/submissions`, "POST", {files});
    assert.deepEqual(retry.body, accepted.body); assert.equal(calls, 1);
    assert.equal((await f.db.query("SELECT count(*)::int AS n FROM exercise_submissions WHERE user_id=$1", [f.user])).rows[0].n, 1);
  }, async r => { calls++; started(); await wait; return allPass(r); });
});

test("publication changes during external grading reject a formerly valid pass atomically", async t => {
  let release!: () => void, started!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; }), signal = new Promise<void>(resolve => { started = resolve; });
  await httpFixture(t, async f => {
    const submission = f.request(`/exercises/${f.exerciseId}/submissions`, "POST", {files}); await signal;
    f.snapshot._academy.exercises[f.exerciseId]!.public_config.description = "Changed publication";
    await f.db.query("UPDATE courses SET published=$2::jsonb WHERE id=$1", [f.course, JSON.stringify(f.snapshot)]);
    release(); const rejected = await submission;
    assert.equal(rejected.status, 409); assert.equal(rejected.body.error.code, "exercise_changed");
    const row = (await f.db.query("SELECT accepted,result FROM exercise_submissions WHERE user_id=$1", [f.user])).rows[0];
    assert.equal(row.accepted, false); assert.equal(row.result.status, "publication_changed");
  }, async r => { started(); await wait; return allPass(r); });
});

test("unavailable grader persists no accepted proof and per-user budgets survive requests", async t => {
  await httpFixture(t, async f => {
    for (let i=0;i<3;i++) {
      const r = await f.request(`/exercises/${f.exerciseId}/submissions`, "POST", {files:{"client/index.ts":String(i)}});
      assert.equal(r.status, 409); assert.equal(r.body.error.code, "grader_unavailable");
    }
    const rate = await f.request(`/exercises/${f.exerciseId}/submissions`, "POST", {files});
    assert.equal(rate.status, 429); assert.equal(rate.headers.get("retry-after"), "60");
    assert.equal((await f.db.query("SELECT count(*)::int AS n FROM exercise_submissions WHERE user_id=$1 AND accepted=true", [f.user])).rows[0].n, 0);
    assert.ok((await f.db.query("SELECT result FROM exercise_submissions WHERE user_id=$1", [f.user])).rows.every(r => r.result.status === "unavailable"));
  }, configuredGrader({}));
});

test("course visibility, member access, sequential locks and locked accounts protect direct exercise paths", async t => {
  let calls = 0;
  await httpFixture(t, async f => {
    assert.equal((await f.request(`/exercises/${f.exerciseId}`)).body.error.code, "lesson_locked");
    f.snapshot.sequential = false; f.snapshot.members_only = true;
    await f.db.query("UPDATE courses SET published=$2::jsonb WHERE id=$1", [f.course, JSON.stringify(f.snapshot)]);
    assert.equal((await f.request(`/exercises/${f.exerciseId}/submissions`, "POST", {files})).body.error.code, "members_only");
    await f.db.query("UPDATE users SET role='member',member_number=500 WHERE id=$1", [f.user]);
    assert.equal((await f.request(`/exercises/${f.exerciseId}`)).status, 200);
    await f.db.query("UPDATE users SET status='locked' WHERE id=$1", [f.user]);
    assert.equal((await f.request(`/exercises/${f.exerciseId}/submissions`, "POST", {files})).status, 403);
    await f.db.query("UPDATE users SET status='active' WHERE id=$1", [f.user]);
    await f.db.query("UPDATE courses SET status='hidden' WHERE id=$1", [f.course]);
    assert.equal((await f.request(`/exercises/${f.exerciseId}`)).status, 404);
    assert.equal(calls, 0);
  }, async r => { calls++; return allPass(r); }, true);
});

test("hourly submission cap applies across persisted failures without invoking grader", async t => {
  let calls = 0;
  await httpFixture(t, async f => {
    await f.db.query(`INSERT INTO exercise_submissions(exercise_id,user_id,submitted_files,result,submitted_at)
      SELECT $1,$2,'{}'::jsonb,'{"status":"unavailable"}'::jsonb,clock_timestamp()-interval '2 minutes' FROM generate_series(1,20)`, [f.exerciseId, f.user]);
    const r = await f.request(`/exercises/${f.exerciseId}/submissions`, "POST", {files});
    assert.equal(r.status, 429); assert.equal(r.headers.get("retry-after"), "3600"); assert.equal(calls, 0);
  }, async r => { calls++; return allPass(r); });
});

test("invalid grader counts cannot create accepted proof or leak a control-plane message", async t => {
  await httpFixture(t, async f => {
    const r = await f.request(`/exercises/${f.exerciseId}/submissions`, "POST", {files});
    assert.equal(r.status, 409); assert.equal(r.body.error.code, "grader_unavailable");
    const row = (await f.db.query("SELECT accepted,result FROM exercise_submissions WHERE user_id=$1", [f.user])).rows[0];
    assert.equal(row.accepted, false); assert.equal(row.result.status, "unavailable");
    assert.equal(JSON.stringify(row).includes("PRIVATE_GRADER_MESSAGE"), false);
  }, async () => ({accepted:true,passed:0,total:0,message:"PRIVATE_GRADER_MESSAGE"}));
});

test("locking the account during external work prevents late acceptance", async t => {
  let release!: () => void, started!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; }), signal = new Promise<void>(resolve => { started = resolve; });
  await httpFixture(t, async f => {
    const submission = f.request(`/exercises/${f.exerciseId}/submissions`, "POST", {files}); await signal;
    await f.db.query("UPDATE users SET status='locked' WHERE id=$1", [f.user]);
    release(); assert.equal((await submission).status, 403);
    assert.equal((await f.db.query("SELECT accepted FROM exercise_submissions WHERE user_id=$1", [f.user])).rows[0].accepted, false);
  }, async r => { started(); await wait; return allPass(r); });
});

test("malformed, oversized and non-JSON HTTP bodies fail before reservation or grading", async t => {
  let calls = 0;
  await httpFixture(t, async f => {
    const address = f.server.address(); assert.ok(address && typeof address !== "string");
    const url = `http://127.0.0.1:${address.port}/exercises/${f.exerciseId}/submissions`;
    for (const [body,type] of [["{}","text/plain"], ["{","application/json"], [JSON.stringify({files:{"client/index.ts":"x".repeat(262145)}}),"application/json"]]) {
      const r = await fetch(url,{method:"POST",headers:{Authorization:`Bearer ${f.user}`,"Content-Type":type!},body});
      assert.equal(r.status,400); assert.equal((await r.json() as {error:{code:string}}).error.code,"invalid_request");
    }
    assert.equal(calls,0);
    assert.equal((await f.db.query("SELECT count(*)::int AS n FROM exercise_submissions WHERE user_id=$1",[f.user])).rows[0].n,0);
  },async r=>{calls++;return allPass(r);});
});


test("cached graded proof requires complete current bindings, real source files and accepted-score consistency", () => {
  const r = request(), lessonId = randomUUID(), questionId = r.exercise.public_config.question_id;
  const context = { exercise: r.exercise, lessonId, questionId, sourceDigest: r.source_digest, nonce: r.nonce };
  const proof = { ...result(r), status: "graded", lesson_id: lessonId, question_id: questionId };
  const row = { accepted: true, submitted_files: r.files, result: proof };
  assert.deepEqual(gradedProof(row, context), {accepted:true,passed:1,total:1});
  for (const changed of [{version:undefined},{status:"pending"},{nonce:"invalid"},{bundle_digest:"stale"},{source_digest:undefined},
    {test_digest:"stale"},{program_id:"other"},{genesis_hash:"mainnet"},{lesson_id:randomUUID()},{question_id:randomUUID()},
    {passed:0},{passed:2},{passed:0.5},{total:0},{total:2}]) {
    assert.equal(gradedProof({...row,result:{...proof,...changed}},context),null);
  }
  assert.equal(gradedProof({...row,accepted:false},context),null);
  assert.deepEqual(gradedProof({...row,accepted:false,result:{...proof,passed:0}},context),{accepted:false,passed:0,total:1});
  assert.equal(gradedProof({...row,submitted_files:{"client/index.ts":"tampered"}},context),null);
  const illegalFiles = {"tests/public.ts":"changed test"};
  assert.equal(gradedProof({...row,submitted_files:illegalFiles,result:{...proof,source_digest:digest(illegalFiles)}},{...context,sourceDigest:digest(illegalFiles)}),null);
  assert.equal(gradedProof(row,{...context,nonce:randomUUID()}),null);
  assert.equal(gradedProof(row,{...context,sourceDigest:"stale"}),null);
  assert.equal(pendingProof({...row,accepted:false,result:{...proof,status:"pending"}},context),true);
  assert.equal(pendingProof({...row,result:{...proof,status:"pending"}},context),false);
  assert.equal(pendingProof({...row,accepted:false,result:{...proof,status:"pending",version:undefined}},context),false);
});

test("legacy or inconsistent graded rows never supply cached summaries or accepted retries", async t => {
  let calls = 0;
  await httpFixture(t,async f=>{
    const first = await f.request(`/exercises/${f.exerciseId}/submissions`,"POST",{files});
    assert.equal(first.status,201);
    const original = (await f.db.query("SELECT result FROM exercise_submissions WHERE user_id=$1",[f.user])).rows[0].result;
    const variants = [{version:undefined},{nonce:undefined},{source_digest:undefined},{passed:0}];
    for (const change of variants) {
      await f.db.query("DELETE FROM exercise_submissions WHERE user_id=$1",[f.user]);
      const badProof = {...original,...change}, badId=randomUUID();
      await f.db.query(`INSERT INTO exercise_submissions(id,exercise_id,user_id,submitted_files,result,accepted)
        VALUES($1,$2,$3,$4::jsonb,$5::jsonb,true)`,[badId,f.exerciseId,f.user,JSON.stringify(files),JSON.stringify(badProof)]);
      assert.equal((await f.request(`/exercises/${f.exerciseId}`)).body.submission,null);
      assert.deepEqual((await f.request(`/lessons/${f.lesson}`)).body.answers,[]);
      const before=calls;
      const retry=await f.request(`/exercises/${f.exerciseId}/submissions`,"POST",{files});
      assert.equal(retry.status,201);assert.equal(retry.body.accepted,true);assert.equal(calls,before+1);
      assert.equal((await f.db.query("SELECT count(*)::int AS n FROM exercise_submissions WHERE user_id=$1",[f.user])).rows[0].n,2);
      if (change.source_digest !== undefined || !Object.hasOwn(change,"source_digest")) {
        const retired=(await f.db.query("SELECT accepted,result FROM exercise_submissions WHERE id=$1",[badId])).rows[0];
        assert.equal(retired.accepted,false);assert.equal(retired.result.status,"unavailable");
      }
    }
  },async r=>{calls++;return allPass(r);});
});

test("unpublished exercise metadata cannot change the published question or grading bundle", async t => {
  await httpFixture(t,async f=>{
    await f.db.query("UPDATE exercises SET public_config=$2::jsonb,official_tests='[]'::jsonb,program_id='unpublished-program' WHERE id=$1",
      [f.exerciseId,JSON.stringify({...f.exercise.public_config,question_id:randomUUID(),title:"Unpublished title"})]);
    const published=await f.request(`/exercises/${f.exerciseId}`);
    assert.equal(published.status,200);assert.equal(published.body.question_id,f.question);assert.equal(published.body.program.id,program);
    assert.equal(published.body.title,f.exercise.public_config.title);
    const submitted=await f.request(`/exercises/${f.exerciseId}/submissions`,"POST",{files});
    assert.equal(submitted.status,201);assert.equal(submitted.body.accepted,true);
    assert.equal((await f.request(`/lessons/${f.lesson}`)).body.answers[0].correct,true);
    f.snapshot._academy.exercises[f.exerciseId]!.public_config.description="Republished description";
    await f.db.query("UPDATE courses SET published=$2::jsonb WHERE id=$1",[f.course,JSON.stringify(f.snapshot)]);
    assert.equal((await f.request(`/exercises/${f.exerciseId}`)).body.submission,null);
    assert.deepEqual((await f.request(`/lessons/${f.lesson}`)).body.answers,[]);
  },allPass);
});
