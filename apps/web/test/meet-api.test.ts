import { beforeEach, describe, expect, it } from "vitest";
import type { ApiFetch } from "@/lib/api/client";
import { ApiError, apiErrorMessage } from "@/lib/api/errors";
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
  computeSlotHeatmap,
  formatMinute,
  formatSlotRange,
  parseSlotKey,
  presetDatesForMode,
  slotKey,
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
});
