import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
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
import { handleAdminEmails } from "./routes/admin-emails.ts";
import { handleAdminCourses } from "./routes/admin-courses.ts";
import {
  renderDsucEmail,
  setResendSender,
  verifyResendWebhookSignature,
  type ResendEmailMessage,
} from "./features/admin-emails/resend.ts";
import { runEmailOutboxTick } from "./features/admin-emails/service.ts";
import type { RouteHandler } from "./routes/types.ts";

test("renderDsucEmail escapes HTML/XSS and renders DSUC design system + safe Markdown + CTA", () => {
  const { html, text } = renderDsucEmail({
    subject: 'Thông báo <script>alert("xss")</script>',
    bodyMarkdown:
      'Xin chào **DSUC**!\n\n> Ghi chú quan trọng\n\n- Mục 1 với <img src=x onerror=alert(1)>\n- Link [an toàn](https://dsuc.website/academy) và [xấu](javascript:alert(1))',
    ctaLabel: 'Xem ngay <b onclick="x">',
    ctaUrl: "https://dsuc.website/academy/solana-101",
    badgeLabel: "ACADEMY",
  });
  assert.ok(!html.includes("<script>"));
  assert.ok(!html.includes("<img src=x"));
  assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;"));
  assert.ok(!html.includes('href="javascript:'));
  assert.ok(html.includes("&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;"));
  assert.ok(html.includes("https://dsuc.website/academy/solana-101"));
  assert.ok(html.includes("https://dsuc.website/icon.png"));
  assert.ok(html.includes("DUT Superteam University Club"));
  assert.ok(html.includes('content="light dark"'));
  assert.ok(html.includes("@media (prefers-color-scheme: dark)"));
  assert.ok(html.includes("#07090c"));
  assert.ok(html.includes("#0e1116"));
  assert.ok(html.includes("#f9fe4d"));
  assert.ok(html.includes("dsuc-quote"));
  assert.ok(html.includes("ACADEMY"));
  assert.ok(html.includes("<strong"));
  assert.ok(text.includes("https://dsuc.website/academy/solana-101"));
});

test("Admin email broadcasts and course-publish notifications work end-to-end on PG17", async (t) => {
  if (!process.env.DATABASE_URL) {
    t.skip("DATABASE_URL missing");
    return;
  }
  const url = new URL(process.env.DATABASE_URL);
  assert.ok(
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname),
    "Only disposable loopback databases are permitted",
  );
  const administrative = makePool();
  const databaseName = `email_test_${randomUUID().replaceAll("-", "")}`;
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
  const prevApiKey = process.env.RESEND_API_KEY;
  const prevFrom = process.env.RESEND_FROM_EMAIL;
  t.after(async () => {
    setResendSender(null);
    if (prevApiKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevApiKey;
    if (prevFrom === undefined) delete process.env.RESEND_FROM_EMAIL;
    else process.env.RESEND_FROM_EMAIL = prevFrom;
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
      },
    },
  );
  assert.equal(migration.status, 0, `${migration.stdout}\n${migration.stderr}`);

  runtime = new pg.Pool({
    connectionString: url.toString(),
    options: "-c role=dsuc_api -c search_path=dsuc,pg_catalog,pg_temp",
    max: 10,
    connectionTimeoutMillis: 5000,
  });

  const deptKey = "tech";
  await db.query("INSERT INTO departments(key, name) VALUES($1, 'Technical') ON CONFLICT DO NOTHING", [deptKey]);

  const users = {
    president: randomUUID(),
    deptLead: randomUUID(),
    mentor: randomUUID(),
    community: randomUUID(),
    locked: randomUUID(),
    noEmail: randomUUID(),
  };

  for (const [id, email, name, role, pos, dept, status] of [
    [users.president, "president@dsuc.website", "Chủ nhiệm", "member", "president", deptKey, "active"],
    [users.deptLead, "lead@dsuc.website", "Trưởng ban Tech", "member", null, deptKey, "active"],
    [users.mentor, "mentor@dsuc.website", "Mentor A", "mentor", null, null, "active"],
    [users.community, "community@dsuc.website", "Community B", "community", null, null, "active"],
    [users.locked, "locked@dsuc.website", "Locked C", "member", null, deptKey, "locked"],
    [users.noEmail, null, "No Email D", "member", null, deptKey, "active"],
  ] as const) {
    await db.query(
      "INSERT INTO users(id, privy_did, email, display_name, role, position, department, status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
      [id, `did:privy:email-${id}`, email, name, role, pos, dept, status],
    );
  }
  await db.query("UPDATE departments SET lead_user_id=$1 WHERE key=$2", [users.deptLead, deptKey]);

  const noop: RouteHandler = async () => false;
  const app = createApp(
    runtime,
    {
      corsOrigins: new Set(["https://admin.dsuc.website"]),
      identity: {
        async verify(token) {
          if (!token.startsWith("email-")) throw new InvalidSessionError("Invalid");
          return { did: `did:privy:${token}`, email: null, embeddedSolanaAddress: null, frozen: false };
        },
      },
      accounts: createAccountStore(runtime),
    },
    {
      database: runtime,
      routes: createRouteRegistry({
        publicContent: noop,
        profile: noop,
        members: noop,
        academy: noop,
        adminUsers: noop,
        badges: noop,
        adminCourses: handleAdminCourses,
        playground: noop,
        social: noop,
        subtitles: noop,
        adminEmails: handleAdminEmails,
        agentConnections: noop,
      }),
    },
  );

  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    server.closeAllConnections();
    server.close();
    await once(server, "close");
  });
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  const base = `http://127.0.0.1:${addr.port}`;

  async function req(userId: string, method: string, path: string, body?: unknown) {
    const headers: Record<string, string> = {
      authorization: `Bearer email-${userId}`,
    };
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await fetch(`${base}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  }

  // 1. RBAC: community & mentor denied; president & department lead allowed
  assert.equal((await req(users.community, "GET", "/admin/emails")).status, 403);
  assert.equal((await req(users.mentor, "GET", "/admin/emails")).status, 403);

  // 2. Unconfigured Resend returns configured:false and 503 email_not_configured on send
  delete process.env.RESEND_API_KEY;
  const unconf = await req(users.deptLead, "GET", "/admin/emails");
  assert.equal(unconf.status, 200);
  assert.equal(unconf.body.configured, false);
  assert.deepEqual(unconf.body.items, []);

  const sendUnconf = await req(users.deptLead, "POST", "/admin/emails/send", {
    subject: "Hello",
    body_markdown: "Body",
    audience: "all",
  });
  assert.equal(sendUnconf.status, 503);
  assert.equal(sendUnconf.body.error.code, "email_not_configured");

  // 3. Preview recipient counts accurately exclude locked & null-email users
  assert.equal((await req(users.deptLead, "POST", "/admin/emails/preview", { audience: "all" })).body.recipient_count, 4);
  assert.equal((await req(users.deptLead, "POST", "/admin/emails/preview", { audience: "members_and_mentors" })).body.recipient_count, 3);
  assert.equal((await req(users.deptLead, "POST", "/admin/emails/preview", { audience: "community" })).body.recipient_count, 1);
  assert.equal((await req(users.deptLead, "POST", "/admin/emails/preview", { audience: "department", department_key: deptKey })).body.recipient_count, 2);
  assert.equal((await req(users.deptLead, "POST", "/admin/emails/preview", { audience: "department", department_key: "nonexistent" })).status, 422);

  // 4. Configured Resend: test_only sends only to current admin & does not log broadcast
  process.env.RESEND_API_KEY = "re_test_key_123";
  process.env.RESEND_FROM_EMAIL = "DSUC <noreply@dsuc.website>";
  const sentBatches: ResendEmailMessage[][] = [];
  setResendSender(async (messages) => {
    sentBatches.push(messages);
    return { sent: messages.length, failed: 0 };
  });

  const testSend = await req(users.deptLead, "POST", "/admin/emails/send", {
    subject: "Workshop tuần này",
    body_markdown: "Nội dung **quan trọng**",
    cta_label: "Đăng ký",
    cta_url: "https://lu.ma/dsuc",
    audience: "all",
    test_only: true,
  });
  assert.equal(testSend.status, 200);
  assert.equal(testSend.body.test_only, true);
  assert.equal(testSend.body.sent_to, "lead@dsuc.website");
  assert.equal(testSend.body.broadcast, null);
  assert.equal(sentBatches.length, 1);
  assert.equal(sentBatches[0]!.length, 1);
  assert.equal(sentBatches[0]![0]!.subject, "[TEST] Workshop tuần này");

  // 5. Real manual broadcast persists history + audit log
  sentBatches.length = 0;
  const realSend = await req(users.president, "POST", "/admin/emails/send", {
    subject: "Thông báo chung",
    body_markdown: "Chào anh em **DSUC**!",
    audience: "members_and_mentors",
  });
  assert.equal(realSend.status, 200);
  assert.equal(realSend.body.test_only, false);
  assert.equal(realSend.body.broadcast.kind, "manual");
  assert.equal(realSend.body.broadcast.recipient_count, 3);
  assert.equal(realSend.body.broadcast.sent_count, 3);
  assert.equal(realSend.body.broadcast.failed_count, 0);
  assert.equal(realSend.body.broadcast.status, "sent");
  assert.equal(sentBatches[0]!.length, 3);

  const history = await req(users.president, "GET", "/admin/emails");
  assert.equal(history.status, 200);
  assert.equal(history.body.configured, true);
  assert.equal(history.body.items.length, 1);
  assert.equal(history.body.items[0].id, realSend.body.broadcast.id);

  const auditCount = (
    await db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM audit_log WHERE table_name='email_broadcasts' AND action='email.broadcast'",
    )
  ).rows[0]!.n;
  assert.equal(auditCount, 1);

  // 6. Course publish with notify_learners=true sends to matching visibility audience
  //    and never fails publish even when Resend errors
  await db.query("INSERT INTO tracks(key, title, sort_order) VALUES ('solana', 'Solana', 1) ON CONFLICT DO NOTHING");
  const chapterId = randomUUID();
  const lessonId = randomUUID();
  const createdCourse = await req(users.president, "POST", "/admin/courses", {
    title: "Solana Email Test",
    slug: "solana-email-test",
    track_key: "solana",
    visibility: "member_only",
  });
  assert.equal(createdCourse.status, 201);
  const courseId = createdCourse.body.id;

  const saved = await req(users.president, "PATCH", `/admin/courses/${courseId}`, {
    base_updated_at: createdCourse.body.updated_at,
    certificate: false,
    description: "Khoá học test gửi mail tự động",
    chapters: [
      {
        id: chapterId,
        title: "Chương 1",
        lessons: [
          {
            id: lessonId,
            title: "Bài 1",
            kind: "reading",
            visible: true,
            duration_minutes: 5,
            question_count: 0,
          },
        ],
      },
    ],
  });
  assert.equal(saved.status, 200);
  await db.query(
    "UPDATE lessons SET content = $2::jsonb WHERE id = $1",
    [lessonId, JSON.stringify({ type: "reading", markdown: "# Hello", files: [] })],
  );

  sentBatches.length = 0;
  const pubOk = await req(users.president, "POST", `/admin/courses/${courseId}/publish`, {
    notify_learners: true,
  });
  assert.equal(pubOk.status, 200);
  assert.equal(pubOk.body.status, "published");
  assert.equal(pubOk.body.email_notification.attempted, true);
  assert.equal(pubOk.body.email_notification.status, "sent");
  assert.equal(pubOk.body.email_notification.audience, "members_and_mentors");
  assert.equal(pubOk.body.email_notification.sent_count, 3);
  assert.equal(sentBatches[0]!.length, 3);
  assert.ok(sentBatches[0]![0]!.html.includes("https://dsuc.website/academy/solana-email-test"));

  // Republishing the same course with notify_learners:true is deduplicated (no duplicate spam)
  sentBatches.length = 0;
  const pubRepeat = await req(users.president, "POST", `/admin/courses/${courseId}/publish`, {
    notify_learners: true,
  });
  assert.equal(pubRepeat.status, 200);
  assert.equal(pubRepeat.body.email_notification.attempted, false);
  assert.equal(pubRepeat.body.email_notification.status, "skipped_already_notified");
  assert.equal(sentBatches.length, 0);

  // Even if Resend fails on a new course, publish still returns 200 and records failed broadcast
  const course2Res = await req(users.president, "POST", "/admin/courses", {
    title: "Solana Fail Mail Test",
    slug: "solana-fail-mail-test",
    track_key: "solana",
    visibility: "member_only",
  });
  assert.equal(course2Res.status, 201);
  const c2Id = course2Res.body.id;
  const ch2 = randomUUID();
  const l2 = randomUUID();
  await req(users.president, "PATCH", `/admin/courses/${c2Id}`, {
    base_updated_at: course2Res.body.updated_at,
    certificate: false,
    description: "Test failure resilience",
    chapters: [{ id: ch2, title: "C1", lessons: [{ id: l2, title: "L1", kind: "reading", visible: true, duration_minutes: 5, question_count: 0 }] }],
  });
  await db.query("UPDATE lessons SET content = $2::jsonb WHERE id = $1", [l2, JSON.stringify({ type: "reading", markdown: "# Hi", files: [] })]);

  setResendSender(async (messages) => ({
    sent: 0,
    failed: messages.length,
    retryable: false,
    error: "Resend HTTP 500: upstream outage",
  }));
  const pubFailMail = await req(users.president, "POST", `/admin/courses/${c2Id}/publish`, {
    notify_learners: true,
  });
  assert.equal(pubFailMail.status, 200);
  assert.equal(pubFailMail.body.status, "published");
  assert.equal(pubFailMail.body.email_notification.status, "failed");
  assert.ok(pubFailMail.body.email_notification.error.includes("500"));

  // Retry failed broadcast succeeds and only resends failed deliveries
  setResendSender(async (messages) => {
    sentBatches.push(messages);
    return {
      sent: messages.length,
      failed: 0,
      providerMessageIds: messages.map((_, i) => `re_msg_${i}`),
    };
  });
  const retried = await req(
    users.president,
    "POST",
    `/admin/emails/${pubFailMail.body.email_notification.broadcast_id}/retry`,
  );
  assert.equal(retried.status, 200);
  assert.equal(retried.body.requeued_count, 3);
  assert.equal(retried.body.broadcast.status, "sent");

  // Webhook signature verification, delivered + bounced suppression, out-of-order guard
  const whKey = `whsec_${Buffer.from("dsuc-webhook-secret-key-32bytes!").toString("base64")}`;
  process.env.RESEND_WEBHOOK_SECRET = whKey;
  const signWh = (rawBody: string, ts = Math.floor(Date.now() / 1000)) => {
    const id = `msg_${randomUUID()}`;
    const sig = createHmac("sha256", Buffer.from(whKey.slice(6), "base64"))
      .update(`${id}.${ts}.${rawBody}`, "utf8")
      .digest("base64");
    return { "svix-id": id, "svix-timestamp": String(ts), "svix-signature": `v1,${sig}` };
  };
  const bounceBody = JSON.stringify({ type: "email.bounced", data: { email_id: "re_msg_0" } });
  assert.equal(verifyResendWebhookSignature(bounceBody, signWh(bounceBody), whKey), true);
  assert.equal(verifyResendWebhookSignature(bounceBody, signWh(bounceBody, 1000), whKey), false);

  const whRes = await fetch(`${base}/webhooks/resend`, {
    method: "POST",
    headers: { "content-type": "application/json", ...signWh(bounceBody) },
    body: bounceBody,
  });
  assert.equal(whRes.status, 200);

  // Out-of-order delayed event after bounced must not downgrade bounced
  const delayedBody = JSON.stringify({ type: "email.delivery_delayed", data: { email_id: "re_msg_0" } });
  const whLate = await fetch(`${base}/webhooks/resend`, {
    method: "POST",
    headers: { "content-type": "application/json", ...signWh(delayedBody) },
    body: delayedBody,
  });
  assert.equal(whLate.status, 200);
  const detail = await req(
    users.president,
    "GET",
    `/admin/emails/${pubFailMail.body.email_notification.broadcast_id}`,
  );
  assert.equal(detail.status, 200);
  assert.equal(detail.body.deliveries.bounced, 1);

  // Bounced email is now excluded from future audience previews
  const previewAfterBounce = await req(users.president, "POST", "/admin/emails/preview", {
    audience: "members_and_mentors",
  });
  assert.equal(previewAfterBounce.body.recipient_count, 2);
  assert.equal(previewAfterBounce.body.suppressed_excluded_count, 1);

  // Scheduled/queued broadcast can be cancelled; worker tick cancels broadcasts whose creator lost admin
  const queued = await req(users.president, "POST", "/admin/emails/send", {
    subject: "Scheduled test",
    body_markdown: "Future message",
    audience: "members_and_mentors",
    enqueue_only: true,
    idempotency_key: "sched-cancel-1",
  });
  assert.equal(queued.status, 200);
  assert.equal(queued.body.broadcast.status, "queued");
  const cancelled = await req(
    users.president,
    "POST",
    `/admin/emails/${queued.body.broadcast.id}/cancel`,
  );
  assert.equal(cancelled.status, 200);
  assert.equal(cancelled.body.cancelled, true);

  const tickRes = await runEmailOutboxTick(runtime);
  assert.equal(tickRes.skipped_locked, false);

  const historyAfter = await req(users.president, "GET", "/admin/emails");
  assert.equal(historyAfter.status, 200);
  assert.equal(historyAfter.body.items.length, 4);
  assert.equal(historyAfter.body.items[0].kind, "manual");
  assert.equal(historyAfter.body.items[0].status, "cancelled");
  assert.equal(historyAfter.body.items[0].cancelled_by, users.president);
  assert.ok(
    historyAfter.body.items.some(
      (i: { kind: string; course_slug: string | null }) =>
        i.kind === "course_published" && i.course_slug === "solana-email-test",
    ),
  );

  // 7. Issue #284 — Scheduled email broadcasts: validation, PATCH, cancel, ?status= filter, and max:1 pool tick
  const tooSoon = new Date(Date.now() + 30_000).toISOString();
  const tooFar = new Date(Date.now() + 91 * 24 * 60 * 60 * 1000).toISOString();
  const validFuture = new Date(Date.now() + 10 * 60_000).toISOString();
  const updatedFuture = new Date(Date.now() + 20 * 60_000).toISOString();

  assert.equal(
    (await req(users.president, "POST", "/admin/emails/send", {
      subject: "Test + schedule forbidden",
      body_markdown: "Nope",
      audience: "all",
      test_only: true,
      scheduled_at: validFuture,
    })).status,
    422,
  );
  assert.equal(
    (await req(users.president, "POST", "/admin/emails/send", {
      subject: "Too soon",
      body_markdown: "Nope",
      audience: "all",
      scheduled_at: tooSoon,
    })).status,
    422,
  );
  assert.equal(
    (await req(users.president, "POST", "/admin/emails/send", {
      subject: "Too far",
      body_markdown: "Nope",
      audience: "all",
      scheduled_at: tooFar,
    })).status,
    422,
  );

  sentBatches.length = 0;
  const sched1 = await req(users.president, "POST", "/admin/emails/send", {
    subject: "Lịch gửi 1",
    body_markdown: "Nội dung ban đầu",
    audience: "all",
    scheduled_at: validFuture,
  });
  assert.equal(sched1.status, 200, JSON.stringify(sched1.body));
  assert.equal(sched1.body.broadcast.status, "scheduled");
  assert.equal(sched1.body.broadcast.scheduled_at, validFuture);
  assert.equal(sched1.body.broadcast.cancelled_at, null);
  assert.equal(sentBatches.length, 0);

  // ?status=scheduled filter returns only scheduled broadcasts
  const onlyScheduled = await req(users.president, "GET", "/admin/emails?status=scheduled");
  assert.equal(onlyScheduled.status, 200);
  assert.equal(onlyScheduled.body.items.length, 1);
  assert.equal(onlyScheduled.body.items[0].id, sched1.body.broadcast.id);

  // PATCH /admin/emails/{id} updates scheduled broadcast content, audience, and scheduled_at
  const patchedSched = await req(users.president, "PATCH", `/admin/emails/${sched1.body.broadcast.id}`, {
    subject: "Lịch gửi 1 (đã sửa)",
    audience: "community",
    scheduled_at: updatedFuture,
  });
  assert.equal(patchedSched.status, 200, JSON.stringify(patchedSched.body));
  assert.equal(patchedSched.body.subject, "Lịch gửi 1 (đã sửa)");
  assert.equal(patchedSched.body.audience, "community");
  assert.equal(patchedSched.body.recipient_count, 1);
  assert.equal(patchedSched.body.scheduled_at, updatedFuture);

  // Editing or cancelling an already-sent broadcast returns 409 broadcast_not_scheduled
  const editSent = await req(users.president, "PATCH", `/admin/emails/${realSend.body.broadcast.id}`, {
    subject: "Should fail",
  });
  assert.equal(editSent.status, 409);
  assert.equal(editSent.body.error.code, "broadcast_not_scheduled");

  const cancelSent = await req(users.president, "POST", `/admin/emails/${realSend.body.broadcast.id}/cancel`);
  assert.equal(cancelSent.status, 409);
  assert.equal(cancelSent.body.error.code, "broadcast_not_scheduled");

  // Cancel a scheduled broadcast records cancelled_at & cancelled_by
  const schedToCancel = await req(users.deptLead, "POST", "/admin/emails/send", {
    subject: "Lịch sẽ huỷ",
    body_markdown: "Nội dung huỷ",
    audience: "community",
    scheduled_at: validFuture,
  });
  assert.equal(schedToCancel.status, 200);
  const cancelledSched = await req(
    users.president,
    "POST",
    `/admin/emails/${schedToCancel.body.broadcast.id}/cancel`,
  );
  assert.equal(cancelledSched.status, 200, JSON.stringify(cancelledSched.body));
  assert.equal(cancelledSched.body.cancelled, true);
  assert.equal(cancelledSched.body.broadcast.status, "cancelled");
  assert.ok(cancelledSched.body.broadcast.cancelled_at);
  assert.equal(cancelledSched.body.broadcast.cancelled_by, users.president);

  // Due scheduled broadcast dispatches via runEmailOutboxTick on a max:1 pool (no deadlock, live recipients, no dupes)
  await db.query(
    "UPDATE email_broadcasts SET scheduled_at = now() - interval '1 minute', scheduled_for = now() - interval '1 minute' WHERE id = $1::uuid",
    [sched1.body.broadcast.id],
  );
  const singlePool = new pg.Pool({
    connectionString: url.toString(),
    options: "-c role=dsuc_api -c search_path=dsuc,pg_catalog,pg_temp",
    max: 1,
    connectionTimeoutMillis: 5000,
  });
  try {
    sentBatches.length = 0;
    const dueTick = await runEmailOutboxTick(singlePool);
    assert.equal(dueTick.skipped_locked, false);
    assert.equal(dueTick.dispatched_scheduled, 1);
    assert.equal(dueTick.processed_broadcasts, 1);
    assert.equal(sentBatches.length, 1);
    assert.equal(sentBatches[0]!.length, 1);
    assert.deepEqual(sentBatches[0]![0]!.to, ["community@dsuc.website"]);

    const afterTick = await req(users.president, "GET", `/admin/emails/${sched1.body.broadcast.id}`);
    assert.equal(afterTick.status, 200);
    assert.equal(afterTick.body.broadcast.status, "sent");
    assert.equal(afterTick.body.broadcast.sent_count, 1);

    // Second tick does not send duplicates
    sentBatches.length = 0;
    const repeatTick = await runEmailOutboxTick(singlePool);
    assert.equal(repeatTick.dispatched_scheduled, 0);
    assert.equal(repeatTick.processed_broadcasts, 0);
    assert.equal(sentBatches.length, 0);
  } finally {
    await singlePool.end();
  }
});
