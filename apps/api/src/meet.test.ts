import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { createApp, type AuthServices } from "./app.ts";
import type { Account } from "./accounts.ts";
import { createRouteRegistry } from "./routes/index.ts";
import { handleMeet, handleMeetPublic } from "./routes/meet.ts";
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
} from "./features/meet/validation.ts";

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
