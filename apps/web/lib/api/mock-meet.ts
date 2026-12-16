import { canAccessMeet } from "@/lib/auth/roles";
import type {
  MeetEmailNotification,
  MeetInvite,
  MeetMode,
  MeetRoomActionResponse,
  MeetRoomDetail,
  MeetRoomKind,
  MeetRoomSummary,
  MeetSlotMinutes,
  MeetStatus,
  MeetVote,
  MeetWindow,
} from "@/lib/meet/api";
import { addDays, formatMinute, parseSlotKey, slotKey, toLocalDateString } from "@/lib/meet/grid";
import { ApiError, apiErrorMessage } from "./errors";
import { MOCK_MEMBERS } from "./mock-members";
import type { Me } from "./types";

export const MOCK_MEET_STORAGE_KEY = "dsuc.mockMeetRooms";

type StoredMeetRoom = {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  location: string | null;
  room_kind: MeetRoomKind;
  auto_finalize: boolean;
  mode: MeetMode;
  dates: string[];
  start_minute: number;
  end_minute: number;
  slot_minutes: MeetSlotMinutes;
  duration_minutes: number;
  timezone: string;
  voting_deadline: string;
  is_club_visible: boolean;
  status: MeetStatus;
  finalized_start_at: string | null;
  finalized_end_at: string | null;
  finalized_by: string | null;
  created_by: string;
  created_by_name: string | null;
  created_by_handle: string | null;
  created_by_avatar_url: string | null;
  created_at: string;
  invites: MeetInvite[];
  votes: MeetVote[];
};

function mockUuid(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    "00000000-0000-4000-8000-" + String(Date.now()).slice(-12).padStart(12, "0")
  );
}

function slugify(title: string): string {
  const base = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  const suffix = Math.random().toString(36).slice(2, 6);
  return `${base || "meet"}-${suffix}`;
}

function defaultSeedRooms(me: Me): StoredMeetRoom[] {
  const now = new Date();
  const d1 = toLocalDateString(addDays(now, 1));
  const d2 = toLocalDateString(addDays(now, 2));
  const d3 = toLocalDateString(addDays(now, 3));
  const deadline = new Date(now.getTime() + 48 * 60 * 60 * 1000).toISOString();
  const sampleMembers = MOCK_MEMBERS.slice(0, 3);

  const openRoom: StoredMeetRoom = {
    id: "11111111-1111-4111-8111-111111111111",
    slug: "hop-ban-ky-thuat-tuan-nay",
    title: "Họp Ban Kỹ thuật tuần này",
    description: "Thống nhất roadmap hackathon và chia task chuẩn bị workshop Solana.",
    location: "Google Meet / Phòng B204",
    room_kind: "availability",
    auto_finalize: true,
    mode: "week",
    dates: [d1, d2, d3],
    start_minute: 540,
    end_minute: 1260,
    slot_minutes: 30,
    duration_minutes: 60,
    timezone: "Asia/Ho_Chi_Minh",
    voting_deadline: deadline,
    is_club_visible: true,
    status: "open",
    finalized_start_at: null,
    finalized_end_at: null,
    finalized_by: null,
    created_by: me.id,
    created_by_name: me.display_name ?? "Thành viên DSUC",
    created_by_handle: me.handle ?? "member",
    created_by_avatar_url: me.avatar_url ?? null,
    created_at: new Date(now.getTime() - 2 * 60 * 60 * 1000).toISOString(),
    invites: sampleMembers.map((m) => ({
      user_id: m.id,
      display_name: m.display_name,
      handle: m.handle,
      avatar_url: m.avatar_url,
      role: m.role,
      department: m.department,
      notified_at: now.toISOString(),
      created_at: now.toISOString(),
    })),
    votes: sampleMembers.slice(0, 2).map((m, idx) => ({
      user_id: m.id,
      display_name: m.display_name,
      handle: m.handle,
      avatar_url: m.avatar_url,
      department: m.department,
      slots:
        idx === 0
          ? [slotKey(d1, 1140), slotKey(d1, 1170), slotKey(d2, 1140), slotKey(d2, 1170)]
          : [slotKey(d1, 1140), slotKey(d1, 1170), slotKey(d1, 1200)],
      updated_at: now.toISOString(),
    })),
  };

  const finStart = new Date(`${d2}T19:00:00+07:00`).toISOString();
  const finEnd = new Date(`${d2}T20:30:00+07:00`).toISOString();
  const finalizedRoom: StoredMeetRoom = {
    id: "22222222-2222-4222-8222-222222222222",
    slug: "sync-ban-dieu-hanh-thang",
    title: "Sync Ban Điều hành tháng",
    description: "Chốt lịch sự kiện tháng tới và phân công mentor.",
    location: "https://meet.google.com/dsuc-sync",
    room_kind: "availability",
    auto_finalize: true,
    mode: "day",
    dates: [d2],
    start_minute: 1080,
    end_minute: 1290,
    slot_minutes: 30,
    duration_minutes: 90,
    timezone: "Asia/Ho_Chi_Minh",
    voting_deadline: new Date(now.getTime() - 60 * 60 * 1000).toISOString(),
    is_club_visible: true,
    status: "finalized",
    finalized_start_at: finStart,
    finalized_end_at: finEnd,
    finalized_by: me.id,
    created_by: me.id,
    created_by_name: me.display_name ?? "Thành viên DSUC",
    created_by_handle: me.handle ?? "member",
    created_by_avatar_url: me.avatar_url ?? null,
    created_at: new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString(),
    invites: sampleMembers.map((m) => ({
      user_id: m.id,
      display_name: m.display_name,
      handle: m.handle,
      avatar_url: m.avatar_url,
      role: m.role,
      department: m.department,
      notified_at: now.toISOString(),
      created_at: now.toISOString(),
    })),
    votes: [
      {
        user_id: me.id,
        display_name: me.display_name ?? "Thành viên DSUC",
        handle: me.handle ?? "member",
        avatar_url: me.avatar_url ?? null,
        department: me.department ?? null,
        slots: [slotKey(d2, 1140), slotKey(d2, 1170), slotKey(d2, 1200)],
        updated_at: now.toISOString(),
      },
    ],
  };

  return [openRoom, finalizedRoom];
}

function readRooms(me: Me): StoredMeetRoom[] {
  try {
    const raw = globalThis.localStorage?.getItem(MOCK_MEET_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed as StoredMeetRoom[];
    }
  } catch {
    // Fallback to seed below.
  }
  const seed = defaultSeedRooms(me);
  writeRooms(seed);
  return seed;
}

function writeRooms(rooms: StoredMeetRoom[]): void {
  try {
    globalThis.localStorage?.setItem(MOCK_MEET_STORAGE_KEY, JSON.stringify(rooms));
  } catch {
    // Ignore storage failures in restricted environments.
  }
}

function buildGoogleCalendarUrl(room: StoredMeetRoom): string | null {
  if (room.status !== "finalized" || !room.finalized_start_at || !room.finalized_end_at) return null;
  const fmt = (iso: string) => iso.replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: room.title,
    dates: `${fmt(room.finalized_start_at)}/${fmt(room.finalized_end_at)}`,
  });
  if (room.description) params.set("details", room.description);
  if (room.location) params.set("location", room.location);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function computeTopWindows(room: StoredMeetRoom): MeetWindow[] {
  const slotsNeeded = Math.max(1, Math.round(room.duration_minutes / room.slot_minutes));
  const isBusyKind = room.room_kind === "exam" || room.room_kind === "busy";
  const voteSets = (isBusyKind ? room.votes : room.votes.filter((v) => v.slots.length > 0)).map((v) => ({
    user_id: v.user_id,
    set: new Set(v.slots),
  }));
  const windows: MeetWindow[] = [];

  for (const date of room.dates) {
    for (
      let start = room.start_minute;
      start + room.duration_minutes <= room.end_minute;
      start += room.slot_minutes
    ) {
      const required: string[] = [];
      for (let i = 0; i < slotsNeeded; i++) {
        required.push(slotKey(date, start + i * room.slot_minutes));
      }
      const available_user_ids = voteSets
        .filter((v) => required.every((s) => (isBusyKind ? !v.set.has(s) : v.set.has(s))))
        .map((v) => v.user_id);
      if (available_user_ids.length === 0) continue;
      const endMinute = start + room.duration_minutes;
      windows.push({
        start_at: new Date(`${date}T${formatMinute(start)}:00+07:00`).toISOString(),
        end_at: new Date(`${date}T${formatMinute(endMinute)}:00+07:00`).toISOString(),
        start_slot: slotKey(date, start),
        end_slot: slotKey(date, endMinute),
        date,
        available_count: available_user_ids.length,
        available_user_ids,
      });
    }
  }

  windows.sort((a, b) => b.available_count - a.available_count || a.start_at.localeCompare(b.start_at));
  return windows.slice(0, 5);
}

function toSummary(room: StoredMeetRoom, me: Me): MeetRoomSummary {
  const roomKind: MeetRoomKind = room.room_kind ?? "availability";
  const isBusyKind = roomKind === "exam" || roomKind === "busy";
  const hasVoted = room.votes.some((v) => v.user_id === me.id && (isBusyKind || v.slots.length > 0));
  const isInvited = room.invites.some((i) => i.user_id === me.id);
  return {
    id: room.id,
    slug: room.slug,
    title: room.title,
    description: room.description,
    location: room.location,
    room_kind: roomKind,
    auto_finalize: room.auto_finalize ?? true,
    mode: room.mode,
    dates: room.dates,
    start_minute: room.start_minute,
    end_minute: room.end_minute,
    slot_minutes: room.slot_minutes,
    duration_minutes: room.duration_minutes,
    timezone: room.timezone,
    voting_deadline: room.voting_deadline,
    is_club_visible: room.is_club_visible,
    status: room.status,
    finalized_start_at: room.finalized_start_at,
    finalized_end_at: room.finalized_end_at,
    finalized_by: room.finalized_by,
    created_by: room.created_by,
    created_by_name: room.created_by_name,
    created_by_handle: room.created_by_handle,
    created_by_avatar_url: room.created_by_avatar_url,
    created_at: room.created_at,
    invite_count: room.invites.length,
    voter_count: isBusyKind ? room.votes.length : room.votes.filter((v) => v.slots.length > 0).length,
    has_voted: hasVoted,
    is_creator: room.created_by === me.id,
    is_invited: isInvited,
    google_calendar_url: buildGoogleCalendarUrl(room),
    ics_path: room.status === "finalized" ? `/meet/rooms/${room.slug}/calendar.ics` : null,
  };
}

function toDetail(room: StoredMeetRoom, me: Me): MeetRoomDetail {
  const myVote = room.votes.find((v) => v.user_id === me.id);
  return {
    ...toSummary(room, me),
    invites: room.invites,
    votes: room.votes,
    my_slots: myVote ? myVote.slots : [],
    top_windows: computeTopWindows(room),
  };
}

function resolveInvites(body: Record<string, unknown>, existing: MeetInvite[]): { added: MeetInvite[]; merged: MeetInvite[] } {
  const existingIds = new Set(existing.map((i) => i.user_id));
  const targetIds = new Set<string>();
  const now = new Date().toISOString();

  if (Array.isArray(body.invite_user_ids)) {
    for (const id of body.invite_user_ids) {
      if (typeof id === "string" && id.trim()) targetIds.add(id.trim());
    }
  }
  if (typeof body.invite_department_key === "string" && body.invite_department_key.trim()) {
    for (const m of MOCK_MEMBERS) {
      if (m.department === body.invite_department_key) targetIds.add(m.id);
    }
  }
  if (body.invite_all_members === true) {
    for (const m of MOCK_MEMBERS) targetIds.add(m.id);
  }

  const added: MeetInvite[] = [];
  for (const id of targetIds) {
    if (existingIds.has(id)) continue;
    const member = MOCK_MEMBERS.find((m) => m.id === id);
    added.push({
      user_id: id,
      display_name: member?.display_name ?? "Thành viên DSUC",
      handle: member?.handle ?? null,
      avatar_url: member?.avatar_url ?? null,
      role: member?.role ?? "member",
      department: member?.department ?? null,
      notified_at: now,
      created_at: now,
    });
    existingIds.add(id);
  }

  return { added, merged: [...existing, ...added] };
}

function parseJsonBody(init: RequestInit | undefined): Record<string, unknown> {
  if (typeof init?.body !== "string" || !init.body.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(init.body);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // fall through
  }
  throw new ApiError(400, "bad_request", "Body không hợp lệ (mock).");
}

function emailNotification(count: number): MeetEmailNotification {
  return {
    attempted: count > 0,
    recipient_count: count,
    sent_count: count,
    failed_count: 0,
    error: null,
  };
}

export function mockMeetFetch(
  method: string,
  pathname: string,
  init: RequestInit | undefined,
  me: Me,
): unknown {
  if (!canAccessMeet(me)) {
    throw new ApiError(403, "members_only", apiErrorMessage(403, "members_only"));
  }

  const rooms = readRooms(me);

  if (pathname === "/meet/rooms" && method === "GET") {
    return rooms
      .filter((r) => r.is_club_visible || r.created_by === me.id || r.invites.some((i) => i.user_id === me.id))
      .map((r) => toSummary(r, me));
  }

  if (pathname === "/meet/rooms" && method === "POST") {
    const body = parseJsonBody(init);
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (!title) throw new ApiError(422, "validation_error", "Vui lòng nhập tiêu đề cuộc họp.");
    const mode = (body.mode === "day" || body.mode === "week" || body.mode === "month" ? body.mode : "week") as MeetMode;
    const dates = Array.isArray(body.dates) ? body.dates.filter((d): d is string => typeof d === "string") : [];
    if (dates.length === 0) throw new ApiError(422, "validation_error", "Vui lòng chọn ít nhất 1 ngày.");
    const slot_minutes = (body.slot_minutes === 15 || body.slot_minutes === 30 || body.slot_minutes === 60 ? body.slot_minutes : 30) as MeetSlotMinutes;
    const start_minute = typeof body.start_minute === "number" ? body.start_minute : 480;
    const end_minute = typeof body.end_minute === "number" ? body.end_minute : 1320;
    const duration_minutes = typeof body.duration_minutes === "number" ? body.duration_minutes : 60;
    const voting_deadline = typeof body.voting_deadline === "string" ? body.voting_deadline : new Date(Date.now() + 86400000).toISOString();

    const room_kind: MeetRoomKind =
      body.room_kind === "exam" || body.room_kind === "busy" ? body.room_kind : "availability";
    const auto_finalize =
      typeof body.auto_finalize === "boolean" ? body.auto_finalize : room_kind === "availability";

    const { added, merged } = resolveInvites(body, []);
    const created: StoredMeetRoom = {
      id: mockUuid(),
      slug: slugify(title),
      title,
      description: typeof body.description === "string" && body.description.trim() ? body.description.trim() : null,
      location: typeof body.location === "string" && body.location.trim() ? body.location.trim() : null,
      room_kind,
      auto_finalize,
      mode,
      dates: [...dates].sort(),
      start_minute,
      end_minute,
      slot_minutes,
      duration_minutes,
      timezone: typeof body.timezone === "string" && body.timezone.trim() ? body.timezone.trim() : "Asia/Ho_Chi_Minh",
      voting_deadline,
      is_club_visible: body.is_club_visible === true,
      status: "open",
      finalized_start_at: null,
      finalized_end_at: null,
      finalized_by: null,
      created_by: me.id,
      created_by_name: me.display_name ?? "Thành viên DSUC",
      created_by_handle: me.handle ?? null,
      created_by_avatar_url: me.avatar_url ?? null,
      created_at: new Date().toISOString(),
      invites: merged,
      votes: [],
    };
    writeRooms([created, ...rooms]);
    const response: MeetRoomActionResponse = {
      ...toDetail(created, me),
      email_notification: emailNotification(added.length),
    };
    return response;
  }

  const roomMatch = /^\/meet\/rooms\/([^/]+)(\/invites|\/availability|\/finalize)?$/.exec(pathname);
  if (!roomMatch) {
    throw new ApiError(404, "not_found", `Mock chưa hỗ trợ ${method} ${pathname}.`);
  }
  const slug = decodeURIComponent(roomMatch[1]);
  const sub = roomMatch[2] ?? "";
  const idx = rooms.findIndex((r) => r.slug === slug);
  if (idx === -1) throw new ApiError(404, "not_found", "Không tìm thấy phòng hẹn lịch này.");
  const room = rooms[idx];

  if (!sub && method === "GET") {
    return toDetail(room, me);
  }

  if (!sub && method === "PATCH") {
    if (room.created_by !== me.id) throw new ApiError(403, "forbidden", "Chỉ người tạo phòng mới có thể cập nhật.");
    if (room.status !== "open") throw new ApiError(409, "conflict", "Phòng đã chốt lịch, không thể chỉnh sửa.");
    const body = parseJsonBody(init);
    const nextKind: MeetRoomKind =
      body.room_kind === "availability" || body.room_kind === "exam" || body.room_kind === "busy"
        ? body.room_kind
        : room.room_kind ?? "availability";
    const nextAutoFinalize =
      typeof body.auto_finalize === "boolean" ? body.auto_finalize : room.auto_finalize ?? true;
    const updated: StoredMeetRoom = { ...room, room_kind: nextKind, auto_finalize: nextAutoFinalize };
    writeRooms(rooms.map((r, i) => (i === idx ? updated : r)));
    return toDetail(updated, me);
  }

  if (!sub && method === "DELETE") {
    if (room.created_by !== me.id) throw new ApiError(403, "forbidden", "Chỉ người tạo phòng mới có thể xoá.");
    writeRooms(rooms.filter((_, i) => i !== idx));
    return undefined;
  }

  if (sub === "/invites" && method === "POST") {
    if (room.created_by !== me.id) throw new ApiError(403, "forbidden", "Chỉ người tạo phòng mới có thể mời thêm người.");
    if (room.status !== "open") throw new ApiError(409, "conflict", "Phòng đã chốt lịch, không thể mời thêm.");
    const body = parseJsonBody(init);
    const { added, merged } = resolveInvites(body, room.invites);
    const updated = { ...room, invites: merged };
    writeRooms(rooms.map((r, i) => (i === idx ? updated : r)));
    return {
      added_count: added.length,
      invites: merged,
      email_notification: emailNotification(added.length),
    };
  }

  if (sub === "/availability" && method === "PUT") {
    if (room.status !== "open") throw new ApiError(409, "conflict", "Phòng đã chốt lịch, không thể sửa lịch rảnh.");
    const body = parseJsonBody(init);
    const slots = Array.isArray(body.slots)
      ? Array.from(new Set(body.slots.filter((s): s is string => typeof s === "string" && parseSlotKey(s) !== null))).sort()
      : [];
    const now = new Date().toISOString();
    const otherVotes = room.votes.filter((v) => v.user_id !== me.id);
    const isBusyKind = room.room_kind === "exam" || room.room_kind === "busy";
    const nextVotes: MeetVote[] =
      slots.length > 0 || isBusyKind
        ? [
            ...otherVotes,
            {
              user_id: me.id,
              display_name: me.display_name ?? "Thành viên DSUC",
              handle: me.handle ?? null,
              avatar_url: me.avatar_url ?? null,
              department: me.department ?? null,
              slots,
              updated_at: now,
            },
          ]
        : otherVotes;
    const updated = { ...room, votes: nextVotes };
    writeRooms(rooms.map((r, i) => (i === idx ? updated : r)));
    return toDetail(updated, me);
  }

  if (sub === "/finalize" && method === "POST") {
    if (room.created_by !== me.id) throw new ApiError(403, "forbidden", "Chỉ người tạo phòng mới có thể chốt lịch.");
    if (room.status === "finalized") throw new ApiError(409, "conflict", "Phòng đã được chốt lịch.");
    const body = parseJsonBody(init);
    let startAt = typeof body.start_at === "string" ? body.start_at : null;
    let endAt = typeof body.end_at === "string" ? body.end_at : null;
    if (!startAt || !endAt) {
      const top = computeTopWindows(room);
      if (top.length === 0) {
        throw new ApiError(409, "no_votes_available", apiErrorMessage(409, "no_votes_available"));
      }
      startAt = top[0].start_at;
      endAt = top[0].end_at;
    }
    const updated: StoredMeetRoom = {
      ...room,
      status: "finalized",
      finalized_start_at: startAt,
      finalized_end_at: endAt,
      finalized_by: me.id,
    };
    writeRooms(rooms.map((r, i) => (i === idx ? updated : r)));
    const response: MeetRoomActionResponse = {
      ...toDetail(updated, me),
      email_notification: emailNotification(updated.invites.length),
    };
    return response;
  }

  throw new ApiError(405, "method_not_allowed", `Mock không hỗ trợ ${method} ${pathname}.`);
}
