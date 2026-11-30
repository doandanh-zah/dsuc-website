import { before, after, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { makePool } from "./db.ts";
import { createApp } from "./app.ts";
import { createAccountStore } from "./accounts.ts";
import { InvalidSessionError } from "./identity.ts";
import { createRouteRegistry } from "./routes/index.ts";
import { handleAcademy } from "./routes/academy.ts";
import { answerFold, publication } from "./features/academy/model.ts";
import type { Publication } from "./features/academy/model.ts";
import { bundle, digest, devnetGenesis } from "./features/playground/model.ts";
import { revokeCertificate } from "./features/academy/revoke.ts";
let academyDatabaseUrl: string | undefined;
let administrative: ReturnType<typeof makePool> | undefined;
let databaseName: string | undefined;
before(async () => {
  if (!process.env.DATABASE_URL) return;
  const target = new URL(process.env.DATABASE_URL);
  assert.ok(
    ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname),
    "Academy setup permits disposable loopback databases only",
  );
  administrative = makePool();
  databaseName = `academy_test_${randomUUID().replaceAll("-", "")}`;
  await administrative.query(
    `CREATE DATABASE ${databaseName} TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE 'C'`,
  );
  target.pathname = `/${databaseName}`;
  academyDatabaseUrl = target.toString();
  const migration = spawnSync(
    process.env.SUPABASE_CLI_PATH ?? "supabase",
    ["db", "push", `--remote=${academyDatabaseUrl}`, "--skip-vault", "--yes"],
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
    migration.status,
    0,
    "Canonical CLI migration must initialize the isolated Academy database",
  );
});
after(async () => {
  if (administrative) {
    try {
      if (databaseName)
        await administrative.query(`DROP DATABASE ${databaseName}`);
    } finally {
      await administrative.end();
    }
  }
});
const ignore = async () => false;
const snapshotSecret = "PRIVATE_ANSWER_DO_NOT_EXPOSE";
async function fixture(
  t: TestContext,
  run: (f: Awaited<ReturnType<typeof setup>>) => Promise<void>,
  options: {
    certificate?: boolean;
    sequential?: boolean;
    membersOnly?: boolean;
  } = {},
) {
  if (!process.env.DATABASE_URL) {
    t.skip("DATABASE_URL missing");
    return;
  }
  const f = await setup(options);
  try {
    await run(f);
  } finally {
    f.server.closeAllConnections();
    f.server.close();
    await once(f.server, "close");
    await f.pool.end();
  }
}
async function setup(
  options: {
    certificate?: boolean;
    sequential?: boolean;
    membersOnly?: boolean;
  } = {},
) {
  const pool = makePool(academyDatabaseUrl);
  const user = randomUUID(),
    other = randomUUID(),
    course = randomUUID(),
    track = `track-${randomUUID()}`;
  const ch1 = randomUUID(),
    ch2 = randomUUID(),
    l1 = randomUUID(),
    l2 = randomUUID(),
    t1 = randomUUID(),
    tf = randomUUID(),
    hidden = randomUUID(),
    draft = randomUUID();
  const q1 = randomUUID(),
    q2 = randomUUID(),
    qt1 = randomUUID(),
    qt2 = randomUUID(),
    qfinal = randomUUID();
  const slug = `course-${course}`;
  await pool.query(
    "INSERT INTO users(id,privy_did,display_name,email,solana_address) VALUES($1,$2,'Học viên',$3,'PRIVATE_WALLET'),($4,$5,'Other learner',null,null)",
    [
      user,
      `did:privy:${user}`,
      `${user}@private.invalid`,
      other,
      `did:privy:${other}`,
    ],
  );
  await pool.query(
    "INSERT INTO tracks(key,title,description) VALUES($1,'Developer','Track description')",
    [track],
  );
  await pool.query("INSERT INTO courses(id,slug,track_key) VALUES($1,$2,$3)", [
    course,
    slug,
    track,
  ]);
  await pool.query(
    "INSERT INTO chapters(id,course_id,title,sort_order,visible) VALUES($1,$3,'First chapter',1,true),($2,$3,'Next chapter',2,true)",
    [ch1, ch2, course],
  );
  for (const [id, ch, kind, index, visible] of [
    [l1, ch1, "reading", 1, true],
    [t1, ch1, "test", 2, true],
    [hidden, ch1, "reading", 3, false],
    [draft, ch1, "reading", 4, true],
    [l2, ch2, "quiz", 1, true],
    [tf, ch2, "test", 2, true],
  ] as const) {
    await pool.query(
      "INSERT INTO lessons(id,course_id,chapter_id,title,kind,sort_order,visible,content) VALUES($1,$2,$3,$4,$5,$6,$7,$8::jsonb)",
      [
        id,
        course,
        ch,
        `Mutable draft ${id}`,
        kind,
        index,
        visible,
        JSON.stringify({
          type: "reading",
          markdown: "UNPUBLISHED_DRAFT_SECRET",
          files: [],
        }),
      ],
    );
  }
  await pool.query(
    "INSERT INTO questions(id,lesson_id,prompt,kind,correct_answer,sort_order) VALUES($1,$2,'Mutable draft','text',$3::jsonb,1),($4,$2,'Mutable choice','choice','\"a\"'::jsonb,2)",
    [q1, l1, JSON.stringify("UNPUBLISHED_DRAFT_ANSWER"), q2],
  );
  for (const id of [qt1, qt2])
    await pool.query(
      "INSERT INTO questions(id,lesson_id,prompt,kind,correct_answer) VALUES($1,$2,'Test question','text','\"unused\"'::jsonb)",
      [id, t1],
    );
  await pool.query(
    "INSERT INTO questions(id,lesson_id,prompt,kind,correct_answer) VALUES($1,$2,'Final question','text','\"unused\"'::jsonb)",
    [qfinal, tf],
  );
  await pool.query(
    "INSERT INTO tests(id,course_id,chapter_id,title) VALUES($1,$3,$4,'Chapter test'),($2,$3,$5,'Final test')",
    [t1, tf, course, ch1, ch2],
  );
  const p: Publication = {
    slug,
    title: "Published course",
    track_key: track,
    description: "Published description",
    cover_url: null,
    certificate: options.certificate ?? true,
    sequential: options.sequential ?? true,
    members_only: options.membersOnly ?? false,
    chapters: [
      {
        id: ch1,
        title: "First chapter",
        lessons: [
          {
            id: l1,
            title: "Published reading",
            kind: "reading",
            visible: true,
            duration_minutes: 5,
            question_count: 2,
          },
          {
            id: t1,
            title: "Chapter test",
            kind: "test",
            visible: true,
            duration_minutes: 1,
            question_count: 2,
          },
          {
            id: hidden,
            title: "Hidden",
            kind: "reading",
            visible: false,
            duration_minutes: 1,
            question_count: 0,
          },
        ],
      },
      {
        id: ch2,
        title: "Next chapter",
        lessons: [
          {
            id: l2,
            title: "Published quiz",
            kind: "quiz",
            visible: true,
            duration_minutes: 3,
            question_count: 0,
          },
          {
            id: tf,
            title: "Final test",
            kind: "test",
            visible: true,
            duration_minutes: 1,
            question_count: 1,
          },
        ],
      },
    ],
    _academy: {
      version: 1,
      level: "beginner",
      mentor: null,
      tags: ["Solana"],
      prerequisites: [],
      lessons: {
        [l1]: {
          content: {
            type: "reading",
            markdown: "Published reading body",
            files: [],
            correct_answer: "UNEXPECTED_CONTENT_EXTRA_SECRET",
          },
          questions: [
            {
              id: q1,
              type: "text",
              prompt: "Capital?",
              correct_answer: ["Hà Nội", snapshotSecret],
              explanation: "PRIVATE_EXPLANATION",
            },
            {
              id: q2,
              type: "choice",
              prompt: "Choose",
              options: [
                { id: "a", text: "First" },
                { id: "b", text: "Second" },
              ],
              correct_answer: "a",
            },
          ],
        },
        [l2]: {
          content: { type: "quiz", intro: "Quiz introduction" },
          questions: [],
        },
      },
      tests: {
        [t1]: {
          description: "Chapter assessment",
          time_limit_minutes: 1,
          pass_percent: 100,
          max_attempts: 2,
          cooldown_minutes: 30,
          is_final: false,
          questions: [
            {
              id: qt1,
              type: "choice",
              prompt: "Pick",
              options: [
                { id: "yes", text: "Yes" },
                { id: "no", text: "No" },
              ],
              correct_answer: "yes",
              explanation: "PRIVATE_TEST_EXPLANATION",
            },
            { id: qt2, type: "text", prompt: "Token", correct_answer: "SOL" },
          ],
        },
        [tf]: {
          description: null,
          time_limit_minutes: 1,
          pass_percent: 100,
          max_attempts: 2,
          cooldown_minutes: 0,
          is_final: true,
          questions: [
            {
              id: qfinal,
              type: "text",
              prompt: "Finish",
              correct_answer: "done",
            },
          ],
        },
      },
    },
  };
  assert.ok(publication(p));
  await pool.query(
    "UPDATE courses SET status='published',published=$2::jsonb,published_at=clock_timestamp() WHERE id=$1",
    [course, JSON.stringify(p)],
  );
  const server = createServer(
    createApp(
      pool,
      {
        corsOrigins: new Set(),
        accounts: createAccountStore(pool),
        identity: {
          async verify(token) {
            if (![user, other].includes(token))
              throw new InvalidSessionError("Invalid");
            return {
              did: `did:privy:${token}`,
              email: null,
              embeddedSolanaAddress: null,
              frozen: false,
            };
          },
        },
      },
      {
        database: pool,
        routes: createRouteRegistry({
          publicContent: ignore,
          profile: ignore,
          members: ignore,
          academy: handleAcademy,
          adminUsers: ignore,
          badges: ignore,
          adminCourses: ignore,
          playground: ignore,
        }),
      },
    ),
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  async function request(
    path: string,
    method = "GET",
    body?: unknown,
    who: string | null = user,
  ) {
    const headers: Record<string, string> = {};
    if (who) headers.Authorization = `Bearer ${who}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const response = await fetch(base + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    return {
      status: response.status,
      headers: response.headers,
      body: await response.json(),
    };
  }
  const start = async (id = t1) => {
    const r = await request(`/tests/${id}/attempts`, "POST");
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body;
  };
  const pass = async (id = t1) => {
    const a = await start(id);
    const answers =
      id === t1 ? { [qt1]: "yes", [qt2]: "sol" } : { [qfinal]: "done" };
    assert.equal(
      (await request(`/tests/attempts/${a.id}`, "PATCH", { answers })).status,
      200,
    );
    const r = await request(`/tests/attempts/${a.id}/submit`, "POST");
    assert.equal(r.status, 200);
    assert.equal(r.body.passed, true);
    return { attempt: a, result: r.body };
  };
  return {
    pool,
    server,
    user,
    other,
    course,
    track,
    slug,
    ch1,
    ch2,
    l1,
    l2,
    t1,
    tf,
    hidden,
    draft,
    q1,
    q2,
    qt1,
    qt2,
    qfinal,
    p,
    request,
    start,
    pass,
  };
}
function privateAbsent(value: unknown) {
  const text = JSON.stringify(value);
  for (const secret of [
    snapshotSecret,
    "PRIVATE_EXPLANATION",
    "PRIVATE_TEST_EXPLANATION",
    "UNEXPECTED_CONTENT_EXTRA_SECRET",
    "UNPUBLISHED_DRAFT_SECRET",
    "UNPUBLISHED_DRAFT_ANSWER",
    "PRIVATE_WALLET",
    "private.invalid",
    "privy_did",
    "questions_snapshot",
    "policy_snapshot",
    "_academy",
  ])
    assert.equal(text.includes(secret), false, `Leaked ${secret}`);
}
test("answer folding and publication parsing fail closed without a complete immutable snapshot", () => {
  assert.equal(
    answerFold("  HA\u0300  NO\u0323\u0302I  "),
    answerFold("HÀ NỘI"),
  );
  assert.equal(answerFold("Straße"), answerFold("STRASSE"));
  assert.equal(answerFold("ﬃΣς"), answerFold("FFIσσ"));
  assert.equal(answerFold("Ꭰ"), answerFold("ꭰ"));
  assert.equal(publication({ chapters: [], _academy: { version: 1 } }), null);
});
test("published catalogue and lesson DTOs match owner progress without draft or answer leakage", async (t) =>
  fixture(t, async (f) => {
    assert.equal(
      (await f.request("/tracks", "GET", undefined, null)).status,
      401,
    );
    const tracks = await f.request("/tracks");
    assert.ok(tracks.body.some((r: { key: string }) => r.key === f.track));
    const listing = await f.request(
      `/courses?track=${encodeURIComponent(f.track)}`,
    );
    assert.equal(listing.status, 200);
    assert.equal(listing.body.length, 1);
    assert.equal(listing.body[0].progress, null);
    assert.equal(listing.body[0].lesson_count, 4);
    const detail = await f.request(`/courses/${f.slug}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.chapters[1].status, "locked");
    assert.equal(detail.body.certificate.enabled, true);
    privateAbsent(detail.body);
    const lesson = await f.request(`/lessons/${f.l1}`);
    assert.equal(lesson.status, 200);
    assert.equal(lesson.body.content.markdown, "Published reading body");
    assert.equal(lesson.body.questions.length, 2);
    assert.equal(lesson.body.next.id, f.t1);
    privateAbsent(lesson.body);
    assert.equal((await f.request(`/lessons/${f.hidden}`)).status, 404);
    assert.equal((await f.request(`/lessons/${f.draft}`)).status, 404);
    assert.equal(
      (await f.request(`/lessons/${f.l2}`)).body.error.code,
      "lesson_locked",
    );
    assert.equal(
      (await f.request(`/tests/${f.tf}/attempts`, "POST")).status,
      403,
    );
    assert.equal((await f.request("/courses?limit=101")).status, 400);
    assert.equal((await f.request("/courses?status=unknown")).status, 400);
  }));
test("server lesson grading normalizes text, rejects forged answers and requires completed questions", async (t) =>
  fixture(t, async (f) => {
    assert.equal(
      (await f.request(`/lessons/${f.l1}/complete`, "POST")).body.error.code,
      "questions_incomplete",
    );
    const wrong = await f.request(`/lessons/${f.l1}/answers`, "POST", {
      question_id: f.q1,
      answer: "wrong",
    });
    assert.equal(wrong.body.correct, false);
    assert.equal(wrong.body.correct_answer, null);
    const correct = await f.request(`/lessons/${f.l1}/answers`, "POST", {
      question_id: f.q1,
      answer: "  HA\u0300  NO\u0323\u0302I  ",
    });
    assert.equal(correct.body.correct, true);
    assert.equal(
      (
        await f.request(`/lessons/${f.l1}/answers`, "POST", {
          question_id: f.q2,
          answer: "a",
          correct: true,
        })
      ).status,
      422,
    );
    assert.equal(
      (
        await f.request(`/lessons/${f.l1}/answers`, "POST", {
          question_id: f.q2,
          answer: "not-an-option",
        })
      ).status,
      422,
    );
    assert.equal(
      (
        await f.request(`/lessons/${f.l1}/answers`, "POST", {
          question_id: f.q2,
          answer: "a",
        })
      ).status,
      200,
    );
    const done = await f.request(`/lessons/${f.l1}/complete`, "POST");
    assert.equal(done.body.completed, true);
    assert.equal(done.body.course_progress, 25);
    assert.deepEqual(
      (await f.request(`/lessons/${f.l1}/complete`, "POST")).body,
      done.body,
    );
    const owner = await f.request(`/lessons/${f.l1}`);
    assert.equal(owner.body.answers.length, 2);
    privateAbsent(owner.body);
    const other = await f.request(
      `/lessons/${f.l1}`,
      "GET",
      undefined,
      f.other,
    );
    assert.equal(other.body.answers.length, 0);
    assert.equal(other.body.completed, false);
    const learning = await f.request("/me/learning");
    const item = learning.body.find(
      (i: { course: { id: string } }) => i.course.id === f.course,
    );
    assert.equal(item.progress, 25);
    assert.equal(item.next_lesson.id, f.t1);
    assert.equal(item.next_lesson.kind, "text");
    privateAbsent(item);
  }));
test("republishing an answer key regrades saved answers before new completion", async (t) =>
  fixture(t, async (f) => {
    for (const [question_id, answer] of [
      [f.q1, "Hà Nội"],
      [f.q2, "a"],
    ]) {
      assert.equal(
        (
          await f.request(`/lessons/${f.l1}/answers`, "POST", {
            question_id,
            answer,
          })
        ).body.correct,
        true,
      );
    }
    f.p._academy.lessons[f.l1]!.questions[0]!.correct_answer = "Đà Nẵng";
    await f.pool.query("UPDATE courses SET published=$2::jsonb WHERE id=$1", [
      f.course,
      JSON.stringify(f.p),
    ]);
    const loaded = await f.request(`/lessons/${f.l1}`);
    assert.equal(
      loaded.body.answers.find(
        (a: { question_id: string }) => a.question_id === f.q1,
      ).correct,
      false,
    );
    privateAbsent(loaded.body);
    assert.equal(
      (await f.request(`/lessons/${f.l1}/complete`, "POST")).body.error.code,
      "questions_incomplete",
    );
    assert.equal(
      (
        await f.pool.query(
          "SELECT 1 FROM lesson_progress WHERE user_id=$1 AND lesson_id=$2",
          [f.user, f.l1],
        )
      ).rowCount,
      0,
    );
    assert.equal(
      (
        await f.request(`/lessons/${f.l1}/answers`, "POST", {
          question_id: f.q1,
          answer: "Đà Nẵng",
        })
      ).body.correct,
      true,
    );
    assert.equal(
      (await f.request(`/lessons/${f.l1}/complete`, "POST")).status,
      200,
    );
  }));
test("concurrent start resumes one attempt; save/read/submit enforce ownership and immutable grading", async (t) =>
  fixture(t, async (f) => {
    const attempts = await Promise.all(
      Array.from({ length: 5 }, () => f.start()),
    );
    assert.equal(new Set(attempts.map((a) => a.id)).size, 1);
    const a = attempts[0];
    privateAbsent(a);
    assert.equal(
      (await f.request(`/tests/attempts/${a.id}`, "GET", undefined, f.other))
        .status,
      404,
    );
    assert.equal(
      (
        await f.request(
          `/tests/attempts/${a.id}`,
          "PATCH",
          { answers: { [f.qt1]: "yes" } },
          f.other,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await f.request(
          `/tests/attempts/${a.id}/submit`,
          "POST",
          undefined,
          f.other,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await f.request(`/tests/attempts/${a.id}`, "PATCH", {
          answers: { [randomUUID()]: "x" },
        })
      ).status,
      422,
    );
    assert.equal(
      (
        await f.request(`/tests/attempts/${a.id}`, "PATCH", {
          flagged: [f.qt1, f.qt1],
        })
      ).status,
      422,
    );
    assert.equal(
      (
        await f.request(`/tests/attempts/${a.id}`, "PATCH", {
          answers: { [f.qt1]: "yes", [f.qt2]: "SOL" },
          flagged: [f.qt1],
        })
      ).status,
      200,
    );
    const saved = await f.request(`/tests/attempts/${a.id}`);
    assert.equal(saved.body.answers[f.qt1], "yes");
    assert.deepEqual(saved.body.flagged, [f.qt1]);
    // Publishing a new answer key/threshold cannot change an already open attempt.
    const edited = structuredClone(f.p);
    edited._academy.tests[f.t1]!.questions[0]!.correct_answer = "no";
    edited._academy.tests[f.t1]!.pass_percent = 0;
    edited._academy.tests[f.t1]!.max_attempts = 9;
    edited._academy.tests[f.t1]!.cooldown_minutes = 0;
    await f.pool.query("UPDATE courses SET published=$2::jsonb WHERE id=$1", [
      f.course,
      JSON.stringify(edited),
    ]);
    const results = await Promise.all(
      Array.from({ length: 4 }, () =>
        f.request(`/tests/attempts/${a.id}/submit`, "POST"),
      ),
    );
    for (const r of results) {
      assert.equal(r.status, 200);
      assert.equal(r.body.score, 2);
      assert.equal(r.body.pass_percent, 100);
      assert.equal(r.body.max_attempts, 2);
      assert.equal(r.body.passed, true);
      privateAbsent(r.body);
      assert.deepEqual(r.body, results[0].body);
    }
    assert.equal(
      (await f.request(`/tests/attempts/${a.id}`, "PATCH", { answers: {} }))
        .body.error.code,
      "attempt_closed",
    );
    const info = await f.request(`/tests/${f.t1}`);
    assert.equal(info.body.passed, true);
    assert.equal(info.body.open_attempt_id, null);
    assert.equal((await f.request(`/lessons/${f.l2}`)).status, 200);
  }));
test("server deadlines auto-submit saved answers and commit closure before rejecting late autosave", async (t) =>
  fixture(t, async (f) => {
    const a = await f.start();
    await f.request(`/tests/attempts/${a.id}`, "PATCH", {
      answers: { [f.qt1]: "yes" },
    });
    await f.pool.query(
      "UPDATE test_attempts SET started_at=clock_timestamp()-interval '2 minutes',expires_at=clock_timestamp()-interval '1 minute' WHERE id=$1",
      [a.id],
    );
    const late = await f.request(`/tests/attempts/${a.id}`, "PATCH", {
      answers: { [f.qt2]: "SOL" },
    });
    assert.equal(late.status, 409);
    assert.equal(late.body.error.code, "attempt_closed");
    const row = (
      await f.pool.query(
        "SELECT submitted_at,result,answers FROM test_attempts WHERE id=$1",
        [a.id],
      )
    ).rows[0];
    assert.ok(row.submitted_at);
    assert.equal(row.answers[f.qt2], undefined);
    assert.equal(row.result.score, 1);
    assert.equal(row.result.auto_submitted, true);
    const replay = await f.request(`/tests/attempts/${a.id}/submit`, "POST");
    assert.equal(replay.body.score, 1);
    assert.equal(replay.body.auto_submitted, true);
    privateAbsent(replay.body);
    const cooldown = await f.request(`/tests/${f.t1}/attempts`, "POST");
    assert.equal(cooldown.status, 429);
    assert.ok(Number(cooldown.headers.get("retry-after")) > 0);
  }));
test("autosave uses server time after waiting for the publication lock", async (t) =>
  fixture(t, async (f) => {
    const a = await f.start();
    const expires = (
      await f.pool.query<{ expires_at: Date }>(
        "UPDATE test_attempts SET expires_at=clock_timestamp()+interval '2 seconds' WHERE id=$1 RETURNING expires_at",
        [a.id],
      )
    ).rows[0]!.expires_at;
    const publisher = await f.pool.connect();
    let pending: ReturnType<typeof f.request> | undefined;
    try {
      await publisher.query("BEGIN");
      await publisher.query("SELECT id FROM courses WHERE id=$1 FOR UPDATE", [
        f.course,
      ]);
      pending = f.request(`/tests/attempts/${a.id}`, "PATCH", {
        answers: { [f.qt1]: "yes" },
      });
      let blocked = false;
      for (let n = 0; n < 50; n++) {
        blocked = !!(
          await f.pool.query(
            "SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%FOR SHARE OF c%'",
          )
        ).rowCount;
        if (blocked) break;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      assert.ok(blocked, "request must wait on the publication row lock");
      assert.ok(
        (
          await f.pool.query<{ before: boolean }>(
            "SELECT clock_timestamp() < $1 AS before",
            [expires],
          )
        ).rows[0]!.before,
      );
      await publisher.query(
        "SELECT pg_sleep(GREATEST(0,EXTRACT(EPOCH FROM ($1::timestamptz-clock_timestamp())))+0.02)",
        [expires],
      );
      await publisher.query("COMMIT");
      const late = await pending;
      assert.equal(late.status, 409);
      assert.equal(late.body.error.code, "attempt_closed");
      const row = (
        await f.pool.query(
          "SELECT submitted_at,result,answers FROM test_attempts WHERE id=$1",
          [a.id],
        )
      ).rows[0];
      assert.ok(row.submitted_at);
      assert.equal(row.result.auto_submitted, true);
      assert.equal(row.answers[f.qt1], undefined);
    } finally {
      await publisher.query("ROLLBACK");
      publisher.release();
      await pending;
    }
  }));
test("attempt exhaustion and policy-free legacy rows fail closed", async (t) =>
  fixture(t, async (f) => {
    for (let n = 0; n < 2; n++) {
      const a = await f.start();
      assert.equal(
        (await f.request(`/tests/attempts/${a.id}/submit`, "POST")).body.passed,
        false,
      );
      await f.pool.query(
        "UPDATE test_attempts SET result=jsonb_set(result,'{next_attempt_at}',to_jsonb((clock_timestamp()-interval '1 minute')::text)) WHERE id=$1",
        [a.id],
      );
    }
    assert.equal(
      (await f.request(`/tests/${f.t1}/attempts`, "POST")).body.error.code,
      "no_attempts_left",
    );
    const other = await f.request(
      `/tests/${f.t1}/attempts`,
      "POST",
      undefined,
      f.other,
    );
    assert.equal(other.status, 200);
    await f.pool.query(
      "UPDATE test_attempts SET policy_snapshot='{}' WHERE id=$1",
      [other.body.id],
    );
    assert.equal(
      (
        await f.request(
          `/tests/attempts/${other.body.id}`,
          "GET",
          undefined,
          f.other,
        )
      ).body.error.code,
      "attempt_policy_unavailable",
    );
  }));
test("complete course issues exactly one public certificate with private identity excluded", async (t) =>
  fixture(t, async (f) => {
    await f.request(`/lessons/${f.l1}/answers`, "POST", {
      question_id: f.q1,
      answer: "Hà Nội",
    });
    await f.request(`/lessons/${f.l1}/answers`, "POST", {
      question_id: f.q2,
      answer: "a",
    });
    await f.request(`/lessons/${f.l1}/complete`, "POST");
    await f.pass();
    await f.request(`/lessons/${f.l2}/complete`, "POST");
    const final = await f.pass(f.tf);
    assert.equal(final.result.passed, true);
    const certificate = await f.request("/me/certificates");
    assert.equal(certificate.body.length, 1);
    const c = certificate.body[0];
    assert.match(c.id, /^DSUC-[A-Z0-9]{2}-[A-Z0-9]{6}$/);
    await Promise.all(
      Array.from({ length: 3 }, () =>
        f.request(`/tests/attempts/${final.attempt.id}/submit`, "POST"),
      ),
    );
    assert.equal(
      (
        await f.pool.query(
          "SELECT count(*)::int AS n FROM certificates WHERE user_id=$1 AND course_id=$2",
          [f.user, f.course],
        )
      ).rows[0].n,
      1,
    );
    const publicCert = await f.request(
      `/certificates/${c.id}`,
      "GET",
      undefined,
      null,
    );
    assert.equal(publicCert.status, 200);
    assert.equal(publicCert.body.status, "valid");
    assert.equal(publicCert.body.holder_name, "Học viên");
    privateAbsent(publicCert.body);
    assert.equal(Object.hasOwn(publicCert.body, "user_id"), false);
    assert.equal(
      (await f.request("/me/certificates", "GET", undefined, f.other)).body
        .length,
      0,
    );
    const detail = await f.request(`/courses/${f.slug}`);
    assert.equal(detail.body.progress, 100);
    assert.ok(detail.body.certificate.earned_at);
    await f.pool.query(
      "UPDATE certificates SET revoked_at=clock_timestamp() WHERE id=$1",
      [c.id],
    );
    assert.equal(
      (await f.request(`/certificates/${c.id}`, "GET", undefined, null)).body
        .status,
      "revoked",
    );
    assert.equal(
      (await f.request("/certificates/DSUC-ZZ-000000", "GET", undefined, null))
        .status,
      404,
    );
  }));
for (const enableAfterFinal of [false, true]) {
  test(`passing the last nonfinal test ${enableAfterFinal ? "cannot enable an earlier unauthorized final" : "issues one certificate after an earlier authorized final"}`, async (t) =>
    fixture(
      t,
      async (f) => {
        f.p._academy.tests[f.t1]!.is_final = true;
        f.p._academy.tests[f.tf]!.is_final = false;
        await f.pool.query(
          "UPDATE courses SET published=$2::jsonb WHERE id=$1",
          [f.course, JSON.stringify(f.p)],
        );
        for (const [question_id, answer] of [
          [f.q1, "Hà Nội"],
          [f.q2, "a"],
        ])
          await f.request(`/lessons/${f.l1}/answers`, "POST", {
            question_id,
            answer,
          });
        assert.equal(
          (await f.request(`/lessons/${f.l1}/complete`, "POST")).status,
          200,
        );
        const earlyFinal = await f.pass(f.t1);
        assert.equal(
          (await f.request(`/lessons/${f.l2}/complete`, "POST")).status,
          200,
        );
        assert.equal((await f.request("/me/certificates")).body.length, 0);
        if (enableAfterFinal) {
          f.p.certificate = true;
          await f.pool.query(
            "UPDATE courses SET published=$2::jsonb WHERE id=$1",
            [f.course, JSON.stringify(f.p)],
          );
        }
        assert.equal((await f.request(`/tests/${f.tf}`)).body.is_final, false);
        const last = await f.start(f.tf);
        assert.equal(
          (
            await f.request(`/tests/attempts/${last.id}`, "PATCH", {
              answers: { [f.qfinal]: "done" },
            })
          ).status,
          200,
        );
        const submissions = await Promise.all(
          Array.from({ length: 3 }, () =>
            f.request(`/tests/attempts/${last.id}/submit`, "POST"),
          ),
        );
        for (const result of submissions) {
          assert.equal(result.status, 200);
          assert.equal(result.body.passed, true);
        }
        assert.equal(
          (await f.request(`/courses/${f.slug}`)).body.progress,
          100,
        );
        const certificates = await f.request("/me/certificates");
        const expected = enableAfterFinal ? 0 : 1;
        assert.equal(certificates.body.length, expected);
        assert.equal(
          (
            await f.pool.query(
              "SELECT count(*)::int AS n FROM certificates WHERE user_id=$1 AND course_id=$2",
              [f.user, f.course],
            )
          ).rows[0].n,
          expected,
        );
        const earlyPolicy = (
          await f.pool.query(
            "SELECT policy_snapshot FROM test_attempts WHERE id=$1",
            [earlyFinal.attempt.id],
          )
        ).rows[0].policy_snapshot;
        assert.equal(earlyPolicy.certificate_enabled, !enableAfterFinal);
        if (!enableAfterFinal) {
          const code = certificates.body[0].id;
          assert.equal(
            (await f.request(`/certificates/${code}`, "GET", undefined, null))
              .body.status,
            "valid",
          );
          assert.equal(
            (
              await f.pool.query(
                "SELECT 1 FROM audit_log WHERE table_name='certificates' AND action='create' AND record_id=$1",
                [code],
              )
            ).rowCount,
            1,
          );
        }
      },
      { certificate: !enableAfterFinal },
    ));
}

test("certificate-disabled courses never issue certificates or advertise a final assessment", async (t) =>
  fixture(
    t,
    async (f) => {
      await f.request(`/lessons/${f.l1}/answers`, "POST", {
        question_id: f.q1,
        answer: "Hà Nội",
      });
      await f.request(`/lessons/${f.l1}/answers`, "POST", {
        question_id: f.q2,
        answer: "a",
      });
      await f.request(`/lessons/${f.l1}/complete`, "POST");
      await f.pass();
      await f.request(`/lessons/${f.l2}/complete`, "POST");
      await f.pass(f.tf);
      assert.equal((await f.request(`/tests/${f.tf}`)).body.is_final, false);
      assert.equal((await f.request("/me/certificates")).body.length, 0);
      const detail = await f.request(`/courses/${f.slug}`);
      assert.equal(detail.body.certificate.enabled, false);
      assert.equal(detail.body.certificate.earned_at, null);
    },
    { certificate: false },
  ));
test("members-only, hidden courses, direct ID paths and account locks cannot bypass publication access", async (t) =>
  fixture(
    t,
    async (f) => {
      const detailLocked = await f.request(`/courses/${f.slug}`);
      assert.equal(detailLocked.status, 200);
      assert.equal(detailLocked.body.visibility, "member_only");
      assert.equal(detailLocked.body.access_locked, true);
      assert.equal(detailLocked.body.progress, null);
      assert.ok(detailLocked.body.chapters.every((ch: { status: string }) => ch.status === "locked"));
      const catalog = await f.request(`/courses?track=${encodeURIComponent(f.track)}`);
      assert.equal(catalog.status, 200);
      assert.equal(catalog.body.length, 1);
      assert.equal(catalog.body[0].visibility, "member_only");
      assert.equal(catalog.body[0].access_locked, true);
      assert.equal(catalog.body[0].progress, null);
      assert.equal(
        (await f.request(`/lessons/${f.l1}`)).body.error.code,
        "members_only",
      );
      assert.equal(
        (await f.request(`/lessons/${f.l1}/complete`, "POST")).body.error.code,
        "members_only",
      );
      assert.equal(
        (await f.request(`/tests/${f.t1}/attempts`, "POST")).status,
        403,
      );
      await f.pool.query("UPDATE users SET role='mentor' WHERE id=$1", [
        f.user,
      ]);
      const detailUnlocked = await f.request(`/courses/${f.slug}`);
      assert.equal(detailUnlocked.status, 200);
      assert.equal(detailUnlocked.body.visibility, "member_only");
      assert.equal(detailUnlocked.body.access_locked, false);
      assert.equal(detailUnlocked.body.chapters[0].status, "not_started");
      assert.equal((await f.request(`/lessons/${f.l1}`)).status, 200);
      await f.pool.query("UPDATE courses SET status='hidden' WHERE id=$1", [
        f.course,
      ]);
      assert.equal((await f.request(`/courses/${f.slug}`)).status, 404);
      assert.equal((await f.request(`/lessons/${f.l1}`)).status, 404);
      assert.equal((await f.request(`/tests/${f.t1}`)).status, 404);
      await f.pool.query("UPDATE courses SET status='published' WHERE id=$1", [
        f.course,
      ]);
      await f.pool.query("UPDATE users SET status='locked' WHERE id=$1", [
        f.user,
      ]);
      assert.equal(
        (await f.request(`/courses/${f.slug}`)).body.error.code,
        "account_locked",
      );
    },
    { membersOnly: true },
  ));
test("code questions accept only the exact published exercise with a trusted accepted submission", async (t) =>
  fixture(t, async (f) => {
    const code = randomUUID(),
      exercise = randomUUID(),
      otherExercise = randomUUID();
    await f.pool.query(
      "INSERT INTO questions(id,lesson_id,prompt,kind) VALUES($1,$2,'Code task','code')",
      [code, f.l1],
    );
    for (const id of [exercise, otherExercise])
      await f.pool.query(
        "INSERT INTO exercises(id,lesson_id,title,public_config) VALUES($1,$2,'Exercise',$3::jsonb)",
        [id, f.l1, JSON.stringify({ question_id: code })],
      );
    f.p._academy.lessons[f.l1]!.questions = [
      {
        id: code,
        type: "code",
        prompt: "Code task",
        exercise_id: exercise,
        playground_url: `/playground?exercise=${exercise}`,
        test_count: 1,
      },
    ];
    await f.pool.query("UPDATE courses SET published=$2::jsonb WHERE id=$1", [
      f.course,
      JSON.stringify(f.p),
    ]);
    assert.equal(
      (
        await f.request(`/lessons/${f.l1}/answers`, "POST", {
          question_id: code,
          answer: "passed",
        })
      ).body.error.code,
      "grader_required",
    );
    const approved = bundle({
      version: 1,
      program_id: "11111111111111111111111111111111",
      public_config: {
        title: "Local proof fixture",
        question_id: code,
        description: "Local only",
        program: { name: "fixture", idl: {} },
        files: [
          {
            path: "client.ts",
            content: "source",
            readonly: false,
            language: "typescript",
          },
          {
            path: "test.ts",
            content: "public",
            readonly: true,
            language: "typescript",
          },
        ],
        entry: "client.ts",
        test_files: ["test.ts"],
        tests: [{ name: "official" }],
        hints: [],
      },
      official_tests: [{ name: "official", source: "private" }],
    });
    const oldPrograms = process.env.DSUC_PLAYGROUND_PROGRAM_ALLOWLIST,
      oldTests = process.env.DSUC_PLAYGROUND_TEST_DIGEST_ALLOWLIST;
    process.env.DSUC_PLAYGROUND_PROGRAM_ALLOWLIST = approved.program_id;
    process.env.DSUC_PLAYGROUND_TEST_DIGEST_ALLOWLIST = digest(
      approved.official_tests,
    );
    t.after(() => {
      if (oldPrograms === undefined)
        delete process.env.DSUC_PLAYGROUND_PROGRAM_ALLOWLIST;
      else process.env.DSUC_PLAYGROUND_PROGRAM_ALLOWLIST = oldPrograms;
      if (oldTests === undefined)
        delete process.env.DSUC_PLAYGROUND_TEST_DIGEST_ALLOWLIST;
      else process.env.DSUC_PLAYGROUND_TEST_DIGEST_ALLOWLIST = oldTests;
    });
    (
      f.p._academy as unknown as { exercises: Record<string, unknown> }
    ).exercises = { [exercise]: approved };
    await f.pool.query("UPDATE courses SET published=$2::jsonb WHERE id=$1", [
      f.course,
      JSON.stringify(f.p),
    ]);
    const files = { "client.ts": "source" };
    const proof = {
      version: 1,
      status: "graded",
      nonce: randomUUID(),
      bundle_digest: digest(approved),
      test_digest: digest(approved.official_tests),
      source_digest: digest(files),
      program_id: approved.program_id,
      genesis_hash: devnetGenesis,
      lesson_id: f.l1,
      question_id: code,
      passed: 1,
      total: 1,
    };
    // An accepted bit alone, or a proof for another exercise, never grants completion.
    await f.pool.query(
      "INSERT INTO exercise_submissions(exercise_id,user_id,submitted_files,accepted,result) VALUES($1,$2,$3::jsonb,true,$4::jsonb)",
      [otherExercise, f.user, JSON.stringify(files), JSON.stringify(proof)],
    );
    await f.pool.query(
      "INSERT INTO exercise_submissions(exercise_id,user_id,submitted_files,accepted) VALUES($1,$2,'{}',true)",
      [exercise, f.user],
    );
    assert.equal(
      (await f.request(`/lessons/${f.l1}/complete`, "POST")).body.error.code,
      "questions_incomplete",
    );
    const submission = (
      await f.pool.query(
        "INSERT INTO exercise_submissions(exercise_id,user_id,submitted_files,accepted,result) VALUES($1,$2,$3::jsonb,true,$4::jsonb) RETURNING id",
        [exercise, f.user, JSON.stringify(files), JSON.stringify(proof)],
      )
    ).rows[0].id;
    for (const mutation of [
      { version: 0 },
      { total: 2, passed: 2 },
      { bundle_digest: "stale" },
      { source_digest: "forged" },
      { test_digest: "forged" },
      { program_id: "other" },
      { genesis_hash: "mainnet" },
      { lesson_id: f.l2 },
      { question_id: f.q1 },
      { passed: 0 },
      { total: 0 },
      { nonce: "invalid" },
      { status: "pending" },
    ]) {
      await f.pool.query(
        "UPDATE exercise_submissions SET result=$2::jsonb WHERE id=$1",
        [submission, JSON.stringify({ ...proof, ...mutation })],
      );
      assert.equal(
        (await f.request(`/lessons/${f.l1}/complete`, "POST")).status,
        409,
      );
    }
    await f.pool.query(
      "UPDATE exercise_submissions SET result=$2::jsonb WHERE id=$1",
      [submission, JSON.stringify(proof)],
    );
    for (const key of [
      "DSUC_PLAYGROUND_PROGRAM_ALLOWLIST",
      "DSUC_PLAYGROUND_TEST_DIGEST_ALLOWLIST",
    ] as const) {
      const original = process.env[key];
      try {
        delete process.env[key];
        assert.equal(
          (await f.request(`/lessons/${f.l1}/complete`, "POST")).status,
          409,
        );
        assert.equal(
          (await f.request(`/lessons/${f.l1}`)).body.answers.length,
          0,
        );
      } finally {
        process.env[key] = original;
      }
    }
    const changed = structuredClone(approved);
    changed.public_config.description = "Republished";
    (
      f.p._academy as unknown as { exercises: Record<string, unknown> }
    ).exercises[exercise] = changed;
    await f.pool.query("UPDATE courses SET published=$2::jsonb WHERE id=$1", [
      f.course,
      JSON.stringify(f.p),
    ]);
    assert.equal(
      (await f.request(`/lessons/${f.l1}/complete`, "POST")).status,
      409,
    );
    (
      f.p._academy as unknown as { exercises: Record<string, unknown> }
    ).exercises[exercise] = approved;
    await f.pool.query("UPDATE courses SET published=$2::jsonb WHERE id=$1", [
      f.course,
      JSON.stringify(f.p),
    ]);
    // Mutable draft metadata cannot revoke or redirect the pinned publication proof.
    await f.pool.query("UPDATE exercises SET public_config='{}' WHERE id=$1", [
      exercise,
    ]);
    assert.equal(
      (await f.request(`/lessons/${f.l1}/complete`, "POST")).status,
      200,
    );
    const loaded = await f.request(`/lessons/${f.l1}`);
    assert.equal(loaded.body.answers[0].correct, true);
    assert.equal(loaded.body.questions[0].exercise_id, undefined);
  }));

test("enabling certificates while a nonfinal attempt is open cannot retroactively authorize issuance", async (t) =>
  fixture(
    t,
    async (f) => {
      await f.request(`/lessons/${f.l1}/answers`, "POST", {
        question_id: f.q1,
        answer: "Hà Nội",
      });
      await f.request(`/lessons/${f.l1}/answers`, "POST", {
        question_id: f.q2,
        answer: "a",
      });
      await f.request(`/lessons/${f.l1}/complete`, "POST");
      await f.pass();
      await f.request(`/lessons/${f.l2}/complete`, "POST");
      const final = await f.start(f.tf);
      await f.request(`/tests/attempts/${final.id}`, "PATCH", {
        answers: { [f.qfinal]: "done" },
      });
      f.p.certificate = true;
      await f.pool.query("UPDATE courses SET published=$2::jsonb WHERE id=$1", [
        f.course,
        JSON.stringify(f.p),
      ]);
      assert.equal(
        (await f.request(`/tests/attempts/${final.id}/submit`, "POST")).body
          .passed,
        true,
      );
      await f.request(`/lessons/${f.l2}/complete`, "POST");
      assert.equal((await f.request("/me/certificates")).body.length, 0);
    },
    { certificate: false },
  ));

test("invalid answer payloads never mutate progress and nonsequential chapters need no fake unlock", async (t) =>
  fixture(
    t,
    async (f) => {
      for (const answer of [
        "bad\u0000value",
        "bad\ud800value",
        "x".repeat(4001),
      ]) {
        assert.equal(
          (
            await f.request(`/lessons/${f.l1}/answers`, "POST", {
              question_id: f.q1,
              answer,
            })
          ).status,
          422,
        );
      }
      assert.equal(
        (await f.request(`/lessons/${f.l1}`)).body.answers.length,
        0,
      );
      assert.equal((await f.request(`/lessons/${f.l2}`)).status, 200);
      const passed = await f.pass();
      assert.equal(passed.result.unlocked, null);
    },
    { sequential: false },
  ));

test("operator certificate revocation requires confirmation/admin and preserves one immutable audited decision", async (t) =>
  fixture(t, async (f) => {
    const admin = randomUUID();
    await f.pool.query(
      "INSERT INTO users(id,privy_did,role,position) VALUES($1,$2,'member','president')",
      [admin, `did:privy:operator-${admin}`],
    );
    const code =
      "DSUC-OP-" + randomUUID().replaceAll("-", "").slice(0, 6).toUpperCase();
    await f.pool.query(
      "INSERT INTO certificates(id,user_id,course_id,course_slug,course_title,holder_name) VALUES($1,$2,$3,$4,'Published course','Học viên')",
      [code, f.user, f.course, f.slug],
    );
    const input = {
      confirmation: "operator-approved",
      actorUserId: admin,
      code,
      reason: "Invalidated by approved operator",
    };
    await assert.rejects(
      revokeCertificate(f.pool, { ...input, confirmation: undefined }),
      (e) => (e as { code: string }).code === "operator_confirmation_required",
    );
    await assert.rejects(
      revokeCertificate(f.pool, { ...input, actorUserId: f.user }),
      (e) => (e as { code: string }).code === "forbidden",
    );
    await assert.rejects(
      revokeCertificate(f.pool, { ...input, reason: " " }),
      (e) => (e as { code: string }).code === "invalid_revoke_request",
    );
    const result = await revokeCertificate(f.pool, input);
    assert.equal(result.status, "revoked");
    await assert.rejects(
      revokeCertificate(f.pool, input),
      (e) => (e as { code: string }).code === "already_revoked",
    );
    const audit = await f.pool.query(
      "SELECT action,before,after FROM audit_log WHERE table_name='certificates' AND record_id=$1",
      [code],
    );
    assert.equal(audit.rowCount, 1);
    assert.equal(audit.rows[0].after.reason, input.reason);
    assert.equal(audit.rows[0].after.revoked_at, result.revoked_at);
    assert.equal(
      (await f.request(`/certificates/${code}`, "GET", undefined, null)).body
        .status,
      "revoked",
    );
  }));
