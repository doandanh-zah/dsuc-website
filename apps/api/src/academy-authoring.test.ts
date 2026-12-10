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

// Every request below is real HTTP against the full route registry; the only
// non-HTTP statements are read-only assertions against the fixture database.
test("Academy authoring flow works end to end over HTTP: structure, content, questions, test policy, publish and learner reads", async (t) => {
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
    community = randomUUID();
  for (const [id, role, position] of [
    [actor, "member", "president"],
    [learner, "member", null],
    [community, "community", null],
  ])
    await admin.query(
      "INSERT INTO users(id,privy_did,display_name,handle,role,position) VALUES($1,$2,'Authoring fixture',$3,$4,$5)",
      [id, `did:privy:authoring-${id}`, `u_${id.slice(0, 8)}`, role, position],
    );
  server = createServer(
    createApp(
      runtime,
      {
        corsOrigins: new Set(),
        accounts: createAccountStore(runtime),
        identity: {
          async verify(token) {
            if (![actor, learner, community].includes(token))
              throw new InvalidSessionError("Unknown fixture");
            return {
              did: `did:privy:authoring-${token}`,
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
  const totalAudit = async () =>
    Number(
      (await admin.query("SELECT count(*)::int AS n FROM audit_log")).rows[0].n,
    );
  const auditFor = async (action: string, table: string, id: string) =>
    Number(
      (
        await admin.query(
          "SELECT count(*)::int AS n FROM audit_log WHERE actor_user_id=$1 AND action=$2 AND table_name=$3 AND record_id=$4",
          [actor, action, table, id],
        )
      ).rows[0].n,
    );
  /** A successful admin write creates exactly one audit event for its target. */
  const write = async (
    method: "POST" | "PATCH" | "DELETE",
    path: string,
    body: unknown,
    expected: [status: number, action: string, table: string, id: string],
  ): Promise<Reply> => {
    const [status, action, table, id] = expected;
    const before = await auditFor(action, table, id);
    const r = await call(path, method, body);
    assert.equal(r.status, status, `${method} ${path}: ${JSON.stringify(r.body)}`);
    assert.equal(
      await auditFor(action, table, id),
      before + 1,
      `${method} ${path} must be audited exactly once`,
    );
    return r;
  };
  /** A rejected admin write leaves neither a partial change nor an audit event. */
  const rejected = async (
    method: "POST" | "PATCH" | "DELETE",
    path: string,
    body: unknown,
    status: number,
    code: string,
    field?: string,
  ) => {
    const before = await totalAudit();
    const r = await call(path, method, body);
    assert.equal(r.status, status, `${method} ${path}: ${JSON.stringify(r.body)}`);
    assert.equal(r.body.error.code, code);
    if (field !== undefined) assert.equal(r.body.error.field, field);
    assert.equal(await totalAudit(), before, "rejected write must not audit");
    return r;
  };
  const storedContent = async (id: string) =>
    (await admin.query("SELECT content FROM lessons WHERE id=$1", [id])).rows[0]
      .content;
  const adminCourse = async () => (await call(`/admin/courses/${courseId}`)).body;

  const SECRET_EXPLANATION = "SECRET_EXPLANATION_VALUE",
    SECRET_TEXT_KEY = "SECRET-TEXT-KEY",
    SECRET_TEST_KEY = "SECRET-TEST-KEY";
  /** Exact strings the learner submitted; only these may be echoed back under answer keys. */
  const submitted = new Set<string>();
  /** Collect every learner-visible secret: marker strings or non-null private keys. */
  const leaks = (value: unknown, path = "$"): string[] => {
    if (typeof value === "string")
      return [SECRET_EXPLANATION, SECRET_TEXT_KEY, SECRET_TEST_KEY].some((s) =>
        value.toLowerCase().includes(s.toLowerCase()),
      )
        ? [path]
        : [];
    if (!value || typeof value !== "object") return [];
    return Object.entries(value).flatMap(([k, v]) =>
      // The learner's own input is echoed back verbatim; anything else is scanned.
      ["your_answer", "answer"].includes(k) && typeof v === "string" && submitted.has(v)
        ? []
        : ["correct_answer", "explanation", "official_tests", "program_id", "_academy", "draft"].includes(k) &&
      v !== null
        ? [`${path}.${k}`]
        : leaks(v, `${path}.${k}`),
    );
  };

  const [ch1, ch2, vid, rd, sl, qz, tst] = Array.from({ length: 7 }, () =>
    randomUUID(),
  );
  const lessonRow = (
    id: string,
    title: string,
    kind: string,
    duration: number | null,
  ) => ({
    id,
    title,
    kind,
    visible: true,
    duration_minutes: duration,
    question_count: null,
  });
  const structure = [
    {
      id: ch1,
      title: "Nhập môn",
      lessons: [
        lessonRow(vid, "Video giới thiệu", "video", 8),
        lessonRow(rd, "Bài đọc Anchor", "reading", 5),
        lessonRow(sl, "Slide tổng kết", "slide", 3),
        lessonRow(qz, "Quiz ôn tập", "quiz", 4),
      ],
    },
    { id: ch2, title: "Kiểm tra cuối khoá", lessons: [lessonRow(tst, "Bài kiểm tra cuối", "test", 15)] },
  ];
  const content = {
    video: {
      type: "video",
      video_url: "https://cdn.example.test/intro.mp4",
      poster_url: "https://cdn.example.test/intro.jpg",
      summary: "Tóm tắt nội dung video.",
      resources: [
        { title: "Slide PDF", url: "https://example.test/deck.pdf", kind: "pdf" },
        { title: "Repo mẫu", url: "https://github.com/example/demo", kind: "github" },
      ],
    },
    reading: {
      type: "reading",
      markdown: "# Anchor\n\nChương trình đầu tiên.",
      files: [
        {
          name: "lib.rs",
          path: "programs/demo/src/lib.rs",
          language: "rust",
          code: "pub fn hello() {}",
          highlight: [[1, 1]],
        },
      ],
    },
    slide: {
      type: "slide",
      pages: [
        { image_url: "https://cdn.example.test/s1.png", alt: "Trang 1" },
        { image_url: "https://cdn.example.test/s2.png", alt: "Trang 2" },
      ],
    },
    quiz: { type: "quiz", intro: "Ôn lại nhanh trước khi kiểm tra." },
  };
  let track = "",
    courseId = "",
    slug = `authoring-${randomUUID().slice(0, 8)}`,
    staleBase = "";
  const questions: Record<string, string> = {};

  await t.test("course shell and chapter/lesson structure are saved with an optimistic clock", async () => {
    const created = await call("/admin/tracks", "POST", {
      title: "Authoring track",
      description: "Track cho test",
    });
    assert.equal(created.status, 201);
    track = created.body.key;
    const course = await call("/admin/courses", "POST", {
      title: "Solana từ con số 0",
      slug,
      track_key: track,
    });
    assert.equal(course.status, 201);
    courseId = course.body.id;
    assert.equal(course.body.status, "draft");
    assert.equal(course.body.pending_changes, 1);
    staleBase = course.body.updated_at;
    const saved = await call(`/admin/courses/${courseId}`, "PATCH", {
      base_updated_at: course.body.updated_at,
      description: "Khoá học kiểm thử toàn bộ luồng soạn bài.",
      certificate: true,
      sequential: true,
      members_only: false,
      chapters: structure,
    });
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.body.draft.chapters, structure);
    // Lessons are materialized as rows with no body yet.
    for (const id of [vid, rd, sl, qz, tst])
      assert.equal(await storedContent(id), null, id);
    assert.equal(
      (await admin.query("SELECT 1 FROM tests WHERE id=$1", [tst])).rowCount,
      1,
      "a test lesson owns a tests row with default policy",
    );
  });

  await t.test("a stale base_updated_at is rejected after content edits moved the course clock", async () => {
    // PATCH /admin/tables/lessons also advances courses.updated_at, so the
    // timestamp from before the edit can no longer be used to save structure.
    await write("PATCH", tbl("lessons", vid), { content: content.video }, [
      200,
      "update",
      "lessons",
      vid,
    ]);
    await rejected(
      "PATCH",
      `/admin/courses/${courseId}`,
      { base_updated_at: staleBase, title: "Lost update" },
      409,
      "stale_draft",
    );
    assert.equal((await adminCourse()).draft.title, "Solana từ con số 0");
    // Return to the "no body yet" state for the publish-validation steps.
    await write("PATCH", tbl("lessons", vid), { content: null }, [200, "update", "lessons", vid]);
  });

  await t.test("learners cannot see an unpublished course", async () => {
    assert.equal((await call(`/courses/${slug}`, "GET", undefined, learner)).status, 404);
    assert.equal((await call(`/lessons/${vid}`, "GET", undefined, learner)).status, 404);
  });

  await t.test("only an active admin may write lesson content tables; every refusal is a 403 with no side effects", async () => {
    const before = await totalAudit(),
      contentBefore = await storedContent(vid);
    const attempts: [string, string, unknown][] = [];
    for (const name of ["chapters", "lessons", "questions", "tests", "exercises"])
      attempts.push(
        ["POST", tbl(name), { title: "x", lesson_id: vid, course_id: courseId }],
        ["PATCH", tbl(name, name === "lessons" ? vid : tst), { title: "hacked", content: { type: "quiz" }, pass_percent: 0 }],
        ["DELETE", tbl(name, name === "chapters" ? ch1 : vid), undefined],
      );
    for (const token of [learner, community, null])
      for (const [method, path, body] of attempts) {
        const r = await call(path, method, body, token);
        assert.equal(
          r.status,
          token === null ? 401 : 403,
          `${method} ${path} as ${token ? "non-admin" : "anonymous"}`,
        );
      }
    for (const method of ["PATCH", "POST"])
      assert.equal(
        (await call(`/admin/courses/${courseId}${method === "POST" ? "/publish" : ""}`, method, method === "PATCH" ? { base_updated_at: null } : undefined, learner)).status,
        403,
      );
    assert.equal(await totalAudit(), before);
    assert.equal(await storedContent(vid), contentBefore);
    assert.equal((await adminCourse()).draft.chapters.length, 2);
  });

  await t.test("test policy is configured through /admin/tables/tests and validated", async () => {
    const policy = {
      time_limit_minutes: 20,
      pass_percent: 70,
      max_attempts: 2,
      cooldown_minutes: 0,
      is_final: true,
    };
    const r = await write("PATCH", tbl("tests", tst), policy, [200, "update", "tests", tst]);
    for (const [key, value] of Object.entries(policy)) assert.equal(r.body[key], value, key);
    await rejected("PATCH", tbl("tests", tst), { pass_percent: 101 }, 422, "invalid_field", "pass_percent");
    await rejected("PATCH", tbl("tests", tst), { max_attempts: 0 }, 422, "invalid_field", "max_attempts");
    await rejected("PATCH", tbl("tests", tst), { time_limit_minutes: 1441 }, 422, "invalid_field", "time_limit_minutes");
    // Only a test-kind lesson owns a policy row.
    await rejected("POST", tbl("tests"), { id: vid }, 422, "invalid_field", "id");
    await rejected("DELETE", tbl("tests", tst), undefined, 409, "record_in_use");
  });

  const publish = () => call(`/admin/courses/${courseId}/publish`, "POST");
  const expectNotPublished = async () => {
    const row = (await admin.query("SELECT status,published FROM courses WHERE id=$1", [courseId])).rows[0];
    assert.equal(row.status, "draft");
    assert.equal(row.published, null);
  };

  await t.test("publish is refused with invalid_course and the offending lesson while bodies are missing or malformed", async () => {
    let r = await publish();
    assert.equal(r.status, 422);
    assert.equal(r.body.error.code, "invalid_course");
    assert.equal(r.body.error.field, `lessons.${vid}`, "no content yet: first visible lesson is reported");
    await expectNotPublished();

    const step = async (
      id: string,
      bad: unknown,
      good: unknown,
      label: string,
    ) => {
      const badWrite = await call(tbl("lessons", id), "PATCH", { content: bad });
      assert.equal(badWrite.status, 422, `${label}: malformed content rejected before persisting`);
      assert.equal(badWrite.body.error.code, "invalid_field", label);
      const res = await publish();
      assert.equal(res.status, 422, label);
      assert.equal(res.body.error.code, "invalid_course", label);
      assert.equal(res.body.error.field, `lessons.${id}`, label);
      await expectNotPublished();
      await write("PATCH", tbl("lessons", id), { content: good }, [200, "update", "lessons", id]);
    };
    await step(vid, { ...content.video, video_url: "javascript:alert(1)" }, content.video, "video with non-http url");
    await step(rd, { type: "reading", markdown: "thiếu files" }, content.reading, "reading without files[]");
    await step(sl, { type: "slide", pages: [{ image_url: "ftp://bad", alt: "x" }] }, content.slide, "slide with non-http page");
    const badQuizIntro = await call(tbl("lessons", qz), "PATCH", { content: { type: "quiz", intro: 42 } });
    assert.equal(badQuizIntro.status, 422, "quiz intro not text");
    assert.equal(badQuizIntro.body.error.code, "invalid_field", "quiz intro not text");
    await step(qz, { type: "reading", markdown: "sai kind" }, content.quiz, "quiz body with another lesson type");

    // The test lesson has no questions yet.
    r = await publish();
    assert.equal(r.status, 422);
    assert.equal(r.body.error.field, `lessons.${tst}`);
    await expectNotPublished();
  });

  const choice = (prompt: string, correct: string | string[]) => ({
    prompt,
    kind: "choice",
    options: [
      { id: "a", text: "Đáp án A" },
      { id: "b", text: "Đáp án B" },
      { id: "c", text: "Đáp án C" },
    ],
    correct_answer: correct,
    explanation: SECRET_EXPLANATION,
  });
  await t.test("choice and text questions are created through /admin/tables/questions with validated encodings", async () => {
    const add = async (key: string, lesson_id: string, body: Record<string, unknown>, order: number) => {
      const r = await call(tbl("questions"), "POST", { lesson_id, sort_order: order, ...body });
      assert.equal(r.status, 201, JSON.stringify(r.body));
      assert.equal(await auditFor("create", "questions", r.body.id), 1);
      questions[key] = r.body.id;
      return r;
    };
    // Invalid encodings are all rejected before anything is stored.
    await rejected("POST", tbl("questions"), { lesson_id: qz, ...choice("p", "zzz") }, 422, "invalid_field", "options");
    await rejected("POST", tbl("questions"), { lesson_id: qz, ...choice("p", []) }, 422, "invalid_field", "correct_answer");
    await rejected("POST", tbl("questions"), { lesson_id: qz, prompt: "p", kind: "text", correct_answer: "  " }, 422, "invalid_field", "correct_answer");
    await rejected("POST", tbl("questions"), { lesson_id: qz, prompt: "p", kind: "text", correct_answer: "x", options: [] }, 422, "invalid_field", "options");
    await rejected("POST", tbl("questions"), { lesson_id: qz, prompt: "p", kind: "code", correct_answer: "x" }, 422, "invalid_field", "correct_answer");
    await rejected("POST", tbl("questions"), { lesson_id: randomUUID(), ...choice("p", "a") }, 422, "invalid_field", "lesson_id");
    await rejected("POST", tbl("questions"), { prompt: "no lesson", kind: "text", correct_answer: "x" }, 422, "invalid_field");
    assert.equal((await admin.query("SELECT 1 FROM questions")).rowCount, 0);

    const qc = await add("quizChoice", qz, choice("Chương trình Solana được viết bằng gì?", "b"), 1);
    assert.deepEqual(qc.body.options, choice("", "b").options);
    assert.equal(qc.body.correct_answer, "b");
    await add(
      "quizText",
      qz,
      {
        prompt: "Framework phổ biến nhất cho Solana?",
        kind: "text",
        correct_answer: [SECRET_TEXT_KEY, "secret text key alt"],
        explanation: SECRET_EXPLANATION,
      },
      2,
    );
    await add("testChoice", tst, choice("Câu kiểm tra 1", "a"), 1);
    await add(
      "testText",
      tst,
      { prompt: "Câu kiểm tra 2", kind: "text", correct_answer: SECRET_TEST_KEY },
      2,
    );
    // A question cannot be moved to another lesson, and an id cannot be reused.
    await rejected("PATCH", tbl("questions", questions.quizChoice!), { lesson_id: tst }, 409, "id_conflict");
    await rejected("POST", tbl("questions"), { id: questions.quizChoice, lesson_id: qz, ...choice("dup", "a") }, 409, "id_conflict");
    const edited = await write("PATCH", tbl("questions", questions.quizChoice!), { prompt: "Chương trình Solana viết bằng ngôn ngữ nào?" }, [200, "update", "questions", questions.quizChoice!]);
    assert.equal(edited.body.correct_answer, "b", "PATCH merges onto the stored question");
  });

  await t.test("code questions need an exactly matching exercise whose program and official tests are operator-approved", async () => {
    const programKey = "DSUC_PLAYGROUND_PROGRAM_ALLOWLIST",
      testKey = "DSUC_PLAYGROUND_TEST_DIGEST_ALLOWLIST";
    const old = [process.env[programKey], process.env[testKey]];
    delete process.env[programKey];
    delete process.env[testKey];
    try {
      const code = await call(tbl("questions"), "POST", { lesson_id: qz, prompt: "Chạy test chính thức", kind: "code" });
      assert.equal(code.status, 201, JSON.stringify(code.body));
      let r = await publish();
      assert.equal(r.status, 422);
      assert.equal(r.body.error.code, "invalid_course");
      assert.equal(r.body.error.field, `lessons.${qz}`);
      assert.match(r.body.error.message, /exactly one matching exercise/);
      const exercise = await call(tbl("exercises"), "POST", {
        lesson_id: qz,
        title: "Bài tập chạy chương trình",
        program_id: "11111111111111111111111111111111",
        public_config: {
          question_id: code.body.id,
          description: "Fixture",
          program: { name: "System", idl: {} },
          files: [
            { path: "client.ts", content: "export const x = 1", readonly: false, language: "typescript" },
            { path: "tests.spec.ts", content: "// tests", readonly: true, language: "typescript" },
          ],
          entry: "client.ts",
          test_files: ["tests.spec.ts"],
          tests: [{ name: "Check" }],
          hints: [],
        },
        official_tests: [{ name: "Hidden", expected: "PRIVATE_OFFICIAL_VALUE" }],
      });
      assert.equal(exercise.status, 201, JSON.stringify(exercise.body));
      r = await publish();
      assert.equal(r.status, 422);
      assert.equal(r.body.error.field, `lessons.${qz}`);
      assert.match(r.body.error.message, /operator approval/);
      await expectNotPublished();
      // The exercise must be removed before the question it references.
      await rejected("DELETE", tbl("questions", code.body.id), undefined, 409, "record_in_use");
      await write("DELETE", tbl("exercises", exercise.body.id), undefined, [204, "delete", "exercises", exercise.body.id]);
      await write("DELETE", tbl("questions", code.body.id), undefined, [204, "delete", "questions", code.body.id]);
    } finally {
      for (const [key, value] of [[programKey, old[0]], [testKey, old[1]]] as const)
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
    }
  });

  let published: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  await t.test("publish succeeds once all content is valid and returns no private data to the editor", async () => {
    const before = await auditFor("publish", "courses", courseId);
    const r = await publish();
    assert.equal(r.status, 200, JSON.stringify(r.body));
    assert.equal(await auditFor("publish", "courses", courseId), before + 1);
    published = r.body;
    assert.equal(published.status, "published");
    assert.equal(published.pending_changes, 0);
    assert.deepEqual(published.published.chapters.map((c: any) => c.lessons.map((l: any) => l.kind)), [
      ["video", "reading", "slide", "quiz"],
      ["test"],
    ]);
    for (const marker of [SECRET_EXPLANATION, SECRET_TEXT_KEY, SECRET_TEST_KEY, "correct_answer"])
      assert.ok(!JSON.stringify(published).includes(marker), marker);
    assert.ok(!JSON.stringify(published).includes("_academy"));
    const snapshot = (await admin.query("SELECT published FROM courses WHERE id=$1", [courseId])).rows[0].published;
    assert.deepEqual(snapshot._academy.lessons[vid].content, content.video);
    assert.equal(snapshot._academy.lessons[qz].questions.length, 2);
    assert.equal(snapshot._academy.tests[tst].is_final, true);
    assert.equal(snapshot._academy.tests[tst].questions.length, 2);
    assert.equal(snapshot.chapters[0].lessons[3].question_count, 2, "publish stores the authoritative question count");
  });

  const learnerGet = (path: string) => call(path, "GET", undefined, learner);
  const everyLearnerBody: unknown[] = [];

  await t.test("learner sees the published course and each lesson kind exactly as authored", async () => {
    const detail = await learnerGet(`/courses/${slug}`);
    assert.equal(detail.status, 200);
    everyLearnerBody.push(detail.body);
    assert.equal(detail.body.certificate.enabled, true);
    assert.deepEqual(
      detail.body.chapters.map((c: any) => c.lessons.map((l: any) => [l.id, l.kind, l.question_count])),
      [
        [[vid, "video", 0], [rd, "reading", 0], [sl, "slide", 0], [qz, "quiz", 2]],
        [[tst, "test", 2]],
      ],
    );
    const lesson = async (id: string) => {
      const r = await learnerGet(`/lessons/${id}`);
      assert.equal(r.status, 200, JSON.stringify(r.body));
      everyLearnerBody.push(r.body);
      return r.body;
    };
    let body = await lesson(vid);
    assert.equal(body.kind, "video");
    assert.deepEqual(body.content, content.video);
    assert.deepEqual(body.questions, []);
    body = await lesson(rd);
    assert.deepEqual(body.content, content.reading);
    body = await lesson(sl);
    assert.deepEqual(body.content, { ...content.slide, pdf_url: null }, "omitted optionals are exposed as null");
    body = await lesson(qz);
    assert.deepEqual(body.content, content.quiz);
    assert.deepEqual(body.questions, [
      {
        id: questions.quizChoice,
        type: "choice",
        prompt: "Chương trình Solana viết bằng ngôn ngữ nào?",
        options: choice("", "b").options,
      },
      { id: questions.quizText, type: "text", prompt: "Framework phổ biến nhất cho Solana?" },
    ]);
    assert.equal(body.next.id, undefined === body.next ? "" : body.next.id);
    assert.deepEqual(body.answers, []);
    // A test lesson is not a plain lesson: it is read through /tests.
    assert.equal((await learnerGet(`/lessons/${tst}`)).status, 404);
  });

  await t.test("quiz answers are graded server-side and never reveal the key or explanation", async () => {
    const answer = (question_id: string, ans: string) => {
      submitted.add(ans);
      return call(`/lessons/${qz}/answers`, "POST", { question_id, answer: ans }, learner);
    };
    let r = await answer(questions.quizChoice!, "c");
    assert.equal(r.status, 200);
    assert.deepEqual(r.body, { question_id: questions.quizChoice, answer: "c", correct: false, correct_answer: null, explanation: null });
    everyLearnerBody.push(r.body);
    r = await answer(questions.quizChoice!, "b");
    assert.equal(r.body.correct, true);
    // Text keys match after trimming, whitespace collapsing and case folding; any listed key is accepted.
    r = await answer(questions.quizText!, "  Secret   Text KEY alt ");
    assert.equal(r.body.correct, true);
    assert.equal(r.body.correct_answer, null);
    assert.equal((await answer(questions.quizText!, "wrong")).body.correct, false);
    // A choice answer must be one of the authored option ids.
    assert.equal((await answer(questions.quizChoice!, "zzz")).status, 422);
    assert.equal((await answer(randomUUID(), "a")).status, 422);
    const reread = await learnerGet(`/lessons/${qz}`);
    everyLearnerBody.push(reread.body);
    assert.deepEqual(
      reread.body.answers.map((a: any) => [a.question_id, a.correct, a.correct_answer, a.explanation]),
      [
        [questions.quizChoice, true, null, null],
        [questions.quizText, false, null, null],
      ],
    );
  });

  await t.test("test attempts follow the configured policy and results hide the key", async () => {
    const meta = await learnerGet(`/tests/${tst}`);
    assert.equal(meta.status, 200);
    everyLearnerBody.push(meta.body);
    assert.deepEqual(
      [meta.body.question_count, meta.body.time_limit_minutes, meta.body.pass_percent, meta.body.max_attempts, meta.body.cooldown_minutes, meta.body.is_final],
      [2, 20, 70, 2, 0, true],
    );
    const start = async () => call(`/tests/${tst}/attempts`, "POST", undefined, learner);
    let attempt = await start();
    assert.equal(attempt.status, 200, JSON.stringify(attempt.body));
    everyLearnerBody.push(attempt.body);
    assert.deepEqual(attempt.body.questions, [
      { id: questions.testChoice, type: "choice", prompt: "Câu kiểm tra 1", options: choice("", "a").options },
      { id: questions.testText, type: "text", prompt: "Câu kiểm tra 2" },
    ]);
    // First attempt: both wrong -> fails, one attempt remains.
    for (const value of ["c", "nope", "a", " secret-test-key "]) submitted.add(value);
    const saved = await call(`/tests/attempts/${attempt.body.id}`, "PATCH", { answers: { [questions.testChoice!]: "c", [questions.testText!]: "nope" } }, learner);
    assert.equal(saved.status, 200);
    let result = await call(`/tests/attempts/${attempt.body.id}/submit`, "POST", undefined, learner);
    assert.equal(result.status, 200);
    everyLearnerBody.push(result.body);
    assert.deepEqual([result.body.score, result.body.total, result.body.percent, result.body.passed, result.body.attempts_left], [0, 2, 0, false, 1]);
    assert.ok(result.body.review.every((x: any) => x.correct === false && x.correct_answer === null && x.explanation === null));
    // Second attempt: correct answers pass (text is case/space-insensitive).
    attempt = await start();
    assert.equal(attempt.body.attempt_number, 2);
    await call(`/tests/attempts/${attempt.body.id}`, "PATCH", { answers: { [questions.testChoice!]: "a", [questions.testText!]: " secret-test-key " } }, learner);
    result = await call(`/tests/attempts/${attempt.body.id}/submit`, "POST", undefined, learner);
    everyLearnerBody.push(result.body);
    assert.deepEqual([result.body.score, result.body.percent, result.body.passed, result.body.attempts_left], [2, 100, true, 0]);
    // max_attempts=2 from the authored policy is enforced.
    const third = await start();
    assert.equal(third.status, 409);
    assert.equal(third.body.error.code, "no_attempts_left");
  });

  await t.test("no learner payload carries correct_answer, explanation, program or draft data", async () => {
    assert.ok(everyLearnerBody.length >= 10);
    for (const body of everyLearnerBody) assert.deepEqual(leaks(body), [], JSON.stringify(body));
    // The same keys are present in storage, so the check above is not vacuous.
    assert.equal(
      (await admin.query("SELECT count(*)::int AS n FROM questions WHERE explanation=$1 AND correct_answer IS NOT NULL", [SECRET_EXPLANATION])).rows[0].n,
      3,
    );
  });

  await t.test("draft edits after publish stay private until the course is published again", async () => {
    const newVideo = { ...content.video, video_url: "https://cdn.example.test/intro-v2.mp4" };
    await write("PATCH", tbl("lessons", vid), { content: newVideo }, [200, "update", "lessons", vid]);
    const extra = await call(tbl("questions"), "POST", { lesson_id: qz, prompt: "Câu mới", kind: "text", correct_answer: "mới", sort_order: 3 });
    assert.equal(extra.status, 201);
    await write("PATCH", tbl("tests", tst), { pass_percent: 100 }, [200, "update", "tests", tst]);
    const pending = await adminCourse();
    assert.ok(pending.pending_changes >= 1, "content edits count as pending changes");
    assert.equal(pending.status, "published");
    // Learners still read the previous snapshot.
    assert.deepEqual((await learnerGet(`/lessons/${vid}`)).body.content, content.video);
    assert.equal((await learnerGet(`/lessons/${qz}`)).body.questions.length, 2);
    assert.equal((await learnerGet(`/tests/${tst}`)).body.pass_percent, 70);
    // Questions that are part of the published snapshot are retained.
    await rejected("DELETE", tbl("questions", questions.quizChoice!), undefined, 409, "record_in_use");

    const again = await publish();
    assert.equal(again.status, 200, JSON.stringify(again.body));
    assert.equal(again.body.pending_changes, 0);
    assert.deepEqual((await learnerGet(`/lessons/${vid}`)).body.content, newVideo);
    const quiz = await learnerGet(`/lessons/${qz}`);
    assert.equal(quiz.body.questions.length, 3);
    assert.deepEqual(leaks(quiz.body), []);
    assert.equal((await learnerGet(`/tests/${tst}`)).body.pass_percent, 100);
    // Earlier attempts keep the policy they started with.
    assert.equal(
      (await admin.query("SELECT policy_snapshot->>'pass_percent' AS p FROM test_attempts ORDER BY attempt_number LIMIT 1")).rows[0].p,
      "70",
    );
  });

  await t.test("ownership, retained content and missing records are reported with stable error codes", async () => {
    // Content removed from the draft structure becomes read-only history.
    const current = await adminCourse();
    const extraLesson = randomUUID();
    const withExtra = structuredClone(current.draft.chapters);
    withExtra[0].lessons.push({ id: extraLesson, title: "Bài tạm", kind: "reading", visible: false, duration_minutes: null, question_count: null });
    let r = await call(`/admin/courses/${courseId}`, "PATCH", { base_updated_at: current.updated_at, chapters: withExtra });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    await write("PATCH", tbl("lessons", extraLesson), { content: { type: "reading", markdown: "tạm", files: [] } }, [200, "update", "lessons", extraLesson]);
    r = await call(`/admin/courses/${courseId}`, "PATCH", { base_updated_at: (await adminCourse()).updated_at, chapters: current.draft.chapters });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    await rejected("PATCH", tbl("lessons", extraLesson), { title: "Sửa" }, 409, "content_retained");
    // Content cannot be moved between courses, and unknown ids are 404.
    await rejected("PATCH", tbl("lessons", vid), { course_id: randomUUID() }, 409, "id_conflict");
    await rejected("POST", tbl("lessons"), { id: vid, course_id: courseId, chapter_id: ch1, title: "dup", kind: "reading" }, 409, "id_conflict");
    await rejected("PATCH", tbl("lessons", randomUUID()), { title: "x" }, 404, "not_found");
    await rejected("PATCH", tbl("questions", randomUUID()), { prompt: "x" }, 404, "not_found");
    await rejected("PATCH", tbl("lessons", "not-a-uuid"), { title: "x" }, 404, "not_found");
    // content must be a JSON object (or null) and is stored untouched on failure.
    const stored = await storedContent(vid);
    await rejected("PATCH", tbl("lessons", vid), { content: [1, 2] }, 422, "invalid_field", "content");
    assert.deepEqual(await storedContent(vid), stored);
    await rejected("PATCH", tbl("lessons", vid), { nonsense: true }, 422, "unknown_field");
    // Course structure is saved only with the current draft clock.
    await rejected("PATCH", `/admin/courses/${courseId}`, { base_updated_at: staleBase, title: "late" }, 409, "stale_draft");
    // The published course still serves learners after all of the above.
    assert.equal((await learnerGet(`/lessons/${rd}`)).status, 200);
  });
});
