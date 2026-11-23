import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import { once } from "node:events";
import pg from "pg";
import { createApp } from "./app.ts";
import { createAccountStore } from "./accounts.ts";
import { makePool } from "./db.ts";
import { InvalidSessionError } from "./identity.ts";
import { createRouteRegistry } from "./routes/index.ts";
import { digest } from "./features/playground/model.ts";
import {
  drawAttemptQuestions,
  drawSize,
  publication,
  shuffled,
  type PrivateQuestion,
  type PrivateTest,
} from "./features/academy/model.ts";

const choiceQ = (id: string, shuffle?: boolean): PrivateQuestion => ({
  id,
  type: "choice",
  prompt: id,
  options: ["a", "b", "c", "d"].map((o) => ({ id: o, text: o })),
  correct_answer: "a",
  ...(shuffle === undefined ? {} : { shuffle_options: shuffle }),
});
const ids = Array.from({ length: 6 }, () => randomUUID());
const baseTest = (extra: Partial<PrivateTest> = {}): PrivateTest => ({
  description: null,
  time_limit_minutes: 10,
  pass_percent: 50,
  max_attempts: 3,
  cooldown_minutes: 0,
  is_final: false,
  questions: ids.map((id) => choiceQ(id)),
  ...extra,
});

test("shuffle/draw model helpers are permutations, honour defaults and legacy snapshots", () => {
  const rotate = (n: number) => n - 1; // deterministic: swaps with the last slot
  assert.deepEqual(shuffled([1, 2, 3], rotate).sort(), [1, 2, 3]);
  assert.deepEqual(shuffled([1, 2, 3], () => 0), [2, 3, 1]);
  // Legacy snapshot (no new fields): every question, bank order, options untouched.
  const legacy = baseTest();
  assert.equal(drawSize(legacy), 6);
  assert.deepEqual(drawAttemptQuestions(legacy), legacy.questions);
  // questions_per_attempt draws exactly N distinct bank questions.
  const drawn = drawAttemptQuestions(baseTest({ questions_per_attempt: 3 }));
  assert.equal(drawn.length, 3);
  assert.equal(new Set(drawn.map((q) => q.id)).size, 3);
  assert.ok(drawn.every((q) => ids.includes(q.id)));
  // The draw is capped by the bank; null means all.
  assert.equal(drawSize(baseTest({ questions_per_attempt: 99 })), 6);
  assert.equal(drawSize(baseTest({ questions_per_attempt: null })), 6);
  // Only choice questions flagged shuffle_options get a new option order.
  const flagged = drawAttemptQuestions(
    baseTest({ questions: [choiceQ(ids[0]!, true), choiceQ(ids[1]!, false)] }),
    () => 0,
  );
  assert.deepEqual(flagged[0]!.options!.map((o) => o.id), ["b", "c", "d", "a"]);
  assert.deepEqual(flagged[1]!.options!.map((o) => o.id), ["a", "b", "c", "d"]);
  assert.equal(flagged[0]!.correct_answer, "a", "grading key stays an option id");
});

test("publication validation bounds questions_per_attempt and flag types", () => {
  const lesson = randomUUID(),
    chapter = randomUUID();
  const pub = (t: unknown) => ({
    slug: "s",
    title: "t",
    track_key: null,
    description: "d",
    cover_url: null,
    certificate: false,
    sequential: false,
    members_only: false,
    chapters: [
      {
        id: chapter,
        title: "c",
        lessons: [
          { id: lesson, title: "t", kind: "test", visible: true, duration_minutes: null, question_count: 6 },
        ],
      },
    ],
    _academy: { version: 1, level: "beginner", mentor: null, tags: [], prerequisites: [], lessons: {}, tests: { [lesson]: t } },
  });
  assert.ok(publication(pub(baseTest())), "old snapshots without the fields stay valid");
  assert.ok(publication(pub(baseTest({ questions_per_attempt: 6, shuffle_questions: true }))));
  for (const bad of [0, 7, 1.5, "3"])
    assert.equal(publication(pub({ ...baseTest(), questions_per_attempt: bad })), null, String(bad));
  assert.equal(publication(pub({ ...baseTest(), shuffle_questions: "yes" })), null);
  assert.equal(
    publication(pub({ ...baseTest(), questions: [choiceQ(ids[0]!, "x" as unknown as boolean)] })),
    null,
  );
});

// Every request below is real HTTP against the full route registry.


test("question and test options: shuffle, per-attempt draw, attempt_count and solution_files over HTTP", async (t) => {
  if (!process.env.DATABASE_URL) {
    t.skip("DATABASE_URL missing");
    return;
  }
  const url = new URL(process.env.DATABASE_URL);
  assert.ok(
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname),
    "Only disposable loopback databases are allowed",
  );
  const administrative = makePool(),
    name = `authoring_test_${randomUUID().replaceAll("-", "")}`;
  const inherited = (
    await administrative.query<{ lc_ctype: string }>(
      "SELECT datctype AS lc_ctype FROM pg_database WHERE datname=current_database()",
    )
  ).rows[0]!.lc_ctype;
  const locale = ["C", "POSIX"].includes(inherited)
    ? process.platform === "darwin"
      ? "en_US.UTF-8"
      : "C.UTF-8"
    : inherited;
  await administrative.query(
    `CREATE DATABASE ${name} TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE '${locale.replaceAll("'", "''")}'`,
  );
  url.pathname = `/${name}`;
  url.search = "";
  const admin = makePool(url.toString());
  const runtime = new pg.Pool({
    connectionString: url.toString(),
    options: "-c role=dsuc_api -c search_path=dsuc,pg_catalog,pg_temp",
    max: 10,
    connectionTimeoutMillis: 5000,
  });
  let server: ReturnType<typeof createServer> | undefined;
  t.after(async () => {
    try {
      if (server?.listening) {
        server.closeAllConnections();
        server.close();
        await once(server, "close");
      }
      await runtime.end();
      await admin.end();
      await administrative.query(`DROP DATABASE ${name}`);
    } finally {
      await administrative.end();
    }
  });
  const migrate = spawnSync(
    process.env.SUPABASE_CLI_PATH ?? "supabase",
    ["db", "push", `--remote=${url.toString()}`, "--skip-vault", "--yes"],
    {
      cwd: fileURLToPath(new URL("../../../", import.meta.url)),
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 90000,
      env: {
        ...process.env,
        SUPABASE_ACCESS_TOKEN: "",
        SUPABASE_DB_PASSWORD: "",
        SUPABASE_PROJECT_REF: "",
        PGSSLMODE: "disable",
      },
    },
  );
  assert.equal(
    migrate.status,
    0,
    "Canonical CLI must initialize isolated fixture database",
  );
  const actor = randomUUID(),
    learner = randomUUID(),
    pool = Array.from({ length: 12 }, () => randomUUID());
  const known = new Set([actor, learner, ...pool]);
  for (const id of known)
    await admin.query(
      "INSERT INTO users(id,privy_did,display_name,handle,role,position) VALUES($1,$2,'Options fixture',$3,$4,$5)",
      [
        id,
        `did:privy:options-${id}`,
        `u_${id.slice(0, 8)}`,
        "member",
        id === actor ? "president" : null,
      ],
    );
  server = createServer(
    createApp(
      runtime,
      {
        corsOrigins: new Set(),
        accounts: createAccountStore(runtime),
        identity: {
          async verify(token) {
            if (!known.has(token)) throw new InvalidSessionError("Unknown fixture");
            return {
              did: `did:privy:options-${token}`,
              email: null,
              embeddedSolanaAddress: null,
              frozen: false,
            };
          },
        },
      },
      { database: runtime, routes: createRouteRegistry() },
    ),
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type Reply = { status: number; body: any };
  const call = async (
    path: string,
    method = "GET",
    body?: unknown,
    token: string | null = actor,
  ): Promise<Reply> => {
    const r = await fetch(base + path, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: r.status, body: r.status === 204 ? null : await r.json() };
  };
  const tbl = (name: string, id?: string) =>
    `/admin/tables/${name}${id ? "/" + id : ""}`;
  const learnerBodies: unknown[] = [];
  const asLearner = async (path: string, method = "GET", body?: unknown, token = learner) => {
    const r = await call(path, method, body, token);
    learnerBodies.push(r.body);
    return r;
  };
  const expectError = (r: Reply, status: number, code: string, field?: string) => {
    assert.equal(r.status, status, JSON.stringify(r.body));
    assert.equal(r.body.error.code, code);
    if (field !== undefined) assert.equal(r.body.error.field, field);
  };

  const SOLUTION = "SOLUTION_SECRET_MARKER";
  const [ch, qz, tst] = [randomUUID(), randomUUID(), randomUUID()];
  const lessonRow = (id: string, title: string, kind: string) => ({
    id, title, kind, visible: true, duration_minutes: 5, question_count: null,
  });
  const track = (await call("/admin/tracks", "POST", { title: "Options track", description: "x" })).body.key;
  const course = await call("/admin/courses", "POST", { title: "Options course", slug: `options-${randomUUID().slice(0, 8)}`, track_key: track });
  assert.equal(course.status, 201);
  const courseId = course.body.id,
    slug = course.body.slug as string;
  const saved = await call(`/admin/courses/${courseId}`, "PATCH", {
    base_updated_at: course.body.updated_at,
    description: "d",
    certificate: false,
    sequential: false,
    members_only: false,
    chapters: [{ id: ch, title: "Chương", lessons: [lessonRow(qz, "Quiz", "quiz"), lessonRow(tst, "Test", "test")] }],
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.equal((await call(tbl("lessons", qz), "PATCH", { content: { type: "quiz", intro: null } })).status, 200);

  const opts = ["a", "b", "c", "d"].map((id) => ({ id, text: `Đáp án ${id}` }));
  const choice = (prompt: string, extra: Record<string, unknown> = {}) => ({
    prompt, kind: "choice", options: opts, correct_answer: "b", explanation: "EXPL", ...extra,
  });
  const addQuestion = async (lesson_id: string, body: Record<string, unknown>) => {
    const r = await call(tbl("questions"), "POST", { lesson_id, ...body });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    return r.body.id as string;
  };

  let quizPlain = "", quizShuffled = "";
  await t.test("shuffle_options is a validated boolean, default false, choice only", async () => {
    expectError(await call(tbl("questions"), "POST", { lesson_id: qz, ...choice("p", { shuffle_options: "yes" }) }), 422, "invalid_field", "shuffle_options");
    expectError(await call(tbl("questions"), "POST", { lesson_id: qz, prompt: "p", kind: "text", correct_answer: "x", shuffle_options: true }), 422, "invalid_field", "shuffle_options");
    const plain = await call(tbl("questions"), "POST", { lesson_id: qz, ...choice("Không xáo") });
    assert.equal(plain.body.shuffle_options, false);
    quizPlain = plain.body.id;
    quizShuffled = await addQuestion(qz, choice("Xáo phương án", { shuffle_options: true }));
    const row = await call(tbl("questions", quizShuffled), "PATCH", { shuffle_options: false });
    assert.equal(row.body.shuffle_options, false);
    assert.equal((await call(tbl("questions", quizShuffled), "PATCH", { shuffle_options: true })).body.shuffle_options, true);
  });
  const testQs: string[] = [];

  await t.test("test policy accepts shuffle_questions/questions_per_attempt and refuses writes to attempt_count", async () => {
    for (let i = 0; i < 6; i++)
      testQs.push(
        await addQuestion(
          tst,
          i === 5
            ? { prompt: "Text", kind: "text", correct_answer: "t" }
            : choice(`Câu ${i}`, { shuffle_options: true, sort_order: i + 1 }),
        ),
      );
    const get = async () => (await call(tbl("tests"))).body.items.find((x: { id: string }) => x.id === tst);
    const initial = await get();
    assert.deepEqual([initial.shuffle_questions, initial.questions_per_attempt, initial.attempt_count], [false, null, 0]);
    const schema = (await call("/admin/schema")).body.tables.find((x: { name: string }) => x.name === "tests");
    const f = (n: string) => schema.fields.find((x: { name: string }) => x.name === n);
    assert.equal(f("attempt_count").editable, false);
    assert.equal(f("shuffle_questions").editable, true);
    assert.equal(f("questions_per_attempt").editable, true);
    for (const bad of [0, -1, 1.5, "3", 201])
      expectError(await call(tbl("tests", tst), "PATCH", { questions_per_attempt: bad }), 422, "invalid_field", "questions_per_attempt");
    expectError(await call(tbl("tests", tst), "PATCH", { shuffle_questions: "true" }), 422, "invalid_field", "shuffle_questions");
    expectError(await call(tbl("tests", tst), "PATCH", { attempt_count: 5 }), 422, "unknown_field", "attempt_count");
    const ok = await call(tbl("tests", tst), "PATCH", { shuffle_questions: true, questions_per_attempt: 7, pass_percent: 50, max_attempts: 5, cooldown_minutes: 0 });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    assert.deepEqual([ok.body.shuffle_questions, ok.body.questions_per_attempt, ok.body.attempt_count], [true, 7, 0]);
    // More than the available questions cannot be published (field names the lesson).
    const refused = await call(`/admin/courses/${courseId}/publish`, "POST");
    expectError(refused, 422, "invalid_course", `lessons.${tst}`);
    assert.equal((await admin.query("SELECT status FROM courses WHERE id=$1", [courseId])).rows[0].status, "draft");
    assert.equal((await call(tbl("tests", tst), "PATCH", { questions_per_attempt: 4 })).body.questions_per_attempt, 4);
    assert.equal((await call(tbl("tests", tst), "PATCH", { questions_per_attempt: null })).body.questions_per_attempt, null);
    assert.equal((await call(tbl("tests", tst), "PATCH", { questions_per_attempt: 4 })).status, 200);
  });

  await t.test("solution_files is admin-only, validated like submission files and kept out of the audit trail", async () => {
    const code = await addQuestion(qz, { prompt: "Code", kind: "code" });
    const official = [{ name: "Hidden", expected: "PRIVATE_OFFICIAL" }];
    const program = "11111111111111111111111111111111";
    process.env.DSUC_PLAYGROUND_PROGRAM_ALLOWLIST = program;
    process.env.DSUC_PLAYGROUND_TEST_DIGEST_ALLOWLIST = digest(official);
    t.after(() => {
      delete process.env.DSUC_PLAYGROUND_PROGRAM_ALLOWLIST;
      delete process.env.DSUC_PLAYGROUND_TEST_DIGEST_ALLOWLIST;
    });
    const body = (solution_files?: unknown) => ({
      lesson_id: qz,
      title: "Bài tập",
      program_id: program,
      public_config: {
        question_id: code,
        description: "Fixture",
        program: { name: "System", idl: {} },
        files: [
          { path: "client.ts", content: "export const x = 1", readonly: false, language: "typescript" },
          { path: "tests.spec.ts", content: "// tests", readonly: true, language: "typescript" },
        ],
        entry: "client.ts",
        test_files: ["tests.spec.ts"],
        tests: [{ name: "Hidden" }],
        hints: [],
      },
      official_tests: official,
      ...(solution_files === undefined ? {} : { solution_files }),
    });
    const big = "x".repeat(32769);
    const many = Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`f${i}.ts`, "x"]));
    const total = Object.fromEntries([1, 2, 3].map((i) => [`t${i}.ts`, "y".repeat(30000)]));
    for (const bad of [[], "text", [{ path: "a.ts", content: "x" }], {}, { "../x.ts": "x" }, { "a.ts": 5 }, { "big.ts": big }, many, total])
      expectError(await call(tbl("exercises"), "POST", body(bad)), 422, "invalid_field", "solution_files");
    const created = await call(tbl("exercises"), "POST", body({ "client.ts": `export const x = "${SOLUTION}"` }));
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.deepEqual(created.body.solution_files, { "client.ts": `export const x = "${SOLUTION}"` });
    const exId = created.body.id as string;
    const listed = (await call(tbl("exercises"))).body.items.find((x: { id: string }) => x.id === exId);
    assert.ok(listed.solution_files["client.ts"].includes(SOLUTION), "admins can read it back");
    // Update keeps it unless replaced; null clears it.
    const renamed = await call(tbl("exercises", exId), "PATCH", { title: "Đổi tên" });
    assert.ok(renamed.body.solution_files["client.ts"].includes(SOLUTION));
    // The audit trail never stores the reference solution.
    const audits = JSON.stringify((await admin.query("SELECT before,after FROM audit_log WHERE table_name='exercises'")).rows);
    assert.ok(!audits.includes(SOLUTION), "solution_files must be redacted in audit_log");
    assert.ok(audits.includes("[redacted]"));
  });

  await t.test("publish stores the options and never the solution", async () => {
    const r = await call(`/admin/courses/${courseId}/publish`, "POST");
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.ok(!JSON.stringify(r.body).includes(SOLUTION));
    const snapshot = (await admin.query("SELECT published FROM courses WHERE id=$1", [courseId])).rows[0].published;
    assert.ok(!JSON.stringify(snapshot).includes(SOLUTION), "not even the private _academy area keeps it");
    const t0 = snapshot._academy.tests[tst];
    assert.deepEqual([t0.shuffle_questions, t0.questions_per_attempt, t0.questions.length], [true, 4, 6]);
    assert.ok(t0.questions.filter((q: { type: string }) => q.type === "choice").every((q: { shuffle_options: boolean }) => q.shuffle_options === true));
  });

  await t.test("quiz lessons return shuffled options per request without leaking correctness", async () => {
    const orders = new Set<string>();
    for (let i = 0; i < 40; i++) {
      const r = await asLearner(`/lessons/${qz}`);
      assert.equal(r.status, 200, JSON.stringify(r.body));
      const q = r.body.questions.find((x: { id: string }) => x.id === quizShuffled);
      assert.deepEqual(q.options.map((o: { id: string }) => o.id).sort(), ["a", "b", "c", "d"]);
      assert.deepEqual(Object.keys(q).sort(), ["id", "options", "prompt", "type"]);
      orders.add(q.options.map((o: { id: string }) => o.id).join(""));
      const plain = r.body.questions.find((x: { id: string }) => x.id === quizPlain);
      assert.deepEqual(plain.options.map((o: { id: string }) => o.id), ["a", "b", "c", "d"], "unflagged stays in authored order");
    }
    assert.ok(orders.size > 1, `shuffle never changed the order: ${[...orders]}`);
    // Grading is by option id, whatever order the learner saw.
    const g = await asLearner(`/lessons/${qz}/answers`, "POST", { question_id: quizShuffled, answer: "b" });
    assert.equal(g.body.correct, true);
    assert.equal(g.body.correct_answer, null);
  });

  const published = async () =>
    (await admin.query("SELECT published FROM courses WHERE id=$1", [courseId])).rows[0].published._academy.tests[tst].questions as { id: string; correct_answer: string }[];
  const correctFor = async (id: string) => (await published()).find((q) => q.id === id)!.correct_answer;
  const start = (token: string) => asLearner(`/tests/${tst}/attempts`, "POST", undefined, token);

  await t.test("each attempt draws N questions and the drawn set survives resume, save, submit and review", async () => {
    const meta = await asLearner(`/tests/${tst}`);
    assert.equal(meta.body.question_count, 4, "learners are told how many questions they will get");
    const a = await start(learner);
    assert.equal(a.status, 200, JSON.stringify(a.body));
    const drawn: string[] = a.body.questions.map((q: { id: string }) => q.id);
    assert.equal(drawn.length, 4);
    assert.equal(new Set(drawn).size, 4);
    assert.ok(drawn.every((id) => testQs.includes(id)));
    const optionOrder = (qs: { id: string; options?: { id: string }[] }[]) =>
      qs.map((q) => [q.id, q.options?.map((o) => o.id).join("") ?? ""].join(":"));
    const first = optionOrder(a.body.questions);
    // Resume (start again) and GET return exactly the same set, order and options.
    assert.deepEqual(optionOrder((await start(learner)).body.questions), first);
    const got = await asLearner(`/tests/attempts/${a.body.id}`);
    assert.deepEqual(optionOrder(got.body.questions), first);
    const stored = (await admin.query("SELECT questions_snapshot FROM test_attempts WHERE id=$1", [a.body.id])).rows[0].questions_snapshot;
    assert.deepEqual(stored.map((q: { id: string }) => q.id), drawn);
    // Answer only some: correct for the first two, wrong for the third; save then resume again.
    const answers: Record<string, string> = {};
    for (const id of drawn.slice(0, 2)) answers[id] = (await correctFor(id)) === "t" ? "t" : "b";
    answers[drawn[2]!] = "zzz-wrong";
    // choice answers must be options of that question; wrong text is fine, wrong choice use "a" (not "b").
    const q3 = a.body.questions[2];
    answers[drawn[2]!] = q3.type === "choice" ? "a" : "nope";
    assert.equal((await asLearner(`/tests/attempts/${a.body.id}`, "PATCH", { answers })).status, 200);
    // A question outside the drawn set cannot be answered or flagged.
    const outside = testQs.find((id) => !drawn.includes(id))!;
    expectError(await call(`/tests/attempts/${a.body.id}`, "PATCH", { answers: { [outside]: "a" } }, learner), 422, "invalid_field", "answers");
    expectError(await call(`/tests/attempts/${a.body.id}`, "PATCH", { flagged: [outside] }, learner), 422, "invalid_field", "flagged");
    const resumed = await asLearner(`/tests/attempts/${a.body.id}`);
    assert.deepEqual(optionOrder(resumed.body.questions), first);
    assert.deepEqual(resumed.body.answers, answers);
    const res = await asLearner(`/tests/attempts/${a.body.id}/submit`, "POST");
    assert.equal(res.status, 200, JSON.stringify(res.body));
    // Score and percent are over the drawn set: 2 of 4 correct.
    assert.deepEqual([res.body.score, res.body.total, res.body.percent], [2, 4, 50]);
    assert.deepEqual(res.body.review.map((x: { question_id: string }) => x.question_id), drawn);
    assert.deepEqual(res.body.review.map((x: { correct: boolean }) => x.correct), [true, true, false, false]);
    assert.equal(res.body.passed, true, "pass_percent 50 over the drawn set");
    const again = await asLearner(`/tests/attempts/${a.body.id}/submit`, "POST");
    assert.deepEqual(again.body.review.map((x: { question_id: string }) => x.question_id), drawn, "review reuses the same set");
    assert.equal((await asLearner(`/tests/${tst}`)).body.last_result.total, 4);
  });

  await t.test("shuffle_questions and the random draw vary across attempts; attempt_count counts them and is read-only", async () => {
    const sets = new Set<string>(),
      orders = new Set<string>(),
      optionOrders = new Set<string>();
    for (const token of pool) {
      const a = await start(token);
      assert.equal(a.status, 200, JSON.stringify(a.body));
      const ids = a.body.questions.map((q: { id: string }) => q.id) as string[];
      assert.equal(ids.length, 4);
      assert.equal(new Set(ids).size, 4);
      sets.add([...ids].sort().join(","));
      orders.add(ids.join(","));
      for (const q of a.body.questions)
        if (q.type === "choice") optionOrders.add(q.options.map((o: { id: string }) => o.id).join(""));
      assert.deepEqual(leaksOf(a.body), []);
    }
    assert.ok(sets.size > 1, "different learners draw different subsets");
    assert.ok(orders.size > 1, "question order is shuffled");
    assert.ok(optionOrders.size > 1, "option order is shuffled inside the attempt");
    const row = (await call(tbl("tests"))).body.items.find((x: { id: string }) => x.id === tst);
    assert.equal(row.attempt_count, 1 + pool.length);
    const filtered = await call(`${tbl("tests")}?filter[attempt_count]=${1 + pool.length}`);
    assert.equal(filtered.body.items.length, 1);
    // Never writable: PATCH is rejected and the count is unchanged.
    expectError(await call(tbl("tests", tst), "PATCH", { attempt_count: 0 }), 422, "unknown_field", "attempt_count");
    const patched = await call(tbl("tests", tst), "PATCH", { pass_percent: 60 });
    assert.equal(patched.body.attempt_count, 1 + pool.length);
  });

  function leaksOf(value: unknown, path = "$"): string[] {
    if (typeof value === "string")
      return [SOLUTION, "PRIVATE_OFFICIAL", "EXPL"].some((s) => value.includes(s)) ? [path] : [];
    if (!value || typeof value !== "object") return [];
    return Object.entries(value).flatMap(([k, v]) =>
      ["solution_files", "official_tests", "explanation", "_academy", "draft"].includes(k) && v !== null
        ? [`${path}.${k}`]
        : leaksOf(v, `${path}.${k}`),
    );
  }

  await t.test("no learner response contains solution_files, official tests or explanations", async () => {
    for (const path of [`/courses/${slug}`, `/lessons/${qz}`, `/tests/${tst}`, "/learning", "/courses"])
      await asLearner(path);
    assert.ok(learnerBodies.length > 60);
    for (const body of learnerBodies) {
      assert.deepEqual(leaksOf(body), [], JSON.stringify(body).slice(0, 300));
      assert.ok(!JSON.stringify(body).includes(SOLUTION));
    }
    // Non-admins cannot read the admin tables where it is stored.
    expectError(await call(tbl("exercises"), "GET", undefined, learner), 403, "forbidden");
    const stored = (await admin.query("SELECT solution_files FROM exercises")).rows[0].solution_files;
    assert.ok(JSON.stringify(stored).includes(SOLUTION), "the check above is not vacuous");
  });
});
