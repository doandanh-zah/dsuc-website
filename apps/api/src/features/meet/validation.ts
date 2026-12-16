import type { Account } from "../../accounts.ts";
import {
  AdminInputError,
  bool,
  integer,
  object,
  opaque,
  text,
  uuid,
} from "../admin-users/common.ts";
import { isValidTimezone } from "./calendar.ts";

export class MeetInputError extends Error {
  readonly status: number;
  readonly code: string;
  readonly field?: string;

  constructor(status: number, code: string, message: string, field?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.field = field;
  }
}

export type MeetMode = "day" | "week" | "month";
export type MeetRoomKind = "availability" | "exam" | "busy";

export interface CreateMeetRoomInput {
  title: string;
  description: string | null;
  location: string | null;
  room_kind: MeetRoomKind;
  auto_finalize: boolean;
  mode: MeetMode;
  dates: string[];
  start_minute: number;
  end_minute: number;
  slot_minutes: number;
  duration_minutes: number;
  timezone: string;
  voting_deadline: string;
  is_club_visible: boolean;
  invite_user_ids: string[];
  invite_department_key: string | null;
  invite_all_members: boolean;
}

export interface UpdateMeetRoomInput {
  room_kind?: MeetRoomKind;
  auto_finalize?: boolean;
}

export interface AddMeetInvitesInput {
  invite_user_ids: string[];
  invite_department_key: string | null;
  invite_all_members: boolean;
}

export interface FinalizeMeetRoomInput {
  start_at: string | null;
  end_at: string | null;
}

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const SLOT_RE = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{3,47}$/;
const VALID_MODES = new Set<MeetMode>(["day", "week", "month"]);
const VALID_ROOM_KINDS = new Set<MeetRoomKind>(["availability", "exam", "busy"]);
const VALID_SLOT_MINUTES = new Set([15, 30, 60]);

export function canAccessMeet(account: Account | null): boolean {
  if (!account) return false;
  return (
    account.status === "active" &&
    (account.role === "member" || account.role === "mentor")
  );
}

export function isValidSlug(slug: string): boolean {
  return SLUG_RE.test(slug);
}

function wrapAdminError<T>(fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    if (err instanceof AdminInputError) {
      throw new MeetInputError(err.status, err.code, err.message, err.field);
    }
    throw err;
  }
}

function isRealCalendarDate(value: string): boolean {
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 2020 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

function parseIsoTimestamp(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new MeetInputError(422, "invalid_field", `${field} must be an ISO 8601 timestamp`, field);
  }
  const trimmed = value.trim();
  const parsed = Date.parse(trimmed);
  if (!Number.isFinite(parsed)) {
    throw new MeetInputError(422, "invalid_field", `${field} is not a valid ISO 8601 timestamp`, field);
  }
  return new Date(parsed).toISOString();
}

function parseInviteUserIds(raw: unknown): string[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    throw new MeetInputError(422, "invalid_field", "invite_user_ids must be an array", "invite_user_ids");
  }
  if (raw.length > 500) {
    throw new MeetInputError(422, "invalid_field", "At most 500 invite_user_ids allowed", "invite_user_ids");
  }
  const unique = new Set<string>();
  for (const item of raw) {
    unique.add(wrapAdminError(() => uuid(item, "invite_user_ids")));
  }
  return [...unique];
}

export function parseCreateMeetRoom(raw: unknown, now = new Date()): CreateMeetRoomInput {
  const row = wrapAdminError(() =>
    object(
      raw,
      [
        "title",
        "description",
        "location",
        "room_kind",
        "auto_finalize",
        "mode",
        "dates",
        "start_minute",
        "end_minute",
        "slot_minutes",
        "duration_minutes",
        "timezone",
        "voting_deadline",
        "is_club_visible",
        "invite_user_ids",
        "invite_department_key",
        "invite_all_members",
      ],
      ["title", "mode", "dates", "start_minute", "end_minute", "duration_minutes", "voting_deadline"],
    ),
  );

  const title = wrapAdminError(() => text(row.title, "title", 160, false, true)!);
  const description =
    row.description === undefined || row.description === null || row.description === ""
      ? null
      : wrapAdminError(() => text(row.description, "description", 4000, true, false));
  const location =
    row.location === undefined || row.location === null || row.location === ""
      ? null
      : wrapAdminError(() => text(row.location, "location", 500, true, false));

  const roomKindRaw =
    row.room_kind === undefined || row.room_kind === null || row.room_kind === ""
      ? "availability"
      : row.room_kind;
  if (typeof roomKindRaw !== "string" || !VALID_ROOM_KINDS.has(roomKindRaw as MeetRoomKind)) {
    throw new MeetInputError(
      422,
      "invalid_field",
      "room_kind must be availability, exam, or busy",
      "room_kind",
    );
  }
  const roomKind = roomKindRaw as MeetRoomKind;

  const autoFinalize =
    row.auto_finalize === undefined
      ? roomKind === "availability"
      : wrapAdminError(() => bool(row.auto_finalize, "auto_finalize"));

  if (typeof row.mode !== "string" || !VALID_MODES.has(row.mode as MeetMode)) {
    throw new MeetInputError(422, "invalid_field", "mode must be day, week, or month", "mode");
  }
  const mode = row.mode as MeetMode;

  if (!Array.isArray(row.dates) || row.dates.length < 1 || row.dates.length > 31) {
    throw new MeetInputError(422, "invalid_field", "dates must contain between 1 and 31 YYYY-MM-DD entries", "dates");
  }
  const dateSet = new Set<string>();
  for (const d of row.dates) {
    if (typeof d !== "string" || !isRealCalendarDate(d)) {
      throw new MeetInputError(422, "invalid_field", "Each date must be a valid YYYY-MM-DD", "dates");
    }
    dateSet.add(d);
  }
  const dates = [...dateSet].sort();
  if (dates.length > 31) {
    throw new MeetInputError(422, "invalid_field", "At most 31 unique dates allowed", "dates");
  }

  const slotMinutes =
    row.slot_minutes === undefined
      ? 30
      : wrapAdminError(() => integer(row.slot_minutes, "slot_minutes", 15, 60));
  if (!VALID_SLOT_MINUTES.has(slotMinutes)) {
    throw new MeetInputError(422, "invalid_field", "slot_minutes must be 15, 30, or 60", "slot_minutes");
  }

  const startMinute = wrapAdminError(() => integer(row.start_minute, "start_minute", 0, 1425));
  const endMinute = wrapAdminError(() => integer(row.end_minute, "end_minute", 15, 1440));
  if (startMinute % slotMinutes !== 0) {
    throw new MeetInputError(422, "invalid_field", "start_minute must align with slot_minutes", "start_minute");
  }
  if (endMinute <= startMinute || endMinute % slotMinutes !== 0) {
    throw new MeetInputError(422, "invalid_field", "end_minute must be greater than start_minute and align with slot_minutes", "end_minute");
  }

  const durationMinutes = wrapAdminError(() =>
    integer(row.duration_minutes, "duration_minutes", slotMinutes, endMinute - startMinute),
  );
  if (durationMinutes % slotMinutes !== 0) {
    throw new MeetInputError(422, "invalid_field", "duration_minutes must be a multiple of slot_minutes", "duration_minutes");
  }

  const timezone =
    row.timezone === undefined || row.timezone === null || row.timezone === ""
      ? "Asia/Ho_Chi_Minh"
      : wrapAdminError(() => text(row.timezone, "timezone", 64, false, true)!);
  if (!isValidTimezone(timezone)) {
    throw new MeetInputError(422, "invalid_field", "Invalid IANA timezone", "timezone");
  }

  const votingDeadline = parseIsoTimestamp(row.voting_deadline, "voting_deadline");
  if (Date.parse(votingDeadline) <= now.getTime()) {
    throw new MeetInputError(422, "invalid_field", "voting_deadline must be in the future", "voting_deadline");
  }

  const isClubVisible =
    row.is_club_visible === undefined
      ? false
      : wrapAdminError(() => bool(row.is_club_visible, "is_club_visible"));

  const inviteUserIds = parseInviteUserIds(row.invite_user_ids);
  const inviteDepartmentKey =
    row.invite_department_key === undefined ||
    row.invite_department_key === null ||
    row.invite_department_key === ""
      ? null
      : wrapAdminError(() => opaque(row.invite_department_key, "invite_department_key", false));
  const inviteAllMembers =
    row.invite_all_members === undefined
      ? false
      : wrapAdminError(() => bool(row.invite_all_members, "invite_all_members"));

  return {
    title,
    description: description || null,
    location: location || null,
    room_kind: roomKind,
    auto_finalize: autoFinalize,
    mode,
    dates,
    start_minute: startMinute,
    end_minute: endMinute,
    slot_minutes: slotMinutes,
    duration_minutes: durationMinutes,
    timezone,
    voting_deadline: votingDeadline,
    is_club_visible: isClubVisible,
    invite_user_ids: inviteUserIds,
    invite_department_key: inviteDepartmentKey,
    invite_all_members: inviteAllMembers,
  };
}

export function parseUpdateMeetRoom(raw: unknown): UpdateMeetRoomInput {
  const row = wrapAdminError(() => object(raw, ["room_kind", "auto_finalize"]));
  const out: UpdateMeetRoomInput = {};

  if (row.room_kind !== undefined) {
    if (typeof row.room_kind !== "string" || !VALID_ROOM_KINDS.has(row.room_kind as MeetRoomKind)) {
      throw new MeetInputError(
        422,
        "invalid_field",
        "room_kind must be availability, exam, or busy",
        "room_kind",
      );
    }
    out.room_kind = row.room_kind as MeetRoomKind;
  }

  if (row.auto_finalize !== undefined) {
    out.auto_finalize = wrapAdminError(() => bool(row.auto_finalize, "auto_finalize"));
  }

  if (out.room_kind === undefined && out.auto_finalize === undefined) {
    throw new MeetInputError(
      422,
      "invalid_field",
      "Provide at least one of room_kind or auto_finalize",
      "room_kind",
    );
  }

  return out;
}

export function parseAddMeetInvites(raw: unknown): AddMeetInvitesInput {
  const row = wrapAdminError(() =>
    object(raw, ["invite_user_ids", "invite_department_key", "invite_all_members"]),
  );
  const inviteUserIds = parseInviteUserIds(row.invite_user_ids);
  const inviteDepartmentKey =
    row.invite_department_key === undefined ||
    row.invite_department_key === null ||
    row.invite_department_key === ""
      ? null
      : wrapAdminError(() => opaque(row.invite_department_key, "invite_department_key", false));
  const inviteAllMembers =
    row.invite_all_members === undefined
      ? false
      : wrapAdminError(() => bool(row.invite_all_members, "invite_all_members"));

  if (inviteUserIds.length === 0 && !inviteDepartmentKey && !inviteAllMembers) {
    throw new MeetInputError(
      422,
      "invalid_field",
      "Provide at least one of invite_user_ids, invite_department_key, or invite_all_members",
      "invite_user_ids",
    );
  }

  return {
    invite_user_ids: inviteUserIds,
    invite_department_key: inviteDepartmentKey,
    invite_all_members: inviteAllMembers,
  };
}

export function parsePutAvailability(
  raw: unknown,
  room: {
    dates: readonly string[];
    start_minute: number;
    end_minute: number;
    slot_minutes: number;
  },
): string[] {
  const row = wrapAdminError(() => object(raw, ["slots"], ["slots"]));
  if (!Array.isArray(row.slots)) {
    throw new MeetInputError(422, "invalid_field", "slots must be an array", "slots");
  }
  const maxSlots = room.dates.length * Math.ceil((room.end_minute - room.start_minute) / room.slot_minutes);
  if (row.slots.length > maxSlots + 50) {
    throw new MeetInputError(422, "invalid_field", "Too many slots submitted", "slots");
  }

  const allowedDates = new Set(room.dates);
  const unique = new Set<string>();

  for (const item of row.slots) {
    if (typeof item !== "string") {
      throw new MeetInputError(422, "invalid_field", "Each slot must be a YYYY-MM-DDTHH:mm string", "slots");
    }
    const m = SLOT_RE.exec(item);
    if (!m) {
      throw new MeetInputError(422, "invalid_field", `Invalid slot format: ${item}`, "slots");
    }
    const date = m[1]!;
    const hour = Number(m[2]);
    const minute = Number(m[3]);
    if (hour > 23 || minute > 59) {
      throw new MeetInputError(422, "invalid_field", `Invalid slot time: ${item}`, "slots");
    }
    const totalMin = hour * 60 + minute;
    if (
      !allowedDates.has(date) ||
      totalMin < room.start_minute ||
      totalMin >= room.end_minute ||
      (totalMin - room.start_minute) % room.slot_minutes !== 0
    ) {
      throw new MeetInputError(
        422,
        "invalid_slot",
        `Slot ${item} is outside the room schedule`,
        "slots",
      );
    }
    unique.add(item);
  }

  return [...unique].sort();
}

export function parseFinalizeMeetRoom(raw: unknown): FinalizeMeetRoomInput {
  if (raw === undefined || raw === null) {
    return { start_at: null, end_at: null };
  }
  const row = wrapAdminError(() => object(raw, ["start_at", "end_at"]));
  const hasStart = row.start_at !== undefined && row.start_at !== null && row.start_at !== "";
  const hasEnd = row.end_at !== undefined && row.end_at !== null && row.end_at !== "";
  if (!hasStart && !hasEnd) {
    return { start_at: null, end_at: null };
  }
  if (hasStart !== hasEnd) {
    throw new MeetInputError(
      422,
      "invalid_field",
      "start_at and end_at must both be provided together",
      hasStart ? "end_at" : "start_at",
    );
  }
  const startAt = parseIsoTimestamp(row.start_at, "start_at");
  const endAt = parseIsoTimestamp(row.end_at, "end_at");
  if (Date.parse(endAt) <= Date.parse(startAt)) {
    throw new MeetInputError(422, "invalid_field", "end_at must be after start_at", "end_at");
  }
  return { start_at: startAt, end_at: endAt };
}
