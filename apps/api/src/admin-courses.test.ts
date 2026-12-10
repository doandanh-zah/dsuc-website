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
import { handleAdminCourses } from "./routes/admin-courses.ts";
import { handleAcademy } from "./routes/academy.ts";
import {
  academyContentAdapters,
  courseTableAdapter,
  trackTableAdapter,
  projectCourseTableRow,
} from "./features/admin-courses/table-adapter.ts";
import { publication } from "./features/academy/model.ts";
import { digest } from "./features/playground/model.ts";
import type { CourseDraft } from "./features/admin-courses/model.ts";
import { countChanges } from "./features/admin-courses/model.ts";

test("Admin course and track HTTP operations use private PostgreSQL snapshots, live RBAC and audited transactions", async (t) => {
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
    name = `course_test_${randomUUID().replaceAll("-", "")}`;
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
    viewer = randomUUID(),
    learner = randomUUID();
  for (const [id, role, position] of [
    [actor, "member", "president"],
    [viewer, "community", null],
    [learner, "member", null],
  ])
    await admin.query(
      "INSERT INTO users(id,privy_did,display_name,handle,role,position) VALUES($1,$2,'Course fixture',$3,$4,$5)",
      [id, `did:privy:course-${id}`, `u_${id.slice(0, 8)}`, role, position],
    );
  const ignore = async () => false;
  server = createServer(
    createApp(
      runtime,
      {
        corsOrigins: new Set(),
        accounts: createAccountStore(runtime),
        identity: {
          async verify(token) {
            if (![actor, viewer, learner].includes(token))
              throw new InvalidSessionError("Unknown fixture");
            return {
              did: `did:privy:course-${token}`,
              email: null,
              embeddedSolanaAddress: null,
              frozen: false,
            };
          },
        },
      },
      {
        database: runtime,
        routes: createRouteRegistry({
          publicContent: ignore,
          profile: ignore,
          members: ignore,
          academy: handleAcademy,
          adminUsers: ignore,
          badges: ignore,
          adminCourses: handleAdminCourses,
          playground: ignore,
        }),
      },
    ),
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const call = async (
    path: string,
    method = "GET",
    body?: unknown,
    token: string | null = actor,
  ) => {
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
  const adapt = (
    table: keyof typeof academyContentAdapters,
    operation: "create" | "update" | "delete",
    id: string | null,
    input: unknown,
    actorId = actor,
  ) =>
    academyContentAdapters[table].mutate({
      db: runtime,
      actorId,
      operation,
      id,
      input,
    });
  let track: string, extraTrack: string, courseId: string;
  let current: {
    draft: CourseDraft;
    updated_at: string;
    published: CourseDraft | null;
    pending_changes: number;
    status: string;
  };
  const ch = randomUUID(),
    lesson = randomUUID(),
    testLesson = randomUUID(),
    question = randomUUID(),
    testQuestion = randomUUID();
  await t.test(
    "all twelve operations reject missing and nonadmin sessions",
    async () => {
      for (const [path, method] of [
        ["/admin/tracks", "GET"],
        ["/admin/tracks", "POST"],
        ["/admin/tracks/x", "PATCH"],
        ["/admin/tracks/x", "DELETE"],
        ["/admin/tracks/order", "PUT"],
        ["/admin/courses", "GET"],
        ["/admin/courses", "POST"],
        [`/admin/courses/${randomUUID()}`, "GET"],
        [`/admin/courses/${randomUUID()}`, "PATCH"],
        [`/admin/courses/${randomUUID()}`, "DELETE"],
        [`/admin/courses/${randomUUID()}/publish`, "POST"],
        [`/admin/courses/${randomUUID()}/unpublish`, "POST"],
      ]) {
        assert.equal((await call(path!, method!, undefined, null)).status, 401);
        assert.equal(
          (await call(path!, method!, undefined, viewer)).status,
          403,
        );
      }
    },
  );
  await t.test(
    "track CRUD retains opaque identities and reorders an exact complete set",
    async () => {
      const first = await call("/admin/tracks", "POST", {
        title: "Developer",
        description: null,
      });
      assert.equal(first.status, 201);
      track = first.body.key;
      const second = await call("/admin/tracks", "POST", {
        title: "Media",
        description: "Training",
      });
      extraTrack = second.body.key;
      const edited = await call(`/admin/tracks/${track}`, "PATCH", {
        title: "Đào tạo",
      });
      assert.equal(edited.status, 200);
      assert.equal(edited.body.key, track);
      assert.equal(
        (await call("/admin/tracks/order", "PUT", { keys: [track] })).status,
        422,
      );
      assert.equal(
        (await call("/admin/tracks/order", "PUT", { keys: [track, track] }))
          .status,
        422,
      );
      const ordered = await call("/admin/tracks/order", "PUT", {
        keys: [extraTrack, track],
      });
      assert.equal(ordered.status, 200);
      assert.deepEqual(
        ordered.body.map((r: { key: string }) => r.key),
        [extraTrack, track],
      );
      assert.equal(
        (await call(`/admin/tracks/${extraTrack}`, "DELETE")).status,
        204,
      );
      assert.equal((await call("/admin/tracks")).body.length, 1);
    },
  );
  await t.test(
    "draft creation, exact DTO and optimistic concurrent saves",
    async () => {
      const created = await call("/admin/courses", "POST", {
        title: "Rust",
        slug: "rust-course",
        track_key: track,
      });
      assert.equal(created.status, 201);
      courseId = created.body.id;
      current = created.body;
      assert.equal(current.status, "draft");
      assert.equal(current.published, null);
      assert.equal(current.pending_changes, 1);
      assert.deepEqual(
        Object.keys(created.body).sort(),
        [
          "id",
          "status",
          "created_at",
          "updated_at",
          "published_at",
          "learner_count",
          "pending_changes",
          "draft",
          "published",
        ].sort(),
      );
      assert.equal(
        (
          await call("/admin/courses", "POST", {
            title: "Duplicate",
            slug: "rust-course",
            track_key: track,
          })
        ).body.error.code,
        "slug_taken",
      );
      assert.equal(
        (await call(`/admin/tracks/${track}`, "DELETE")).body.error.code,
        "track_not_empty",
      );
      const attempts = await Promise.all([
        call(`/admin/courses/${courseId}`, "PATCH", {
          base_updated_at: current.updated_at,
          description: "Version one",
        }),
        call(`/admin/courses/${courseId}`, "PATCH", {
          base_updated_at: current.updated_at,
          description: "Version two",
        }),
      ]);
      assert.deepEqual(attempts.map((a) => a.status).sort(), [200, 409]);
      assert.equal(
        attempts.find((a) => a.status === 409)!.body.error.code,
        "stale_draft",
      );
      current = attempts.find((a) => a.status === 200)!.body;
      const loaded = await call(`/admin/courses/${courseId}`);
      assert.deepEqual(loaded.body, current);
      assert.equal(
        (await call(`/admin/courses?track=${track}`)).body.length,
        1,
      );
      assert.equal(
        (await call(`/admin/courses/${courseId}/publish`, "POST")).body.error
          .code,
        "invalid_course",
      );
    },
  );
  await t.test(
    "materialized structure rejects cross-course IDs and never accepts private publication inputs",
    async () => {
      const chapters = [
        {
          id: ch,
          title: "Chapter",
          lessons: [
            {
              id: lesson,
              title: "Read",
              kind: "reading",
              visible: true,
              duration_minutes: 4,
              question_count: 999,
            },
            {
              id: testLesson,
              title: "Final",
              kind: "test",
              visible: true,
              duration_minutes: null,
              question_count: null,
            },
          ],
        },
      ];
      const saved = await call(`/admin/courses/${courseId}`, "PATCH", {
        base_updated_at: current.updated_at,
        chapters,
      });
      assert.equal(saved.status, 200);
      current = saved.body;
      const other = await call("/admin/courses", "POST", {
        title: "Other",
        slug: "other-course",
        track_key: track,
      });
      const conflict = await call(`/admin/courses/${other.body.id}`, "PATCH", {
        base_updated_at: other.body.updated_at,
        chapters,
      });
      assert.equal(conflict.status, 409);
      assert.equal(conflict.body.error.code, "id_conflict");
      assert.equal(
        (
          await call(`/admin/courses/${courseId}`, "PATCH", {
            base_updated_at: current.updated_at,
            published: {},
          })
        ).status,
        422,
      );
      assert.equal(
        (
          await call(`/admin/courses/${courseId}`, "PATCH", {
            base_updated_at: current.updated_at,
            _academy: {},
          })
        ).status,
        422,
      );
      assert.equal(
        (await call(`/admin/courses/${other.body.id}`, "DELETE")).status,
        204,
      );
      assert.equal((await call(`/admin/courses/${other.body.id}`)).status, 404);
    },
  );
  await t.test(
    "owned content adapters author private material and reject nonadmin/direct ownership changes",
    async () => {
      await assert.rejects(
        adapt("lessons", "update", lesson, { content: {} }, viewer),
        (e: unknown) => (e as { status: number }).status === 403,
      );
      await adapt("lessons", "update", lesson, {
        content: { type: "reading", markdown: "Published text", files: [] },
      });
      await adapt("questions", "create", null, {
        id: question,
        lesson_id: lesson,
        prompt: "Private reading answer?",
        kind: "text",
        correct_answer: "SECRET_READING_KEY",
      });
      await adapt("questions", "create", null, {
        id: testQuestion,
        lesson_id: testLesson,
        prompt: "Private test answer?",
        kind: "choice",
        options: [
          { id: "a", text: "One" },
          { id: "b", text: "Two" },
        ],
        correct_answer: "b",
      });
      await adapt("tests", "update", testLesson, {
        is_final: true,
        pass_percent: 100,
      });
      await assert.rejects(
        adapt("questions", "update", question, { lesson_id: testLesson }),
        (e: unknown) => (e as { code: string }).code === "id_conflict",
      );
      await assert.rejects(
        courseTableAdapter.mutate({
          db: runtime,
          actorId: actor,
          operation: "update",
          id: courseId,
          input: { published: {} },
        }),
        (e: unknown) => (e as { status: number }).status === 422,
      );
      current = (await call(`/admin/courses/${courseId}`)).body;
    },
  );
  await t.test(
    "publishing builds an immutable private snapshot and learners receive only public fields",
    async () => {
      const response = await call(`/admin/courses/${courseId}/publish`, "POST");
      assert.equal(response.status, 200);
      current = response.body;
      assert.equal(current.status, "published");
      assert.equal(Object.hasOwn(current.published!, "_academy"), false);
      const saved = (
        await admin.query("SELECT published FROM courses WHERE id=$1", [
          courseId,
        ])
      ).rows[0].published;
      assert.ok(publication(saved));
      assert.equal(saved.chapters[0].lessons[0].question_count, 1);
      assert.equal(
        saved._academy.lessons[lesson].questions[0].correct_answer,
        "SECRET_READING_KEY",
      );
      assert.equal(
        saved._academy.tests[testLesson].questions[0].correct_answer,
        "b",
      );
      assert.equal(
        (await call("/courses/rust-course", "GET", undefined, learner)).status,
        200,
      );
      const read = await call(`/lessons/${lesson}`, "GET", undefined, learner);
      assert.equal(read.status, 200);
      assert.equal(read.body.content.markdown, "Published text");
      assert.equal(
        JSON.stringify(read.body).includes("SECRET_READING_KEY"),
        false,
      );
      assert.equal(JSON.stringify(read.body).includes("_academy"), false);
      await adapt("lessons", "update", lesson, {
        content: {
          type: "reading",
          markdown: "Unpublished replacement",
          files: [],
        },
      });
      await adapt("questions", "update", question, {
        correct_answer: "NEW_PRIVATE_KEY",
      });
      assert.equal(
        (await call(`/lessons/${lesson}`, "GET", undefined, learner)).body
          .content.markdown,
        "Published text",
      );
      const again = (
        await admin.query("SELECT published FROM courses WHERE id=$1", [
          courseId,
        ])
      ).rows[0].published;
      assert.deepEqual(again, saved);
      current = (await call(`/admin/courses/${courseId}`)).body;
    },
  );
  await t.test(
    "draft visibility and membership settings take effect only at publication; unpublish retains history",
    async () => {
      // Conflicting visibility and members_only is rejected with 422
      const badVis = await call(`/admin/courses/${courseId}`, "PATCH", {
        base_updated_at: current.updated_at,
        visibility: "public",
        members_only: true,
      });
      assert.equal(badVis.status, 422);

      let r = await call(`/admin/courses/${courseId}`, "PATCH", {
        base_updated_at: current.updated_at,
        visibility: "member_only",
      });
      assert.equal(r.status, 200);
      assert.equal(r.body.draft.members_only, true);
      assert.equal(r.body.draft.visibility, "member_only");
      current = r.body;
      const beforePub = await call("/courses/rust-course", "GET", undefined, viewer);
      assert.equal(beforePub.status, 200);
      assert.equal(beforePub.body.visibility, "public");
      assert.equal(beforePub.body.access_locked, false);
      r = await call(`/admin/courses/${courseId}/publish`, "POST");
      assert.equal(r.status, 200);
      current = r.body;
      const afterPub = await call("/courses/rust-course", "GET", undefined, viewer);
      assert.equal(afterPub.status, 200);
      assert.equal(afterPub.body.visibility, "member_only");
      assert.equal(afterPub.body.access_locked, true);
      assert.ok(afterPub.body.chapters.every((ch: { status: string }) => ch.status === "locked"));
      const firstLessonId = afterPub.body.chapters[0].lessons[0].id;
      assert.equal(
        (await call(`/lessons/${firstLessonId}`, "GET", undefined, viewer)).body.error.code,
        "members_only",
      );
      assert.equal(
        (await call(`/admin/courses/${courseId}`, "DELETE")).body.error.code,
        "course_in_use",
      );
      const unpublish = await call(
        `/admin/courses/${courseId}/unpublish`,
        "POST",
      );
      assert.equal(unpublish.status, 200);
      current = unpublish.body;
      assert.equal(current.status, "hidden");
      assert.ok(current.published);
      assert.equal(
        (await call("/courses/rust-course", "GET", undefined, learner)).status,
        404,
      );
      const republish = await call(
        `/admin/courses/${courseId}/publish`,
        "POST",
      );
      assert.equal(republish.status, 200);
      current = republish.body;
    },
  );
  await t.test(
    "validation rejects malformed Unicode, unknown fields, duplicate identities and unsupported query shapes",
    async () => {
      assert.equal(
        (
          await call("/admin/tracks", "POST", {
            title: "Bad\\u0000",
            description: null,
            unknown: true,
          })
        ).status,
        422,
      );
      assert.equal(
        (
          await call("/admin/tracks", "POST", {
            title: "\0",
            description: null,
          })
        ).status,
        422,
      );
      assert.equal(
        (
          await call("/admin/tracks", "POST", {
            title: "\ud800",
            description: null,
          })
        ).status,
        422,
      );
      assert.equal((await call("/admin/courses?track=a&track=b")).status, 400);
      assert.equal((await call("/admin/courses?arbitrary=1")).status, 400);
      assert.equal(
        (await call(`/admin/courses/${courseId}/unpublish`, "POST", {})).status,
        400,
      );
      assert.equal(
        (await call(`/admin/courses/${courseId}/publish`, "POST", { arbitrary: 1 })).status,
        422,
      );
      assert.equal(
        (
          await call(`/admin/courses/${courseId}`, "PATCH", {
            base_updated_at: current.updated_at,
            cover_url: "javascript:alert(1)",
          })
        ).status,
        422,
      );
      assert.equal(
        (
          await call(`/admin/courses/${courseId}`, "PATCH", {
            base_updated_at: current.updated_at,
            chapters: [
              {
                id: ch,
                title: "Dup",
                lessons: [
                  { ...current.draft.chapters[0]!.lessons[0]!, id: ch },
                ],
              },
            ],
          })
        ).status,
        422,
      );
      assert.equal((await call("/admin/courses/not-a-uuid")).status, 404);
    },
  );
  await t.test(
    "generic structural/content edits preserve draft ownership and require republishing before learner changes",
    async () => {
      const created = await call("/admin/courses", "POST", {
        title: "Adapter course",
        slug: "adapter-course",
        track_key: track,
      });
      assert.equal(created.status, 201);
      const id = created.body.id,
        chapterId = randomUUID(),
        lessonId = randomUUID(),
        qid = randomUUID(),
        eid = randomUUID();
      await adapt("chapters", "create", null, {
        id: chapterId,
        course_id: id,
        title: "New chapter",
      });
      await adapt("chapters", "update", chapterId, {
        title: "Renamed chapter",
      });
      await adapt("lessons", "create", null, {
        id: lessonId,
        course_id: id,
        chapter_id: chapterId,
        title: "Code",
        kind: "quiz",
        content: { type: "quiz", intro: "Practice" },
      });
      await adapt("questions", "create", null, {
        id: qid,
        lesson_id: lessonId,
        prompt: "Code question",
        kind: "code",
      });
      await adapt("exercises", "create", null, {
        id: eid,
        lesson_id: lessonId,
        title: "Exercise",
        public_config: { question_id: qid },
        official_tests: [],
      });
      await adapt("exercises", "update", eid, { title: "Renamed exercise" });
      const secondCodeQuestion = randomUUID();
      await adapt("questions", "create", null, {
        id: secondCodeQuestion,
        lesson_id: lessonId,
        prompt: "Other code question",
        kind: "code",
      });
      await assert.rejects(
        adapt("exercises", "update", eid, {
          public_config: { question_id: secondCodeQuestion },
        }),
        (e: unknown) => (e as { code: string }).code === "id_conflict",
      );
      await assert.rejects(
        adapt("exercises", "update", eid, { public_config: {} }),
        (e: unknown) => (e as { code: string }).code === "id_conflict",
      );
      await adapt("questions", "delete", secondCodeQuestion, {});

      assert.equal(
        (await admin.query("SELECT title FROM exercises WHERE id=$1", [eid]))
          .rows[0].title,
        "Renamed exercise",
      );
      await assert.rejects(
        adapt("exercises", "update", eid, { cluster: "mainnet-beta" }),
        (e: unknown) => (e as { status: number }).status === 422,
      );
      await assert.rejects(
        adapt("exercises", "update", eid, {
          public_config: { question_id: testQuestion },
        }),
        (e: unknown) => (e as { code: string }).code === "id_conflict",
      );
      assert.equal(
        (await call(`/lessons/${lessonId}`, "GET", undefined, learner)).status,
        404,
      );
      await adapt("exercises", "delete", eid, {});
      await adapt("questions", "delete", qid, {});
      await adapt("lessons", "delete", lessonId, {});
      assert.equal(
        (
          await admin.query("SELECT visible FROM lessons WHERE id=$1", [
            lessonId,
          ])
        ).rows[0].visible,
        false,
      );
      await adapt("chapters", "delete", chapterId, {});
      assert.equal(
        (await call(`/admin/courses/${id}`)).body.draft.chapters.length,
        0,
      );
      assert.equal((await call(`/admin/courses/${id}`, "DELETE")).status, 204);
    },
  );
  await t.test(
    "private content changes increment pending state and invalid republish preserves last good publication",
    async () => {
      assert.equal(current.pending_changes, 0);
      const good = (
        await admin.query("SELECT published FROM courses WHERE id=$1", [
          courseId,
        ])
      ).rows[0].published;
      await adapt("lessons", "update", lesson, {
        content: {
          type: "reading",
          markdown: "Version after publish",
          files: [],
        },
      });
      let r = await call(`/admin/courses/${courseId}`);
      current = r.body;
      assert.equal(current.pending_changes, 1);
      r = await call(`/admin/courses/${courseId}`, "PATCH", {
        base_updated_at: current.updated_at,
        title: current.draft.title,
      });
      current = r.body;
      assert.equal(current.pending_changes, 1);
      await assert.rejects(
        adapt("lessons", "update", lesson, {
          content: { type: "video", video_url: "javascript:invalid" },
        }),
        (err: unknown) => (err as { code?: string }).code === "invalid_field",
      );
      await adapt("lessons", "update", lesson, { content: null });
      const rejected = await call(`/admin/courses/${courseId}/publish`, "POST");
      assert.equal(rejected.status, 422);
      assert.equal(rejected.body.error.code, "invalid_course");
      assert.deepEqual(
        (
          await admin.query("SELECT published FROM courses WHERE id=$1", [
            courseId,
          ])
        ).rows[0].published,
        good,
      );
      await adapt("lessons", "update", lesson, {
        content: { type: "reading", markdown: "Fixed content", files: [] },
      });
      r = await call(`/admin/courses/${courseId}/publish`, "POST");
      assert.equal(r.status, 200);
      current = r.body;
      assert.equal(current.pending_changes, 0);
    },
  );
  await t.test(
    "generic course projection supplies editable draft fields and atomic create settings",
    async () => {
      const created = await courseTableAdapter.mutate({
        db: runtime,
        actorId: actor,
        operation: "create",
        id: null,
        input: {
          title: "Generic draft",
          slug: "generic-course",
          track_key: track,
          certificate: false,
          description: "Generic settings",
        },
      });
      assert.equal((created!.draft as CourseDraft).certificate, false);
      const id = created!.id as string;
      const raw = (await admin.query("SELECT * FROM courses WHERE id=$1", [id]))
        .rows[0];
      const projected = projectCourseTableRow(raw);
      assert.equal(projected.title, "Generic draft");
      assert.equal(
        projected.base_updated_at,
        (created as { updated_at: string }).updated_at,
      );
      assert.equal(Object.hasOwn(projected, "published"), false);
      const updated = await courseTableAdapter.mutate({
        db: runtime,
        actorId: actor,
        operation: "update",
        id,
        input: {
          base_updated_at: projected.base_updated_at,
          title: "Edited generic draft",
        },
      });
      assert.equal(
        (updated!.draft as CourseDraft).title,
        "Edited generic draft",
      );
      await courseTableAdapter.mutate({
        db: runtime,
        actorId: actor,
        operation: "delete",
        id,
        input: null,
      });
    },
  );
  await t.test(
    "code publication pins the approved immutable exercise bundle and rejects missing or stale operator manifests",
    async () => {
      const chapterId = randomUUID(),
        lessonId = randomUUID(),
        qid = randomUUID(),
        eid = randomUUID();
      const created = await courseTableAdapter.mutate({
        db: runtime,
        actorId: actor,
        operation: "create",
        id: null,
        input: {
          title: "Code course",
          slug: "code-course",
          track_key: track,
          certificate: false,
          chapters: [
            {
              id: chapterId,
              title: "Code",
              lessons: [
                {
                  id: lessonId,
                  title: "Practice",
                  kind: "quiz",
                  visible: true,
                  duration_minutes: null,
                  question_count: null,
                },
              ],
            },
          ],
        },
      });
      const id = created!.id as string;
      await adapt("lessons", "update", lessonId, {
        content: { type: "quiz", intro: "Practice" },
      });
      await adapt("questions", "create", null, {
        id: qid,
        lesson_id: lessonId,
        prompt: "Run official checks",
        kind: "code",
      });
      await adapt("exercises", "create", null, {
        id: eid,
        lesson_id: lessonId,
        title: "Pinned exercise",
        public_config: { question_id: qid },
        official_tests: [],
      });
      const missing = await call(`/admin/courses/${id}/publish`, "POST");
      assert.equal(missing.status, 422);
      assert.equal(missing.body.error.code, "invalid_course");
      assert.equal(missing.body.error.field, `lessons.${lessonId}`);
      const official = [
        {
          name: "Fixture hidden test",
          expected: "PRIVATE_OFFICIAL_TEST_VALUE",
        },
      ];
      const program = "11111111111111111111111111111111";
      const config = {
        question_id: qid,
        title: "Ignored mutable title",
        description: "Local fixture only",
        program: { name: "System fixture", idl: {} },
        files: [
          {
            path: "client.ts",
            content: "export const fixture = 1",
            readonly: false,
            language: "typescript",
          },
          {
            path: "tests.spec.ts",
            content: "// public fixture tests",
            readonly: true,
            language: "typescript",
          },
        ],
        entry: "client.ts",
        test_files: ["tests.spec.ts"],
        tests: [{ name: "Fixture check" }],
        hints: [],
      };
      await adapt("exercises", "update", eid, {
        program_id: program,
        public_config: config,
        official_tests: official,
      });
      const programKey = "DSUC_PLAYGROUND_PROGRAM_ALLOWLIST",
        testKey = "DSUC_PLAYGROUND_TEST_DIGEST_ALLOWLIST";
      const oldProgram = process.env[programKey],
        oldTests = process.env[testKey];
      try {
        delete process.env[programKey];
        delete process.env[testKey];
        assert.equal(
          (await call(`/admin/courses/${id}/publish`, "POST")).status,
          422,
        );
        process.env[programKey] = program;
        process.env[testKey] = "0".repeat(64);
        assert.equal(
          (await call(`/admin/courses/${id}/publish`, "POST")).status,
          422,
        );
        process.env[testKey] = digest(official);
        const published = await call(`/admin/courses/${id}/publish`, "POST");
        assert.equal(published.status, 200);
        assert.equal(
          JSON.stringify(published.body).includes(
            "PRIVATE_OFFICIAL_TEST_VALUE",
          ),
          false,
        );
        const snapshot = (
          await admin.query("SELECT published FROM courses WHERE id=$1", [id])
        ).rows[0].published;
        const pinned = snapshot._academy.exercises[eid];
        assert.deepEqual(pinned.official_tests, official);
        assert.equal(pinned.public_config.title, "Pinned exercise");
        assert.equal(pinned.public_config.question_id, qid);
        assert.equal(
          snapshot._academy.lessons[lessonId].questions[0].test_count,
          1,
        );
        const learnerRead = await call(
          `/lessons/${lessonId}`,
          "GET",
          undefined,
          learner,
        );
        assert.equal(learnerRead.status, 200);
        assert.equal(
          JSON.stringify(learnerRead.body).includes(
            "PRIVATE_OFFICIAL_TEST_VALUE",
          ),
          false,
        );
        await adapt("exercises", "update", eid, {
          title: "Unpublished exercise title",
          official_tests: [{ name: "Changed private test" }],
        });
        assert.equal(
          (await call(`/admin/courses/${id}/publish`, "POST")).status,
          422,
        );
        const retained = (
          await admin.query("SELECT published FROM courses WHERE id=$1", [id])
        ).rows[0].published;
        assert.deepEqual(retained._academy.exercises[eid], pinned);
      } finally {
        if (oldProgram === undefined) delete process.env[programKey];
        else process.env[programKey] = oldProgram;
        if (oldTests === undefined) delete process.env[testKey];
        else process.env[testKey] = oldTests;
      }
    },
  );
  await t.test(
    "draft removals preserve published identities, progress and attempts; slug reservations cover live publications",
    async () => {
      await admin.query(
        "INSERT INTO lesson_progress(user_id,lesson_id) VALUES($1,$2)",
        [learner, lesson],
      );
      const attempt = (
        await call(`/tests/${testLesson}/attempts`, "POST", undefined, learner)
      ).body;
      assert.ok(attempt.id);
      const saved = await call(`/admin/courses/${courseId}`, "PATCH", {
        base_updated_at: current.updated_at,
        slug: "rust-new",
        chapters: [],
      });
      assert.equal(saved.status, 200);
      current = saved.body;
      assert.equal(
        (await call("/courses/rust-course", "GET", undefined, learner)).status,
        200,
      );
      assert.equal(
        (await admin.query("SELECT 1 FROM lessons WHERE id=$1", [lesson]))
          .rowCount,
        1,
      );
      assert.equal(
        (
          await admin.query(
            "SELECT 1 FROM lesson_progress WHERE lesson_id=$1",
            [lesson],
          )
        ).rowCount,
        1,
      );
      assert.equal(
        (
          await admin.query("SELECT 1 FROM test_attempts WHERE id=$1", [
            attempt.id,
          ])
        ).rowCount,
        1,
      );
      assert.equal(
        (
          await call("/admin/courses", "POST", {
            title: "Steal",
            slug: "rust-course",
            track_key: track,
          })
        ).body.error.code,
        "slug_taken",
      );
      await assert.rejects(
        adapt("questions", "delete", question, {}),
        (e: unknown) => (e as { code: string }).code === "content_retained",
      );
      assert.equal(
        (await call(`/admin/courses/${courseId}`, "DELETE")).status,
        409,
      );
    },
  );
  await t.test(
    "mutation and audit roll back together, and locked/demoted actors are rechecked from PostgreSQL",
    async () => {
      const count = Number(
        (await admin.query("SELECT count(*) FROM tracks")).rows[0].count,
      );
      await admin.query(
        `CREATE FUNCTION dsuc.test_reject_course_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF (NEW.table_name='tracks' AND NEW.after->>'title'='Reject audit') OR (NEW.table_name='courses' AND NEW.after->'draft'->>'title'='Reject course') THEN RAISE EXCEPTION 'reject test audit'; END IF; RETURN NEW; END $$`,
      );
      await admin.query(
        "CREATE TRIGGER test_reject_course_audit BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION dsuc.test_reject_course_audit()",
      );
      assert.equal(
        (
          await call("/admin/tracks", "POST", {
            title: "Reject audit",
            description: null,
          })
        ).status,
        500,
      );
      assert.equal(
        Number(
          (await admin.query("SELECT count(*) FROM tracks")).rows[0].count,
        ),
        count,
      );
      const rollbackChapter = randomUUID();
      const rejected = await call(`/admin/courses/${courseId}`, "PATCH", {
        base_updated_at: current.updated_at,
        title: "Reject course",
        chapters: [
          { id: rollbackChapter, title: "Atomic chapter", lessons: [] },
        ],
      });
      assert.equal(rejected.status, 500);
      assert.equal(
        (
          await admin.query("SELECT 1 FROM chapters WHERE id=$1", [
            rollbackChapter,
          ])
        ).rowCount,
        0,
      );
      assert.equal(
        (await call(`/admin/courses/${courseId}`)).body.updated_at,
        current.updated_at,
      );
      assert.notEqual(
        (
          await admin.query(
            "SELECT draft->>'title' AS title FROM courses WHERE id=$1",
            [courseId],
          )
        ).rows[0].title,
        "Reject course",
      );
      await admin.query("DROP TRIGGER test_reject_course_audit ON audit_log");
      await admin.query("DROP FUNCTION dsuc.test_reject_course_audit()");
      await admin.query(
        "UPDATE users SET status='locked',lock_reason='Test lock' WHERE id=$1",
        [actor],
      );
      assert.equal((await call("/admin/tracks")).status, 403);
      await assert.rejects(
        trackTableAdapter.mutate({
          db: runtime,
          actorId: actor,
          operation: "create",
          id: null,
          input: { title: "Forbidden", description: null },
        }),
        (e: unknown) => (e as { status: number }).status === 403,
      );
      await admin.query(
        "UPDATE users SET status='active',position=NULL WHERE id=$1",
        [actor],
      );
      await assert.rejects(
        trackTableAdapter.mutate({
          db: runtime,
          actorId: actor,
          operation: "create",
          id: null,
          input: { title: "Forbidden", description: null },
        }),
        (e: unknown) => (e as { status: number }).status === 403,
      );
      await admin.query("UPDATE users SET position='president' WHERE id=$1", [
        actor,
      ]);
      assert.ok(
        (
          await admin.query(
            "SELECT 1 FROM audit_log WHERE actor_user_id=$1 AND action='publish' AND table_name='courses'",
            [actor],
          )
        ).rowCount! > 0,
      );
    },
  );
});

test("pending change count treats one reorder as one move and projects every metadata field", () => {
  const a = randomUUID(),
    b = randomUUID(),
    c = randomUUID();
  const d: CourseDraft = {
    slug: "course",
    title: "Title",
    track_key: "track",
    description: "",
    cover_url: null,
    certificate: false,
    sequential: true,
    members_only: false,
    chapters: [
      {
        id: c,
        title: "Chapter",
        lessons: [
          {
            id: a,
            title: "A",
            kind: "reading",
            visible: false,
            duration_minutes: null,
            question_count: null,
          },
          {
            id: b,
            title: "B",
            kind: "reading",
            visible: false,
            duration_minutes: null,
            question_count: null,
          },
        ],
      },
    ],
  };
  const changed = structuredClone(d);
  changed.chapters[0]!.lessons.reverse();
  assert.equal(countChanges(d, changed), 1);
  changed.members_only = true;
  assert.equal(countChanges(d, changed), 2);
  assert.equal(countChanges(null, d), 1);
});
