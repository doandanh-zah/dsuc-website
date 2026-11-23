import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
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
import { agentAccessConfig } from "./features/agent-access/config.ts";
import { createAgentAccess } from "./features/agent-access/index.ts";
import {
  correct,
  drawAttemptQuestions,
  publication,
  publicQuestion,
  type PrivateQuestion,
  type PrivateTest,
} from "./features/academy/model.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

const multiQ = (
  id: string,
  correctAnswer: string[] = ["a", "c"],
  shuffle?: boolean,
): PrivateQuestion => ({
  id,
  type: "multi_choice",
  prompt: "Select every true statement",
  options: ["a", "b", "c", "d"].map((o) => ({ id: o, text: `Option ${o}` })),
  correct_answer: correctAnswer,
  explanation: "SECRET_EXPLANATION",
  ...(shuffle === undefined ? {} : { shuffle_options: shuffle }),
});

test("multi_choice model grading, shuffling, projection and publication validation", () => {
  const qid = randomUUID();
  const q = multiQ(qid, ["a", "c"], true);

  // Order-independent exact set match only.
  assert.equal(correct(q, ["a", "c"]), true);
  assert.equal(correct(q, ["c", "a"]), true);
  assert.equal(correct(q, ["a"]), false, "partial selection must fail");
  assert.equal(correct(q, ["a", "b", "c"]), false, "superset must fail");
  assert.equal(correct(q, ["a", "a"]), false, "duplicate option ids must fail");
  assert.equal(correct(q, []), false, "empty selection must fail");
  assert.equal(correct(q, "a"), false, "string answer for multi_choice must fail");
  assert.equal(correct(q, undefined), false);

  // Backward compatibility: choice and text reject array answers cleanly.
  const choice: PrivateQuestion = {
    id: randomUUID(),
    type: "choice",
    prompt: "Single",
    options: [
      { id: "a", text: "A" },
      { id: "b", text: "B" },
    ],
    correct_answer: ["a", "b"],
  };
  assert.equal(correct(choice, "a"), true);
  assert.equal(correct(choice, "b"), true);
  assert.equal(correct(choice, ["a", "b"]), false);

  // Public projection strips answer keys/explanations and supports shuffling.
  const pubQ = publicQuestion(q, false);
  assert.deepEqual(pubQ, {
    id: qid,
    type: "multi_choice",
    prompt: q.prompt,
    options: q.options,
  });
  assert.equal(JSON.stringify(pubQ).includes("SECRET_EXPLANATION"), false);
  assert.equal(Object.hasOwn(pubQ, "correct_answer"), false);

  // drawAttemptQuestions shuffles options when shuffle_options is true.
  const testDef: PrivateTest = {
    description: null,
    time_limit_minutes: 10,
    pass_percent: 70,
    max_attempts: 3,
    cooldown_minutes: 0,
    is_final: false,
    questions: [multiQ(qid, ["a", "c"], true), multiQ(randomUUID(), ["b"], false)],
  };
  const drawn = drawAttemptQuestions(testDef, () => 0);
  assert.deepEqual(
    drawn[0]!.options!.map((o) => o.id),
    ["b", "c", "d", "a"],
  );
  assert.deepEqual(
    drawn[1]!.options!.map((o) => o.id),
    ["a", "b", "c", "d"],
  );

  // Publication validation enforces array/uniqueness/option-id membership.
  const lessonId = randomUUID(),
    chapterId = randomUUID();
  const wrap = (question: unknown) => ({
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
        id: chapterId,
        title: "c",
        lessons: [
          {
            id: lessonId,
            title: "t",
            kind: "test",
            visible: true,
            duration_minutes: null,
            question_count: 1,
          },
        ],
      },
    ],
    _academy: {
      version: 1,
      level: "beginner",
      mentor: null,
      tags: [],
      prerequisites: [],
      lessons: {},
      tests: { [lessonId]: { ...testDef, questions: [question] } },
    },
  });
  assert.ok(publication(wrap(q)));
  assert.equal(publication(wrap({ ...q, correct_answer: "a" })), null);
  assert.equal(publication(wrap({ ...q, correct_answer: [] })), null);
  assert.equal(publication(wrap({ ...q, correct_answer: ["a", "a"] })), null);
  assert.equal(publication(wrap({ ...q, correct_answer: ["a", "zzz"] })), null);
  assert.equal(publication(wrap({ ...q, options: null })), null);
});

test("multi_choice end-to-end: Admin + MCP authoring, quiz grading, lesson completion, and test attempts over HTTP", async (t) => {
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
    name = `multichoice_test_${randomUUID().replaceAll("-", "")}`;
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
  assert.equal(migrate.status, 0, "Canonical CLI must initialize isolated fixture database");

  const users = { admin: randomUUID(), learner: randomUUID() };
  await admin.query(
    "INSERT INTO users(id,privy_did,display_name,handle,role,position) VALUES($1,$2,'Admin','mc_admin','member','president'),($3,$4,'Learner','mc_learner','member',NULL)",
    [users.admin, `did:privy:mc-${users.admin}`, users.learner, `did:privy:mc-${users.learner}`],
  );
  const trackKey = `track-${randomUUID()}`;
  await admin.query("INSERT INTO tracks(key,title,sort_order) VALUES($1,'Solana',1)", [trackKey]);

  const config = agentAccessConfig({}, {});
  const agents = createAgentAccess(config);
  server = createServer(
    createApp(
      runtime,
      {
        corsOrigins: new Set(["https://admin.dsuc.website"]),
        accounts: createAccountStore(runtime),
        identity: {
          async verify(token) {
            if (!Object.values(users).includes(token))
              throw new InvalidSessionError("Unknown fixture");
            return {
              did: `did:privy:mc-${token}`,
              email: null,
              embeddedSolanaAddress: null,
              frozen: false,
            };
          },
        },
      },
      {
        database: runtime,
        agents,
        routes: createRouteRegistry({ agentConnections: agents.connections }),
      },
    ),
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

  const http = async (path: string, init: RequestInit = {}) => {
    const r = await fetch(base + path, { redirect: "manual", ...init });
    const text = await r.text();
    let body: Json = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    return { status: r.status, body, headers: r.headers };
  };
  const req = (token: string, path: string, method = "GET", body?: unknown) =>
    http(path, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  // Admin schema advertises multi_choice in questions.kind enum.
  const schema = await req(users.admin, "/admin/schema");
  assert.equal(schema.status, 200);
  const qTable = schema.body.tables.find((x: Json) => x.name === "questions");
  const kindField = qTable.fields.find((f: Json) => f.name === "kind");
  assert.deepEqual(kindField.options, ["choice", "multi_choice", "text", "code"]);

  // Create course with a quiz lesson and a test lesson.
  const course = await req(users.admin, "/admin/courses", "POST", {
    title: "Multi Choice Course",
    slug: `mc-${randomUUID().slice(0, 8)}`,
    track_key: trackKey,
  });
  assert.equal(course.status, 201);
  const chapterId = randomUUID(),
    quizId = randomUUID(),
    testId = randomUUID();
  const saved = await req(users.admin, `/admin/courses/${course.body.id}`, "PATCH", {
    base_updated_at: course.body.updated_at,
    certificate: false,
    chapters: [
      {
        id: chapterId,
        title: "Chapter 1",
        lessons: [
          {
            id: quizId,
            title: "Quiz",
            kind: "quiz",
            visible: true,
            duration_minutes: 5,
            question_count: null,
          },
          {
            id: testId,
            title: "Test",
            kind: "test",
            visible: true,
            duration_minutes: 10,
            question_count: null,
          },
        ],
      },
    ],
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  assert.equal(
    (await req(users.admin, `/admin/tables/lessons/${quizId}`, "PATCH", {
      content: { type: "quiz", intro: "Check all that apply" },
    })).status,
    200,
  );

  const opts = [
    { id: "a", text: "Ed25519" },
    { id: "b", text: "SHA-1" },
    { id: "c", text: "PDA" },
    { id: "d", text: "Proof of History" },
  ];

  // Validation failures on Admin questions table.
  for (const [label, body, expectedField] of [
    ["string correct_answer", { lesson_id: quizId, prompt: "p", kind: "multi_choice", options: opts, correct_answer: "a" }, "correct_answer"],
    ["empty correct_answer", { lesson_id: quizId, prompt: "p", kind: "multi_choice", options: opts, correct_answer: [] }, "correct_answer"],
    ["duplicate correct_answer", { lesson_id: quizId, prompt: "p", kind: "multi_choice", options: opts, correct_answer: ["a", "a"] }, "correct_answer"],
    ["unknown option id", { lesson_id: quizId, prompt: "p", kind: "multi_choice", options: opts, correct_answer: ["a", "nope"] }, "correct_answer"],
    ["missing options", { lesson_id: quizId, prompt: "p", kind: "multi_choice", options: null, correct_answer: ["a"] }, "options"],
  ] as const) {
    const r = await req(users.admin, "/admin/tables/questions", "POST", body);
    assert.equal(r.status, 422, `${label}: ${JSON.stringify(r.body)}`);
    assert.equal(r.body.error.field, expectedField, label);
  }

  // Create a multi_choice question + a regular choice question on the quiz lesson.
  const qMulti = await req(users.admin, "/admin/tables/questions", "POST", {
    lesson_id: quizId,
    prompt: "Which concepts belong to Solana?",
    kind: "multi_choice",
    options: opts,
    correct_answer: ["a", "c", "d"],
    explanation: "PRIVATE_EXPLANATION",
    sort_order: 1,
    shuffle_options: true,
  });
  assert.equal(qMulti.status, 201, JSON.stringify(qMulti.body));
  assert.equal(qMulti.body.kind, "multi_choice");
  assert.equal(qMulti.body.shuffle_options, true);
  assert.deepEqual(qMulti.body.correct_answer, ["a", "c", "d"]);

  const qChoice = await req(users.admin, "/admin/tables/questions", "POST", {
    lesson_id: quizId,
    prompt: "Single choice baseline",
    kind: "choice",
    options: [
      { id: "x", text: "X" },
      { id: "y", text: "Y" },
    ],
    correct_answer: "x",
    sort_order: 2,
  });
  assert.equal(qChoice.status, 201);

  // Create a multi_choice question on the test via MCP to verify MCP authoring works too.
  const reg = await http("/oauth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      client_name: "Author Bot",
      redirect_uris: ["http://127.0.0.1:41234/cb"],
      token_endpoint_auth_method: "none",
    }),
  });
  assert.equal(reg.status, 201);
  const verifier = randomBytes(32).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const authz = await http(
    `/oauth/authorize?${new URLSearchParams({
      response_type: "code",
      client_id: reg.body.client_id,
      redirect_uri: "http://127.0.0.1:41234/cb",
      code_challenge: challenge,
      code_challenge_method: "S256",
      state: "s1",
    })}`,
  );
  const reqId = new URL(authz.headers.get("location")!).searchParams.get("request")!;
  const approved = await req(users.admin, `/oauth/requests/${reqId}/approve`, "POST");
  const code = new URL(approved.body.redirect_to).searchParams.get("code")!;
  const tok = await http("/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: "http://127.0.0.1:41234/cb",
      client_id: reg.body.client_id,
      code_verifier: verifier,
    }).toString(),
  });
  const mcpToken = tok.body.access_token as string;
  const mcpCall = async (tool: string, args: unknown) => {
    const r = await http("/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        Authorization: `Bearer ${mcpToken}`,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: tool, arguments: args } }),
    });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return { isError: r.body.result.isError === true, data: JSON.parse(r.body.result.content[0].text) as Json };
  };

  const qTestMulti = await mcpCall("create_question", {
    lesson_id: testId,
    prompt: "Pick a and c",
    kind: "multi_choice",
    options: opts,
    correct_answer: ["a", "c"],
    shuffle_options: true,
  });
  assert.equal(qTestMulti.isError, false, JSON.stringify(qTestMulti.data));
  const qTestText = await mcpCall("create_question", {
    lesson_id: testId,
    prompt: "Language?",
    kind: "text",
    correct_answer: "Rust",
  });
  assert.equal(qTestText.isError, false);

  // Publish course.
  const pub = await req(users.admin, `/admin/courses/${course.body.id}/publish`, "POST");
  assert.equal(pub.status, 200, JSON.stringify(pub.body));

  // Learner reads quiz lesson: multi_choice question exposed cleanly with no secrets.
  const lessonRes = await req(users.learner, `/lessons/${quizId}`);
  assert.equal(lessonRes.status, 200, JSON.stringify(lessonRes.body));
  const renderedMulti = lessonRes.body.questions.find((x: Json) => x.id === qMulti.body.id);
  assert.equal(renderedMulti.type, "multi_choice");
  assert.deepEqual(
    renderedMulti.options.map((o: Json) => o.id).sort(),
    ["a", "b", "c", "d"],
  );
  assert.equal(JSON.stringify(lessonRes.body).includes("PRIVATE_EXPLANATION"), false);
  assert.equal(Object.hasOwn(renderedMulti, "correct_answer"), false);

  // Learner submits invalid multi_choice answers and wrong-type answers.
  for (const badAnswer of ["a", [], ["a", "a"], ["a", "unknown"], [123]]) {
    const r = await req(users.learner, `/lessons/${quizId}/answers`, "POST", {
      question_id: qMulti.body.id,
      answer: badAnswer,
    });
    assert.equal(r.status, 422, `${JSON.stringify(badAnswer)} -> ${JSON.stringify(r.body)}`);
    assert.equal(r.body.error.field, "answer");
  }
  assert.equal(
    (await req(users.learner, `/lessons/${quizId}/answers`, "POST", {
      question_id: qChoice.body.id,
      answer: ["x"],
    })).status,
    422,
    "single-choice rejects array answer",
  );

  // Partial and superset fail; exact set in different order passes.
  const partial = await req(users.learner, `/lessons/${quizId}/answers`, "POST", {
    question_id: qMulti.body.id,
    answer: ["a", "c"],
  });
  assert.equal(partial.status, 200);
  assert.deepEqual(partial.body, {
    question_id: qMulti.body.id,
    answer: ["a", "c"],
    correct: false,
    correct_answer: null,
    explanation: null,
  });
  assert.equal(
    (await req(users.learner, `/lessons/${quizId}/complete`, "POST")).status,
    409,
    "incomplete while multi_choice is wrong",
  );

  const exact = await req(users.learner, `/lessons/${quizId}/answers`, "POST", {
    question_id: qMulti.body.id,
    answer: ["d", "a", "c"],
  });
  assert.equal(exact.status, 200);
  assert.deepEqual(exact.body, {
    question_id: qMulti.body.id,
    answer: ["d", "a", "c"],
    correct: true,
    correct_answer: null,
    explanation: null,
  });
  assert.equal(
    (await req(users.learner, `/lessons/${quizId}/answers`, "POST", {
      question_id: qChoice.body.id,
      answer: "x",
    })).body.correct,
    true,
  );

  // Reload lesson: persisted array answer is returned as an array, and lesson can now complete.
  const reloaded = await req(users.learner, `/lessons/${quizId}`);
  const savedAns = reloaded.body.answers.find((a: Json) => a.question_id === qMulti.body.id);
  assert.deepEqual(savedAns, {
    question_id: qMulti.body.id,
    answer: ["d", "a", "c"],
    correct: true,
    correct_answer: null,
    explanation: null,
  });
  const completed = await req(users.learner, `/lessons/${quizId}/complete`, "POST");
  assert.equal(completed.status, 200);
  assert.equal(completed.body.completed, true);

  // Learner starts test attempt: option order persists across reload.
  const start = await req(users.learner, `/tests/${testId}/attempts`, "POST");
  assert.equal(start.status, 200, JSON.stringify(start.body));
  const attemptId = start.body.id as string;
  const attemptQ = start.body.questions.find((x: Json) => x.id === qTestMulti.data.id);
  assert.equal(attemptQ.type, "multi_choice");
  const initialOrder = attemptQ.options.map((o: Json) => o.id);
  const resumed = await req(users.learner, `/tests/attempts/${attemptId}`);
  assert.deepEqual(
    resumed.body.questions.find((x: Json) => x.id === qTestMulti.data.id).options.map((o: Json) => o.id),
    initialOrder,
    "shuffled option order is frozen per attempt",
  );

  // PATCH attempt validates multi_choice arrays, allows [] to clear, and rejects bad values.
  for (const bad of ["a", ["a", "a"], ["a", "zzz"]]) {
    const r = await req(users.learner, `/tests/attempts/${attemptId}`, "PATCH", {
      answers: { [qTestMulti.data.id]: bad },
    });
    assert.equal(r.status, 422, `${JSON.stringify(bad)} -> ${JSON.stringify(r.body)}`);
  }
  assert.equal(
    (await req(users.learner, `/tests/attempts/${attemptId}`, "PATCH", {
      answers: { [qTestMulti.data.id]: [] },
    })).status,
    200,
    "clearing multi_choice selection to [] is allowed during an attempt",
  );
  assert.equal(
    (await req(users.learner, `/tests/attempts/${attemptId}`, "PATCH", {
      answers: { [qTestMulti.data.id]: ["c", "a"], [qTestText.data.id]: "rust" },
    })).status,
    200,
  );
  const afterPatch = await req(users.learner, `/tests/attempts/${attemptId}`);
  assert.deepEqual(afterPatch.body.answers[qTestMulti.data.id], ["c", "a"]);

  // Submit attempt: exact set match scores 2/2 (100%) and review preserves array your_answer without leaking key.
  const submitted = await req(users.learner, `/tests/attempts/${attemptId}/submit`, "POST");
  assert.equal(submitted.status, 200, JSON.stringify(submitted.body));
  assert.equal(submitted.body.score, 2);
  assert.equal(submitted.body.total, 2);
  assert.equal(submitted.body.passed, true);
  const multiReview = submitted.body.review.find((r: Json) => r.question_id === qTestMulti.data.id);
  assert.deepEqual(multiReview.your_answer, ["c", "a"]);
  assert.equal(multiReview.correct, true);
  assert.equal(multiReview.correct_answer, null);
  assert.equal(multiReview.explanation, null);
});
