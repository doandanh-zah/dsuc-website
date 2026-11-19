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

test("Domain adapters and membership badge hooks preserve dedicated workflows over HTTP", async (t) => {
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
    name = `domain_test_${randomUUID().replaceAll("-", "")}`;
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
        routes: createRouteRegistry(),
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
  const table = (name: string, id?: string) =>
    `/admin/tables/${name}${id ? "/" + encodeURIComponent(id) : ""}`;
  const manual = {
    name: "Integration badge",
    description: null,
    icon_url: null,
    icon: "award",
    tone: "blue",
    mode: "manual",
    conditions: [],
    award_existing: false,
    default_note: null,
    public: true,
    notify: false,
    hidden: false,
  };
  let track = "",
    course = "",
    chapter = "",
    lesson = "",
    quiz = "",
    question = "",
    exercise = "",
    testLesson = "",
    badge = "",
    award = "";
  await t.test(
    "registry exposes eleven validated resources and preserves generic authorization/whitelists",
    async () => {
      const schema = (await call("/admin/schema")).body;
      assert.equal(schema.tables.length, 11);
      for (const resource of schema.tables) {
        assert.ok(
          resource.fields.some((f: { editable: boolean }) => f.editable),
          resource.name,
        );
        for (const method of ["GET", "POST", "PATCH", "DELETE"]) {
          const path = table(
            resource.name,
            ["PATCH", "DELETE"].includes(method) ? randomUUID() : undefined,
          );
          assert.equal(
            (
              await call(
                path,
                method,
                method === "POST" || method === "PATCH" ? {} : undefined,
                null,
              )
            ).status,
            401,
          );
          assert.equal(
            (
              await call(
                path,
                method,
                method === "POST" || method === "PATCH" ? {} : undefined,
                viewer,
              )
            ).status,
            403,
          );
        }
        assert.equal((await call(table(resource.name), "GET")).status, 200);
      }
      const note = schema.tables
        .find((x: { name: string }) => x.name === "user_badges")
        .fields.find((f: { name: string }) => f.name === "note");
      assert.equal(note.required, false);
      assert.match(note.label, /awarding/);
      for (const name of [
        "users",
        "departments",
        "audit_log",
        "test_attempts",
        "courses;DROP TABLE users",
      ])
        assert.equal((await call(table(name))).status, 404);
    },
  );
  await t.test(
    "generic tracks and courses project editable inputs, enforce stale guards and audit atomically",
    async () => {
      let r = await call(table("tracks"), "POST", {
        title: "Integration track",
        description: null,
      });
      assert.equal(r.status, 201);
      track = r.body.key;
      assert.equal(
        (
          await call(table("tracks", track), "PATCH", {
            title: "Updated track",
          })
        ).status,
        200,
      );
      r = await call(table("courses"), "POST", {
        title: "Integration title",
        slug: "integration-course",
        track_key: track,
        certificate: false,
        sequential: false,
      });
      assert.equal(r.status, 201);
      course = r.body.id;
      let page = await call(
        table("courses") + "?q=Integration%20title&filter[certificate]=false",
      );
      assert.equal(page.status, 200);
      assert.equal(page.body.total, 1);
      const projected = page.body.items[0];
      assert.equal(projected.title, "Integration title");
      assert.ok(projected.base_updated_at);
      assert.equal(Object.hasOwn(projected, "draft"), false);
      assert.equal(Object.hasOwn(projected, "published"), false);
      r = await call(table("courses", course), "PATCH", {
        title: "Edited title",
        base_updated_at: projected.base_updated_at,
      });
      assert.equal(r.status, 200);
      assert.equal(
        (
          await call(table("courses", course), "PATCH", {
            title: "Stale",
            base_updated_at: projected.base_updated_at,
          })
        ).body.error.code,
        "stale_draft",
      );
      const before = (
        await admin.query(
          "SELECT count(*)::int AS n FROM audit_log WHERE table_name='courses' AND record_id=$1",
          [course],
        )
      ).rows[0].n;
      assert.equal(
        (
          await call(table("courses", course), "PATCH", {
            published: {},
            base_updated_at: r.body.updated_at,
          })
        ).status,
        422,
      );
      assert.equal(
        (
          await admin.query(
            "SELECT count(*)::int AS n FROM audit_log WHERE table_name='courses' AND record_id=$1",
            [course],
          )
        ).rows[0].n,
        before,
      );
      assert.equal(
        (await call(table("tracks", track), "DELETE")).body.error.code,
        "track_not_empty",
      );
      const disposable = await call(table("courses"), "POST", {
        title: "Delete",
        slug: "delete-course",
        track_key: track,
      });
      assert.equal(
        (await call(table("courses", disposable.body.id), "DELETE")).status,
        204,
      );
      const empty = await call(table("tracks"), "POST", {
        title: "Delete",
        description: null,
      });
      assert.equal(
        (await call(table("tracks", empty.body.key), "DELETE")).status,
        204,
      );
    },
  );
  await t.test(
    "generic Academy resource writes preserve ownership and immutable published facts",
    async () => {
      let r = await call(table("chapters"), "POST", {
        course_id: course,
        title: "Chapter",
      });
      assert.equal(r.status, 201);
      chapter = r.body.id;
      assert.equal(
        (
          await call(table("chapters", chapter), "PATCH", {
            title: "Updated chapter",
          })
        ).status,
        200,
      );
      r = await call(table("lessons"), "POST", {
        course_id: course,
        chapter_id: chapter,
        title: "Read",
        kind: "reading",
        visible: true,
        content: { type: "reading", markdown: "Published content", files: [] },
      });
      assert.equal(r.status, 201);
      lesson = r.body.id;
      r = await call(table("lessons"), "POST", {
        course_id: course,
        chapter_id: chapter,
        title: "Practice",
        kind: "quiz",
        visible: false,
      });
      assert.equal(r.status, 201);
      quiz = r.body.id;
      r = await call(table("questions"), "POST", {
        lesson_id: quiz,
        prompt: "Code",
        kind: "code",
        options: null,
        correct_answer: null,
      });
      assert.equal(r.status, 201);
      question = r.body.id;
      r = await call(table("exercises"), "POST", {
        lesson_id: quiz,
        title: "Practice program",
        program_id: "11111111111111111111111111111111",
        public_config: { question_id: question },
        official_tests: [],
      });
      assert.equal(r.status, 201);
      exercise = r.body.id;
      assert.equal(
        (
          await call(table("exercises", exercise), "PATCH", {
            title: "Updated practice",
          })
        ).status,
        200,
      );
      assert.equal(
        (await call(table("questions", question), "DELETE")).body.error.code,
        "record_in_use",
      );
      assert.equal(
        (
          await call(table("exercises", exercise), "PATCH", {
            lesson_id: lesson,
          })
        ).body.error.code,
        "id_conflict",
      );
      assert.equal(
        (
          await call(table("questions", question), "PATCH", {
            prompt: "Private updated prompt",
          })
        ).status,
        200,
      );
      r = await call(table("lessons"), "POST", {
        course_id: course,
        chapter_id: chapter,
        title: "Test",
        kind: "test",
        visible: false,
      });
      assert.equal(r.status, 201);
      testLesson = r.body.id;
      assert.equal(
        (await call(table("tests"), "POST", { id: testLesson })).body.error
          .code,
        "id_conflict",
      );
      assert.equal(
        (
          await call(table("tests", testLesson), "PATCH", {
            pass_percent: 80,
            is_final: true,
          })
        ).status,
        200,
      );
      assert.equal(
        (await call(table("tests", testLesson), "DELETE")).body.error.code,
        "record_in_use",
      );
      assert.equal(
        (
          await call(table("lessons", lesson), "PATCH", {
            course_id: randomUUID(),
          })
        ).body.error.code,
        "id_conflict",
      );
      assert.equal(
        (await call(`/admin/courses/${course}/publish`, "POST")).status,
        200,
      );
      const published = (
        await admin.query("SELECT published FROM courses WHERE id=$1", [course])
      ).rows[0].published;
      assert.equal(
        (
          await call(table("lessons", lesson), "PATCH", {
            content: { type: "reading", markdown: "Draft only", files: [] },
          })
        ).status,
        200,
      );
      assert.deepEqual(
        (
          await admin.query("SELECT published FROM courses WHERE id=$1", [
            course,
          ])
        ).rows[0].published,
        published,
      );
      assert.equal(
        (await call(table("courses", course), "DELETE")).status,
        409,
      );
      assert.equal(
        (await call(table("exercises", exercise), "DELETE")).status,
        204,
      );
      assert.equal(
        (await call(table("questions", question), "DELETE")).status,
        204,
      );
      assert.equal((await call(table("lessons", quiz), "DELETE")).status, 204);
      const extra = (
        await call(table("chapters"), "POST", {
          course_id: course,
          title: "Remove",
        })
      ).body.id;
      assert.equal(
        (await call(table("chapters", extra), "DELETE")).status,
        204,
      );
    },
  );
  await t.test(
    "generic badge awards return exact records while dedicated batch DTOs and immutable history remain intact",
    async () => {
      let r = await call(table("badges"), "POST", manual);
      assert.equal(r.status, 201);
      badge = r.body.id;
      assert.equal(
        (await call(table("badges", badge), "PATCH", { name: "Updated badge" }))
          .status,
        200,
      );
      const unused = (
        await call(table("badges"), "POST", { ...manual, name: "Delete badge" })
      ).body.id;
      assert.equal((await call(table("badges", unused), "DELETE")).status, 204);
      r = await call(table("user_badges"), "POST", {
        badge_id: badge,
        user_id: learner,
        note: "Manual",
      });
      assert.equal(r.status, 201);
      award = r.body.id;
      assert.ok(award);
      assert.equal(r.body.user_id, learner);
      assert.equal(r.body.revoked_at, null);
      assert.equal(Object.hasOwn(r.body, "event"), false);
      assert.equal(
        (
          await call(table("user_badges"), "POST", {
            badge_id: badge,
            user_id: learner,
            note: "Duplicate",
          })
        ).body.id,
        award,
      );
      assert.equal(
        (
          await call(table("user_badges", award), "PATCH", {
            note: "Rewrite history",
          })
        ).status,
        422,
      );
      assert.equal(
        (await call(table("user_badges", award), "DELETE")).body.error.code,
        "award_history_immutable",
      );
      const results = await Promise.all([
        call(table("user_badges", award), "PATCH", { reason: "Revoke" }),
        call(table("user_badges"), "POST", {
          badge_id: badge,
          user_id: learner,
          note: "Re-award",
        }),
      ]);
      assert.equal(results[0].status, 200);
      assert.equal(results[0].body.id, award);
      assert.ok(results[0].body.revoked_at);
      assert.equal(results[1].status, 201);
      const returned = (
        await admin.query("SELECT id FROM user_badges WHERE id=$1", [
          results[1].body.id,
        ])
      ).rows[0];
      assert.equal(returned.id, results[1].body.id);
      r = await call(`/admin/badges/${badge}/awards`, "POST", {
        user_ids: [viewer],
        note: "Dedicated",
      });
      assert.equal(r.status, 200);
      assert.deepEqual(Object.keys(r.body).sort(), [
        "awarded",
        "event",
        "skipped",
      ]);
      assert.equal(r.body.awarded[0], viewer);
      const row = (
        await admin.query(
          "SELECT id FROM user_badges WHERE badge_id=$1 AND user_id=$2 AND revoked_at IS NULL",
          [badge, viewer],
        )
      ).rows[0];
      r = await call(`/admin/badge-awards/${row.id}/revoke`, "POST", {
        reason: "Dedicated revoke",
      });
      assert.equal(r.status, 200);
      assert.equal(r.body.type, "revoke");
      assert.equal(Object.hasOwn(r.body, "user_id"), false);
      assert.equal((await call(table("badges", badge), "DELETE")).status, 409);
    },
  );
  await t.test(
    "membership and unlock reconcile automatic awards atomically without regranting explicit revocations",
    async () => {
      const auto = (
        await call(table("badges"), "POST", {
          ...manual,
          name: "Role automation",
          mode: "auto",
          conditions: [{ type: "has_role", role: "member" }],
        })
      ).body.id;
      assert.ok(auto);
      assert.equal(
        (await call(`/admin/users/${viewer}`, "PATCH", { role: "member" }))
          .status,
        200,
      );
      const earned = (
        await admin.query(
          "SELECT id FROM user_badges WHERE user_id=$1 AND badge_id=$2",
          [viewer, auto],
        )
      ).rows[0];
      assert.ok(earned);
      assert.equal(
        (
          await admin.query(
            "SELECT actor_source,actor_user_id FROM audit_log WHERE table_name='user_badges' AND record_id=$1",
            [earned.id],
          )
        ).rows[0].actor_source,
        "system",
      );
      assert.equal(
        (
          await call(table("user_badges", earned.id), "PATCH", {
            reason: "Explicit",
          })
        ).status,
        200,
      );
      await call(`/admin/users/${viewer}/lock`, "POST", { reason: "Lock" });
      await call(`/admin/users/${viewer}/unlock`, "POST", { note: null });
      await call(`/admin/users/${viewer}`, "PATCH", {
        note: "Reconcile again",
      });
      assert.equal(
        (
          await admin.query(
            "SELECT count(*)::int AS n FROM user_badges WHERE user_id=$1 AND badge_id=$2",
            [viewer, auto],
          )
        ).rows[0].n,
        1,
      );
      const unlockBadge = (
        await call(table("badges"), "POST", {
          ...manual,
          name: "Unlock automation",
          mode: "auto",
          conditions: [{ type: "has_role", role: "mentor" }],
        })
      ).body.id;
      await call(`/admin/users/${learner}/lock`, "POST", { reason: "Hold" });
      await call(`/admin/users/${learner}`, "PATCH", { role: "mentor" });
      assert.equal(
        (
          await admin.query(
            "SELECT count(*)::int AS n FROM user_badges WHERE user_id=$1 AND badge_id=$2",
            [learner, unlockBadge],
          )
        ).rows[0].n,
        0,
      );
      assert.equal(
        (await call(`/admin/users/${learner}/unlock`, "POST", { note: null }))
          .status,
        200,
      );
      assert.equal(
        (
          await admin.query(
            "SELECT count(*)::int AS n FROM user_badges WHERE user_id=$1 AND badge_id=$2",
            [learner, unlockBadge],
          )
        ).rows[0].n,
        1,
      );
    },
  );
  await t.test(
    "a membership transaction queued before badge creation uses the actual audit transition time",
    async () => {
      const candidate = randomUUID(),
        auto = randomUUID();
      await admin.query("INSERT INTO users(id,privy_did) VALUES($1,$2)", [
        candidate,
        `did:privy:queued-${candidate}`,
      ]);
      const locker = await admin.connect();
      let pending: ReturnType<typeof call> | undefined;
      try {
        await locker.query("BEGIN");
        await locker.query(
          "SELECT pg_advisory_xact_lock(hashtextextended('dsuc:membership',0))",
        );
        pending = call(`/admin/users/${candidate}`, "PATCH", {
          role: "member",
        });
        let waiting = false;
        for (let n = 0; n < 100; n++) {
          if (
            (
              await admin.query(
                "SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND wait_event='advisory'",
              )
            ).rowCount
          ) {
            waiting = true;
            break;
          }
          await new Promise((r) => setTimeout(r, 10));
        }
        assert.ok(waiting, "Membership request must be waiting on the lock");
        const baseline = (
          await locker.query("SELECT clock_timestamp() AS at")
        ).rows[0].at.toISOString();
        await locker.query(
          "INSERT INTO badges(id,name,icon,tone,mode,conditions) VALUES($1,'Queued baseline','award','blue','auto',$2::jsonb)",
          [auto, JSON.stringify([{ type: "has_role", role: "member" }])],
        );
        await locker.query(
          "INSERT INTO audit_log(actor_user_id,action,table_name,record_id,before,after,created_at) VALUES($1,'create','badges',$2,NULL,$3::jsonb,clock_timestamp())",
          [actor, auto, JSON.stringify({ _auto_since: baseline })],
        );
        await locker.query("COMMIT");
        const result = await pending;
        assert.equal(result.status, 200);
        assert.equal(
          (
            await admin.query(
              "SELECT count(*)::int AS n FROM user_badges WHERE user_id=$1 AND badge_id=$2",
              [candidate, auto],
            )
          ).rows[0].n,
          1,
        );
      } finally {
        await locker.query("ROLLBACK");
        locker.release();
        if (pending) await pending;
      }
    },
  );
  await t.test(
    "a reconciliation history failure rolls back membership, user audit and the automatic award",
    async () => {
      const candidate = randomUUID();
      await admin.query("INSERT INTO users(id,privy_did) VALUES($1,$2)", [
        candidate,
        `did:privy:rollback-${candidate}`,
      ]);
      await admin.query(
        "CREATE FUNCTION dsuc.integration_fail_auto() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.event_type='auto' THEN RAISE EXCEPTION 'fixture failure'; END IF; RETURN NEW; END $$",
      );
      await admin.query(
        "CREATE TRIGGER integration_fail_auto BEFORE INSERT ON badge_award_events FOR EACH ROW EXECUTE FUNCTION dsuc.integration_fail_auto()",
      );
      try {
        assert.equal(
          (await call(`/admin/users/${candidate}`, "PATCH", { role: "member" }))
            .status,
          500,
        );
        assert.equal(
          (await admin.query("SELECT role FROM users WHERE id=$1", [candidate]))
            .rows[0].role,
          "community",
        );
        assert.equal(
          (
            await admin.query(
              "SELECT count(*)::int AS n FROM audit_log WHERE table_name='users' AND record_id=$1",
              [candidate],
            )
          ).rows[0].n,
          0,
        );
        assert.equal(
          (
            await admin.query(
              "SELECT count(*)::int AS n FROM user_badges WHERE user_id=$1",
              [candidate],
            )
          ).rows[0].n,
          0,
        );
      } finally {
        await admin.query(
          "DROP TRIGGER integration_fail_auto ON badge_award_events",
        );
        await admin.query("DROP FUNCTION dsuc.integration_fail_auto()");
      }
    },
  );
  await t.test(
    "Academy completion and automatic badge history commit together or roll back together",
    async () => {
      const auto = (
        await call(table("badges"), "POST", {
          ...manual,
          name: "Academy completion",
          mode: "auto",
          conditions: [
            { type: "lessons_completed", count: 1 },
            { type: "course_completed", course: "integration-course" },
          ],
        })
      ).body.id;
      await admin.query(
        "CREATE FUNCTION dsuc.integration_fail_learning() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.event_type='auto' THEN RAISE EXCEPTION 'fixture history failure'; END IF; RETURN NEW; END $$",
      );
      await admin.query(
        "CREATE TRIGGER integration_fail_learning BEFORE INSERT ON badge_award_events FOR EACH ROW EXECUTE FUNCTION dsuc.integration_fail_learning()",
      );
      try {
        assert.equal(
          (
            await call(
              `/lessons/${lesson}/complete`,
              "POST",
              undefined,
              learner,
            )
          ).status,
          500,
        );
        assert.equal(
          (
            await admin.query(
              "SELECT count(*)::int AS n FROM lesson_progress WHERE user_id=$1 AND lesson_id=$2",
              [learner, lesson],
            )
          ).rows[0].n,
          0,
        );
        assert.equal(
          (
            await admin.query(
              "SELECT count(*)::int AS n FROM user_badges WHERE user_id=$1 AND badge_id=$2",
              [learner, auto],
            )
          ).rows[0].n,
          0,
        );
        assert.equal(
          (
            await admin.query(
              "SELECT count(*)::int AS n FROM audit_log WHERE table_name='user_badges' AND after->>'user_id'=$1 AND after->>'badge_id'=$2",
              [learner, auto],
            )
          ).rows[0].n,
          0,
        );
      } finally {
        await admin.query(
          "DROP TRIGGER integration_fail_learning ON badge_award_events",
        );
        await admin.query("DROP FUNCTION dsuc.integration_fail_learning()");
      }
      assert.equal(
        (await call(`/lessons/${lesson}/complete`, "POST", undefined, learner))
          .status,
        200,
      );
      const earned = (
        await admin.query(
          "SELECT id FROM user_badges WHERE user_id=$1 AND badge_id=$2",
          [learner, auto],
        )
      ).rows[0];
      assert.ok(earned);
      assert.equal(
        (
          await admin.query(
            "SELECT count(*)::int AS n FROM audit_log WHERE table_name='user_badges' AND record_id=$1 AND actor_source='system'",
            [earned.id],
          )
        ).rows[0].n,
        1,
      );
    },
  );
  await t.test(
    "expired-attempt grading reconciles before an intentional committed Academy error",
    async () => {
      assert.equal(
        (
          await call(table("questions"), "POST", {
            lesson_id: testLesson,
            prompt: "A test",
            kind: "text",
            correct_answer: "answer",
          })
        ).status,
        201,
      );
      assert.equal(
        (
          await call(table("tests", testLesson), "PATCH", {
            max_attempts: 1,
            cooldown_minutes: 0,
            pass_percent: 0,
            is_final: true,
          })
        ).status,
        200,
      );
      assert.equal(
        (await call(table("lessons", testLesson), "PATCH", { visible: true }))
          .status,
        200,
      );
      assert.equal(
        (await call(`/admin/courses/${course}/publish`, "POST")).status,
        200,
      );
      const auto = (
        await call(table("badges"), "POST", {
          ...manual,
          name: "Expired completion",
          mode: "auto",
          conditions: [{ type: "lessons_completed", count: 2 }],
        })
      ).body.id;
      const started = await call(
        `/tests/${testLesson}/attempts`,
        "POST",
        undefined,
        learner,
      );
      assert.equal(started.status, 200);
      await admin.query(
        "UPDATE test_attempts SET started_at=clock_timestamp()-interval '1 hour',expires_at=clock_timestamp()-interval '1 millisecond' WHERE id=$1",
        [started.body.attempt_id ?? started.body.id],
      );
      const rejected = await call(
        `/tests/${testLesson}/attempts`,
        "POST",
        undefined,
        learner,
      );
      assert.equal(rejected.status, 409);
      assert.equal(rejected.body.error.code, "no_attempts_left");
      assert.equal(
        (
          await admin.query(
            "SELECT count(*)::int AS n FROM user_badges WHERE user_id=$1 AND badge_id=$2",
            [learner, auto],
          )
        ).rows[0].n,
        1,
      );
      assert.ok(
        (
          await admin.query(
            "SELECT submitted_at FROM test_attempts WHERE id=$1",
            [started.body.attempt_id ?? started.body.id],
          )
        ).rows[0].submitted_at,
      );
    },
  );
  await t.test(
    "generic homepage mutations use the same content validation and audited CRUD",
    async () => {
      for (const [name, input, patch] of [
        [
          "site_stats",
          {
            value: "1",
            label_vi: "Một",
            label_en: "One",
            sort_order: 1,
            visible: true,
          },
          { value: "2" },
        ],
        [
          "partners",
          {
            name: "Partner",
            logo_url: "https://example.invalid/logo.png",
            url: "https://example.invalid",
            sort_order: 1,
            visible: true,
          },
          { name: "Updated partner" },
        ],
      ] as const) {
        const created = await call(table(name), "POST", input);
        assert.equal(created.status, 201);
        assert.equal(
          (await call(table(name, created.body.id), "PATCH", patch)).status,
          200,
        );
        assert.equal(
          (await call(table(name, created.body.id), "DELETE")).status,
          204,
        );
        assert.deepEqual(
          (
            await admin.query(
              "SELECT action FROM audit_log WHERE table_name=$1 AND record_id=$2 ORDER BY created_at,id",
              [name, created.body.id],
            )
          ).rows.map((r) => r.action),
          ["create", "update", "delete"],
        );
      }
      assert.equal(
        (
          await call(table("tracks"), "POST", {
            title: "Blank optional description",
          })
        ).status,
        201,
      );
      assert.equal(
        (
          await call("/admin/tracks", "POST", {
            title: "Dedicated still requires description",
          })
        ).status,
        422,
      );
    },
  );
});
