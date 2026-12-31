import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { createServer } from "node:http";
import { once } from "node:events";
import type { PoolClient, QueryResult, QueryResultRow } from "pg";
import { createApp, type AuthServices } from "./app.ts";
import type { Account } from "./accounts.ts";
import { makePool } from "./db.ts";
import { createRouteRegistry } from "./routes/index.ts";
import { handleMeet, handleMeetPublic } from "./routes/meet.ts";
import type { RouteDatabase } from "./routes/types.ts";
import {
  buildGoogleCalendarUrl,
  buildIcsContent,
  computeTopWindows,
  localDateMinuteToUtc,
} from "./features/meet/calendar.ts";
import {
  canAccessMeet,
  MeetInputError,
  parseCreateMeetRoom,
  parseFinalizeMeetRoom,
  parsePutAvailability,
  parseUpdateMeetRoom,
} from "./features/meet/validation.ts";
import { createMeetRoom, runMeetTick } from "./features/meet/service.ts";

test("computeTopWindows finds consecutive duration windows and breaks ties by earliest start", () => {
  const room = {
    dates: ["2026-12-10", "2026-12-11"],
    start_minute: 18 * 60, // 18:00
    end_minute: 21 * 60, // 21:00
    slot_minutes: 30,
    duration_minutes: 60, // needs 2 consecutive 30-min slots
    timezone: "Asia/Ho_Chi_Minh",
  };
  const votes = [
    {
      user_id: "u1",
      slots: [
        "2026-12-10T18:00",
        "2026-12-10T18:30",
        "2026-12-10T19:00",
        "2026-12-11T19:00",
        "2026-12-11T19:30",
      ],
    },
    {
      user_id: "u2",
      slots: [
        "2026-12-10T18:00",
        "2026-12-10T18:30",
        "2026-12-11T19:00",
        "2026-12-11T19:30",
      ],
    },
    {
      user_id: "u3",
      slots: ["2026-12-10T18:00"], // only 30 min -> not enough for 60 min duration
    },
  ];

  const windows = computeTopWindows(room, votes);
  assert.ok(windows.length >= 2);
  // Tie of 2 voters on 2026-12-10T18:00 and 2026-12-11T19:00 -> earliest wins
  assert.equal(windows[0]!.start_slot, "2026-12-10T18:00");
  assert.equal(windows[0]!.end_slot, "2026-12-10T19:00");
  assert.equal(windows[0]!.available_count, 2);
  assert.deepEqual(windows[0]!.available_user_ids, ["u1", "u2"]);
  // 18:00 Asia/Ho_Chi_Minh (UTC+7) === 11:00Z
  assert.equal(windows[0]!.start_at, "2026-12-10T11:00:00.000Z");
  assert.equal(windows[0]!.end_at, "2026-12-10T12:00:00.000Z");

  assert.equal(windows[1]!.start_slot, "2026-12-11T19:00");
  assert.equal(windows[1]!.available_count, 2);
});

test("computeTopWindows in exam/busy mode ranks windows with fewest busy voters including 0-slot responders", () => {
  const room = {
    dates: ["2026-12-16"],
    start_minute: 8 * 60,
    end_minute: 11 * 60,
    slot_minutes: 60,
    duration_minutes: 60,
    timezone: "Asia/Ho_Chi_Minh",
    room_kind: "exam" as const,
  };
  const votes = [
    { user_id: "u1", slots: ["2026-12-16T08:00"] }, // exam at 08:00
    { user_id: "u2", slots: ["2026-12-16T08:00", "2026-12-16T09:00"] }, // exams at 08:00, 09:00
    { user_id: "u3", slots: [] }, // 0 exams -> free all day
  ];

  const windows = computeTopWindows(room, votes);
  assert.equal(windows.length, 3);
  // 10:00 has 0 exams -> all 3 free
  assert.equal(windows[0]!.start_slot, "2026-12-16T10:00");
  assert.equal(windows[0]!.available_count, 3);
  assert.deepEqual(windows[0]!.available_user_ids, ["u1", "u2", "u3"]);
  // 09:00 has 1 exam (u2) -> u1 and u3 free
  assert.equal(windows[1]!.start_slot, "2026-12-16T09:00");
  assert.equal(windows[1]!.available_count, 2);
  assert.deepEqual(windows[1]!.available_user_ids, ["u1", "u3"]);
  // 08:00 has 2 exams (u1, u2) -> only u3 free
  assert.equal(windows[2]!.start_slot, "2026-12-16T08:00");
  assert.equal(windows[2]!.available_count, 1);
  assert.deepEqual(windows[2]!.available_user_ids, ["u3"]);
});

test("localDateMinuteToUtc converts Asia/Ho_Chi_Minh and UTC accurately", () => {
  assert.equal(
    localDateMinuteToUtc("2026-12-10", 19 * 60 + 30, "Asia/Ho_Chi_Minh").toISOString(),
    "2026-12-10T12:30:00.000Z",
  );
  assert.equal(
    localDateMinuteToUtc("2026-12-10", 24 * 60, "Asia/Ho_Chi_Minh").toISOString(),
    "2026-12-10T17:00:00.000Z",
  );
  assert.equal(
    localDateMinuteToUtc("2026-12-10", 9 * 60, "UTC").toISOString(),
    "2026-12-10T09:00:00.000Z",
  );
});

test("buildGoogleCalendarUrl and buildIcsContent emit valid links and RFC 5545 calendar", () => {
  const room = {
    id: "11111111-2222-3333-4444-555555555555",
    slug: "sync2026",
    title: "Họp Ban Chuyên môn, Sprint #12; Q4",
    description: "Chuẩn bị workshop Solana\nReview slide",
    location: "Google Meet - https://meet.google.com/abc-defg-hij",
    timezone: "Asia/Ho_Chi_Minh",
    finalized_start_at: "2026-12-10T12:00:00.000Z",
    finalized_end_at: "2026-12-10T13:30:00.000Z",
  };

  const gcal = buildGoogleCalendarUrl(room);
  assert.ok(gcal);
  assert.ok(gcal.startsWith("https://calendar.google.com/calendar/render?"));
  assert.ok(gcal.includes("dates=20261210T120000Z%2F20261210T133000Z"));
  assert.ok(gcal.includes("ctz=Asia%2FHo_Chi_Minh"));

  const ics = buildIcsContent(room, new Date("2026-12-04T10:00:00.000Z"));
  assert.ok(ics.includes("\r\n"));
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
  assert.ok(ics.includes("UID:meet-11111111-2222-3333-4444-555555555555@dsuc.website"));
  assert.ok(ics.includes("DTSTART:20261210T120000Z"));
  assert.ok(ics.includes("DTEND:20261210T133000Z"));
  assert.ok(ics.includes("SUMMARY:Họp Ban Chuyên môn\\, Sprint #12\\; Q4"));
  assert.ok(ics.includes("URL:https://dsuc.website/meet/sync2026"));
});

test("Meet validation enforces role access, date bounds, slot grid alignment, and finalize bounds", () => {
  const baseAccount = {
    id: randomUUID(),
    privy_did: "did:privy:test",
    email: "a@dsuc.website",
    handle: "alice",
    display_name: "Alice",
    avatar_url: null,
    socials: null,
    solana_address: null,
    role: "member",
    position: null,
    department: null,
    title: null,
    bio: null,
    skills: [],
    show_wallet: false,
    member_number: 1,
    status: "active",
    lock_reason: null,
    created_at: new Date().toISOString(),
  } satisfies Account;

  assert.equal(canAccessMeet(baseAccount), true);
  assert.equal(canAccessMeet({ ...baseAccount, role: "mentor" }), true);
  assert.equal(canAccessMeet({ ...baseAccount, role: "community" }), false);
  assert.equal(canAccessMeet({ ...baseAccount, status: "locked" }), false);

  const now = new Date("2026-12-04T10:00:00.000Z");
  const parsed = parseCreateMeetRoom(
    {
      title: "  Họp định kỳ  ",
      mode: "week",
      dates: ["2026-12-11", "2026-12-10", "2026-12-10"],
      start_minute: 18 * 60,
      end_minute: 21 * 60,
      duration_minutes: 60,
      voting_deadline: "2026-12-09T10:00:00.000Z",
    },
    now,
  );
  assert.equal(parsed.title, "Họp định kỳ");
  assert.deepEqual(parsed.dates, ["2026-12-10", "2026-12-11"]);
  assert.equal(parsed.slot_minutes, 30);
  assert.equal(parsed.timezone, "Asia/Ho_Chi_Minh");
  assert.equal(parsed.is_club_visible, false);
  assert.equal(parsed.room_kind, "availability");
  assert.equal(parsed.auto_finalize, true);

  const examParsed = parseCreateMeetRoom(
    {
      title: "Lịch thi cuối kỳ",
      room_kind: "exam",
      mode: "month",
      dates: ["2026-12-16", "2026-12-17"],
      start_minute: 8 * 60,
      end_minute: 12 * 60,
      slot_minutes: 60,
      duration_minutes: 60,
      voting_deadline: "2026-12-15T10:00:00.000Z",
    },
    now,
  );
  assert.equal(examParsed.room_kind, "exam");
  assert.equal(examParsed.auto_finalize, false);

  const busyParsed = parseCreateMeetRoom(
    {
      title: "Lịch bận cố định",
      room_kind: "busy",
      auto_finalize: true,
      mode: "week",
      dates: ["2026-12-16"],
      start_minute: 8 * 60,
      end_minute: 12 * 60,
      slot_minutes: 60,
      duration_minutes: 60,
      voting_deadline: "2026-12-15T10:00:00.000Z",
    },
    now,
  );
  assert.equal(busyParsed.room_kind, "busy");
  assert.equal(busyParsed.auto_finalize, true);

  assert.throws(
    () =>
      parseCreateMeetRoom(
        {
          title: "Bad kind",
          room_kind: "unknown_kind",
          mode: "day",
          dates: ["2026-12-16"],
          start_minute: 540,
          end_minute: 600,
          duration_minutes: 30,
          voting_deadline: "2026-12-09T10:00:00.000Z",
        },
        now,
      ),
    (err: unknown) => err instanceof MeetInputError && err.field === "room_kind",
  );

  assert.deepEqual(parseUpdateMeetRoom({ room_kind: "exam" }), { room_kind: "exam" });
  assert.deepEqual(parseUpdateMeetRoom({ room_kind: "busy", auto_finalize: false }), {
    room_kind: "busy",
    auto_finalize: false,
  });
  assert.throws(() => parseUpdateMeetRoom({}), MeetInputError);
  assert.throws(() => parseUpdateMeetRoom({ room_kind: "invalid" }), MeetInputError);

  assert.throws(
    () =>
      parseCreateMeetRoom(
        {
          title: "Bad date",
          mode: "day",
          dates: ["2026-02-30"],
          start_minute: 540,
          end_minute: 600,
          duration_minutes: 30,
          voting_deadline: "2026-12-09T10:00:00.000Z",
        },
        now,
      ),
    MeetInputError,
  );

  assert.throws(
    () =>
      parsePutAvailability(
        { slots: ["2026-12-10T18:15"] }, // not aligned with 30-min slot_minutes
        { dates: ["2026-12-10"], start_minute: 18 * 60, end_minute: 21 * 60, slot_minutes: 30 },
      ),
    (err: unknown) => err instanceof MeetInputError && err.code === "invalid_slot",
  );

  assert.deepEqual(parseFinalizeMeetRoom(undefined), { start_at: null, end_at: null });
  assert.throws(
    () =>
      parseFinalizeMeetRoom({
        start_at: "2026-12-10T13:00:00.000Z",
        end_at: "2026-12-10T12:00:00.000Z",
      }),
    MeetInputError,
  );
});

test("Meet HTTP boundary denies community with 403 members_only and protects /internal/meet/tick", async (t) => {
  const communityAccount: Account = {
    id: randomUUID(),
    privy_did: "did:privy:community",
    email: "c@dsuc.website",
    handle: "comm",
    display_name: "Community User",
    avatar_url: null,
    socials: null,
    solana_address: null,
    role: "community",
    position: null,
    department: null,
    title: null,
    bio: null,
    skills: [],
    show_wallet: false,
    member_number: null,
    status: "active",
    lock_reason: null,
    created_at: new Date().toISOString(),
  };

  const prevSecret = process.env.MEET_CRON_SECRET;
  process.env.MEET_CRON_SECRET = "test-meet-cron-secret";
  t.after(() => {
    if (prevSecret === undefined) delete process.env.MEET_CRON_SECRET;
    else process.env.MEET_CRON_SECRET = prevSecret;
  });

  const authServices: AuthServices = {
    corsOrigins: new Set(["https://dsuc.website"]),
    identity: {
      async verify() {
        return { did: communityAccount.privy_did!, email: communityAccount.email, embeddedSolanaAddress: null, frozen: false };
      },
    },
    accounts: {
      async find() { return communityAccount; },
      async upsert() { return communityAccount; },
    },
  };

  const app = createApp(
    { async query() { return []; } },
    authServices,
    {
      routes: createRouteRegistry({ meet: handleMeet, meetPublic: handleMeetPublic }),
    },
  );
  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(async () => {
    server.close();
    await once(server, "close");
  });
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;

  const commRes = await fetch(`${base}/meet/rooms`, {
    headers: { Authorization: "Bearer valid-token" },
  });
  assert.equal(commRes.status, 403);
  assert.equal((await commRes.json()).error.code, "members_only");

  const tickGet = await fetch(`${base}/internal/meet/tick`, { method: "GET" });
  assert.equal(tickGet.status, 405);

  const tickNoAuth = await fetch(`${base}/internal/meet/tick`, { method: "POST" });
  assert.equal(tickNoAuth.status, 401);

  const tickWrong = await fetch(`${base}/internal/meet/tick`, {
    method: "POST",
    headers: { Authorization: "Bearer wrong-secret" },
  });
  assert.equal(tickWrong.status, 401);
});

test("createMeetRoom and runMeetTick never call db.query while holding a checked-out client (max: 1 pool safety)", async () => {
  const creatorId = randomUUID();
  const roomId = randomUUID();
  let createdSlug = "";
  let checkedOut = false;

  const creator: Account = {
    id: creatorId,
    privy_did: "did:privy:creator",
    email: "creator@dsuc.website",
    handle: "creator",
    display_name: "Creator",
    avatar_url: null,
    socials: null,
    solana_address: null,
    role: "member",
    position: null,
    department: null,
    title: null,
    bio: null,
    skills: [],
    show_wallet: false,
    member_number: 1,
    status: "active",
    lock_reason: null,
    created_at: new Date().toISOString(),
  };

  const runSql = async <Row extends QueryResultRow = QueryResultRow>(
    sql: string,
    values?: unknown[],
  ): Promise<QueryResult<Row>> => {
    const trimmed = sql.trim();
    if (trimmed.startsWith("INSERT INTO meet_rooms")) {
      createdSlug = String(values?.[0] ?? "slug1234");
      return { rows: [{ id: roomId }], rowCount: 1 } as unknown as QueryResult<Row>;
    }
    if (trimmed.includes("FROM meet_rooms r") && trimmed.includes("WHERE r.slug = $1")) {
      return {
        rows: [
          {
            id: roomId,
            slug: createdSlug,
            title: "Sprint Sync",
            description: null,
            location: null,
            mode: "day",
            dates: ["2026-12-10"],
            start_minute: 540,
            end_minute: 660,
            slot_minutes: 30,
            duration_minutes: 60,
            timezone: "Asia/Ho_Chi_Minh",
            voting_deadline: new Date("2026-12-09T10:00:00.000Z"),
            is_club_visible: false,
            status: "open",
            finalized_start_at: null,
            finalized_end_at: null,
            finalized_by: null,
            created_by: creatorId,
            created_by_name: "Creator",
            created_by_handle: "creator",
            created_by_avatar_url: null,
            created_at: new Date("2026-12-04T10:00:00.000Z"),
          },
        ],
        rowCount: 1,
      } as unknown as QueryResult<Row>;
    }
    if (trimmed.includes("pg_try_advisory_xact_lock")) {
      return { rows: [{ ok: true }], rowCount: 1 } as unknown as QueryResult<Row>;
    }
    if (trimmed.includes("WHERE r.status = 'open' AND r.auto_finalize = true AND r.voting_deadline <= now()")) {
      return {
        rows: [
          {
            id: roomId,
            slug: createdSlug || "slug1234",
            title: "Sprint Sync",
            description: null,
            location: null,
            room_kind: "availability",
            auto_finalize: true,
            mode: "day",
            dates: ["2026-12-10"],
            start_minute: 540,
            end_minute: 660,
            slot_minutes: 30,
            duration_minutes: 60,
            timezone: "Asia/Ho_Chi_Minh",
            voting_deadline: new Date("2026-12-03T10:00:00.000Z"),
            is_club_visible: false,
            status: "open",
            finalized_start_at: null,
            finalized_end_at: null,
            finalized_by: null,
            created_by: creatorId,
            created_by_name: null,
            created_by_handle: null,
            created_by_avatar_url: null,
            created_at: new Date("2026-12-01T10:00:00.000Z"),
          },
        ],
        rowCount: 1,
      } as unknown as QueryResult<Row>;
    }
    if (trimmed.startsWith("SELECT user_id::text, slots FROM meet_votes")) {
      return {
        rows: [{ user_id: creatorId, slots: ["2026-12-10T09:00", "2026-12-10T09:30"] }],
        rowCount: 1,
      } as unknown as QueryResult<Row>;
    }
    if (trimmed.startsWith("UPDATE meet_rooms")) {
      return { rows: [{ id: roomId }], rowCount: 1 } as unknown as QueryResult<Row>;
    }
    return { rows: [], rowCount: 0 } as unknown as QueryResult<Row>;
  };

  const singleSlotDb: RouteDatabase = {
    async query<Row extends QueryResultRow = QueryResultRow>(sql: string, values?: unknown[]) {
      assert.equal(
        checkedOut,
        false,
        `Deadlock on max:1 pool: db.query() called while a client is still checked out (${sql.slice(0, 60)})`,
      );
      return runSql<Row>(sql, values);
    },
    async connect() {
      assert.equal(checkedOut, false, "Deadlock on max:1 pool: db.connect() called while a client is still checked out");
      checkedOut = true;
      return {
        query: runSql,
        release() {
          checkedOut = false;
        },
      } as unknown as PoolClient;
    },
  };

  const created = await createMeetRoom(singleSlotDb, creator, {
    title: "Sprint Sync",
    description: null,
    location: null,
    room_kind: "availability",
    auto_finalize: true,
    mode: "day",
    dates: ["2026-12-10"],
    start_minute: 540,
    end_minute: 660,
    slot_minutes: 30,
    duration_minutes: 60,
    timezone: "Asia/Ho_Chi_Minh",
    voting_deadline: "2026-12-09T10:00:00.000Z",
    is_club_visible: false,
    invite_user_ids: [],
    invite_department_key: null,
    invite_all_members: false,
  });
  assert.equal(created.id, roomId);
  assert.equal(checkedOut, false);

  const tick = await runMeetTick(singleSlotDb);
  assert.equal(tick.skipped_locked, false);
  assert.equal(tick.finalized_count, 1);
  assert.equal(checkedOut, false);
});

test("createMeetRoom and runMeetTick succeed on a real PostgreSQL makePool(url, { max: 1 })", async (t) => {
  if (!process.env.DATABASE_URL) {
    t.skip("DATABASE_URL missing");
    return;
  }
  const url = new URL(process.env.DATABASE_URL);
  assert.ok(
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname),
    "Only disposable loopback databases are permitted",
  );
  const admin = makePool();
  const dbName = `meet_max1_${randomUUID().replaceAll("-", "")}`;
  const inheritedLocale = (
    await admin.query<{ lc_ctype: string }>(
      "SELECT datctype AS lc_ctype FROM pg_database WHERE datname=current_database()",
    )
  ).rows[0]!.lc_ctype;
  const locale = ["C", "POSIX"].includes(inheritedLocale)
    ? process.platform === "darwin"
      ? "en_US.UTF-8"
      : "C.UTF-8"
    : inheritedLocale;
  const quotedLocale = "'" + locale.replaceAll("'", "''") + "'";
  await admin.query(
    `CREATE DATABASE ${dbName} TEMPLATE template0 ENCODING 'UTF8' LC_COLLATE 'C' LC_CTYPE ${quotedLocale}`,
  );
  url.pathname = `/${dbName}`;
  const singlePool = makePool(url.toString(), { max: 1, connectionTimeoutMillis: 2000 });
  singlePool.on("error", () => undefined);
  try {
    const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));
    const applied = spawnSync(
      process.env.SUPABASE_CLI_PATH ?? "supabase",
      ["db", "push", `--remote=${url.toString()}`, "--skip-vault", "--yes"],
      {
        cwd: repoRoot,
        encoding: "utf8",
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
    assert.equal(applied.status, 0, applied.stderr);

    const creatorId = randomUUID();
    await singlePool.query(
      `INSERT INTO dsuc.users (id, privy_did, email, handle, display_name, role, status)
       VALUES ($1, $2, 'member@dsuc.website', 'member1', 'Member One', 'member', 'active')`,
      [creatorId, `did:privy:${creatorId}`],
    );

    const creator: Account = {
      id: creatorId,
      privy_did: `did:privy:${creatorId}`,
      email: "member@dsuc.website",
      handle: "member1",
      display_name: "Member One",
      avatar_url: null,
      socials: null,
      solana_address: null,
      role: "member",
      position: null,
      department: null,
      title: null,
      bio: null,
      skills: [],
      show_wallet: false,
      member_number: 1,
      status: "active",
      lock_reason: null,
      created_at: new Date().toISOString(),
    };

    const room = await createMeetRoom(singlePool, creator, {
      title: "Max1 Pool Meet",
      description: "Verify no deadlock",
      location: "Online",
      room_kind: "availability",
      auto_finalize: true,
      mode: "day",
      dates: ["2026-12-20"],
      start_minute: 540,
      end_minute: 660,
      slot_minutes: 30,
      duration_minutes: 60,
      timezone: "Asia/Ho_Chi_Minh",
      voting_deadline: new Date(Date.now() + 3_600_000).toISOString(),
      is_club_visible: true,
      invite_user_ids: [],
      invite_department_key: null,
      invite_all_members: false,
    });
    assert.equal(room.title, "Max1 Pool Meet");

    const tick = await runMeetTick(singlePool);
    assert.equal(tick.skipped_locked, false);
  } finally {
    await singlePool.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`).catch(() => undefined);
    await admin.end();
  }
});
