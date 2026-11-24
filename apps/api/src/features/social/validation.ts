import { AdminInputError, bool, object, text, uuid, uuidPattern, validUnicode, webUrl } from "../admin-users/common.ts";

export { AdminInputError as SocialInputError };

export const SOCIAL_CHANNELS = ["facebook", "x", "instagram", "tiktok", "linkedin", "threads"] as const;
export type SocialChannelKey = (typeof SOCIAL_CHANNELS)[number];

export const SOCIAL_AGENT_IDS = ["scheduler", "publisher", "reporter"] as const;
export type SocialAgentId = (typeof SOCIAL_AGENT_IDS)[number];

export const SOCIAL_ACTIVE_DAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] as const;

export const CHANNEL_LABELS: Record<SocialChannelKey, string> = {
  facebook: "Facebook",
  x: "X",
  instagram: "Instagram",
  tiktok: "TikTok",
  linkedin: "LinkedIn",
  threads: "Threads",
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

export function isChannelKey(value: unknown): value is SocialChannelKey {
  return typeof value === "string" && (SOCIAL_CHANNELS as readonly string[]).includes(value);
}

export function isAgentId(value: unknown): value is SocialAgentId {
  return typeof value === "string" && (SOCIAL_AGENT_IDS as readonly string[]).includes(value);
}

export function parseDateString(value: unknown, field: string): string {
  if (typeof value !== "string" || !DATE_RE.test(value)) {
    throw new AdminInputError(422, "invalid_date", `Invalid date format for ${field}`, field);
  }
  const parts = value.split("-").map(Number);
  const y = parts[0] ?? 0;
  const m = parts[1] ?? 0;
  const d = parts[2] ?? 0;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    throw new AdminInputError(422, "invalid_date", `Invalid calendar date for ${field}`, field);
  }
  return value;
}

export function parseTimeString(value: unknown, field: string): string {
  if (typeof value !== "string" || !TIME_RE.test(value)) {
    throw new AdminInputError(422, "invalid_time", `Invalid time format for ${field}`, field);
  }
  return value;
}

export function parseChannels(value: unknown, field: string, min = 1): SocialChannelKey[] {
  if (!Array.isArray(value)) {
    throw new AdminInputError(422, "invalid_channels", "Channels must be an array", field);
  }
  const seen = new Set<SocialChannelKey>();
  for (const item of value) {
    if (!isChannelKey(item)) {
      throw new AdminInputError(422, "invalid_channels", "Unknown social channel", field);
    }
    seen.add(item);
  }
  const out = [...seen];
  if (out.length < min) {
    throw new AdminInputError(422, "invalid_channels", "Chọn ít nhất một kênh.", field);
  }
  return out;
}

export function parseOptionalUrl(value: unknown, field: string): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === "string" && value.trim() === "") return null;
  return webUrl(typeof value === "string" ? value.trim() : value, field);
}

export interface ParsedPlanInput {
  title: string;
  goal: string;
  start_date: string;
  end_date: string;
  channels: SocialChannelKey[];
  event_url: string | null;
}

export function parsePlanCreate(raw: unknown): ParsedPlanInput {
  const row = object(raw, ["title", "goal", "start_date", "end_date", "channels", "event_url"], ["title", "start_date", "end_date", "channels"]);
  const title = text(row.title, "title", 200, false, true)!;
  const goal = row.goal === undefined || row.goal === null ? "" : (text(row.goal, "goal", 2000, false, false) ?? "");
  const start_date = parseDateString(row.start_date, "start_date");
  const end_date = parseDateString(row.end_date, "end_date");
  if (end_date < start_date) {
    throw new AdminInputError(422, "invalid_date_range", "end_date must be on or after start_date", "end_date");
  }
  const channels = parseChannels(row.channels, "channels", 1);
  const event_url = parseOptionalUrl(row.event_url, "event_url");
  return { title, goal, start_date, end_date, channels, event_url };
}

export function parsePlanPatch(raw: unknown): Partial<ParsedPlanInput> {
  const row = object(raw, ["title", "goal", "start_date", "end_date", "channels", "event_url"]);
  const patch: Partial<ParsedPlanInput> = {};
  if (Object.hasOwn(row, "title")) patch.title = text(row.title, "title", 200, false, true)!;
  if (Object.hasOwn(row, "goal")) patch.goal = row.goal === null ? "" : (text(row.goal, "goal", 2000, false, false) ?? "");
  if (Object.hasOwn(row, "start_date")) patch.start_date = parseDateString(row.start_date, "start_date");
  if (Object.hasOwn(row, "end_date")) patch.end_date = parseDateString(row.end_date, "end_date");
  if (Object.hasOwn(row, "channels")) patch.channels = parseChannels(row.channels, "channels", 1);
  if (Object.hasOwn(row, "event_url")) patch.event_url = parseOptionalUrl(row.event_url, "event_url");
  return patch;
}

export interface ParsedPostInput {
  title: string;
  plan_id: string | null;
  channels: SocialChannelKey[];
  scheduled_date: string;
  scheduled_time: string;
  auto_schedule: boolean;
  caption_shared: string;
  caption_overrides: Partial<Record<SocialChannelKey, string>>;
  media_ids: string[];
  submit_for_review: boolean;
}

export function parsePostInput(raw: unknown): ParsedPostInput {
  const row = object(
    raw,
    ["title", "plan_id", "channels", "scheduled_date", "scheduled_time", "auto_schedule", "caption_shared", "caption_overrides", "media_ids", "submit_for_review"],
    ["title", "channels", "scheduled_date", "scheduled_time"],
  );
  const title = text(row.title, "title", 240, false, true)!;
  const plan_id = row.plan_id === undefined || row.plan_id === null || row.plan_id === ""
    ? null
    : uuid(row.plan_id, "plan_id");
  const channels = parseChannels(row.channels, "channels", 1);
  const scheduled_date = parseDateString(row.scheduled_date, "scheduled_date");
  const scheduled_time = parseTimeString(row.scheduled_time, "scheduled_time");
  const auto_schedule = row.auto_schedule === undefined ? false : bool(row.auto_schedule, "auto_schedule");
  const caption_shared = row.caption_shared === undefined || row.caption_shared === null
    ? ""
    : (text(row.caption_shared, "caption_shared", 10000, false, false) ?? "");

  const caption_overrides: Partial<Record<SocialChannelKey, string>> = {};
  if (row.caption_overrides !== undefined && row.caption_overrides !== null) {
    if (typeof row.caption_overrides !== "object" || Array.isArray(row.caption_overrides)) {
      throw new AdminInputError(422, "invalid_field", "caption_overrides must be an object", "caption_overrides");
    }
    for (const [k, v] of Object.entries(row.caption_overrides as Record<string, unknown>)) {
      if (!isChannelKey(k)) {
        throw new AdminInputError(422, "invalid_field", "Unknown channel in caption_overrides", "caption_overrides");
      }
      if (v === undefined || v === null) continue;
      if (typeof v !== "string" || !validUnicode(v) || [...v].length > 10000) {
        throw new AdminInputError(422, "invalid_field", "Invalid caption override", "caption_overrides");
      }
      caption_overrides[k] = v;
    }
  }

  const media_ids: string[] = [];
  if (row.media_ids !== undefined && row.media_ids !== null) {
    if (!Array.isArray(row.media_ids) || row.media_ids.length > 20) {
      throw new AdminInputError(422, "invalid_field", "media_ids must be an array of at most 20 UUIDs", "media_ids");
    }
    const seen = new Set<string>();
    for (const item of row.media_ids) {
      if (typeof item !== "string" || !uuidPattern.test(item)) {
        throw new AdminInputError(422, "invalid_field", "Each media_id must be a UUID", "media_ids");
      }
      if (!seen.has(item)) {
        seen.add(item);
        media_ids.push(item);
      }
    }
  }

  const submit_for_review = row.submit_for_review === undefined ? false : bool(row.submit_for_review, "submit_for_review");
  return {
    title,
    plan_id,
    channels,
    scheduled_date,
    scheduled_time,
    auto_schedule,
    caption_shared,
    caption_overrides,
    media_ids,
    submit_for_review,
  };
}

export interface ParsedSubmissionInput {
  files: Array<{ name: string; kind: "image" | "video"; size_label: string; url: string | null }>;
  plan_id: string;
  post_id: string | null;
  brief: string;
  needed_before: string;
}

export function parseSubmissionCreate(raw: unknown): ParsedSubmissionInput {
  const row = object(raw, ["files", "plan_id", "post_id", "brief", "needed_before"], ["files", "plan_id", "brief"]);
  if (!Array.isArray(row.files) || row.files.length === 0 || row.files.length > 20) {
    throw new AdminInputError(422, "files_required", "Vui lòng chọn ít nhất một tệp ảnh hoặc video.", "files");
  }
  const files: ParsedSubmissionInput["files"] = [];
  for (const item of row.files) {
    const f = object(item, ["name", "kind", "size_label", "url"], ["name", "kind", "size_label"]);
    const name = text(f.name, "files", 300, false, true)!;
    if (f.kind !== "image" && f.kind !== "video") {
      throw new AdminInputError(422, "invalid_field", "File kind must be image or video", "files");
    }
    const size_label = text(f.size_label, "files", 64, false, true)!;
    const url = parseOptionalUrl(f.url, "url");
    files.push({ name, kind: f.kind, size_label, url });
  }
  const plan_id = uuid(row.plan_id, "plan_id");
  const post_id = row.post_id === undefined || row.post_id === null || row.post_id === ""
    ? null
    : uuid(row.post_id, "post_id");
  const brief = text(row.brief, "brief", 4000, false, true)!;
  const needed_before = row.needed_before === undefined || row.needed_before === null || String(row.needed_before).trim() === ""
    ? "Trong tuần này"
    : text(row.needed_before, "needed_before", 120, false, true)!;
  return { files, plan_id, post_id, brief, needed_before };
}

export interface ParsedAgentPatch {
  enabled?: boolean;
  channels?: SocialChannelKey[];
  llm_model?: string;
  tone?: string;
  language?: string;
  rules?: string;
  window_start?: string;
  window_end?: string;
  active_days?: string[];
  require_approval?: boolean;
  auto_retry?: boolean;
  notify_on_error?: boolean;
  auto_shorten_caption?: boolean;
}

export function parseAgentPatch(raw: unknown): ParsedAgentPatch {
  const row = object(raw, [
    "enabled", "channels", "llm_model", "tone", "language", "rules",
    "window_start", "window_end", "active_days",
    "require_approval", "auto_retry", "notify_on_error", "auto_shorten_caption",
  ]);
  const patch: ParsedAgentPatch = {};
  if (Object.hasOwn(row, "enabled")) patch.enabled = bool(row.enabled, "enabled");
  if (Object.hasOwn(row, "channels")) patch.channels = parseChannels(row.channels, "channels", 0);
  if (Object.hasOwn(row, "llm_model")) patch.llm_model = text(row.llm_model, "llm_model", 100, false, true)!;
  if (Object.hasOwn(row, "tone")) patch.tone = text(row.tone, "tone", 300, false, false) ?? "";
  if (Object.hasOwn(row, "language")) patch.language = text(row.language, "language", 200, false, false) ?? "";
  if (Object.hasOwn(row, "rules")) patch.rules = text(row.rules, "rules", 4000, false, false) ?? "";
  if (Object.hasOwn(row, "window_start")) patch.window_start = parseTimeString(row.window_start, "window_start");
  if (Object.hasOwn(row, "window_end")) patch.window_end = parseTimeString(row.window_end, "window_end");
  if (Object.hasOwn(row, "active_days")) {
    if (!Array.isArray(row.active_days)) {
      throw new AdminInputError(422, "invalid_field", "active_days must be an array", "active_days");
    }
    const validDays = new Set<string>(SOCIAL_ACTIVE_DAYS);
    const out: string[] = [];
    for (const d of row.active_days) {
      if (typeof d !== "string" || !validDays.has(d)) {
        throw new AdminInputError(422, "invalid_field", "Invalid active day", "active_days");
      }
      if (!out.includes(d)) out.push(d);
    }
    patch.active_days = out;
  }
  if (Object.hasOwn(row, "require_approval")) patch.require_approval = bool(row.require_approval, "require_approval");
  if (Object.hasOwn(row, "auto_retry")) patch.auto_retry = bool(row.auto_retry, "auto_retry");
  if (Object.hasOwn(row, "notify_on_error")) patch.notify_on_error = bool(row.notify_on_error, "notify_on_error");
  if (Object.hasOwn(row, "auto_shorten_caption")) patch.auto_shorten_caption = bool(row.auto_shorten_caption, "auto_shorten_caption");
  return patch;
}

export function parseReviewNote(raw: unknown, required: boolean): string {
  if (raw === undefined || raw === null) {
    if (required) throw new AdminInputError(422, "note_required", "Vui lòng nhập ghi chú khi yêu cầu sửa.", "note");
    return "";
  }
  const row = object(raw, ["note"]);
  const note = row.note === undefined || row.note === null ? "" : (text(row.note, "note", 2000, false, false) ?? "");
  if (required && !note) {
    throw new AdminInputError(422, "note_required", "Vui lòng nhập ghi chú khi yêu cầu sửa.", "note");
  }
  return note;
}

export function parseReschedule(raw: unknown): { scheduled_date: string; scheduled_time: string } {
  const row = object(raw, ["scheduled_date", "scheduled_time"], ["scheduled_date", "scheduled_time"]);
  return {
    scheduled_date: parseDateString(row.scheduled_date, "scheduled_date"),
    scheduled_time: parseTimeString(row.scheduled_time, "scheduled_time"),
  };
}

export function parseBatchApprove(raw: unknown): Array<{ kind: "plan" | "post"; id: string }> {
  const row = object(raw, ["items"], ["items"]);
  if (!Array.isArray(row.items) || row.items.length === 0 || row.items.length > 50) {
    throw new AdminInputError(422, "invalid_items", "items must contain between 1 and 50 entries", "items");
  }
  const items: Array<{ kind: "plan" | "post"; id: string }> = [];
  for (const entry of row.items) {
    const item = object(entry, ["kind", "id"], ["kind", "id"]);
    if (item.kind !== "plan" && item.kind !== "post") {
      throw new AdminInputError(422, "invalid_items", "item.kind must be plan or post", "items");
    }
    items.push({ kind: item.kind, id: uuid(item.id, "id") });
  }
  return items;
}

export function parseEmergencyPause(raw: unknown): string {
  const row = object(raw, ["reason"], ["reason"]);
  const reason = text(row.reason, "reason", 500, false, false) ?? "";
  if (!reason) {
    throw new AdminInputError(422, "reason_required", "Vui lòng nhập lý do tạm dừng khẩn cấp.", "reason");
  }
  return reason;
}

export function parseResumeAll(raw: unknown): boolean {
  if (raw === undefined || raw === null) return false;
  const row = object(raw, ["catch_up_missed"]);
  return row.catch_up_missed === undefined ? false : bool(row.catch_up_missed, "catch_up_missed");
}

export function parseChannelConnect(raw: unknown): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  const row = object(raw, ["account_name"]);
  if (row.account_name === undefined || row.account_name === null) return undefined;
  const value = text(row.account_name, "account_name", 160, false, false) ?? "";
  return value || undefined;
}

export interface ParsedDraftCaptionInput {
  brief: string;
  title: string | null;
  plan_id: string | null;
  channels: SocialChannelKey[];
  existing_caption: string | null;
}

export function parseDraftCaption(raw: unknown): ParsedDraftCaptionInput {
  const row = object(raw, ["brief", "title", "plan_id", "channels", "existing_caption"], ["brief", "channels"]);
  const brief = text(row.brief, "brief", 4000, false, true)!;
  const title = row.title === undefined || row.title === null || String(row.title).trim() === ""
    ? null
    : text(row.title, "title", 240, false, false);
  const plan_id = row.plan_id === undefined || row.plan_id === null || row.plan_id === ""
    ? null
    : uuid(row.plan_id, "plan_id");
  const channels = parseChannels(row.channels, "channels", 1);
  const existing_caption = row.existing_caption === undefined || row.existing_caption === null || String(row.existing_caption).trim() === ""
    ? null
    : text(row.existing_caption, "existing_caption", 10000, false, false);
  return { brief, title, plan_id, channels, existing_caption };
}

export interface ParsedSuggestScheduleInput {
  channels: SocialChannelKey[];
  plan_id: string | null;
  preferred_date: string | null;
  title: string | null;
}

export function parseSuggestSchedule(raw: unknown): ParsedSuggestScheduleInput {
  const row = object(raw, ["channels", "plan_id", "preferred_date", "title"], ["channels"]);
  const channels = parseChannels(row.channels, "channels", 1);
  const plan_id = row.plan_id === undefined || row.plan_id === null || row.plan_id === ""
    ? null
    : uuid(row.plan_id, "plan_id");
  const preferred_date = row.preferred_date === undefined || row.preferred_date === null || row.preferred_date === ""
    ? null
    : parseDateString(row.preferred_date, "preferred_date");
  const title = row.title === undefined || row.title === null || String(row.title).trim() === ""
    ? null
    : text(row.title, "title", 240, false, false);
  return { channels, plan_id, preferred_date, title };
}
