import { test } from "node:test";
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
import { handleBadges } from "./routes/badges.ts";
import {
  reconcileForUser,
  reconcileAutomaticBadges,
} from "./features/admin-badges/service.ts";
import {
  badgesTableAdapter,
  userBadgesTableAdapter,
} from "./features/admin-badges/table-adapter.ts";
import type { BadgeInput } from "./features/admin-badges/validation.ts";
import type { Publication } from "./features/academy/model.ts";
test("Badge HTTP and automatic grants use restricted PostgreSQL, immutable snapshots and audited transactions", async (t) => {
  if (!process.env.DATABASE_URL) {
    t.skip("DATABASE_URL missing");
    return;
  }
  const url = new URL(process.env.DATABASE_URL);
  assert.ok(
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname),
    "Only disposable loopback databases permitted",
  );
  url.search = "";
  const administrative = makePool(),
    name = `badges_test_${randomUUID().replaceAll("-", "")}`;
  const inheritedLocale = (
    await administrative.query<{ lc_ctype: string }>(
      "SELECT datctype AS lc_ctype FROM pg_database WHERE datname=current_database()",
    )
  ).rows[0]!.lc_ctype;
  const locale = ["C", "POSIX"].includes(inheritedLocale)
    ? process.platform === "darwin"
      ? "en_US.UTF-8"
      : "C.UTF-8"
    : inheritedLocale;
  const quotedLocale = "'" + locale.replaceAll("'", "''") + "'";
  await administrative.query(
    `CREATE DATABASE ${name} TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE ${quotedLocale}`,
  );
  url.pathname = `/${name}`;
  const fixture = makePool(url.toString());
  let runtime: pg.Pool | undefined;
  t.after(async () => {
    try {
      await runtime?.end();
      await fixture.end();
      await administrative.query(`DROP DATABASE ${name}`);
    } finally {
      await administrative.end();
    }
  });
  const migration = spawnSync(
    process.env.SUPABASE_CLI_PATH ?? "supabase",
    ["db", "push", `--remote=${url}`, "--skip-vault", "--yes"],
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
    "Actual canonical CLI must initialize own UUID database",
  );
  runtime = new pg.Pool({
    connectionString: url.toString(),
    options: "-c role=dsuc_api -c search_path=dsuc,pg_catalog,pg_temp",
    max: 10,
    connectionTimeoutMillis: 5000,
  });
  assert.equal(
    (await runtime.query("SELECT current_user AS name")).rows[0].name,
    "dsuc_api",
  );
  const admin = randomUUID(),
    otherAdmin = randomUUID(),
    viewer = randomUUID(),
    other = randomUUID(),
    legacy = randomUUID();
  for (const [id, role, position] of [
    [admin, "member", "president"],
    [otherAdmin, "member", "vice_president"],
    [viewer, "community", null],
    [other, "member", null],
    [legacy, "member", null],
  ] as const)
    await fixture.query(
      "INSERT INTO users(id,privy_did,display_name,email,role,position,created_at) VALUES($1,$2,$3,$4,$5,$6,now()-interval '1 year')",
      [
        id,
        `did:privy:badge-${id}`,
        `Name ${id}`,
        `${id}@private.invalid`,
        role,
        position,
      ],
    );
  const ignore = async () => false;
  // This domain matrix models spaced user actions; burst policy has dedicated HTTP tests.
  let requestTime = 0;
  const server = createServer(
    createApp(
      runtime,
      {
        corsOrigins: new Set(),
        accounts: createAccountStore(runtime),
        identity: {
          async verify(token) {
            if (![admin, otherAdmin, viewer, other, legacy].includes(token))
              throw new InvalidSessionError("Unknown fixture");
            return {
              did: `did:privy:badge-${token}`,
              email: null,
              embeddedSolanaAddress: null,
              frozen: false,
            };
          },
        },
      },
      {
        database: runtime,
        hardening: { rateLimit: { now: () => requestTime } },
        routes: createRouteRegistry({
          badges: handleBadges,
          profile: ignore,
          members: ignore,
          publicContent: ignore,
          academy: ignore,
          adminUsers: ignore,
          adminCourses: ignore,
          playground: ignore,
        }),
      },
    ),
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    server.closeAllConnections();
    server.close();
    await once(server, "close");
  });
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  async function req(
    path: string,
    method = "GET",
    body?: unknown,
    token: string | null = admin,
  ) {
    requestTime += 1000;
    const r = await fetch(base + path, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const raw = await r.text();
    return { status: r.status, body: raw ? JSON.parse(raw) : null, raw };
  }
  const input = (overrides: Partial<BadgeInput> = {}): BadgeInput => ({
    name: "Huy hiệu",
    description: "Description",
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
    ...overrides,
  });
  let badge = "",
    awardId = "";
  await t.test(
    "all ten operations reject missing/nonadmin tokens and locked accounts",
    async () => {
      const routes: [
        [string, string, unknown?],
        ...[string, string, unknown?][],
      ] = [
        ["/me/badges", "GET"],
        ["/admin/badges", "GET"],
        ["/admin/badges", "POST", input()],
        [`/admin/badges/${randomUUID()}`, "GET"],
        [`/admin/badges/${randomUUID()}`, "PATCH", {}],
        [`/admin/badges/${randomUUID()}`, "DELETE"],
        [`/admin/badges/${randomUUID()}/holders`, "GET"],
        [
          `/admin/badges/${randomUUID()}/awards`,
          "POST",
          { user_ids: [viewer], note: "Award" },
        ],
        ["/admin/badge-awards", "GET"],
        [
          `/admin/badge-awards/${randomUUID()}/revoke`,
          "POST",
          { reason: "Reason" },
        ],
      ];
      for (const [path, method, body] of routes) {
        assert.equal((await req(path, method, body, null)).status, 401);
        if (path !== "/me/badges")
          assert.equal((await req(path, method, body, viewer)).status, 403);
      }
      await fixture.query("UPDATE users SET status='locked' WHERE id=$1", [
        otherAdmin,
      ]);
      assert.equal(
        (await req("/admin/badges", "GET", undefined, otherAdmin)).status,
        403,
      );
      await fixture.query("UPDATE users SET status='active' WHERE id=$1", [
        otherAdmin,
      ]);
    },
  );
  await t.test(
    "validated CRUD whitelists fields, rejects unsafe icon and preserves partial patch",
    async () => {
      assert.equal(
        (await req("/admin/badges", "POST", { ...input(), holders_count: 99 }))
          .status,
        422,
      );
      assert.equal(
        (
          await req(
            "/admin/badges",
            "POST",
            input({ icon_url: "https://example.invalid/icon.SVG?x=1" }),
          )
        ).status,
        422,
      );
      assert.equal(
        (
          await req(
            "/admin/badges",
            "POST",
            input({ mode: "auto", conditions: [] }),
          )
        ).status,
        422,
      );
      assert.equal(
        (await req("/admin/badges", "POST", input({ name: "\ud800" }))).status,
        422,
      );
      const r = await req("/admin/badges", "POST", input());
      assert.equal(r.status, 201);
      badge = r.body.id;
      assert.equal(r.body.eligible_count, null);
      assert.equal(r.body.holders_count, 0);
      assert.equal(r.body.notify, false);
      const patch = await req(`/admin/badges/${badge}`, "PATCH", {
        name: "Renamed",
        tone: "gold",
      });
      assert.equal(patch.status, 200);
      assert.equal(patch.body.description, "Description");
      assert.equal(patch.body.tone, "gold");
      assert.equal((await req(`/admin/badges/${badge}`)).body.name, "Renamed");
      assert.ok(
        (await req("/admin/badges")).body.items.some(
          (b: { id: string }) => b.id === badge,
        ),
      );
    },
  );
  await t.test(
    "manual awards deduplicate, skip holders and atomically snapshot history",
    async () => {
      const r = await req(`/admin/badges/${badge}/awards`, "POST", {
        user_ids: [viewer, other, viewer],
        note: "First award",
      });
      assert.equal(r.status, 200);
      assert.deepEqual(new Set(r.body.awarded), new Set([viewer, other]));
      assert.equal(r.body.event.recipients.length, 2);
      assert.equal(r.body.event.badge.name, "Renamed");
      assert.equal(r.body.event.actor.id, admin);
      assert.equal(Object.hasOwn(r.body.event.badge, "actor_snapshot"), false);
      const h = await req(`/admin/badges/${badge}/holders`);
      assert.equal(h.status, 200);
      assert.equal(h.body.items.length, 2);
      awardId = h.body.items.find(
        (h: {
          user: {
            id: string;
          };
        }) => h.user.id === viewer,
      ).award_id;
      const again = await req(`/admin/badges/${badge}/awards`, "POST", {
        user_ids: [viewer],
        note: "Duplicate",
      });
      assert.deepEqual(again.body.awarded, []);
      assert.equal(again.body.event, null);
      assert.deepEqual(again.body.skipped, [viewer]);
      await req(`/admin/badges/${badge}`, "PATCH", { name: "Changed later" });
      await fixture.query(
        "UPDATE users SET display_name='Changed actor' WHERE id=$1",
        [admin],
      );
      const history = await req(`/admin/badge-awards?badge=${badge}`);
      assert.equal(history.body.items[0].badge.name, "Renamed");
      assert.notEqual(
        history.body.items[0].actor.display_name,
        "Changed actor",
      );
      assert.equal(
        (
          await fixture.query(
            "SELECT count(*)::int AS n FROM audit_log WHERE table_name='user_badges' AND action='award' AND after->>'badge_id'=$1",
            [badge],
          )
        ).rows[0].n,
        2,
      );
    },
  );
  await t.test(
    "private/hidden owner visibility and public DTO prevent IDOR and identity leaks",
    async () => {
      const privateBadge = (
        await req(
          "/admin/badges",
          "POST",
          input({ name: "Private", public: false, hidden: true }),
        )
      ).body.id;
      assert.equal(
        (
          await req(`/admin/badges/${privateBadge}/awards`, "POST", {
            user_ids: [viewer],
            note: "Hidden",
          })
        ).status,
        409,
      );
      await req(`/admin/badges/${privateBadge}`, "PATCH", { hidden: false });
      await req(`/admin/badges/${privateBadge}/awards`, "POST", {
        user_ids: [viewer],
        note: "Private",
      });
      await req(`/admin/badges/${privateBadge}`, "PATCH", { hidden: true });
      const owner = await req("/me/badges", "GET", undefined, viewer);
      assert.equal(owner.status, 200);
      assert.ok(
        owner.body.some(
          (b: { id: string; earned_at: string | null }) =>
            b.id === privateBadge && b.earned_at,
        ),
      );
      assert.equal(owner.raw.includes("private.invalid"), false);
      assert.equal(owner.raw.includes("privy"), false);
      assert.ok(!Object.hasOwn(owner.body[0], "tone"));
      const stranger = await req("/me/badges", "GET", undefined, other);
      assert.ok(
        !stranger.body.some((b: { id: string }) => b.id === privateBadge),
      );
      assert.equal(
        (await req(`/me/badges?user_id=${viewer}`, "GET", undefined, other))
          .status,
        400,
      );
    },
  );
  await t.test(
    "concurrent award/revoke cannot duplicate active grants or mutate prior events",
    async () => {
      const b = (
        await req("/admin/badges", "POST", input({ name: "Concurrent" }))
      ).body.id;
      const results = await Promise.all(
        [admin, otherAdmin].map((token) =>
          req(
            `/admin/badges/${b}/awards`,
            "POST",
            { user_ids: [viewer], note: "Concurrent" },
            token,
          ),
        ),
      );
      assert.deepEqual(
        results.map((r) => r.status),
        [200, 200],
      );
      assert.equal(
        results.reduce((n, r) => n + r.body.awarded.length, 0),
        1,
      );
      const id = (await req(`/admin/badges/${b}/holders`)).body.items[0]
        .award_id;
      const revoked = await Promise.all(
        [admin, otherAdmin].map((token) =>
          req(
            `/admin/badge-awards/${id}/revoke`,
            "POST",
            { reason: "Revoke once" },
            token,
          ),
        ),
      );
      assert.deepEqual(revoked.map((r) => r.status).sort(), [200, 409]);
      assert.equal(
        (
          await fixture.query(
            "SELECT count(*)::int AS n FROM badge_award_events WHERE badge_id=$1",
            [b],
          )
        ).rows[0].n,
        2,
      );
      assert.equal(
        (await req(`/admin/badges/${b}`, "DELETE")).body.error.code,
        "badge_has_holders",
      );
      const client = await runtime!.connect();
      try {
        await client.query("BEGIN");
        await assert.rejects(
          client.query(
            "UPDATE badge_award_events SET note='tampered' WHERE badge_id=$1",
            [b],
          ),
          (e) =>
            (
              e as {
                code: string;
              }
            ).code === "42501",
        );
      } finally {
        await client.query("ROLLBACK");
        client.release();
      }
    },
  );
  await t.test(
    "audit/event failure rolls back a real grant and unknown recipients do not partially award",
    async () => {
      const b = (
        await req("/admin/badges", "POST", input({ name: "Rollback" }))
      ).body.id;
      assert.equal(
        (
          await req(`/admin/badges/${b}/awards`, "POST", {
            user_ids: [viewer, randomUUID()],
            note: "Must rollback",
          })
        ).status,
        404,
      );
      assert.equal(
        (await req(`/admin/badges/${b}/holders`)).body.items.length,
        0,
      );
      await fixture.query(
        "ALTER TABLE badge_award_events ADD CONSTRAINT test_badge_event_failure CHECK(note <> 'Event failure') NOT VALID",
      );
      try {
        assert.equal(
          (
            await req(`/admin/badges/${b}/awards`, "POST", {
              user_ids: [viewer],
              note: "Event failure",
            })
          ).status,
          500,
        );
      } finally {
        await fixture.query(
          "ALTER TABLE badge_award_events DROP CONSTRAINT test_badge_event_failure",
        );
      }
      assert.equal(
        (await req(`/admin/badges/${b}/holders`)).body.items.length,
        0,
      );
      assert.equal(
        (
          await fixture.query(
            "SELECT count(*)::int AS n FROM audit_log WHERE table_name='user_badges' AND after->>'badge_id'=$1",
            [b],
          )
        ).rows[0].n,
        0,
      );
      await fixture.query(
        "ALTER TABLE audit_log ADD CONSTRAINT test_badge_audit_failure CHECK(action <> 'award') NOT VALID",
      );
      try {
        assert.equal(
          (
            await req(`/admin/badges/${b}/awards`, "POST", {
              user_ids: [viewer],
              note: "Must rollback",
            })
          ).status,
          500,
        );
      } finally {
        await fixture.query(
          "ALTER TABLE audit_log DROP CONSTRAINT test_badge_audit_failure",
        );
      }
      assert.equal(
        (await req(`/admin/badges/${b}/holders`)).body.items.length,
        0,
      );
      assert.equal(
        (
          await fixture.query(
            "SELECT count(*)::int AS n FROM badge_award_events WHERE badge_id=$1",
            [b],
          )
        ).rows[0].n,
        0,
      );
    },
  );
  await t.test(
    "member days derive continuous audited membership and never account creation",
    async () => {
      const b = (
        await req(
          "/admin/badges",
          "POST",
          input({
            name: "Membership",
            mode: "auto",
            conditions: [{ type: "member_days", days: 30 }],
            award_existing: true,
          }),
        )
      ).body.id;
      assert.equal((await req(`/admin/badges/${b}`)).body.eligible_count, 0);
      assert.equal(
        (await req(`/admin/badges/${b}/holders`)).body.items.length,
        0,
      );
      await fixture.query(
        `INSERT INTO audit_log(actor_user_id,action,table_name,record_id,before,after,created_at) VALUES($1,'approve','users',$2,'{"role":"community"}','{"role":"member"}',now()-interval '60 days'),($1,'update','users',$2,'{"role":"member"}','{"role":"mentor"}',now()-interval '35 days')`,
        [admin, other],
      );
      await fixture.query("UPDATE users SET role='mentor' WHERE id=$1", [
        other,
      ]);
      const saved = await req(`/admin/badges/${b}`, "PATCH", {
        name: "Membership updated",
      });
      assert.equal(saved.body.eligible_count, 1);
      const h = (await req(`/admin/badges/${b}/holders`)).body.items;
      assert.equal(h.length, 1);
      assert.equal(h[0].user.id, other);
      assert.ok(
        !(await req("/me/badges", "GET", undefined, legacy)).body.find(
          (b: { id: string; earned_at: string | null }) =>
            b.id === saved.body.id,
        )?.earned_at,
      );
      const membershipHistory = (
        await req(`/admin/badge-awards?badge=${b}&type=auto`)
      ).body.items;
      assert.equal(membershipHistory.length, 1);
      assert.equal(membershipHistory[0].actor, null);
      const automatedAudit = (
        await fixture.query(
          "SELECT actor_user_id,actor_source,after->>'source' AS source FROM audit_log WHERE table_name='user_badges' AND after->>'badge_id'=$1",
          [b],
        )
      ).rows;
      assert.deepEqual(automatedAudit, [
        {
          actor_user_id: null,
          actor_source: "system",
          source: "badge_automation",
        },
      ]);
      await fixture.query(
        `INSERT INTO audit_log(actor_user_id,action,table_name,record_id,before,after,created_at) VALUES($1,'update','users',$2,'{"role":"mentor"}','{"role":"community"}',now()-interval '1 hour'),($1,'approve','users',$2,'{"role":"community"}','{"role":"member"}',now())`,
        [admin, other],
      );
      await fixture.query("UPDATE users SET role='member' WHERE id=$1", [
        other,
      ]);
      assert.equal(
        (await req(`/admin/badges/${b}`)).body.eligible_count,
        0,
        "Leaving approved roles resets the membership clock",
      );
    },
  );
  await t.test(
    "award_existing false needs a new qualifying server event; revoke suppresses auto regrant",
    async () => {
      const b = (
        await req(
          "/admin/badges",
          "POST",
          input({
            name: "New members",
            mode: "auto",
            conditions: [{ type: "has_role", role: "member" }],
            award_existing: false,
          }),
        )
      ).body.id;
      assert.equal(
        (await req("/me/badges", "GET", undefined, legacy)).body.find(
          (item: { id: string }) => item.id === b,
        ).earned_at,
        null,
      );
      await fixture.query(
        `INSERT INTO audit_log(actor_user_id,action,table_name,record_id,before,after) VALUES($1,'approve','users',$2,'{"role":"community"}','{"role":"member"}')`,
        [admin, viewer],
      );
      await fixture.query("UPDATE users SET role='member' WHERE id=$1", [
        viewer,
      ]);
      const owner = await req("/me/badges", "GET", undefined, viewer);
      assert.ok(
        owner.body.find((item: { id: string }) => item.id === b).earned_at,
      );
      const h = (await req(`/admin/badges/${b}/holders`)).body.items;
      assert.equal(h.length, 1);
      assert.equal(
        (
          await req(`/admin/badge-awards/${h[0].award_id}/revoke`, "POST", {
            reason: "Explicit admin decision",
          })
        ).status,
        200,
      );
      await reconcileAutomaticBadges(runtime!, viewer);
      assert.equal(
        (await req(`/admin/badges/${b}/holders`)).body.items.length,
        0,
      );
      assert.equal(
        (
          await req(`/admin/badges/${b}/awards`, "POST", {
            user_ids: [viewer],
            note: "Explicit re-award",
          })
        ).body.awarded.length,
        1,
      );
    },
  );
  await t.test(
    "automatic conditions AND server-owned published completion, lesson counts and final scores",
    async () => {
      const course = randomUUID(),
        chapter = randomUUID(),
        lesson = randomUUID(),
        testId = randomUUID(),
        question = randomUUID(),
        slug = `course-${course}`;
      const publication: Publication = {
        slug,
        title: "Published course",
        description: "Course",
        track_key: null,
        cover_url: null,
        certificate: true,
        sequential: false,
        members_only: false,
        chapters: [
          {
            id: chapter,
            title: "Chapter",
            lessons: [
              {
                id: lesson,
                title: "Read",
                kind: "reading",
                visible: true,
                duration_minutes: null,
                question_count: null,
              },
              {
                id: testId,
                title: "Final",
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
          lessons: {
            [lesson]: {
              content: { type: "reading", markdown: "Content", files: [] },
              questions: [],
            },
          },
          tests: {
            [testId]: {
              description: null,
              time_limit_minutes: 10,
              pass_percent: 70,
              max_attempts: 3,
              cooldown_minutes: 0,
              is_final: true,
              questions: [
                {
                  id: question,
                  type: "text",
                  prompt: "Question",
                  correct_answer: "Private",
                },
              ],
            },
          },
        },
      };
      await fixture.query(
        "INSERT INTO courses(id,slug,status,published,published_at) VALUES($1,$2,'published',$3::jsonb,now())",
        [course, slug, JSON.stringify(publication)],
      );
      await fixture.query(
        "INSERT INTO chapters(id,course_id,title,sort_order) VALUES($1,$2,'Chapter',1)",
        [chapter, course],
      );
      await fixture.query(
        "INSERT INTO lessons(id,course_id,chapter_id,title,kind,sort_order) VALUES($1,$3,$4,'Read','reading',1),($2,$3,$4,'Final','test',2)",
        [lesson, testId, course, chapter],
      );
      await fixture.query(
        "INSERT INTO tests(id,course_id,chapter_id,title) VALUES($1,$2,$3,'Final')",
        [testId, course, chapter],
      );
      const b = (
        await req(
          "/admin/badges",
          "POST",
          input({
            name: "Course AND",
            mode: "auto",
            conditions: [
              { type: "course_completed", course: slug },
              { type: "final_test_score", course: slug, min_percent: 80 },
              { type: "lessons_completed", count: 2 },
              { type: "has_role", role: "member" },
            ],
            award_existing: true,
          }),
        )
      ).body.id;
      assert.equal((await req(`/admin/badges/${b}`)).body.eligible_count, 0);
      await fixture.query(
        "INSERT INTO lesson_progress(user_id,lesson_id) VALUES($1,$2)",
        [viewer, lesson],
      );
      const policy = {
        version: 1,
        course_id: course,
        course_slug: slug,
        course_title: "Published course",
        chapter_id: chapter,
        chapter_number: 1,
        chapter_title: "Chapter",
        lesson_id: testId,
        pass_percent: 70,
        max_attempts: 3,
        cooldown_minutes: 0,
        time_limit_minutes: 10,
        is_final: true,
        certificate_enabled: true,
      };
      await fixture.query(
        "INSERT INTO test_attempts(user_id,test_id,attempt_number,started_at,expires_at,questions_snapshot,policy_snapshot,submitted_at,result) VALUES($1,$2,1,now()-interval '1 minute',now()+interval '9 minutes',$3::jsonb,$4::jsonb,now(),$5::jsonb)",
        [
          viewer,
          testId,
          JSON.stringify(publication._academy.tests[testId]!.questions),
          JSON.stringify(policy),
          JSON.stringify({ passed: true, percent: 75 }),
        ],
      );
      assert.equal(
        (
          await req(`/admin/badges/${b}`, "PATCH", {
            name: "Still below score",
          })
        ).body.eligible_count,
        0,
      );
      await fixture.query(
        'UPDATE test_attempts SET result=\'{"passed":true,"percent":90}\'::jsonb WHERE user_id=$1 AND test_id=$2',
        [viewer, testId],
      );
      const saved = await req(`/admin/badges/${b}`, "PATCH", {
        name: "Now eligible",
      });
      assert.equal(saved.status, 200);
      assert.equal(saved.body.eligible_count, 1);
      assert.equal(
        (await req(`/admin/badges/${b}/holders`)).body.items[0].user.id,
        viewer,
      );
      assert.equal(
        (
          await req(`/admin/badges/${b}`, "PATCH", {
            conditions: [
              { type: "lessons_completed", count: 2 },
              { type: "has_role", role: "mentor" },
            ],
          })
        ).body.eligible_count,
        0,
      );
    },
  );
  await t.test(
    "automatic hook and admin existing-award lock user before badge without deadlock",
    async () => {
      const b = (
        await req(
          "/admin/badges",
          "POST",
          input({
            name: "Lock ordering",
            mode: "auto",
            conditions: [{ type: "has_role", role: "member" }],
            award_existing: false,
          }),
        )
      ).body.id;
      const client = await runtime!.connect();
      let saving: ReturnType<typeof req> | undefined;
      try {
        await client.query("BEGIN");
        await client.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [
          viewer,
        ]);
        saving = req(`/admin/badges/${b}`, "PATCH", {
          award_existing: true,
        });
        let observedWait = false;
        const until = Date.now() + 3000;
        while (Date.now() < until) {
          observedWait =
            (
              await fixture.query(
                "SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%FROM users WHERE status=%ORDER BY id FOR UPDATE%' LIMIT 1",
              )
            ).rowCount! > 0;
          if (observedWait) break;
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
        assert.equal(
          observedWait,
          true,
          "Admin save must wait on the recipient row before acquiring any badge lock",
        );
        await reconcileForUser(client, viewer, new Date());
        await client.query("COMMIT");
        assert.equal((await saving).status, 200);
        assert.equal(
          (await req(`/admin/badges/${b}/holders`)).body.items.filter(
            (h: {
              user: {
                id: string;
              };
            }) => h.user.id === viewer,
          ).length,
          1,
        );
      } catch (e) {
        await client.query("ROLLBACK");
        throw e;
      } finally {
        client.release();
        await saving?.catch(() => undefined);
      }
    },
  );
  await t.test(
    "manual generic adapters cannot forge history or delete an award",
    async () => {
      const b = await badgesTableAdapter.mutate({
        db: runtime!,
        actorId: admin,
        operation: "create",
        id: null,
        input: input({ name: "Generic" }),
      });
      assert.ok(b && typeof b.id === "string");
      const result = await userBadgesTableAdapter.mutate({
        db: runtime!,
        actorId: admin,
        operation: "create",
        id: null,
        input: { badge_id: b.id, user_id: viewer, note: "Generic award" },
      });
      assert.ok(
        result && typeof result.id === "string" && result.user_id === viewer,
      );
      await assert.rejects(
        userBadgesTableAdapter.mutate({
          db: runtime!,
          actorId: admin,
          operation: "create",
          id: null,
          input: {
            badge_id: b.id,
            user_id: viewer,
            note: "Forge",
            awarded_by: otherAdmin,
          },
        }),
      );
      const id = (await req(`/admin/badges/${b.id}/holders`)).body.items[0]
        .award_id;
      await assert.rejects(
        userBadgesTableAdapter.mutate({
          db: runtime!,
          actorId: admin,
          operation: "delete",
          id,
          input: undefined,
        }),
        (e) => (e as AdminError).code === "award_history_immutable",
      );
      const rev = await userBadgesTableAdapter.mutate({
        db: runtime!,
        actorId: admin,
        operation: "update",
        id,
        input: { reason: "Generic revoke" },
      });
      assert.equal(rev?.id, id);
      assert.ok(rev?.revoked_at);
      assert.equal(rev?.revoke_reason, "Generic revoke");
    },
  );
  await t.test(
    "history cursor binds filters and timestamps, preserves missing and hidden badge handling",
    async () => {
      for (let i = 0; i < 22; i++)
        await req(`/admin/badges/${badge}/awards`, "POST", {
          user_ids: [legacy],
          note: "History",
        }).then(async (r) => {
          if (r.body.awarded.length) {
            const h = (
              await req(`/admin/badges/${badge}/holders`)
            ).body.items.find(
              (h: {
                user: {
                  id: string;
                };
              }) => h.user.id === legacy,
            );
            await req(`/admin/badge-awards/${h.award_id}/revoke`, "POST", {
              reason: "History rotation",
            });
          }
        });
      const page = await req(`/admin/badge-awards?badge=${badge}`);
      assert.equal(page.status, 200);
      assert.equal(page.body.items.length, 20);
      assert.ok(page.body.next_cursor);
      const next = await req(
        `/admin/badge-awards?badge=${badge}&cursor=${page.body.next_cursor}`,
      );
      assert.equal(next.status, 200);
      assert.ok(next.body.items.length > 0);
      assert.equal(
        new Set(
          [...page.body.items, ...next.body.items].map(
            (i: { id: string }) => i.id,
          ),
        ).size,
        page.body.items.length + next.body.items.length,
      );
      assert.equal(
        (
          await req(
            `/admin/badge-awards?type=revoke&cursor=${page.body.next_cursor}`,
          )
        ).status,
        400,
      );
      assert.equal(
        (await req("/admin/badge-awards?since=invalid")).status,
        400,
      );
      assert.equal((await req(`/admin/badges/${randomUUID()}`)).status, 404);
      const unused = (
        await req("/admin/badges", "POST", input({ name: "Unused" }))
      ).body.id;
      assert.equal(
        (await req(`/admin/badges/${unused}`, "DELETE")).status,
        204,
      );
    },
  );
});
type AdminError = {
  code: string;
};
