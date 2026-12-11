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
import { handleAdminUsers } from "./routes/admin-users.ts";
import {
  withAdminTransaction,
  writeAudit,
} from "./features/admin-users/audit.ts";
import { patchUser } from "./features/admin-users/membership.ts";
import type { RouteHandler } from "./routes/types.ts";

const meKeys = [
  "id",
  "privy_did",
  "email",
  "handle",
  "display_name",
  "avatar_url",
  "nft_avatar_url",
  "nft_mint",
  "socials",
  "solana_address",
  "role",
  "position",
  "department",
  "title",
  "bio",
  "skills",
  "show_wallet",
  "member_number",
  "created_at",
  "status",
  "lock_reason",
  "featured",
  "last_seen_at",
].sort();
test("Admin operations persist with real PostgreSQL authorization, transactions and audit", async (t) => {
  if (!process.env.DATABASE_URL) {
    t.skip("DATABASE_URL missing");
    return;
  }
  const url = new URL(process.env.DATABASE_URL);
  assert.ok(
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname),
    "Only disposable loopback databases are permitted",
  );
  const administrative = makePool(),
    databaseName = `admin_test_${randomUUID().replaceAll("-", "")}`;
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
    `CREATE DATABASE ${databaseName} TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE ${quotedLocale}`,
  );
  url.pathname = `/${databaseName}`;
  const db = makePool(url.toString());
  let runtime: pg.Pool | undefined;
  t.after(async () => {
    try {
      await runtime?.end();
      await db.end();
      await administrative.query(`DROP DATABASE ${databaseName}`);
    } finally {
      await administrative.end();
    }
  });
  const migration = spawnSync(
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
    migration.status,
    0,
    "Canonical CLI must initialize this fixture database",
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
  const actors = [randomUUID(), randomUUID()],
    viewer = randomUUID(),
    subject = randomUUID(),
    second = randomUUID();
  for (const [id, role, position] of [
    [actors[0], "member", "president"],
    [actors[1], "member", "vice_president"],
    [viewer, "community", null],
    [subject, "community", null],
    [second, "member", null],
  ] as const) {
    await db.query(
      "INSERT INTO users(id,privy_did,email,display_name,role,position) VALUES($1,$2,$3,$4,$5,$6)",
      [
        id,
        `did:privy:admin-${id}`,
        `${id}@example.invalid`,
        id === subject ? "Nguyễn An" : "Admin fixture",
        role,
        position,
      ],
    );
  }
  const ignored: RouteHandler = async () => false;
  const server = createServer(
    createApp(
      runtime,
      {
        corsOrigins: new Set(),
        accounts: createAccountStore(runtime),
        identity: {
          async verify(token) {
            if (![...actors, viewer].includes(token))
              throw new InvalidSessionError("Unknown fixture");
            return {
              did: `did:privy:admin-${token}`,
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
          adminUsers: handleAdminUsers,
          profile: ignored,
          members: ignored,
          publicContent: ignored,
          academy: ignored,
          badges: ignored,
          adminCourses: ignored,
          playground: ignored,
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
    token: string | null = actors[0]!,
  ) {
    const response = await fetch(base + path, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const raw = await response.text();
    return { status: response.status, body: raw ? JSON.parse(raw) : null, raw };
  }
  let key = "",
    media = "",
    stat = "",
    partner = "";
  try {
    await t.test(
      "Admin handles are canonical, unique, audited and preserve self guards",
      async () => {
        const handle = `admin_${randomUUID().replaceAll("-", "").slice(0, 8)}`;
        const before = (await runtime!.query("SELECT member_number,handle FROM users WHERE id=$1", [actors[0]])).rows[0];
        const updated = await patchUser(runtime!, actors[0]!, actors[0]!, { handle });
        assert.equal(updated.handle, handle);
        assert.equal(updated.member_number, before.member_number);
        for (const value of [null, "ab", "Upper", "a.b", "a".repeat(21)])
          await assert.rejects(() => patchUser(runtime!, actors[0]!, subject, { handle: value }),
            (e: any) => e.status === 422 && e.code === "invalid_handle" && e.field === "handle");
        await assert.rejects(() => patchUser(runtime!, actors[0]!, subject, { handle }),
          (e: any) => e.status === 409 && e.code === "handle_taken" && e.field === "handle");
        await assert.rejects(() => patchUser(runtime!, actors[0]!, actors[0]!, { handle: "safe_handle", role: "community" }),
          (e: any) => e.code === "self_change");
        assert.equal((await runtime!.query("SELECT handle FROM users WHERE id=$1", [actors[0]])).rows[0].handle, handle);
        const audit = (await runtime!.query("SELECT after FROM audit_log WHERE record_id=$1 AND after->>'handle'=$2", [actors[0], handle])).rows;
        assert.equal(audit.length, 1);
        await assert.rejects(() => patchUser(runtime!, viewer, subject, { handle: "not_allowed" }), (e: any) => e.status === 403);
        await db.query("UPDATE users SET handle=$2 WHERE id=$1", [actors[0], before.handle]);
      },
    );
    await t.test(
      "every owned Admin route uses the shared bearer and member-position guard",
      async () => {
        for (const [path, method, body] of [
          ["/admin/users", "GET", undefined],
          [`/admin/users/${subject}`, "PATCH", { role: "member" }],
          [`/admin/users/${subject}/lock`, "POST", { reason: "test" }],
          [`/admin/users/${subject}/unlock`, "POST", { note: null }],
          ["/admin/departments", "GET", undefined],
          ["/admin/departments", "POST", { name: "Forbidden" }],
          ["/admin/departments/Media", "PATCH", { name: "Forbidden" }],
          ["/admin/departments/Media", "DELETE", undefined],
          ["/admin/role-requests", "GET", undefined],
          [`/admin/role-requests/${subject}/approve`, "POST", {}],
          [`/admin/role-requests/${subject}/reject`, "POST", { note: null }],
          ["/admin/schema", "GET", undefined],
          ["/admin/tables/site_stats", "GET", undefined],
          ["/admin/tables/site_stats", "POST", {}],
          [`/admin/tables/site_stats/${subject}`, "PATCH", {}],
          [`/admin/tables/site_stats/${subject}`, "DELETE", undefined],
          ["/admin/audit-log", "GET", undefined],
          ["/admin/site_stats", "GET", undefined],
          [`/admin/site_stats/${subject}`, "PATCH", {}],
          [`/admin/site_stats/${subject}`, "DELETE", undefined],
          ["/admin/partners", "GET", undefined],
          ["/admin/partners", "POST", {}],
          [`/admin/partners/${subject}`, "PATCH", {}],
          [`/admin/partners/${subject}`, "DELETE", undefined],
          [
            "/admin/site_stats",
            "POST",
            {
              value: "1",
              label_vi: "Một",
              label_en: "One",
              sort_order: 1,
              visible: false,
            },
          ],
        ] as const) {
          assert.equal((await request(path, method, body, null)).status, 401);
          assert.equal((await request(path, method, body, viewer)).status, 403);
        }
        await db.query(
          "UPDATE users SET role='mentor',position=NULL WHERE id=$1",
          [viewer],
        );
        assert.equal(
          (await request("/admin/users", "GET", undefined, viewer)).status,
          403,
        );
        await db.query(
          "UPDATE users SET role='member',position='media_lead' WHERE id=$1",
          [viewer],
        );
        assert.equal(
          (await request("/admin/users", "GET", undefined, viewer)).status,
          200,
        );
        const leadSession = await request("/auth/session", "POST", undefined, viewer);
        assert.equal(leadSession.status, 200);
        assert.equal(leadSession.body.isAdmin, true);
        // Custom department lead (non-media, position=NULL) also gets Admin access
        const customDeptKey = `lead_dept_${randomUUID().slice(0, 8)}`;
        await db.query(
          "INSERT INTO departments(key,name,lead_user_id) VALUES($1,'Lead Dept',NULL)",
          [customDeptKey],
        );
        await db.query(
          "UPDATE users SET role='member',position=NULL,department=$2 WHERE id=$1",
          [viewer, customDeptKey],
        );
        assert.equal(
          (await request("/admin/users", "GET", undefined, viewer)).status,
          403,
        );
        await db.query(
          "UPDATE departments SET lead_user_id=$1 WHERE key=$2",
          [viewer, customDeptKey],
        );
        assert.equal(
          (await request("/admin/users", "GET", undefined, viewer)).status,
          200,
        );
        const deptLeadSession = await request("/auth/session", "POST", undefined, viewer);
        assert.equal(deptLeadSession.status, 200);
        assert.equal(deptLeadSession.body.isAdmin, true);
        await db.query("UPDATE departments SET lead_user_id=NULL WHERE key=$1", [customDeptKey]);
        await db.query("UPDATE users SET role='community',position=NULL,department=NULL WHERE id=$1", [viewer]);
        await db.query("DELETE FROM departments WHERE key=$1", [customDeptKey]);
      },
    );
    await t.test(
      "Admin users support exact projections, filters and filter-bound stable cursors",
      async () => {
        const first = await request("/admin/users?limit=2");
        assert.equal(first.status, 200);
        assert.equal(first.body.total, 5);
        assert.equal(first.body.items.length, 2);
        assert.deepEqual(Object.keys(first.body.items[0]).sort(), meKeys);
        assert.ok(first.body.next_cursor);
        const next = await request(
          "/admin/users?limit=2&cursor=" +
            encodeURIComponent(first.body.next_cursor),
        );
        assert.equal(next.status, 200);
        const badDate = JSON.parse(
          Buffer.from(first.body.next_cursor, "base64url").toString(),
        );
        badDate.at = "2026-02-31T12:00:00.000000Z";
        assert.equal(
          (
            await request(
              "/admin/users?limit=2&cursor=" +
                Buffer.from(JSON.stringify(badDate)).toString("base64url"),
            )
          ).status,
          400,
        );
        assert.ok(
          next.body.items.every(
            (r: { id: string }) =>
              !first.body.items.some((a: { id: string }) => a.id === r.id),
          ),
        );
        assert.equal(
          (
            await request(
              "/admin/users?role=mentor&cursor=" +
                encodeURIComponent(first.body.next_cursor),
            )
          ).status,
          400,
        );
        assert.equal(
          (await request("/admin/users?admin=true")).body.items.length,
          2,
        );
        assert.equal(
          (await request("/admin/users?q=" + encodeURIComponent("Nguyễn"))).body
            .items[0].id,
          subject,
        );
        for (const q of [
          "role=owner",
          "admin=yes",
          "status=disabled",
          "limit=0",
          "limit=101",
          "cursor=bad",
          "q=%00",
          "q=a&q=b",
          "unknown=true",
        ])
          assert.equal((await request("/admin/users?" + q)).status, 400, q);
        assert.equal(
          (await request("/admin/users?q=" + encodeURIComponent("' OR 1=1 --")))
            .body.total,
          0,
        );
      },
    );
    await t.test(
      "featured membership is eligible, self-service safe, ordered, idempotent and audited",
      async () => {
        await assert.rejects(
          patchUser(runtime!, actors[0]!, actors[0]!, { featured: true }),
          (error: unknown) => {
            const failure = error as {
              status?: number;
              code?: string;
              field?: string;
            };
            return (
              failure.status === 422 &&
              failure.code === "featured_ineligible" &&
              failure.field === "featured"
            );
          },
        );
        const nextNumber = Number(
          (
            await db.query<{ n: string }>(
              "SELECT coalesce(max(member_number),0)::bigint + 10 AS n FROM users",
            )
          ).rows[0]!.n,
        );
        await db.query(
          "UPDATE users SET handle='featured_admin',member_number=$2 WHERE id=$1",
          [actors[0], nextNumber],
        );
        const selected = await patchUser(runtime!, actors[0]!, actors[0]!, {
          featured: true,
          note: "Homepage",
        });
        assert.equal(selected.featured, true);
        const firstOrder = (
          await db.query<{ sort_order: number }>(
            "SELECT sort_order FROM featured_members WHERE user_id=$1",
            [actors[0]],
          )
        ).rows[0]!.sort_order;
        assert.equal(
          (
            await patchUser(runtime!, actors[0]!, actors[0]!, {
              featured: true,
            })
          ).featured,
          true,
        );
        assert.equal(
          (
            await db.query<{ n: number }>(
              "SELECT count(*)::int AS n FROM featured_members WHERE user_id=$1",
              [actors[0]],
            )
          ).rows[0]!.n,
          1,
        );
        assert.equal(
          (
            await db.query<{ n: number }>(
              "SELECT count(*)::int AS n FROM audit_log WHERE table_name='featured_members' AND record_id=$1 AND action='create'",
              [actors[0]],
            )
          ).rows[0]!.n,
          1,
        );
        await db.query(
          "UPDATE users SET handle='featured_member',member_number=$2 WHERE id=$1",
          [second, nextNumber + 1],
        );
        assert.equal(
          (
            await patchUser(runtime!, actors[0]!, second, { featured: true })
          ).featured,
          true,
        );
        const removed = await patchUser(runtime!, actors[0]!, actors[0]!, {
          featured: false,
        });
        assert.equal(removed.featured, false);
        assert.equal(
          (
            await patchUser(runtime!, actors[0]!, actors[0]!, {
              featured: false,
            })
          ).featured,
          false,
        );
        const appended = await patchUser(runtime!, actors[0]!, actors[0]!, {
          featured: true,
        });
        assert.equal(appended.featured, true);
        assert.ok(
          (
            await db.query<{ sort_order: number }>(
              "SELECT sort_order FROM featured_members WHERE user_id=$1",
              [actors[0]],
            )
          ).rows[0]!.sort_order > firstOrder,
        );
        await db.query("UPDATE users SET status='locked' WHERE id=$1", [
          actors[0],
        ]);
        const lockedRemoval = await patchUser(
          runtime!,
          actors[1]!,
          actors[0]!,
          { featured: false },
        );
        assert.equal(lockedRemoval.featured, false);
        await db.query("UPDATE users SET status='active' WHERE id=$1", [
          actors[0],
        ]);
        const audit = await db.query(
          "SELECT action,before,after FROM audit_log WHERE table_name='featured_members' AND record_id=$1 ORDER BY created_at",
          [actors[0]],
        );
        assert.deepEqual(
          audit.rows.map((row) => row.action),
          ["create", "delete", "create", "delete"],
        );
      },
    );
    await t.test(
      "department create/update/delete preserve opaque keys and serialize name/lead rules",
      async () => {
        const created = await request("/admin/departments", "POST", {
          name: "Ban Phát triển",
        });
        assert.equal(created.status, 201);
        key = created.body.key;
        assert.ok(key);
        assert.equal(created.body.member_count, 0);
        assert.equal(
          (
            await request("/admin/departments", "POST", {
              name: "ban phát triển",
            })
          ).body.error.code,
          "department_exists",
        );
        media = (await request("/admin/departments", "POST", { name: "media" }))
          .body.key;
        assert.equal(media, "Media");
        assert.equal(
          (
            await request(`/admin/departments/${key}`, "PATCH", {
              name: "Media",
            })
          ).body.error.code,
          "reserved_department",
        );
        const changed = await request(`/admin/departments/${key}`, "PATCH", {
          name: "Đổi tên",
        });
        assert.equal(changed.status, 200);
        assert.equal(changed.body.key, key);
        const special = "  Ban / ? & % Đặc biệt  ";
        await db.query(
          "INSERT INTO departments(key,name) VALUES($1,'Opaque')",
          [special],
        );
        const opaque = await request(
          "/admin/departments/" + encodeURIComponent(special),
          "PATCH",
          { name: "Opaque renamed" },
        );
        assert.equal(opaque.status, 200);
        assert.equal(opaque.body.key, special);
        assert.equal(
          (
            await request(
              "/admin/departments/" + encodeURIComponent(special),
              "DELETE",
            )
          ).status,
          204,
        );
        assert.equal(
          (
            await request(`/admin/departments/${key}`, "PATCH", {
              lead_user_id: subject,
            })
          ).body.error.code,
          "lead_not_in_department",
        );
        assert.equal(
          (
            await request("/admin/departments", "POST", {
              name: "",
              key: "client",
            })
          ).status,
          422,
        );
        assert.equal(
          (
            await request("/admin/departments", "POST", {
              name: "x".repeat(41),
            })
          ).status,
          422,
        );
      },
    );
    await t.test(
      "user updates assign numbers, preserve role-position rules and synchronize Media leadership atomically",
      async () => {
        const updated = await request(`/admin/users/${subject}`, "PATCH", {
          role: "member",
          department: media,
          position: "media_lead",
          note: "Approved",
        });
        assert.equal(updated.status, 200);
        assert.ok(updated.body.member_number > 0);
        assert.equal(updated.body.position, "media_lead");
        let departments = (await request("/admin/departments")).body;
        assert.equal(
          departments.find((d: { key: string }) => d.key === media)
            .lead_user_id,
          subject,
        );
        assert.equal(
          (await request(`/admin/departments/${media}`, "DELETE")).body.error
            .code,
          "department_not_empty",
        );
        assert.equal(
          (
            await request(`/admin/users/${second}`, "PATCH", {
              role: "mentor",
              position: "president",
            })
          ).body.error.code,
          "position_requires_member",
        );
        assert.equal(
          (
            await request(`/admin/users/${second}`, "PATCH", {
              position: "media_lead",
            })
          ).body.error.code,
          "media_lead_requires_media",
        );
        assert.equal(
          (
            await request(`/admin/users/${subject}`, "PATCH", {
              role: "mentor",
              note: null,
            })
          ).status,
          200,
        );
        departments = (await request("/admin/departments")).body;
        assert.equal(
          departments.find((d: { key: string }) => d.key === media)
            .lead_user_id,
          null,
        );
        await request(`/admin/users/${second}`, "PATCH", {
          role: "member",
          department: media,
          position: null,
        });
        assert.equal(
          (
            await request(`/admin/departments/${media}`, "PATCH", {
              lead_user_id: second,
            })
          ).status,
          200,
        );
        assert.equal(
          (await db.query("SELECT position FROM users WHERE id=$1", [second]))
            .rows[0].position,
          "media_lead",
        );
        // Re-saving the current media_lead as Media lead must not trip lead_has_admin_position
        assert.equal(
          (
            await request(`/admin/departments/${media}`, "PATCH", {
              lead_user_id: second,
            })
          ).status,
          200,
        );
        assert.equal(
          (
            await request(`/admin/departments/${media}`, "PATCH", {
              lead_user_id: null,
            })
          ).status,
          200,
        );
        assert.equal(
          (await db.query("SELECT position FROM users WHERE id=$1", [second]))
            .rows[0].position,
          null,
        );
        assert.equal(
          (
            await request(`/admin/users/${actors[0]}`, "PATCH", {
              role: "mentor",
            })
          ).body.error.code,
          "self_change",
        );
        assert.equal(
          (
            await request(`/admin/users/${actors[0]}/lock`, "POST", {
              reason: "No",
            })
          ).body.error.code,
          "self_lock",
        );
        await request(`/admin/users/${actors[1]}`, "PATCH", {
          department: media,
        });
        assert.equal(
          (
            await request(`/admin/departments/${media}`, "PATCH", {
              lead_user_id: actors[1],
            })
          ).body.error.code,
          "lead_has_admin_position",
        );
        for (const body of [
          { role: "admin" },
          { position: "owner" },
          { department: "missing" },
          { member_number: 0 },
          { member_number: 1.5 },
          { email: "spoof" },
        ])
          assert.equal(
            (await request(`/admin/users/${subject}`, "PATCH", body)).status,
            422,
          );
      },
    );
    await t.test(
      "role approvals and rejections are atomic, auditable and concurrency-safe",
      async () => {
        const id = randomUUID();
        await db.query(
          "INSERT INTO role_requests(id,user_id,from_role,requested_role,department,message) VALUES($1,$2,'community','member',$3,'Join')",
          [id, viewer, key],
        );
        const list = await request("/admin/role-requests?status=pending");
        assert.equal(list.status, 200);
        assert.equal(list.body.counts.pending, 1);
        assert.equal(list.body.items[0].decision, null);
        const results = await Promise.all([
          request(`/admin/role-requests/${id}/approve`, "POST", {
            role: "member",
            department: key,
            position: null,
            note: "Accepted",
          }),
          request(`/admin/role-requests/${id}/reject`, "POST", {
            note: "Late",
          }),
        ]);
        assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
        assert.equal(
          results.find((r) => r.status === 409)!.body.error.code,
          "already_decided",
        );
        const decided = results.find((r) => r.status === 200)!.body;
        assert.ok(decided.decision.at.endsWith("Z"));
        assert.equal(decided.decision.by.id, actors[0]);
        assert.equal(
          (
            await db.query(
              "SELECT count(*)::int AS n FROM audit_log WHERE table_name='role_requests' AND record_id=$1",
              [id],
            )
          ).rows[0].n,
          1,
        );
        const mine = randomUUID();
        await db.query(
          "INSERT INTO role_requests(id,user_id,from_role,requested_role) VALUES($1,$2,'member','mentor')",
          [mine, actors[0]],
        );
        assert.equal(
          (
            await request(`/admin/role-requests/${mine}/reject`, "POST", {
              note: "Self",
            })
          ).body.error.code,
          "self_review",
        );
        const rejected = randomUUID();
        await db.query(
          "INSERT INTO role_requests(id,user_id,from_role,requested_role) VALUES($1,$2,'member','mentor')",
          [rejected, subject],
        );
        const no = await request(
          `/admin/role-requests/${rejected}/reject`,
          "POST",
          { note: "Not now" },
        );
        assert.equal(no.status, 200);
        assert.equal(no.body.status, "rejected");
        assert.equal(no.body.decision.role, null);
        const counts = (await request("/admin/role-requests?status=approved"))
          .body.counts;
        assert.ok(counts.pending >= 1);
        assert.ok(counts.rejected >= 1);
        const applicant = randomUUID(),
          application = randomUUID();
        await db.query(
          "INSERT INTO users(id,privy_did,role) VALUES($1,$2,'community')",
          [applicant, `did:privy:approval-${applicant}`],
        );
        await db.query(
          "INSERT INTO role_requests(id,user_id,from_role,requested_role) VALUES($1,$2,'community','mentor')",
          [application, applicant],
        );
        const failed = await request(
          `/admin/role-requests/${application}/approve`,
          "POST",
          {
            role: "mentor",
            department: key,
            position: "president",
            note: null,
          },
        );
        assert.equal(failed.status, 400);
        assert.equal(
          (
            await db.query("SELECT status FROM role_requests WHERE id=$1", [
              application,
            ])
          ).rows[0].status,
          "pending",
        );
        assert.equal(
          (await db.query("SELECT role FROM users WHERE id=$1", [applicant]))
            .rows[0].role,
          "community",
        );
        const approved = await request(
          `/admin/role-requests/${application}/approve`,
          "POST",
          { role: "mentor", department: key, position: null, note: null },
        );
        assert.equal(approved.status, 200);
        assert.equal(approved.body.decision.role, "mentor");
        assert.equal(approved.body.user.role, "mentor");
        const membership = (
          await db.query("SELECT member_number FROM users WHERE id=$1", [
            applicant,
          ])
        ).rows[0];
        assert.ok(membership.member_number > 0);
        assert.equal(
          (
            await db.query(
              "SELECT count(*)::int AS n FROM users WHERE member_number=$1",
              [membership.member_number],
            )
          ).rows[0].n,
          1,
        );
      },
    );
    await t.test(
      "lock/unlock changes server account state without silently altering membership",
      async () => {
        const before = (
          await db.query(
            "SELECT role,position,department FROM users WHERE id=$1",
            [subject],
          )
        ).rows[0];
        const locked = await request(`/admin/users/${subject}/lock`, "POST", {
          reason: "Moderation",
        });
        assert.equal(locked.status, 200);
        assert.equal(locked.body.status, "locked");
        assert.equal(locked.body.lock_reason, "Moderation");
        assert.deepEqual(
          (
            await db.query(
              "SELECT role,position,department FROM users WHERE id=$1",
              [subject],
            )
          ).rows[0],
          before,
        );
        assert.equal(
          (
            await request(`/admin/users/${subject}/lock`, "POST", {
              reason: " ",
            })
          ).status,
          422,
        );
        const unlocked = await request(
          `/admin/users/${subject}/unlock`,
          "POST",
          { note: "Reviewed" },
        );
        assert.equal(unlocked.status, 200);
        assert.equal(unlocked.body.status, "active");
        assert.equal(unlocked.body.lock_reason, null);
        assert.ok((await request("/admin/users?status=active")).body.total > 0);
        assert.equal(
          (
            await request(`/admin/users/${actors[1]}/lock`, "POST", {
              reason: "Paused admin",
            })
          ).status,
          200,
        );
        const denied = await request(
          "/admin/schema",
          "GET",
          undefined,
          actors[1],
        );
        assert.equal(denied.status, 403);
        assert.equal(denied.body.error.code, "account_locked");
        assert.equal(
          (
            await request(`/admin/users/${actors[1]}/unlock`, "POST", {
              note: null,
            })
          ).status,
          200,
        );
      },
    );
    await t.test(
      "homepage writes and generic aliases share validation, six-row cap and audit",
      async () => {
        const body = {
          value: "12",
          label_vi: "Thành viên",
          label_en: "Members",
          sort_order: 1,
          visible: true,
        };
        const results = await Promise.all(
          Array.from({ length: 10 }, (_, i) =>
            request(
              i % 2 ? "/admin/site_stats" : "/admin/tables/site_stats",
              "POST",
              { ...body, value: String(i) },
            ),
          ),
        );
        assert.equal(results.filter((r) => r.status === 201).length, 6);
        assert.ok(
          results
            .filter((r) => r.status !== 201)
            .every(
              (r) =>
                r.status === 409 && r.body.error.code === "max_visible_stats",
            ),
        );
        const list = await request("/admin/site_stats");
        assert.equal(list.body.length, 6);
        stat = list.body[0].id;
        assert.equal(
          (
            await request(`/admin/site_stats/${stat}`, "PATCH", {
              visible: false,
            })
          ).status,
          200,
        );
        assert.equal(
          (
            await request(`/admin/tables/site_stats/${stat}`, "PATCH", {
              sort_order: 2,
            })
          ).status,
          200,
        );
        assert.equal(
          (
            await request("/admin/site_stats", "POST", {
              ...body,
              value: "too many chars",
            })
          ).status,
          422,
        );
        assert.equal(
          (
            await request("/admin/tables/site_stats", "POST", {
              ...body,
              actor_user_id: viewer,
            })
          ).status,
          422,
        );
        assert.equal(
          (await request(`/admin/tables/site_stats/${stat}`, "DELETE")).status,
          204,
        );
        assert.equal(
          (await request(`/admin/site_stats/${stat}`, "DELETE")).status,
          404,
        );
        const audit = (
          await db.query(
            "SELECT action FROM audit_log WHERE table_name='site_stats' AND record_id=$1 ORDER BY created_at",
            [stat],
          )
        ).rows.map((r) => r.action);
        assert.deepEqual(audit, ["create", "update", "update", "delete"]);
      },
    );
    await t.test(
      "partners enforce safe URLs in dedicated and generic mutations",
      async () => {
        const body = {
          name: "Partner",
          logo_url: "https://images.example.invalid/logo.png",
          url: "https://example.invalid",
          sort_order: 1,
          visible: true,
        };
        const created = await request("/admin/partners", "POST", body);
        assert.equal(created.status, 201);
        partner = created.body.id;
        for (const path of ["/admin/partners", "/admin/tables/partners"])
          for (const logo_url of [
            "javascript:alert(1)",
            "https://host/logo.SVG?x=1",
            "https://host/logo%2esvg",
            "https://u:p@host/logo.png",
            "https://",
          ]) {
            const r = await request(path, "POST", { ...body, logo_url });
            assert.equal(r.status, 422, logo_url);
            assert.equal(r.body.error.field, "logo_url");
          }
        assert.equal(
          (
            await request(`/admin/partners/${partner}`, "PATCH", {
              visible: false,
              name: "Changed",
            })
          ).status,
          200,
        );
        assert.equal((await request("/admin/partners")).body[0].visible, false);
        assert.equal(
          (await request(`/admin/partners/${partner}`, "DELETE")).status,
          204,
        );
      },
    );
    await t.test(
      "generic schema/read allowlists expose no privilege table and domain writes retain validation",
      async () => {
        const schema = (await request("/admin/schema")).body;
        assert.equal(schema.tables.length, 11);
        assert.ok(
          schema.tables.every(
            (table: { name: string }) =>
              !["users", "audit_log", "departments", "test_attempts"].includes(
                table.name,
              ),
          ),
        );
        assert.ok(
          schema.tables
            .find((table: { name: string }) => table.name === "badges")
            .fields.some((f: { editable: boolean }) => f.editable),
        );
        for (const table of schema.tables) {
          const r = await request(`/admin/tables/${table.name}?limit=1`);
          assert.equal(r.status, 200, table.name);
          assert.ok(Array.isArray(r.body.items));
        }
        const page = await request("/admin/tables/site_stats?limit=2");
        assert.equal(page.status, 200);
        assert.ok(page.body.next_cursor);
        assert.equal(
          (
            await request(
              "/admin/tables/site_stats?limit=2&cursor=" +
                encodeURIComponent(page.body.next_cursor),
            )
          ).status,
          200,
        );
        assert.equal(
          (
            await request(
              "/admin/tables/site_stats?filter[visible]=true&cursor=" +
                encodeURIComponent(page.body.next_cursor),
            )
          ).status,
          400,
        );
        for (const path of [
          "/admin/tables/users",
          "/admin/tables/audit_log",
          "/admin/tables/" + encodeURIComponent("site_stats;DROP TABLE users"),
        ])
          assert.equal((await request(path)).status, 404);
        assert.equal(
          (await request("/admin/tables/site_stats?filter[sql]=1")).status,
          400,
        );
        assert.equal(
          (
            await request(
              "/admin/tables/site_stats?filter[value]=" +
                encodeURIComponent("' OR 1=1 --"),
            )
          ).body.total,
          0,
        );
        for (const method of ["POST", "PATCH", "DELETE"]) {
          const r = await request(
            "/admin/tables/badges" +
              (method === "POST" ? "" : `/${randomUUID()}`),
            method,
            method === "DELETE" ? undefined : { name: "Must not bypass" },
          );
          assert.equal(r.status, method === "POST" ? 422 : 404);
        }
      },
    );
    await t.test(
      "audit snapshots page stably and business changes roll back if audit insertion fails",
      async () => {
        const first = await request("/admin/audit-log?limit=2");
        assert.equal(first.status, 200);
        assert.equal(first.body.items.length, 2);
        assert.ok(first.body.next_cursor);
        assert.deepEqual(
          Object.keys(first.body.items[0]).sort(),
          [
            "id",
            "actor_user_id",
            "action",
            "table_name",
            "record_id",
            "before",
            "after",
            "created_at",
            "via_agent",
          ].sort(),
        );
        assert.equal(first.body.items[0].via_agent, null);
        assert.equal(first.body.items[0].created_at.endsWith("Z"), true);
        const next = await request(
          "/admin/audit-log?limit=2&cursor=" +
            encodeURIComponent(first.body.next_cursor),
        );
        assert.equal(next.status, 200);
        assert.notEqual(next.body.items[0].id, first.body.items[0].id);
        const before = (
          await db.query("SELECT bio FROM users WHERE id=$1", [subject])
        ).rows[0].bio;
        await assert.rejects(
          withAdminTransaction(runtime!, actors[0]!, async (client) => {
            await client.query(
              "UPDATE users SET bio='Must roll back' WHERE id=$1",
              [subject],
            );
            await writeAudit(client, {
              actorId: randomUUID(),
              action: "update",
              table: "users",
              recordId: subject,
              before: { bio: before },
              after: { bio: "Must roll back" },
            });
          }),
        );
        assert.equal(
          (await db.query("SELECT bio FROM users WHERE id=$1", [subject]))
            .rows[0].bio,
          before,
        );
        assert.equal(
          (await request("/admin/audit-log?cursor=bad")).status,
          400,
        );
      },
    );
    await t.test(
      "concurrent admin demotions and locks retain an active administrator and stale actors fail recheck",
      async () => {
        const results = await Promise.all([
          request(
            `/admin/users/${actors[1]}`,
            "PATCH",
            { role: "community" },
            actors[0],
          ),
          request(
            `/admin/users/${actors[0]}`,
            "PATCH",
            { role: "community" },
            actors[1],
          ),
        ]);
        assert.deepEqual(results.map((r) => r.status).sort(), [200, 403]);
        assert.equal(
          (
            await db.query(
              "SELECT count(*)::int AS n FROM users WHERE status='active' AND role='member' AND position IN ('president','vice_president','corelead')",
            )
          ).rows[0].n,
          1,
        );
        await db.query(
          "UPDATE users SET role='member',position='corelead',status='active',lock_reason=NULL WHERE id=ANY($1::uuid[])",
          [actors],
        );
        const locks = await Promise.all([
          request(
            `/admin/users/${actors[1]}/lock`,
            "POST",
            { reason: "Concurrent moderation" },
            actors[0],
          ),
          request(
            `/admin/users/${actors[0]}/lock`,
            "POST",
            { reason: "Concurrent moderation" },
            actors[1],
          ),
        ]);
        assert.deepEqual(locks.map((r) => r.status).sort(), [200, 403]);
        assert.equal(
          (
            await db.query(
              "SELECT count(*)::int AS n FROM users WHERE status='active' AND role='member' AND position IN ('president','vice_president','corelead')",
            )
          ).rows[0].n,
          1,
        );
      },
    );
    await t.test(
      "POST /admin/users pre-provisions members by email with invariants and audit",
      async () => {
        await db.query(
          "UPDATE users SET role='member',position='vice_president',status='active',lock_reason=NULL WHERE id=$1",
          [actors[1]],
        );
        const created = await request(
          "/admin/users",
          "POST",
          {
            email: "NewMember@DSUC.club",
            display_name: "New Member",
            handle: "new_member_1",
            role: "member",
            note: "Onboarded from roster",
          },
          actors[1],
        );
        assert.equal(created.status, 201, JSON.stringify(created.body));
        assert.deepEqual(Object.keys(created.body).sort(), meKeys);
        assert.equal(created.body.privy_did, null);
        assert.equal(created.body.email, "newmember@dsuc.club");
        assert.equal(created.body.role, "member");
        assert.ok(created.body.member_number >= 1);
        assert.equal(
          (
            await request(
              "/admin/users",
              "POST",
              { email: "newmember@dsuc.club" },
              actors[1],
            )
          ).status,
          409,
        );
        assert.equal(
          (
            await request(
              "/admin/users",
              "POST",
              { email: "other@dsuc.club", handle: "new_member_1" },
              actors[1],
            )
          ).status,
          409,
        );
        assert.equal(
          (
            await request(
              "/admin/users",
              "POST",
              { email: "badpos@dsuc.club", role: "mentor", position: "corelead" },
              actors[1],
            )
          ).status,
          400,
        );
        assert.equal(
          (
            await request(
              "/admin/users",
              "POST",
              { email: "baddept@dsuc.club", department: "missing-dept" },
              actors[1],
            )
          ).status,
          422,
        );
        const audit = await db.query(
          "SELECT action, after->>'preprovisioned' AS preprov, after->>'note' AS note FROM audit_log WHERE table_name='users' AND record_id=$1 AND action='create'",
          [created.body.id],
        );
        assert.equal(audit.rowCount, 1);
        assert.equal(audit.rows[0]?.preprov, "true");
        assert.equal(audit.rows[0]?.note, "Onboarded from roster");
      },
    );
    await t.test(
      "GET /admin/audit-log supports server-side filters (via_agent, actor_user_id, table_name, action, since, until)",
      async () => {
        const agentClientId = randomUUID();
        await db.query(
          "INSERT INTO oauth_clients(id,client_name,redirect_uris) VALUES($1,'AuditFilterAgent','[\"https://claude.ai/cb\"]'::jsonb)",
          [agentClientId],
        );
        const t1 = "2026-11-24T10:00:00.000Z";
        const t2 = "2026-11-24T12:00:00.000Z";
        await db.query(
          "INSERT INTO audit_log(actor_user_id,action,table_name,record_id,created_at,via_client_id) VALUES($1,'create','courses','rec-agent',$2,$3),($1,'delete','badges','rec-human',$4,NULL)",
          [actors[1], t1, agentClientId, t2],
        );
        const onlyAgent = await request(
          "/admin/audit-log?via_agent=1&table_name=courses&action=create",
          "GET",
          undefined,
          actors[1],
        );
        assert.equal(onlyAgent.status, 200, JSON.stringify(onlyAgent.body));
        assert.equal(onlyAgent.body.items.length, 1);
        assert.equal(onlyAgent.body.items[0].record_id, "rec-agent");
        assert.equal(onlyAgent.body.items[0].via_agent?.client_id, agentClientId);

        const onlyHuman = await request(
          `/admin/audit-log?via_agent=0&actor_user_id=${actors[1]}&table_name=badges&action=delete&since=2026-11-24T11:00:00Z&until=2026-11-24T13:00:00Z`,
          "GET",
          undefined,
          actors[1],
        );
        assert.equal(onlyHuman.status, 200, JSON.stringify(onlyHuman.body));
        assert.equal(onlyHuman.body.items.length, 1);
        assert.equal(onlyHuman.body.items[0].record_id, "rec-human");
        assert.equal(onlyHuman.body.items[0].via_agent, null);

        const outOfWindow = await request(
          "/admin/audit-log?table_name=badges&action=delete&until=2026-11-24T11:00:00Z",
          "GET",
          undefined,
          actors[1],
        );
        assert.equal(outOfWindow.status, 200);
        assert.equal(outOfWindow.body.items.length, 0);

        for (const bad of [
          "via_agent=yes",
          "actor_user_id=not-a-uuid",
          "since=2026-13-99T00:00:00Z",
          "until=bad-date",
          "table_name=",
          "action=",
        ]) {
          assert.equal(
            (await request(`/admin/audit-log?${bad}`, "GET", undefined, actors[1]))
              .status,
            400,
            bad,
          );
        }
      },
    );
    await t.test(
      "Admin users expose throttled last_seen_at and support sort=last_seen_desc without leaking publicly",
      async () => {
        // Pre-provisioned user has last_seen_at = null; admin editing them does not change it
        const pre = await request(
          "/admin/users",
          "POST",
          { email: "neverseen@dsuc.club", role: "member", display_name: "Never Seen" },
          actors[1],
        );
        assert.equal(pre.status, 201);
        assert.equal(pre.body.last_seen_at, null);

        const patched = await request(
          `/admin/users/${pre.body.id}`,
          "PATCH",
          { role: "member", note: "admin edit should not touch last_seen_at" },
          actors[1],
        );
        assert.equal(patched.status, 200);
        assert.equal(patched.body.last_seen_at, null);

        // Set deterministic last_seen_at values and test throttling + sort=last_seen_desc
        await db.query(
          "UPDATE users SET last_seen_at = now() - interval '10 minutes' WHERE id = $1",
          [actors[1]],
        );
        const beforeTouch = (
          await db.query<{ last_seen_at: Date }>(
            "SELECT last_seen_at FROM users WHERE id = $1",
            [actors[1]],
          )
        ).rows[0]!.last_seen_at;

        // Authenticated call by actors[1] refreshes last_seen_at (>5 min old)
        const listRes = await request(
          "/admin/users?sort=last_seen_desc&limit=20",
          "GET",
          undefined,
          actors[1],
        );
        assert.equal(listRes.status, 200);
        const afterTouch = (
          await db.query<{ last_seen_at: Date }>(
            "SELECT last_seen_at FROM users WHERE id = $1",
            [actors[1]],
          )
        ).rows[0]!.last_seen_at;
        assert.ok(afterTouch.getTime() > beforeTouch.getTime());

        // Immediate repeat call within 5 minutes is throttled (timestamp unchanged)
        await request("/admin/users?limit=1", "GET", undefined, actors[1]);
        const throttled = (
          await db.query<{ last_seen_at: Date }>(
            "SELECT last_seen_at FROM users WHERE id = $1",
            [actors[1]],
          )
        ).rows[0]!.last_seen_at;
        assert.equal(throttled.getTime(), afterTouch.getTime());

        // sort=last_seen_desc places recently seen actors[1] before never-seen pre-provisioned user
        const idxSeen = listRes.body.items.findIndex((u: { id: string }) => u.id === actors[1]);
        const idxNull = listRes.body.items.findIndex((u: { id: string }) => u.id === pre.body.id);
        assert.ok(idxSeen >= 0 && idxNull > idxSeen);
        assert.equal(listRes.body.items[idxNull].last_seen_at, null);

        // Invalid sort value rejected with 400
        assert.equal(
          (await request("/admin/users?sort=invalid", "GET", undefined, actors[1])).status,
          400,
        );
      },
    );
  } finally {
    server.closeAllConnections();
    server.close();
    await once(server, "close");
  }
});
