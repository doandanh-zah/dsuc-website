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
import { handleSocial } from "./routes/social.ts";
import { setSocialLlmClient } from "./features/social/llm.ts";
import type { RouteHandler } from "./routes/types.ts";

test("Social workspace operations enforce RBAC, persist under dsuc_api RLS, and record audit", async (t) => {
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
  const databaseName = `social_test_${randomUUID().replaceAll("-", "")}`;
  const inheritedLocale = (
    await administrative.query<{ lc_ctype: string }>(
      "SELECT datctype AS lc_ctype FROM pg_database WHERE datname=current_database()",
    )
  ).rows[0]!.lc_ctype;
  const locale = ["C", "POSIX"].includes(inheritedLocale)
    ? process.platform === "darwin" ? "en_US.UTF-8" : "C.UTF-8"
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
  assert.equal(migration.status, 0, "Canonical CLI must initialize fixture database");

  runtime = new pg.Pool({
    connectionString: url.toString(),
    options: "-c role=dsuc_api -c search_path=dsuc,pg_catalog,pg_temp",
    max: 10,
    connectionTimeoutMillis: 5000,
  });
  assert.equal((await runtime.query("SELECT current_user AS name")).rows[0].name, "dsuc_api");

  const users = {
    mediaLead: randomUUID(),
    president: randomUUID(),
    mediaMember: randomUUID(),
    corelead: randomUUID(),
    plainMember: randomUUID(),
    community: randomUUID(),
    mentor: randomUUID(),
  };

  for (const [key, name, sortOrder] of [
    ["media", "Media", 1],
    ["core", "Core", 2],
    ["tech", "Tech", 3],
  ] as const) {
    await db.query(
      "INSERT INTO departments(key, name, sort_order) VALUES ($1,$2,$3) ON CONFLICT (key) DO NOTHING",
      [key, name, sortOrder],
    );
  }

  for (const [id, name, role, position, department] of [
    [users.mediaLead, "Võ Minh Thư", "member", "media_lead", "media"],
    [users.president, "Trần Minh Khoa", "member", "president", "core"],
    [users.mediaMember, "Lê Thu Hà", "member", null, "media"],
    [users.corelead, "Nguyễn Core", "member", "corelead", "tech"],
    [users.plainMember, "Phạm Tech", "member", null, "tech"],
    [users.community, "Khách Cộng Đồng", "community", null, null],
    [users.mentor, "Anh Mentor", "mentor", null, null],
  ] as const) {
    await db.query(
      "INSERT INTO users(id, privy_did, email, display_name, role, position, department) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [id, `did:privy:social-${id}`, `${id}@example.invalid`, name, role, position, department],
    );
  }

  const noop: RouteHandler = async () => false;
  const app = createApp(
    runtime,
    {
      corsOrigins: new Set(["https://social.dsuc.website"]),
      identity: {
        async verify(token) {
          if (!token.startsWith("social-")) throw new InvalidSessionError("Invalid");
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
        adminCourses: noop,
        playground: noop,
        social: handleSocial,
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

  async function req(
    userId: string | null,
    method: string,
    path: string,
    body?: unknown,
  ) {
    const headers: Record<string, string> = {};
    if (userId) headers.authorization = `Bearer social-${userId}`;
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await fetch(`${base}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  }

  await t.test("RBAC blocks unauthenticated, community, mentor, and non-media members", async () => {
    assert.equal((await req(null, "GET", "/social/workspace")).status, 401);
    for (const denied of [users.community, users.mentor, users.plainMember]) {
      const r = await req(denied, "GET", "/social/workspace");
      assert.equal(r.status, 403);
      assert.equal(r.body.error.code, "forbidden");
    }
    for (const allowed of [users.mediaMember, users.corelead, users.mediaLead, users.president]) {
      const r = await req(allowed, "GET", "/social/workspace");
      assert.equal(r.status, 200);
      assert.equal(r.body.channels.length, 6);
      assert.equal(r.body.agents.length, 3);
      assert.equal(r.body.agents[0].llm_model, "gpt-4.1-mini");
      assert.equal(r.body.emergency_paused, false);
    }
  });

  let planId = "";
  let postId = "";
  let mediaAssetId = "";

  await t.test("Plans lifecycle: create, edit, submit, request-changes, approve + approver guard", async () => {
    const created = await req(users.mediaMember, "POST", "/social/plans", {
      title: "Recap Hackathon 11/2026",
      goal: "Giới thiệu 6 đội dự thi",
      start_date: "2026-11-26",
      end_date: "2026-12-10",
      channels: ["facebook", "x"],
      event_url: "https://lu.ma/dsuc-hackathon",
    });
    assert.equal(created.status, 201);
    planId = created.body.id;
    assert.equal(created.body.status, "draft");
    assert.equal(created.body.events.length, 1);

    const updated = await req(users.corelead, "PATCH", `/social/plans/${planId}`, {
      goal: "Lan toả kết quả hackathon",
    });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.goal, "Lan toả kết quả hackathon");

    const submitted = await req(users.mediaMember, "POST", `/social/plans/${planId}/submit`);
    assert.equal(submitted.status, 200);
    assert.equal(submitted.body.status, "pending_review");

    // Non-approver cannot approve or request changes
    const deniedApprove = await req(users.mediaMember, "POST", `/social/plans/${planId}/approve`, { note: "" });
    assert.equal(deniedApprove.status, 403);
    assert.equal(deniedApprove.body.error.code, "approver_only");

    // Empty note fails request-changes
    const badChanges = await req(users.mediaLead, "POST", `/social/plans/${planId}/request-changes`, { note: "   " });
    assert.equal(badChanges.status, 422);
    assert.equal(badChanges.body.error.code, "note_required");

    const changes = await req(users.mediaLead, "POST", `/social/plans/${planId}/request-changes`, {
      note: "Bổ sung bài LinkedIn",
    });
    assert.equal(changes.status, 200);
    assert.equal(changes.body.status, "changes_requested");
    assert.equal(changes.body.review_feedback.note, "Bổ sung bài LinkedIn");

    const approved = await req(users.president, "POST", `/social/plans/${planId}/approve`, { note: "" });
    assert.equal(approved.status, 200);
    assert.equal(approved.body.status, "approved");
    assert.equal(approved.body.approved_by.name, "Trần Minh Khoa");
  });

  await t.test("Submissions create media assets and reject SVG URLs", async () => {
    const svgBad = await req(users.mediaMember, "POST", "/social/submissions", {
      files: [{ name: "bad.svg", kind: "image", size_label: "10 KB", url: "https://cdn.example/bad.svg" }],
      plan_id: planId,
      post_id: null,
      brief: "Test svg",
      needed_before: "Tuần này",
    });
    assert.equal(svgBad.status, 422);

    const sub = await req(users.mediaMember, "POST", "/social/submissions", {
      files: [
        { name: "recap-01.jpg", kind: "image", size_label: "2,1 MB", url: "https://cdn.example/recap-01.jpg" },
        { name: "recap-clip.mp4", kind: "video", size_label: "24 MB", url: null },
      ],
      plan_id: planId,
      post_id: null,
      brief: "Ảnh và video sân khấu demo",
      needed_before: "28/11 · 18:00",
    });
    assert.equal(sub.status, 201);
    assert.equal(sub.body.media_kind, "mixed");
    assert.equal(sub.body.summary, "1 ảnh, 1 video");

    const ws = await req(users.mediaMember, "GET", "/social/workspace");
    assert.equal(ws.body.media.length, 2);
    mediaAssetId = ws.body.media[0].id;
  });

  await t.test("Posts lifecycle: create, edit, approve, reschedule, batch-approve, unschedule", async () => {
    const created = await req(users.mediaMember, "POST", "/social/posts", {
      title: "Ảnh recap Hackathon P1",
      plan_id: planId,
      channels: ["facebook", "x"],
      scheduled_date: "2027-01-15",
      scheduled_time: "19:00",
      auto_schedule: false,
      caption_shared: "Nhìn lại 48 giờ hackathon của DSUC!",
      caption_overrides: { x: "48h Solana hackathon recap!" },
      media_ids: [mediaAssetId],
      submit_for_review: true,
    });
    assert.equal(created.status, 201);
    postId = created.body.id;
    assert.equal(created.body.status, "pending_review");
    assert.equal(created.body.media.length, 1);

    const approved = await req(users.mediaLead, "POST", `/social/posts/${postId}/approve`, { note: "" });
    assert.equal(approved.status, 200);
    assert.equal(approved.body.status, "scheduled");

    // Non-approver cannot reschedule scheduled post
    const deniedResched = await req(users.mediaMember, "POST", `/social/posts/${postId}/reschedule`, {
      scheduled_date: "2027-01-16",
      scheduled_time: "18:00",
    });
    assert.equal(deniedResched.status, 403);

    // Past date rejected
    const pastResched = await req(users.mediaLead, "POST", `/social/posts/${postId}/reschedule`, {
      scheduled_date: "2020-01-01",
      scheduled_time: "12:00",
    });
    assert.equal(pastResched.status, 422);
    assert.equal(pastResched.body.error.code, "past_time");

    // Outside publisher window (07:00-22:30) rejected
    const outsideResched = await req(users.mediaLead, "POST", `/social/posts/${postId}/reschedule`, {
      scheduled_date: "2027-01-16",
      scheduled_time: "23:30",
    });
    assert.equal(outsideResched.status, 422);
    assert.equal(outsideResched.body.error.code, "outside_window");

    // Valid reschedule moves scheduled post back to pending_review (require_approval=true)
    const resched = await req(users.mediaLead, "POST", `/social/posts/${postId}/reschedule`, {
      scheduled_date: "2027-01-16",
      scheduled_time: "20:00",
    });
    assert.equal(resched.status, 200);
    assert.equal(resched.body.movedToPending, true);
    assert.equal(resched.body.post.status, "pending_review");

    // Batch approve moves it back to scheduled
    const batch = await req(users.president, "POST", "/social/approvals/batch-approve", {
      items: [{ kind: "post", id: postId }],
    });
    assert.equal(batch.status, 200);
    assert.equal(batch.body.approved_count, 1);

    // Unschedule reverts to draft
    const unsched = await req(users.mediaLead, "POST", `/social/posts/${postId}/unschedule`);
    assert.equal(unsched.status, 200);
    assert.equal(unsched.body.status, "draft");
  });

  await t.test("Agents config, emergency pause/resume, and channels connect/disconnect", async () => {
    // Non-approver cannot update agent or pause
    assert.equal((await req(users.mediaMember, "PATCH", "/social/agents/publisher", { tone: "Mới" })).status, 403);
    assert.equal((await req(users.mediaMember, "POST", "/social/agents/emergency-pause", { reason: "Test" })).status, 403);
    assert.equal((await req(users.mediaMember, "POST", "/social/channels/x/connect", { account_name: "@dsuc" })).status, 403);

    const updatedAgent = await req(users.mediaLead, "PATCH", "/social/agents/publisher", {
      llm_model: "gpt-4.1-mini",
      window_start: "08:00",
      window_end: "22:00",
    });
    assert.equal(updatedAgent.status, 200);
    assert.equal(updatedAgent.body.window_start, "08:00");

    const paused = await req(users.president, "POST", "/social/agents/emergency-pause", {
      reason: "Sự cố thông tin sự kiện",
    });
    assert.equal(paused.status, 200);
    assert.equal(paused.body.emergency_paused, true);
    assert.ok(paused.body.agents.every((a: { status: string }) => a.status === "paused"));

    const resumed = await req(users.president, "POST", "/social/agents/resume-all", {
      catch_up_missed: false,
    });
    assert.equal(resumed.status, 200);
    assert.equal(resumed.body.emergency_paused, false);
    assert.ok(resumed.body.agents.every((a: { status: string }) => a.status === "running"));

    // Connect X, approve post to scheduled, then disconnect X -> post reverts to draft
    const connected = await req(users.mediaLead, "POST", "/social/channels/x/connect", {
      account_name: "@dsuc_dut",
    });
    assert.equal(connected.status, 200);
    const xCh = connected.body.channels.find((c: { key: string }) => c.key === "x");
    assert.equal(xCh.status, "connected");
    assert.equal(xCh.account_name, "@dsuc_dut");

    await req(users.mediaLead, "POST", `/social/posts/${postId}/approve`, { note: "" });
    const disconnected = await req(users.mediaLead, "POST", "/social/channels/x/disconnect");
    assert.equal(disconnected.status, 200);
    const xAfter = disconnected.body.channels.find((c: { key: string }) => c.key === "x");
    assert.equal(xAfter.status, "disconnected");
    const postAfter = disconnected.body.posts.find((p: { id: string }) => p.id === postId);
    assert.equal(postAfter.status, "draft");

    // Verify audit rows were recorded
    const auditCount = (await db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM audit_log WHERE table_name LIKE 'social_%'",
    )).rows[0]!.n;
    assert.ok(auditCount >= 10, `Expected >= 10 social audit rows, got ${auditCount}`);
  });

  await t.test("Server-side LLM endpoints: draft-caption and suggest-schedule respect pause state and key config", async () => {
    t.after(() => setSocialLlmClient(null));

    // Without API key configured: draft-caption returns 503, suggest-schedule uses deterministic fallback
    setSocialLlmClient({
      isConfigured: () => false,
      async completeJson() { throw new Error("should not call"); },
    });
    const noKey = await req(users.mediaMember, "POST", "/social/agents/draft-caption", {
      brief: "Thông báo mở lớp Solana 101",
      channels: ["facebook", "x"],
    });
    assert.equal(noKey.status, 503);
    assert.equal(noKey.body.error.code, "llm_not_configured");

    const detSlot = await req(users.mediaMember, "POST", "/social/agents/suggest-schedule", {
      channels: ["facebook"],
      preferred_date: "2027-02-01",
    });
    assert.equal(detSlot.status, 200);
    assert.equal(detSlot.body.source, "deterministic");
    assert.match(detSlot.body.scheduled_date, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(detSlot.body.scheduled_time, /^\d{2}:\d{2}$/);

    // With mock LLM client configured: both draft-caption and suggest-schedule use LLM
    setSocialLlmClient({
      isConfigured: () => true,
      async completeJson(r) {
        if (r.system.includes("Agent Lên lịch")) {
          const parsed = JSON.parse(r.user) as { candidates: Array<{ scheduled_date: string; scheduled_time: string }> };
          const pick = parsed.candidates[0]!;
          return JSON.stringify({
            scheduled_date: pick.scheduled_date,
            scheduled_time: pick.scheduled_time,
            rationale: "Khung giờ tối ưu tương tác sinh viên.",
          });
        }
        return JSON.stringify({
          caption_shared: "DSUC mở lớp Solana 101 miễn phí tại DUT! #DSUC #Solana",
          caption_overrides: { x: "DSUC Solana 101 is live! #DSUC #Solana" },
          checks: [{ status: "pass", text: "Đúng giọng văn DSUC" }],
        });
      },
    });

    const drafted = await req(users.mediaMember, "POST", "/social/agents/draft-caption", {
      brief: "Thông báo mở lớp Solana 101",
      title: "Mở lớp Solana 101",
      plan_id: planId,
      channels: ["facebook", "x"],
    });
    assert.equal(drafted.status, 200);
    assert.equal(drafted.body.model, "gpt-4.1-mini");
    assert.ok(drafted.body.caption_shared.includes("Solana 101"));
    assert.ok(drafted.body.caption_overrides.x.includes("Solana 101"));
    assert.equal(drafted.body.checks.length, 1);

    const llmSlot = await req(users.mediaMember, "POST", "/social/agents/suggest-schedule", {
      channels: ["facebook", "x"],
      preferred_date: "2027-02-02",
      title: "Mở lớp Solana 101",
    });
    assert.equal(llmSlot.status, 200);
    assert.equal(llmSlot.body.source, "llm");
    assert.equal(llmSlot.body.model, "gpt-4.1-mini");

    // When emergency paused, both endpoints return 409 agent_paused
    await req(users.president, "POST", "/social/agents/emergency-pause", { reason: "Pause LLM test" });
    const pausedDraft = await req(users.mediaMember, "POST", "/social/agents/draft-caption", {
      brief: "Test paused",
      channels: ["facebook"],
    });
    assert.equal(pausedDraft.status, 409);
    assert.equal(pausedDraft.body.error.code, "agent_paused");

    const pausedSlot = await req(users.mediaMember, "POST", "/social/agents/suggest-schedule", {
      channels: ["facebook"],
    });
    assert.equal(pausedSlot.status, 409);
    assert.equal(pausedSlot.body.error.code, "agent_paused");
  });
});
