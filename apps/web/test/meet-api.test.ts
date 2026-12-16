import { beforeEach, describe, expect, it } from "vitest";
import type { ApiFetch } from "@/lib/api/client";
import { ApiError, apiErrorMessage } from "@/lib/api/errors";
import { checkLearnerRequest, checkLearnerResponse } from "@/lib/api/learner-contract";
import { mockMeetFetch } from "@/lib/api/mock-meet";
import type { Me } from "@/lib/api/types";
import { canAccessMeet } from "@/lib/auth/roles";
import { getMemberNav } from "@/lib/i18n/common";
import {
  createMeetApi,
  formatMeetEmailNotice,
  meetIcsUrl,
  parseMeetRoomDetail,
  parseMeetRoomSummaryList,
} from "@/lib/meet/api";
import {
  buildTimeRows,
  chunkDatesByPage,
  computeSlotHeatmap,
  copyPageSlotsToNext,
  filterMeetVotes,
  formatMinute,
  formatSlotRange,
  parseSlotKey,
  presetDatesForMode,
  slotKey,
  toggleDateSlots,
  togglePeriodSlots,
  toggleRowSlots,
} from "@/lib/meet/grid";

const memberMe: Me = {
  id: "11111111-1111-4111-8111-111111111119",
  privy_did: "did:privy:member",
  email: "member@dsuc.website",
  handle: "member_one",
  display_name: "Member One",
  avatar_url: null,
  socials: null,
  solana_address: null,
  role: "member",
  position: null,
  department: "tech",
  title: null,
  bio: null,
  skills: [],
  show_wallet: false,
  member_number: 1,
  created_at: "2026-01-01T00:00:00.000Z",
  status: "active",
};

const communityMe: Me = { ...memberMe, id: "22222222-2222-4222-8222-222222222229", role: "community" };

describe("DSUC Meet role guard & nav", () => {
  it("allows only active members and mentors", () => {
    expect(canAccessMeet(null)).toBe(false);
    expect(canAccessMeet(communityMe)).toBe(false);
    expect(canAccessMeet({ ...memberMe, status: "locked" })).toBe(false);
    expect(canAccessMeet(memberMe)).toBe(true);
    expect(canAccessMeet({ role: "mentor" })).toBe(true);
    expect(canAccessMeet({ role: "mentor", status: "active" })).toBe(true);
  });

  it("includes /meet in member nav only when meet=true", () => {
    expect(getMemberNav("vi").some((l) => l.href === "/meet")).toBe(false);
    expect(getMemberNav("vi", { meet: false }).some((l) => l.href === "/meet")).toBe(false);
    const withMeetVi = getMemberNav("vi", { meet: true });
    expect(withMeetVi.find((l) => l.href === "/meet")?.label).toBe("Hẹn lịch");
    const withMeetEn = getMemberNav("en", { meet: true });
    expect(withMeetEn.find((l) => l.href === "/meet")?.label).toBe("Meet");
  });
});

describe("DSUC Meet grid & helper utilities", () => {
  it("formats minutes and builds slot keys cleanly", () => {
    expect(formatMinute(0)).toBe("00:00");
    expect(formatMinute(510)).toBe("08:30");
    expect(formatMinute(1440)).toBe("24:00");
    expect(slotKey("2026-12-10", 540)).toBe("2026-12-10T09:00");
    expect(parseSlotKey("2026-12-10T09:30")).toEqual({ date: "2026-12-10", minute: 570 });
    expect(parseSlotKey("invalid")).toBeNull();
    expect(buildTimeRows(480, 600, 30)).toEqual([480, 510, 540, 570]);
    expect(formatSlotRange("2026-12-11T18:00", 30)).toBe("T6 11/12, 18:00 – 18:30");
    expect(formatSlotRange("2026-12-11T18:30", 30)).toBe("T6 11/12, 18:30 – 19:00");
    expect(formatSlotRange("2026-12-11T18:00", 60)).toBe("T6 11/12, 18:00 – 19:00");
  });

  it("computes slot heatmap counts without double counting duplicate voter slots", () => {
    const { bySlot, maxCount } = computeSlotHeatmap([
      { user_id: "u1", display_name: "A", handle: "a", avatar_url: null, slots: ["2026-12-10T09:00", "2026-12-10T09:00"] },
      { user_id: "u2", display_name: "B", handle: "b", avatar_url: null, slots: ["2026-12-10T09:00", "2026-12-10T09:30"] },
    ]);
    expect(maxCount).toBe(2);
    expect(bySlot.get("2026-12-10T09:00")?.map((v) => v.user_id)).toEqual(["u1", "u2"]);
    expect(bySlot.get("2026-12-10T09:30")?.map((v) => v.user_id)).toEqual(["u2"]);
  });

  it("generates date presets for day, week, and month modes", () => {
    const anchor = new Date(2026, 11, 4);
    expect(presetDatesForMode("day", anchor)).toHaveLength(1);
    expect(presetDatesForMode("week", anchor)).toHaveLength(7);
    expect(presetDatesForMode("month", anchor).length).toBeGreaterThanOrEqual(1);
  });

  it("resolves .ics URLs and formats Resend email notices", () => {
    expect(meetIcsUrl("/meet/rooms/abc/calendar.ics", "https://api.dsuc.website/")).toBe(
      "https://api.dsuc.website/meet/rooms/abc/calendar.ics",
    );
    expect(meetIcsUrl("https://cdn.dsuc.website/test.ics", "https://api.dsuc.website")).toBe(
      "https://cdn.dsuc.website/test.ics",
    );
    expect(meetIcsUrl(null, "https://api.dsuc.website")).toBeNull();

    expect(
      formatMeetEmailNotice(
        { attempted: true, recipient_count: 3, sent_count: 3, failed_count: 0, error: null },
        "finalize",
      ),
    ).toContain("3 người");

    expect(
      formatMeetEmailNotice(
        { attempted: true, recipient_count: 2, sent_count: 0, failed_count: 2, error: "resend_failed" },
        "create",
      ),
    ).toContain("copy link");

    expect(apiErrorMessage(409, "no_votes_available")).toBe(
      "Chưa có ai chọn khung giờ rảnh nên chưa thể chốt lịch.",
    );
  });
});

describe("createMeetApi & mockMeetFetch", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => { store.set(k, v); },
        removeItem: (k: string) => { store.delete(k); },
        clear: () => { store.clear(); },
      },
    });
  });

  it("rejects community users with 403 members_only in mock mode", () => {
    expect(() => mockMeetFetch("GET", "/meet/rooms", undefined, communityMe)).toThrowError(ApiError);
    try {
      mockMeetFetch("GET", "/meet/rooms", undefined, communityMe);
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).status).toBe(403);
      expect((err as ApiError).code).toBe("members_only");
    }
  });

  it("supports full room lifecycle through createMeetApi + mockMeetFetch", async () => {
    const calls: Array<{ path: string; method: string }> = [];
    const fakeFetch: ApiFetch = async <T,>(path: string, init?: RequestInit): Promise<T> => {
      const method = (init?.method ?? "GET").toUpperCase();
      calls.push({ path, method });
      return mockMeetFetch(method, path, init, memberMe) as T;
    };
    const api = createMeetApi(fakeFetch);

    const initial = await api.listRooms();
    expect(initial.length).toBeGreaterThanOrEqual(2);
    expect(parseMeetRoomSummaryList(initial).length).toBe(initial.length);

    const created = await api.createRoom({
      title: "Họp thử nghiệm Meet",
      mode: "day",
      dates: ["2026-12-20"],
      start_minute: 540,
      end_minute: 720,
      slot_minutes: 30,
      duration_minutes: 60,
      voting_deadline: new Date(Date.now() + 86400000).toISOString(),
      is_club_visible: true,
    });
    expect(created.title).toBe("Họp thử nghiệm Meet");
    expect(created.is_creator).toBe(true);

    // Finalizing before any vote fails with 409 no_votes_available
    await expect(api.finalizeRoom(created.slug)).rejects.toMatchObject({
      status: 409,
      code: "no_votes_available",
    });

    // Save availability
    const voted = await api.putAvailability(created.slug, [
      "2026-12-20T09:00",
      "2026-12-20T09:30",
    ]);
    expect(parseMeetRoomDetail(voted).my_slots).toEqual(["2026-12-20T09:00", "2026-12-20T09:30"]);
    expect(voted.top_windows.length).toBeGreaterThan(0);

    // Add invites
    const inviteRes = await api.addInvites(created.slug, { invite_all_members: true });
    expect(inviteRes.added_count).toBeGreaterThan(0);

    // Finalize now succeeds
    const finalized = await api.finalizeRoom(created.slug);
    expect(finalized.status).toBe("finalized");
    expect(finalized.google_calendar_url).toContain("calendar.google.com");
    expect(finalized.ics_path).toBe(`/meet/rooms/${created.slug}/calendar.ics`);

    // Delete room
    await api.deleteRoom(created.slug);
    await expect(api.getRoom(created.slug)).rejects.toMatchObject({ status: 404 });

    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      "GET /meet/rooms",
      "POST /meet/rooms",
      `POST /meet/rooms/${created.slug}/finalize`,
      `PUT /meet/rooms/${created.slug}/availability`,
      `POST /meet/rooms/${created.slug}/invites`,
      `POST /meet/rooms/${created.slug}/finalize`,
      `DELETE /meet/rooms/${created.slug}`,
      `GET /meet/rooms/${created.slug}`,
    ]);
  });

  it("supports week pagination, quick-select helpers, and heatmap filtering", () => {
    const dates = Array.from({ length: 10 }, (_, i) => `2026-12-${String(16 + i).padStart(2, "0")}`);
    const pages = chunkDatesByPage(dates, 7);
    expect(pages).toHaveLength(2);
    expect(pages[0]).toHaveLength(7);
    expect(pages[1]).toHaveLength(3);

    const rows = [480, 540, 840, 1140]; // 08:00, 09:00, 14:00, 19:00
    let sel = toggleDateSlots(new Set(), "2026-12-16", rows);
    expect(sel.size).toBe(4);
    // Toggle again clears the day
    sel = toggleDateSlots(sel, "2026-12-16", rows);
    expect(sel.size).toBe(0);

    sel = toggleRowSlots(sel, 540, ["2026-12-16", "2026-12-17"]);
    expect(Array.from(sel).sort()).toEqual(["2026-12-16T09:00", "2026-12-17T09:00"]);

    sel = togglePeriodSlots(new Set(), ["2026-12-16"], rows, 420, 720); // Morning 07:00-12:00
    expect(Array.from(sel).sort()).toEqual(["2026-12-16T08:00", "2026-12-16T09:00"]);

    const copied = copyPageSlotsToNext(sel, ["2026-12-16", "2026-12-17"], ["2026-12-23", "2026-12-24"], rows);
    expect(copied.has("2026-12-23T08:00")).toBe(true);
    expect(copied.has("2026-12-23T09:00")).toBe(true);
    expect(copied.has("2026-12-24T08:00")).toBe(false);

    const votes = [
      { user_id: "u1", display_name: "A", handle: "a", avatar_url: null, department: "tech", slots: ["2026-12-16T08:00"] },
      { user_id: "u2", display_name: "B", handle: "b", avatar_url: null, department: null, slots: ["2026-12-16T09:00"] },
    ];
    const invites = [{ user_id: "u2", department: "media" }];
    expect(filterMeetVotes(votes, invites, { department: "tech", userIds: [] }).map((v) => v.user_id)).toEqual(["u1"]);
    expect(filterMeetVotes(votes, invites, { department: "media", userIds: [] }).map((v) => v.user_id)).toEqual(["u2"]);
    expect(filterMeetVotes(votes, invites, { department: null, userIds: ["u2"] }).map((v) => v.user_id)).toEqual(["u2"]);
  });

  it("supports exam/busy room creation, 0-slot response, and PATCH room_kind update", async () => {
    const fetchFn: ApiFetch = async <T,>(path: string, init?: RequestInit) =>
      mockMeetFetch(init?.method ?? "GET", path, init, memberMe) as T;
    const api = createMeetApi(fetchFn);

    const examRoom = await api.createRoom({
      title: "Lịch thi cuối kỳ",
      room_kind: "exam",
      mode: "week",
      dates: ["2026-12-16", "2026-12-17"],
      start_minute: 480,
      end_minute: 660,
      slot_minutes: 60,
      duration_minutes: 60,
      voting_deadline: new Date(Date.now() + 86400000).toISOString(),
    });
    expect(examRoom.room_kind).toBe("exam");
    expect(examRoom.auto_finalize).toBe(false);

    // Submitting 0 slots in an exam room still counts as responded
    const respondedZero = await api.putAvailability(examRoom.slug, []);
    expect(respondedZero.has_voted).toBe(true);
    expect(respondedZero.voter_count).toBe(1);
    expect(respondedZero.top_windows[0]?.available_count).toBe(1);

    // Creator can switch room_kind to busy and toggle auto_finalize
    const updated = await api.updateRoom(examRoom.slug, { room_kind: "busy", auto_finalize: true });
    expect(updated.room_kind).toBe("busy");
    expect(updated.auto_finalize).toBe(true);
  });

  it("passes strict AJV learner-contract request & response checks across all Meet V2 endpoints", async () => {
    const inviteeUuid = "33333333-3333-4333-8333-333333333333";
    const contractFetch: ApiFetch = async <T,>(path: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      checkLearnerRequest(path, init);
      const result = mockMeetFetch(method, path, init, memberMe);
      const status = method === "POST" && path === "/meet/rooms" ? 201 : method === "DELETE" ? 204 : 200;
      if (status !== 204) {
        checkLearnerResponse(path, method, status, result);
      }
      return result as T;
    };
    const api = createMeetApi(contractFetch);

    // 1. POST /meet/rooms (exam kind, auto_finalize false)
    const created = await api.createRoom({
      title: "Lịch thi cuối kỳ Contract Test",
      room_kind: "exam",
      auto_finalize: false,
      mode: "month",
      dates: ["2026-12-16", "2026-12-17"],
      start_minute: 480,
      end_minute: 660,
      slot_minutes: 60,
      duration_minutes: 60,
      voting_deadline: new Date(Date.now() + 86400000).toISOString(),
      invite_user_ids: [inviteeUuid],
    });
    expect(created.room_kind).toBe("exam");
    expect(created.auto_finalize).toBe(false);

    // 2. GET /meet/rooms/:slug
    const fetched = await api.getRoom(created.slug);
    expect(fetched.slug).toBe(created.slug);

    // 3. PATCH /meet/rooms/:slug (switch to busy + enable auto_finalize)
    const patched = await api.updateRoom(created.slug, { room_kind: "busy", auto_finalize: true });
    expect(patched.room_kind).toBe("busy");
    expect(patched.auto_finalize).toBe(true);

    // 4. PUT /meet/rooms/:slug/availability (0 slots on busy room + non-empty slots)
    const zeroVote = await api.putAvailability(created.slug, []);
    expect(zeroVote.has_voted).toBe(true);
    const nonEmptyVote = await api.putAvailability(created.slug, ["2026-12-16T08:00"]);
    expect(nonEmptyVote.my_slots).toEqual(["2026-12-16T08:00"]);

    // 5. POST /meet/rooms/:slug/invites (with real UUID)
    const invited = await api.addInvites(created.slug, {
      invite_user_ids: ["44444444-4444-4444-8444-444444444444"],
    });
    expect(invited.added_count).toBe(1);

    // 6. POST /meet/rooms/:slug/finalize
    const finalized = await api.finalizeRoom(created.slug);
    expect(finalized.status).toBe("finalized");

    // 7. DELETE /meet/rooms/:slug
    await api.deleteRoom(created.slug);
  });
});
