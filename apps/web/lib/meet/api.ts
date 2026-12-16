import { apiFetch, type ApiFetch } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import { API_URL } from "@/lib/env";

export type MeetMode = "day" | "week" | "month";
export type MeetRoomKind = "availability" | "exam" | "busy";
export type MeetStatus = "open" | "finalized";
export type MeetSlotMinutes = 15 | 30 | 60;

export type MeetEmailNotification = {
  attempted: boolean;
  recipient_count: number;
  sent_count: number;
  failed_count: number;
  error: string | null;
};

export type MeetWindow = {
  start_at: string;
  end_at: string;
  start_slot: string;
  end_slot: string;
  date: string;
  available_count: number;
  available_user_ids: string[];
};

export type MeetInvite = {
  user_id: string;
  display_name: string | null;
  handle: string | null;
  avatar_url: string | null;
  role: string;
  department: string | null;
  notified_at: string | null;
  created_at: string;
};

export type MeetVote = {
  user_id: string;
  display_name: string | null;
  handle: string | null;
  avatar_url: string | null;
  department: string | null;
  slots: string[];
  updated_at: string;
};

export type MeetRoomSummary = {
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
  invite_count: number;
  voter_count: number;
  has_voted: boolean;
  is_creator: boolean;
  is_invited: boolean;
  google_calendar_url: string | null;
  ics_path: string | null;
};

export type MeetRoomDetail = MeetRoomSummary & {
  invites: MeetInvite[];
  votes: MeetVote[];
  my_slots: string[];
  top_windows: MeetWindow[];
};

export type MeetRoomActionResponse = MeetRoomDetail & {
  email_notification: MeetEmailNotification;
};

export type MeetRoomCreateInput = {
  title: string;
  description?: string | null;
  location?: string | null;
  room_kind?: MeetRoomKind;
  auto_finalize?: boolean;
  mode: MeetMode;
  dates: string[];
  start_minute: number;
  end_minute: number;
  slot_minutes?: MeetSlotMinutes;
  duration_minutes: number;
  timezone?: string;
  voting_deadline: string;
  is_club_visible?: boolean;
  invite_user_ids?: string[];
  invite_department_key?: string | null;
  invite_all_members?: boolean;
};

export type MeetRoomUpdateInput = {
  room_kind?: MeetRoomKind;
  auto_finalize?: boolean;
};

export type MeetInvitesAddInput = {
  invite_user_ids?: string[];
  invite_department_key?: string | null;
  invite_all_members?: boolean;
};

export type MeetInvitesAddResponse = {
  added_count: number;
  invites: MeetInvite[];
  email_notification: MeetEmailNotification;
};

export type MeetAvailabilityInput = {
  slots: string[];
};

export type MeetFinalizeInput = {
  start_at?: string | null;
  end_at?: string | null;
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function str(v: unknown): string | null {
  return typeof v === "string" ? v : null;
}

function nonEmptyStr(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v : null;
}

function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function bool(v: unknown): boolean | null {
  return typeof v === "boolean" ? v : null;
}

function strArray(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.filter((item): item is string => typeof item === "string");
}

function isMode(v: unknown): v is MeetMode {
  return v === "day" || v === "week" || v === "month";
}

function isRoomKind(v: unknown): v is MeetRoomKind {
  return v === "availability" || v === "exam" || v === "busy";
}

function isStatus(v: unknown): v is MeetStatus {
  return v === "open" || v === "finalized";
}

function isSlotMinutes(v: unknown): v is MeetSlotMinutes {
  return v === 15 || v === 30 || v === 60;
}

export function parseMeetEmailNotification(raw: unknown): MeetEmailNotification {
  if (!isRecord(raw)) {
    return { attempted: false, recipient_count: 0, sent_count: 0, failed_count: 0, error: null };
  }
  return {
    attempted: bool(raw.attempted) ?? false,
    recipient_count: Math.max(0, Math.floor(num(raw.recipient_count) ?? 0)),
    sent_count: Math.max(0, Math.floor(num(raw.sent_count) ?? 0)),
    failed_count: Math.max(0, Math.floor(num(raw.failed_count) ?? 0)),
    error: str(raw.error),
  };
}

export function parseMeetWindow(raw: unknown): MeetWindow | null {
  if (!isRecord(raw)) return null;
  const start_at = nonEmptyStr(raw.start_at);
  const end_at = nonEmptyStr(raw.end_at);
  const start_slot = nonEmptyStr(raw.start_slot);
  const end_slot = nonEmptyStr(raw.end_slot);
  const date = nonEmptyStr(raw.date);
  const available_count = num(raw.available_count);
  if (!start_at || !end_at || !start_slot || !end_slot || !date || available_count === null) {
    return null;
  }
  return {
    start_at,
    end_at,
    start_slot,
    end_slot,
    date,
    available_count: Math.max(0, Math.floor(available_count)),
    available_user_ids: strArray(raw.available_user_ids),
  };
}

export function parseMeetInvite(raw: unknown): MeetInvite | null {
  if (!isRecord(raw)) return null;
  const user_id = nonEmptyStr(raw.user_id);
  const role = nonEmptyStr(raw.role);
  const created_at = nonEmptyStr(raw.created_at);
  if (!user_id || !role || !created_at) return null;
  return {
    user_id,
    display_name: str(raw.display_name),
    handle: str(raw.handle),
    avatar_url: str(raw.avatar_url),
    role,
    department: str(raw.department),
    notified_at: str(raw.notified_at),
    created_at,
  };
}

export function parseMeetVote(raw: unknown): MeetVote | null {
  if (!isRecord(raw)) return null;
  const user_id = nonEmptyStr(raw.user_id);
  const updated_at = nonEmptyStr(raw.updated_at);
  if (!user_id || !updated_at) return null;
  return {
    user_id,
    display_name: str(raw.display_name),
    handle: str(raw.handle),
    avatar_url: str(raw.avatar_url),
    department: str(raw.department),
    slots: strArray(raw.slots),
    updated_at,
  };
}

export function parseMeetRoomSummary(raw: unknown): MeetRoomSummary | null {
  if (!isRecord(raw)) return null;
  const id = nonEmptyStr(raw.id);
  const slug = nonEmptyStr(raw.slug);
  const title = nonEmptyStr(raw.title);
  const start_minute = num(raw.start_minute);
  const end_minute = num(raw.end_minute);
  const duration_minutes = num(raw.duration_minutes);
  const timezone = nonEmptyStr(raw.timezone);
  const voting_deadline = nonEmptyStr(raw.voting_deadline);
  const created_by = nonEmptyStr(raw.created_by);
  const created_at = nonEmptyStr(raw.created_at);
  if (
    !id ||
    !slug ||
    !title ||
    !isMode(raw.mode) ||
    start_minute === null ||
    end_minute === null ||
    !isSlotMinutes(raw.slot_minutes) ||
    duration_minutes === null ||
    !timezone ||
    !voting_deadline ||
    !isStatus(raw.status) ||
    !created_by ||
    !created_at
  ) {
    return null;
  }
  return {
    id,
    slug,
    title,
    description: str(raw.description),
    location: str(raw.location),
    room_kind: isRoomKind(raw.room_kind) ? raw.room_kind : "availability",
    auto_finalize: bool(raw.auto_finalize) ?? true,
    mode: raw.mode,
    dates: strArray(raw.dates),
    start_minute: Math.floor(start_minute),
    end_minute: Math.floor(end_minute),
    slot_minutes: raw.slot_minutes,
    duration_minutes: Math.floor(duration_minutes),
    timezone,
    voting_deadline,
    is_club_visible: bool(raw.is_club_visible) ?? false,
    status: raw.status,
    finalized_start_at: str(raw.finalized_start_at),
    finalized_end_at: str(raw.finalized_end_at),
    finalized_by: str(raw.finalized_by),
    created_by,
    created_by_name: str(raw.created_by_name),
    created_by_handle: str(raw.created_by_handle),
    created_by_avatar_url: str(raw.created_by_avatar_url),
    created_at,
    invite_count: Math.max(0, Math.floor(num(raw.invite_count) ?? 0)),
    voter_count: Math.max(0, Math.floor(num(raw.voter_count) ?? 0)),
    has_voted: bool(raw.has_voted) ?? false,
    is_creator: bool(raw.is_creator) ?? false,
    is_invited: bool(raw.is_invited) ?? false,
    google_calendar_url: str(raw.google_calendar_url),
    ics_path: str(raw.ics_path),
  };
}

export function parseMeetRoomSummaryList(raw: unknown): MeetRoomSummary[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(parseMeetRoomSummary).filter((item): item is MeetRoomSummary => item !== null);
}

export function parseMeetRoomDetail(raw: unknown): MeetRoomDetail {
  const summary = parseMeetRoomSummary(raw);
  if (!summary || !isRecord(raw)) {
    throw new ApiError(200, "invalid_response", "Dữ liệu phòng hẹn lịch từ máy chủ không hợp lệ.");
  }
  const invites = Array.isArray(raw.invites)
    ? raw.invites.map(parseMeetInvite).filter((item): item is MeetInvite => item !== null)
    : [];
  const votes = Array.isArray(raw.votes)
    ? raw.votes.map(parseMeetVote).filter((item): item is MeetVote => item !== null)
    : [];
  const top_windows = Array.isArray(raw.top_windows)
    ? raw.top_windows.map(parseMeetWindow).filter((item): item is MeetWindow => item !== null)
    : [];
  return {
    ...summary,
    invites,
    votes,
    my_slots: strArray(raw.my_slots),
    top_windows,
  };
}

export function parseMeetRoomActionResponse(raw: unknown): MeetRoomActionResponse {
  const detail = parseMeetRoomDetail(raw);
  const notification = isRecord(raw)
    ? parseMeetEmailNotification(raw.email_notification)
    : parseMeetEmailNotification(null);
  return {
    ...detail,
    email_notification: notification,
  };
}

export function parseMeetInvitesAddResponse(raw: unknown): MeetInvitesAddResponse {
  if (!isRecord(raw)) {
    throw new ApiError(200, "invalid_response", "Phản hồi mời thành viên không hợp lệ.");
  }
  const invites = Array.isArray(raw.invites)
    ? raw.invites.map(parseMeetInvite).filter((item): item is MeetInvite => item !== null)
    : [];
  return {
    added_count: Math.max(0, Math.floor(num(raw.added_count) ?? 0)),
    invites,
    email_notification: parseMeetEmailNotification(raw.email_notification),
  };
}

/** Resolves an API-relative `.ics` path against `API_URL`. */
export function meetIcsUrl(icsPath: string | null | undefined, baseUrl: string = API_URL): string | null {
  if (!icsPath || !icsPath.trim()) return null;
  const trimmed = icsPath.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const normalizedBase = baseUrl.trim().replace(/\/+$/, "");
  const normalizedPath = trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  return normalizedBase ? `${normalizedBase}${normalizedPath}` : normalizedPath;
}

/** Human-friendly Vietnamese toast notice for Resend email outcomes after create/invite/finalize. */
export function formatMeetEmailNotice(
  notification: MeetEmailNotification | null | undefined,
  action: "create" | "invite" | "finalize",
): string {
  const baseLabel =
    action === "create"
      ? "Đã tạo phòng hẹn lịch"
      : action === "invite"
        ? "Đã cập nhật danh sách mời"
        : "Đã chốt lịch họp";

  if (!notification) return `${baseLabel}.`;

  if (notification.error) {
    return `${baseLabel}, nhưng gửi email thông báo chưa thành công — bạn vẫn có thể copy link gửi trực tiếp.`;
  }

  if (notification.recipient_count === 0) {
    return `${baseLabel}.`;
  }

  if (notification.sent_count > 0 && notification.failed_count > 0) {
    return `${baseLabel} và đã gửi email cho ${notification.sent_count}/${notification.recipient_count} người (${notification.failed_count} chưa gửi được).`;
  }

  if (notification.sent_count > 0) {
    if (action === "finalize") {
      return `Đã chốt lịch và gửi email kèm file .ics cho ${notification.sent_count} người.`;
    }
    return `${baseLabel} và đã gửi email mời cho ${notification.sent_count} người.`;
  }

  if (!notification.attempted) {
    return `${baseLabel} (chưa bật gửi email tự động).`;
  }

  return `${baseLabel}, nhưng chưa gửi được email thông báo.`;
}

export const MEET_TOAST_STORAGE_KEY = "dsuc.meet.flashToast";

export function setMeetFlashToast(message: string): void {
  try {
    globalThis.sessionStorage?.setItem(MEET_TOAST_STORAGE_KEY, message);
  } catch {
    // Ignore storage quota or SSR errors.
  }
}

export function consumeMeetFlashToast(): string | null {
  try {
    const msg = globalThis.sessionStorage?.getItem(MEET_TOAST_STORAGE_KEY);
    if (msg) globalThis.sessionStorage?.removeItem(MEET_TOAST_STORAGE_KEY);
    return msg ?? null;
  } catch {
    return null;
  }
}

export function createMeetApi(fetchFn: ApiFetch = apiFetch) {
  return {
    async listRooms(): Promise<MeetRoomSummary[]> {
      const raw = await fetchFn<unknown>("/meet/rooms");
      return parseMeetRoomSummaryList(raw);
    },

    async createRoom(input: MeetRoomCreateInput): Promise<MeetRoomActionResponse> {
      const raw = await fetchFn<unknown>("/meet/rooms", {
        method: "POST",
        body: JSON.stringify(input),
      });
      return parseMeetRoomActionResponse(raw);
    },

    async getRoom(slug: string): Promise<MeetRoomDetail> {
      const raw = await fetchFn<unknown>(`/meet/rooms/${encodeURIComponent(slug)}`);
      return parseMeetRoomDetail(raw);
    },

    async updateRoom(slug: string, input: MeetRoomUpdateInput): Promise<MeetRoomDetail> {
      const raw = await fetchFn<unknown>(`/meet/rooms/${encodeURIComponent(slug)}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      });
      return parseMeetRoomDetail(raw);
    },

    async deleteRoom(slug: string): Promise<void> {
      await fetchFn<void>(`/meet/rooms/${encodeURIComponent(slug)}`, {
        method: "DELETE",
      });
    },

    async addInvites(slug: string, input: MeetInvitesAddInput): Promise<MeetInvitesAddResponse> {
      const raw = await fetchFn<unknown>(`/meet/rooms/${encodeURIComponent(slug)}/invites`, {
        method: "POST",
        body: JSON.stringify(input),
      });
      return parseMeetInvitesAddResponse(raw);
    },

    async putAvailability(slug: string, slots: string[]): Promise<MeetRoomDetail> {
      const payload: MeetAvailabilityInput = { slots };
      const raw = await fetchFn<unknown>(`/meet/rooms/${encodeURIComponent(slug)}/availability`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      return parseMeetRoomDetail(raw);
    },

    async finalizeRoom(slug: string, input: MeetFinalizeInput = {}): Promise<MeetRoomActionResponse> {
      const raw = await fetchFn<unknown>(`/meet/rooms/${encodeURIComponent(slug)}/finalize`, {
        method: "POST",
        body: JSON.stringify(input),
      });
      return parseMeetRoomActionResponse(raw);
    },
  };
}

export const meetApi = createMeetApi();
