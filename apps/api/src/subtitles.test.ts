import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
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
import { handleAcademy } from "./routes/academy.ts";
import { handleAdminCourses } from "./routes/admin-courses.ts";
import { handleSubtitles } from "./routes/subtitles.ts";
import { auditVia } from "./features/admin-users/audit.ts";
import { toolByName } from "./features/agent-access/tools.ts";
import { agentAccessConfig } from "./features/agent-access/config.ts";
import type { RouteHandler } from "./routes/types.ts";

test("Academy multi-language subtitle system: DB, API, ETag/clip, staged import, revisions/rollback, and MCP", async (t) => {
  if (!process.env.DATABASE_URL) {
    t.skip("DATABASE_URL missing");
    return;
  }
  const url = new URL(process.env.DATABASE_URL);
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname), "Loopback DB only");
  const administrative = makePool();
  const databaseName = `subtitles_test_${randomUUID().replaceAll("-", "")}`;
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

  const adminId = randomUUID();
  const learnerId = randomUUID();
  const oauthClientId = randomUUID();
  await db.query(
    "INSERT INTO users(id, privy_did, email, display_name, role, position) VALUES ($1,$2,$3,'Admin Sub','member','president'), ($4,$5,$6,'Learner Sub','community',NULL)",
    [adminId, `did:privy:sub-${adminId}`, "admin@example.invalid", learnerId, `did:privy:sub-${learnerId}`, "learner@example.invalid"],
  );
  await db.query(
    "INSERT INTO oauth_clients(id, client_name, redirect_uris) VALUES ($1, 'Subtitle Agent', '[\"https://agent.example/cb\"]'::jsonb)",
    [oauthClientId],
  );
  await db.query("INSERT INTO tracks(key, title, sort_order) VALUES ('solana', 'Solana', 1) ON CONFLICT DO NOTHING");

  const noop: RouteHandler = async () => false;
  const app = createApp(
    runtime,
    {
      corsOrigins: new Set(["https://dsuc.website", "https://admin.dsuc.website"]),
      identity: {
        async verify(token) {
          if (!token.startsWith("sub-")) throw new InvalidSessionError("Invalid");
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
        academy: handleAcademy,
        adminUsers: noop,
        badges: noop,
        adminCourses: handleAdminCourses,
        playground: noop,
        social: noop,
        subtitles: handleSubtitles,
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
    extraHeaders: Record<string, string> = {},
  ) {
    const headers: Record<string, string> = { ...extraHeaders };
    if (userId) headers.authorization = `Bearer sub-${userId}`;
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await fetch(`${base}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
  }

  let videoId = "";
  let viUpdatedAt = "";
  let courseId = "";
  const chapterId = randomUUID();
  const videoLessonId = randomUUID();
  const readingLessonId = randomUUID();

  await t.test("Video asset upsert normalizes YouTube URLs and resolves idempotently", async () => {
    const first = await req(adminId, "POST", "/admin/videos", {
      source_url: "https://youtu.be/dQw4w9WgXcQ?t=42",
      title: "Solana Intro Video",
      duration_seconds: 600,
      default_lang: "vi",
      metadata: { glossary_profile: "solana-core" },
    });
    assert.equal(first.status, 201);
    assert.equal(first.body.provider, "youtube");
    assert.equal(first.body.external_id, "dQw4w9WgXcQ");
    videoId = first.body.id;

    // Resolving same YouTube video via watch URL returns 200 with same id
    const second = await req(adminId, "POST", "/admin/videos", {
      source_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      title: "Different Title",
    });
    assert.equal(second.status, 200);
    assert.equal(second.body.id, videoId);

    const listed = await req(adminId, "GET", "/admin/videos?provider=youtube&q=Solana");
    assert.equal(listed.status, 200);
    assert.equal(listed.body.items.length, 1);
  });

  await t.test("PUT/PATCH/validate/publish/revisions/rollback lifecycle + optimistic lock", async () => {
    const srt = [
      "1",
      "00:00:01,000 --> 00:00:04,500",
      "<b>Xin chào</b> các bạn đến với DSUC Academy.",
      "",
      "2",
      "00:00:05,000 --> 00:00:12,000",
      "Hôm nay chúng ta học về tài khoản trên Solana và cách xây dựng chương trình Anchor.",
      "",
      "3",
      "00:02:00,000 --> 00:02:05,000",
      "Phần này nằm ngoài đoạn clip đầu tiên.",
    ].join("\n");

    const putVi = await req(adminId, "PUT", `/admin/videos/${videoId}/subtitles/vi`, {
      label: "Tiếng Việt",
      is_default: true,
      raw_content: srt,
      format: "srt",
      split_options: { max_chars: 45 },
    });
    assert.equal(putVi.status, 201);
    assert.ok(putVi.body.draft_cue_count >= 4, "Long cue should be split");
    viUpdatedAt = putVi.body.updated_at;

    // Stale base_updated_at fails with 409 write_conflict
    const stale = await req(adminId, "PATCH", `/admin/videos/${videoId}/subtitles/vi`, {
      base_updated_at: "2020-01-01T00:00:00.000Z",
      shift_ms: 500,
    });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.error.code, "write_conflict");

    // Valid patch (strip HTML already happened, shift +100ms)
    const patched = await req(adminId, "PATCH", `/admin/videos/${videoId}/subtitles/vi`, {
      base_updated_at: viUpdatedAt,
      shift_ms: 100,
    });
    assert.equal(patched.status, 200);
    viUpdatedAt = patched.body.updated_at;

    const track = await req(adminId, "GET", `/admin/videos/${videoId}/subtitles/vi?offset=0&limit=2`);
    assert.equal(track.status, 200);
    assert.equal(track.body.cues.length, 2);
    assert.equal(track.body.cues[0].start_ms, 1100);
    assert.equal(track.body.cues[0].text, "Xin chào các bạn đến với DSUC Academy.");

    const valid = await req(adminId, "POST", `/admin/videos/${videoId}/subtitles/vi/validate`);
    assert.equal(valid.status, 200);
    assert.equal(valid.body.valid, true);

    // Publish v1
    const pub1 = await req(adminId, "POST", `/admin/videos/${videoId}/subtitles/vi/publish`, {
      base_updated_at: viUpdatedAt,
      change_note: "Initial VI release",
    });
    assert.equal(pub1.status, 200);
    assert.equal(pub1.body.version, 1);
    viUpdatedAt = pub1.body.updated_at;

    // Edit cue 0 and publish v2
    const edit2 = await req(adminId, "PATCH", `/admin/videos/${videoId}/subtitles/vi`, {
      base_updated_at: viUpdatedAt,
      cue_patches: [{ index: 0, text: "Chào mừng tới DSUC v2" }],
    });
    assert.equal(edit2.status, 200);
    const pub2 = await req(adminId, "POST", `/admin/videos/${videoId}/subtitles/vi/publish`, {
      base_updated_at: edit2.body.updated_at,
      change_note: "Update intro cue",
    });
    assert.equal(pub2.status, 200);
    assert.equal(pub2.body.version, 2);

    // Rollback to v1 -> appends v3
    const rb = await req(adminId, "POST", `/admin/videos/${videoId}/subtitles/vi/rollback`, {
      target_version: 1,
      sync_draft: true,
      change_note: "Revert intro wording",
    });
    assert.equal(rb.status, 200);
    assert.equal(rb.body.version, 3);
    assert.equal(rb.body.rolled_back_from_version, 1);

    const revs = await req(adminId, "GET", `/admin/videos/${videoId}/subtitles/vi/revisions`);
    assert.equal(revs.status, 200);
    assert.equal(revs.body.items.length, 3);
    assert.equal(revs.body.items[0].version, 3);

    const rev1 = await req(adminId, "GET", `/admin/videos/${videoId}/subtitles/vi/revisions/1?offset=0&limit=1`);
    assert.equal(rev1.status, 200);
    assert.equal(rev1.body.cues.length, 1);
    assert.equal(rev1.body.cues[0].text, "Xin chào các bạn đến với DSUC Academy.");
  });

  await t.test("Staged chunked import (idempotent retry + commit + abort) and reference alignment", async () => {
    const rawTranscript = "[00:01] Welcome to DSUC Academy.\n[00:05] Today we learn Solana accounts.\n[02:00] Outside first clip.";
    const mid = Math.floor(rawTranscript.length / 2);
    const chunk0 = rawTranscript.slice(0, mid);
    const chunk1 = rawTranscript.slice(mid);
    const totalSha = createHash("sha256").update(rawTranscript, "utf8").digest("hex");

    const started = await req(adminId, "POST", `/admin/videos/${videoId}/subtitles/en/imports`, {
      format: "transcript",
      expected_chunks: 2,
      expected_sha256: totalSha,
      label: "English",
    });
    assert.equal(started.status, 201);
    const sessionId = started.body.session_id;

    // Upload chunk 0 twice (idempotent retry)
    const c0a = await req(adminId, "PUT", `/admin/videos/${videoId}/subtitles/en/imports/${sessionId}/chunks/0`, { payload: chunk0 });
    assert.equal(c0a.status, 200);
    assert.equal(c0a.body.received_chunks, 1);
    const c0b = await req(adminId, "PUT", `/admin/videos/${videoId}/subtitles/en/imports/${sessionId}/chunks/0`, { payload: chunk0 });
    assert.equal(c0b.status, 200);
    assert.equal(c0b.body.received_chunks, 1);

    const c1 = await req(adminId, "PUT", `/admin/videos/${videoId}/subtitles/en/imports/${sessionId}/chunks/1`, { payload: chunk1 });
    assert.equal(c1.status, 200);
    assert.equal(c1.body.received_chunks, 2);

    const committed = await req(adminId, "POST", `/admin/videos/${videoId}/subtitles/en/imports/${sessionId}/commit`, {
      align_with_lang: "vi",
    });
    assert.equal(committed.status, 200);
    assert.equal(committed.body.draft_cue_count, 3);

    // Publish EN track
    const pubEn = await req(adminId, "POST", `/admin/videos/${videoId}/subtitles/en/publish`, {
      base_updated_at: committed.body.updated_at,
    });
    assert.equal(pubEn.status, 200);

    // Abort flow
    const s2 = await req(adminId, "POST", `/admin/videos/${videoId}/subtitles/en/imports`, {
      format: "vtt",
      expected_chunks: 1,
    });
    assert.equal(s2.status, 201);
    const ab = await req(adminId, "DELETE", `/admin/videos/${videoId}/subtitles/en/imports/${s2.body.session_id}`);
    assert.equal(ab.status, 204);
  });

  await t.test("Course publish validates video_asset_id, DELETE returns 409 record_in_use, Learner GET /lessons/{id} & /subtitles support ETag + clip=true", async () => {
    const createdCourse = await req(adminId, "POST", "/admin/courses", {
      title: "Solana Subtitles Course",
      slug: "solana-subtitles-course",
      track_key: "solana",
    });
    assert.equal(createdCourse.status, 201);
    courseId = createdCourse.body.id;

    const saved = await req(adminId, "PATCH", `/admin/courses/${courseId}`, {
      base_updated_at: createdCourse.body.updated_at,
      certificate: false,
      chapters: [{
        id: chapterId,
        title: "Chapter 1",
        lessons: [
          { id: videoLessonId, title: "Video Lesson", kind: "video", visible: true, duration_minutes: 10, question_count: 0 },
          { id: readingLessonId, title: "Reading Lesson", kind: "reading", visible: true, duration_minutes: 10, question_count: 0 },
        ],
      }],
    });
    assert.equal(saved.status, 200);

    // Write lesson content with video_asset_id + reading.media[]
    await db.query(
      "UPDATE lessons SET content = $2::jsonb WHERE id = $1",
      [videoLessonId, JSON.stringify({
        type: "video",
        video_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        poster_url: null,
        summary: "Intro",
        resources: [],
        video_asset_id: videoId,
        start_seconds: 0,
        end_seconds: 30,
      })],
    );
    await db.query(
      "UPDATE lessons SET content = $2::jsonb WHERE id = $1",
      [readingLessonId, JSON.stringify({
        type: "reading",
        markdown: "Xem [demo](#media:intro-clip)",
        files: [],
        media: [
          {
            id: "intro-clip",
            title: "Clip mở đầu",
            video_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            poster_url: null,
            video_asset_id: videoId,
            start_seconds: 0,
            end_seconds: 30,
          },
          {
            id: "later-clip",
            title: "Đoạn sau",
            video_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
            poster_url: null,
            video_asset_id: videoId,
            start_seconds: 100,
            end_seconds: 180,
          },
        ],
      })],
    );

    const published = await req(adminId, "POST", `/admin/courses/${courseId}/publish`);
    assert.equal(published.status, 200);

    // Deleting referenced video must fail 409 record_in_use
    const delRef = await req(adminId, "DELETE", `/admin/videos/${videoId}`);
    assert.equal(delRef.status, 409);
    assert.equal(delRef.body.error.code, "record_in_use");

    // Learner GET /lessons/{videoLessonId} includes published subtitles summaries
    const vLesson = await req(learnerId, "GET", `/lessons/${videoLessonId}`);
    assert.equal(vLesson.status, 200);
    assert.equal(vLesson.body.content.video_asset_id, videoId);
    assert.equal(vLesson.body.content.subtitles.length, 2);
    assert.equal(vLesson.body.content.subtitles[0].lang, "vi");

    // Learner GET /lessons/{readingLessonId} includes media[].subtitles
    const rLesson = await req(learnerId, "GET", `/lessons/${readingLessonId}`);
    assert.equal(rLesson.status, 200);
    assert.equal(rLesson.body.content.media.length, 2);
    assert.equal(rLesson.body.content.media[0].subtitles.length, 2);
    assert.equal(rLesson.body.content.media[1].subtitles.length, 2);

    // Learner GET /lessons/{videoLessonId}/subtitles with ETag + 304 + CORS expose header
    const subFull = await req(
      learnerId,
      "GET",
      `/lessons/${videoLessonId}/subtitles?langs=vi`,
      undefined,
      { origin: "https://dsuc.website" },
    );
    assert.equal(subFull.status, 200);
    const etag = subFull.headers.get("etag");
    assert.ok(etag, "ETag header must be present");
    assert.equal(subFull.headers.get("access-control-expose-headers"), "ETag");
    assert.equal(subFull.body.tracks.length, 1);
    const fullCount = subFull.body.tracks[0].cues.length;

    const notMod = await req(
      learnerId,
      "GET",
      `/lessons/${videoLessonId}/subtitles?langs=vi`,
      undefined,
      { "if-none-match": etag! },
    );
    assert.equal(notMod.status, 304);

    // clip=true filters out the cue at 02:00 (120000ms > 30000ms)
    const subClip = await req(learnerId, "GET", `/lessons/${videoLessonId}/subtitles?langs=vi&clip=true`);
    assert.equal(subClip.status, 200);
    assert.equal(subClip.body.clip, true);
    assert.ok(subClip.body.tracks[0].cues.length < fullCount);

    // Reading lesson requires video_asset_id or media_id
    const rMissing = await req(learnerId, "GET", `/lessons/${readingLessonId}/subtitles`);
    assert.equal(rMissing.status, 422);
    const rOk = await req(learnerId, "GET", `/lessons/${readingLessonId}/subtitles?video_asset_id=${videoId}&langs=en`);
    assert.equal(rOk.status, 200);

    // Multi-segment disambiguation via media_id + clip=true + distinct ETag
    const segA = await req(learnerId, "GET", `/lessons/${readingLessonId}/subtitles?media_id=intro-clip&clip=true&langs=vi`);
    assert.equal(segA.status, 200);
    assert.equal(segA.body.start_seconds, 0);
    assert.equal(segA.body.end_seconds, 30);
    assert.ok(segA.body.tracks[0].cues.every((c: { start_ms: number }) => c.start_ms < 30_000));
    const etagA = segA.headers.get("etag");
    assert.ok(etagA);

    const segB = await req(learnerId, "GET", `/lessons/${readingLessonId}/subtitles?video_asset_id=${videoId}&media_id=later-clip&clip=true&langs=vi`);
    assert.equal(segB.status, 200);
    assert.equal(segB.body.start_seconds, 100);
    assert.equal(segB.body.end_seconds, 180);
    assert.equal(segB.body.tracks[0].cues.length, 1);
    assert.ok(segB.body.tracks[0].cues[0].start_ms >= 100_000);
    const etagB = segB.headers.get("etag");
    assert.ok(etagB);
    assert.notEqual(etagA, etagB);

    // ETag 304 matches segA but not segB
    const segA304 = await req(learnerId, "GET", `/lessons/${readingLessonId}/subtitles?media_id=intro-clip&clip=true&langs=vi`, undefined, { "if-none-match": etagA! });
    assert.equal(segA304.status, 304);
    const segBNot304 = await req(learnerId, "GET", `/lessons/${readingLessonId}/subtitles?media_id=later-clip&clip=true&langs=vi`, undefined, { "if-none-match": etagA! });
    assert.equal(segBNot304.status, 200);

    // Unknown media_id or mismatched video_asset_id returns 404
    const badMedia = await req(learnerId, "GET", `/lessons/${readingLessonId}/subtitles?media_id=does-not-exist&clip=true`);
    assert.equal(badMedia.status, 404);
    const mismatchVideo = await req(learnerId, "GET", `/lessons/${readingLessonId}/subtitles?media_id=later-clip&video_asset_id=${randomUUID()}`);
    assert.equal(mismatchVideo.status, 404);
    assert.equal(rOk.body.tracks[0].lang, "en");
  });

  await t.test("Academy MCP tools run with via_client_id audit summary (no cues dump)", async () => {
    const adminAcc = (await db.query("SELECT * FROM users WHERE id = $1", [adminId])).rows[0];
    const ctx = { db: runtime!, actor: adminId, account: adminAcc, config: agentAccessConfig() };

    await auditVia.run({ clientId: oauthClientId }, async () => {
      const up = await toolByName.get("upsert_video")!.run(ctx, {
        source_url: "https://cdn.dsuc.website/videos/lesson-2.mp4",
        title: "HTML5 Video",
      }) as { id: string };
      assert.ok(up.id);

      const s = await toolByName.get("start_subtitle_import")!.run(ctx, {
        video_id: up.id,
        lang: "vi",
        format: "vtt",
        expected_chunks: 1,
        label: "Tiếng Việt",
      }) as { session_id: string };
      await toolByName.get("append_subtitle_import_chunk")!.run(ctx, {
        video_id: up.id,
        lang: "vi",
        session_id: s.session_id,
        chunk_index: 0,
        payload: "WEBVTT\n\n00:00.000 --> 00:03.000\nXin chào từ MCP Agent",
      });
      const committed = await toolByName.get("commit_subtitle_import")!.run(ctx, {
        video_id: up.id,
        lang: "vi",
        session_id: s.session_id,
      }) as { updated_at: string; draft_cue_count: number };
      assert.equal(committed.draft_cue_count, 1);

      const pub = await toolByName.get("publish_subtitle_track")!.run(ctx, {
        video_id: up.id,
        lang: "vi",
        base_updated_at: committed.updated_at,
        change_note: "Published via MCP",
      }) as { version: number };
      assert.equal(pub.version, 1);
    });

    // Verify audit_log has via_client_id and NO cues array dumped
    const audits = (await db.query<{ action: string; via_client_id: string | null; after: Record<string, unknown> }>(
      "SELECT action, via_client_id::text, after FROM audit_log WHERE table_name = 'subtitle_tracks' AND via_client_id = $1",
      [oauthClientId],
    )).rows;
    assert.ok(audits.length >= 2);
    for (const row of audits) {
      assert.equal(row.via_client_id, oauthClientId);
      assert.equal(Object.hasOwn(row.after ?? {}, "cues"), false, "audit_log must not dump cues array");
    }
  });
});
