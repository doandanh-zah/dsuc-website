// Admin Resend email broadcasts & course-publish email notifications.
//
//   GET   /admin/emails?cursor=&limit=&status=   -> EmailListPage
//   POST  /admin/emails/preview                  -> EmailPreviewResult
//   POST  /admin/emails/send                     -> EmailSendResult
//   PATCH /admin/emails/:id                      -> EmailBroadcast
//   POST  /admin/emails/:id/cancel               -> EmailCancelResult
//   POST  /admin/courses/:id/publish             -> AdminCourse & { email_notification?: CoursePublishEmailNotification }

import type { ApiFetch } from "@/lib/api/client";
import { ApiError } from "@/lib/api/errors";
import { id, isRecord, parseList, text, timestamp } from "./parse";

export const EMAIL_AUDIENCES = ["all", "members_and_mentors", "community", "department"] as const;
export type EmailAudience = (typeof EMAIL_AUDIENCES)[number];

export const EMAIL_AUDIENCE_LABELS: Record<EmailAudience, string> = {
  all: "Toàn bộ người dùng active",
  members_and_mentors: "Chỉ Member & Mentor",
  community: "Chỉ Community",
  department: "Theo Ban",
};

export const EMAIL_BROADCAST_KINDS = ["manual", "course_published"] as const;
export type EmailBroadcastKind = (typeof EMAIL_BROADCAST_KINDS)[number];

export const EMAIL_BROADCAST_KIND_LABELS: Record<EmailBroadcastKind, string> = {
  manual: "Thủ công",
  course_published: "Xuất bản khoá học",
};

export const EMAIL_BROADCAST_STATUSES = [
  "scheduled",
  "queued",
  "processing",
  "accepted",
  "sent",
  "partial",
  "failed",
  "cancelled",
] as const;
export type EmailBroadcastStatus = (typeof EMAIL_BROADCAST_STATUSES)[number];

export const COURSE_PUBLISH_EMAIL_STATUSES = [
  "sent",
  "partial",
  "failed",
  "skipped",
  "skipped_not_configured",
  "skipped_no_recipients",
] as const;
export type CoursePublishEmailStatus = (typeof COURSE_PUBLISH_EMAIL_STATUSES)[number];

export const EMAIL_STATUS_LABELS: Record<EmailBroadcastStatus | CoursePublishEmailStatus, string> = {
  scheduled: "Đã hẹn lịch",
  queued: "Đang gửi",
  processing: "Đang gửi",
  accepted: "Đã tiếp nhận",
  sent: "Đã gửi",
  partial: "Gửi một phần",
  failed: "Thất bại",
  cancelled: "Đã huỷ",
  skipped: "Bỏ qua",
  skipped_not_configured: "Chưa cấu hình",
  skipped_no_recipients: "Không có người nhận",
};

export const ADMIN_EMAIL_PATHS = {
  list: (options?: { cursor?: string | null; limit?: number; status?: EmailBroadcastStatus | null }) => {
    const params = new URLSearchParams();
    if (options?.cursor) params.set("cursor", options.cursor);
    if (typeof options?.limit === "number" && Number.isFinite(options.limit) && options.limit > 0) {
      params.set("limit", String(Math.floor(options.limit)));
    }
    if (options?.status) params.set("status", options.status);
    const qs = params.toString();
    return qs ? `/admin/emails?${qs}` : "/admin/emails";
  },
  preview: "/admin/emails/preview",
  send: "/admin/emails/send",
  update: (broadcastId: string) => `/admin/emails/${encodeURIComponent(broadcastId)}`,
  cancel: (broadcastId: string) => `/admin/emails/${encodeURIComponent(broadcastId)}/cancel`,
} as const;

export const MAX_EMAIL_SUBJECT = 200;
export const MAX_EMAIL_BODY = 20_000;
export const MAX_EMAIL_CTA_LABEL = 80;
export const MAX_EMAIL_CTA_URL = 2048;

export const MIN_SCHEDULE_LEAD_MS = 60_000;
export const MAX_SCHEDULE_LEAD_MS = 90 * 24 * 60 * 60 * 1000;

export type EmailBroadcast = {
  id: string;
  kind: EmailBroadcastKind;
  subject: string;
  body_markdown: string;
  cta_label: string | null;
  cta_url: string | null;
  audience: EmailAudience;
  department_key: string | null;
  course_id: string | null;
  course_slug: string | null;
  course_title: string | null;
  recipient_count: number;
  sent_count: number;
  failed_count: number;
  status: EmailBroadcastStatus;
  error_summary: string | null;
  scheduled_at: string | null;
  cancelled_at: string | null;
  cancelled_by: string | null;
  created_by: string;
  created_by_name: string | null;
  created_at: string;
};

export type EmailListPage = {
  configured: boolean;
  from_email: string;
  items: EmailBroadcast[];
  next_cursor: string | null;
};

export type EmailPreviewResult = {
  recipient_count: number;
  configured: boolean;
};

export type EmailSendInput = {
  subject: string;
  body_markdown: string;
  cta_label?: string | null;
  cta_url?: string | null;
  audience: EmailAudience;
  department_key?: string | null;
  test_only?: boolean;
  scheduled_at?: string | null;
};

export type EmailUpdateInput = {
  subject?: string;
  body_markdown?: string;
  cta_label?: string | null;
  cta_url?: string | null;
  audience?: EmailAudience;
  department_key?: string | null;
  scheduled_at?: string;
};

export type EmailSendResult = {
  test_only: boolean;
  sent_to: string | null;
  broadcast: EmailBroadcast | null;
};

export type EmailCancelResult = {
  cancelled: boolean;
  cancelled_deliveries: number;
  broadcast: EmailBroadcast;
};

export type CoursePublishEmailNotification = {
  attempted: boolean;
  status: CoursePublishEmailStatus;
  audience: EmailAudience | null;
  recipient_count: number;
  sent_count: number;
  failed_count: number;
  broadcast_id: string | null;
  error: string | null;
};

/* ---------- scheduling helpers ---------- */

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** Format a Date or ISO timestamp into local `YYYY-MM-DDTHH:mm` for `<input type="datetime-local">`. */
export function toDateTimeLocalValue(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/** Convert a `<input type="datetime-local">` value (`YYYY-MM-DDTHH:mm`) to an ISO 8601 UTC string. */
export function fromDateTimeLocalValue(localValue: string): string | null {
  const trimmed = localValue.trim();
  if (!trimmed) return null;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

/** Validate a scheduled_at value (ISO or datetime-local): must be > now + 60s and <= now + 90 days. */
export function validateScheduledAt(value: string | null | undefined, now: Date = new Date()): string | null {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) return "Chọn thời gian hẹn lịch gửi email.";
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return "Thời gian hẹn lịch không hợp lệ.";
  const diff = parsed.getTime() - now.getTime();
  if (diff <= MIN_SCHEDULE_LEAD_MS) {
    return "Thời gian hẹn lịch phải sau hiện tại ít nhất 1 phút.";
  }
  if (diff > MAX_SCHEDULE_LEAD_MS) {
    return "Thời gian hẹn lịch không được quá 90 ngày kể từ hiện tại.";
  }
  return null;
}

/** Default schedule time for the picker: next rounded hour (at least 15 minutes ahead). */
export function defaultScheduledDateTimeLocal(now: Date = new Date()): string {
  const next = new Date(now.getTime());
  next.setSeconds(0, 0);
  if (next.getMinutes() >= 45) {
    next.setHours(next.getHours() + 2, 0, 0, 0);
  } else {
    next.setHours(next.getHours() + 1, 0, 0, 0);
  }
  return toDateTimeLocalValue(next);
}

export type SchedulePreset = "plus_1h" | "tonight_20" | "tomorrow_09";

/** Compute a quick-select schedule time as `YYYY-MM-DDTHH:mm` in local time. */
export function schedulePresetDateTimeLocal(preset: SchedulePreset, now: Date = new Date()): string {
  if (preset === "plus_1h") {
    const next = new Date(now.getTime() + 60 * 60_000);
    next.setSeconds(0, 0);
    return toDateTimeLocalValue(next);
  }
  if (preset === "tonight_20") {
    const target = new Date(now.getTime());
    target.setHours(20, 0, 0, 0);
    if (target.getTime() <= now.getTime() + MIN_SCHEDULE_LEAD_MS) {
      target.setDate(target.getDate() + 1);
    }
    return toDateTimeLocalValue(target);
  }
  const tomorrow = new Date(now.getTime());
  tomorrow.setDate(tomorrow.getDate() + 1);
  tomorrow.setHours(9, 0, 0, 0);
  return toDateTimeLocalValue(tomorrow);
}

/** Format scheduled_at in Vietnam time (`Asia/Ho_Chi_Minh`) as `HH:mm dd/MM/yyyy` (vi-VN locale). */
export function formatScheduledAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(date);
}

/** Compact scheduled time for history table cells (`dd/MM HH:mm` in `Asia/Ho_Chi_Minh`). */
export function formatScheduledShort(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const parts = new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Ho_Chi_Minh",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("day")}/${get("month")} ${get("hour")}:${get("minute")}`;
}

/* ---------- parsing ---------- */

const count = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

function parseAudience(v: unknown): EmailAudience | null {
  return EMAIL_AUDIENCES.find((a) => a === v) ?? null;
}

function parseKind(v: unknown): EmailBroadcastKind | null {
  return EMAIL_BROADCAST_KINDS.find((k) => k === v) ?? null;
}

function parseBroadcastStatus(v: unknown): EmailBroadcastStatus | null {
  return EMAIL_BROADCAST_STATUSES.find((s) => s === v) ?? null;
}

function parsePublishStatus(v: unknown): CoursePublishEmailStatus | null {
  return COURSE_PUBLISH_EMAIL_STATUSES.find((s) => s === v) ?? null;
}

export function parseEmailBroadcast(v: unknown): EmailBroadcast | null {
  if (!isRecord(v)) return null;
  const rowId = id(v.id);
  const kind = parseKind(v.kind);
  const subject = text(v.subject);
  const audience = parseAudience(v.audience);
  const status = parseBroadcastStatus(v.status);
  const createdBy = id(v.created_by);
  const createdAt = timestamp(v.created_at);
  if (!rowId || !kind || !subject || !audience || !status || !createdBy || !createdAt) return null;
  return {
    id: rowId,
    kind,
    subject,
    body_markdown: typeof v.body_markdown === "string" ? v.body_markdown : "",
    cta_label: text(v.cta_label),
    cta_url: text(v.cta_url),
    audience,
    department_key: text(v.department_key),
    course_id: id(v.course_id),
    course_slug: text(v.course_slug),
    course_title: text(v.course_title),
    recipient_count: count(v.recipient_count),
    sent_count: count(v.sent_count),
    failed_count: count(v.failed_count),
    status,
    error_summary: text(v.error_summary),
    scheduled_at: timestamp(v.scheduled_at) ?? timestamp(v.scheduled_for),
    cancelled_at: timestamp(v.cancelled_at),
    cancelled_by: id(v.cancelled_by),
    created_by: createdBy,
    created_by_name: text(v.created_by_name),
    created_at: createdAt,
  };
}

export function parseEmailListPage(v: unknown): EmailListPage | null {
  if (!isRecord(v)) return null;
  if (typeof v.configured !== "boolean") return null;
  return {
    configured: v.configured,
    from_email: typeof v.from_email === "string" ? v.from_email.trim() : "",
    items: parseList(v.items, parseEmailBroadcast),
    next_cursor: text(v.next_cursor),
  };
}

export function parseEmailPreview(v: unknown): EmailPreviewResult | null {
  if (!isRecord(v)) return null;
  if (typeof v.recipient_count !== "number" || !Number.isFinite(v.recipient_count) || v.recipient_count < 0) return null;
  if (typeof v.configured !== "boolean") return null;
  return {
    recipient_count: Math.floor(v.recipient_count),
    configured: v.configured,
  };
}

export function parseEmailSendResult(v: unknown): EmailSendResult | null {
  if (!isRecord(v)) return null;
  if (typeof v.test_only !== "boolean") return null;
  const broadcast = v.broadcast == null ? null : parseEmailBroadcast(v.broadcast);
  if (v.broadcast != null && !broadcast) return null;
  return {
    test_only: v.test_only,
    sent_to: text(v.sent_to),
    broadcast,
  };
}

export function parseEmailUpdateResult(v: unknown): EmailBroadcast | null {
  if (!isRecord(v)) return null;
  if ("broadcast" in v && isRecord(v.broadcast)) {
    return parseEmailBroadcast(v.broadcast);
  }
  return parseEmailBroadcast(v);
}

export function parseEmailCancelResult(v: unknown): EmailCancelResult | null {
  if (!isRecord(v)) return null;
  const broadcast = parseEmailBroadcast(v.broadcast);
  if (!broadcast) return null;
  return {
    cancelled: typeof v.cancelled === "boolean" ? v.cancelled : true,
    cancelled_deliveries: count(v.cancelled_deliveries),
    broadcast,
  };
}

export function parsePublishEmailNotification(v: unknown): CoursePublishEmailNotification | null {
  if (!isRecord(v)) return null;
  const status = parsePublishStatus(v.status);
  if (!status) return null;
  return {
    attempted: typeof v.attempted === "boolean" ? v.attempted : status === "sent" || status === "partial" || status === "failed",
    status,
    audience: parseAudience(v.audience),
    recipient_count: count(v.recipient_count),
    sent_count: count(v.sent_count),
    failed_count: count(v.failed_count),
    broadcast_id: id(v.broadcast_id),
    error: text(v.error) ?? text(v.error_message),
  };
}

/* ---------- client ---------- */

export async function updateScheduledEmail(
  fetcher: ApiFetch,
  broadcastId: string,
  input: EmailUpdateInput,
): Promise<EmailBroadcast> {
  const payload: Record<string, unknown> = {};
  if (input.subject !== undefined) payload.subject = input.subject.trim();
  if (input.body_markdown !== undefined) payload.body_markdown = input.body_markdown.trim();
  if (input.cta_label !== undefined || input.cta_url !== undefined) {
    const ctaLabel = input.cta_label?.trim() ?? "";
    const ctaUrl = input.cta_url?.trim() ?? "";
    payload.cta_label = ctaLabel || null;
    payload.cta_url = ctaUrl || null;
  }
  if (input.audience !== undefined) {
    payload.audience = input.audience;
    payload.department_key = input.audience === "department" ? (input.department_key ?? null) : null;
  } else if (input.department_key !== undefined) {
    payload.department_key = input.department_key;
  }
  if (input.scheduled_at !== undefined) {
    payload.scheduled_at = input.scheduled_at;
  }

  const raw = await fetcher(ADMIN_EMAIL_PATHS.update(broadcastId), {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  const parsed = parseEmailUpdateResult(raw);
  if (!parsed) throw new Error("Phản hồi từ máy chủ không hợp lệ.");
  return parsed;
}

export async function cancelEmailBroadcast(
  fetcher: ApiFetch,
  broadcastId: string,
): Promise<EmailCancelResult> {
  const raw = await fetcher(ADMIN_EMAIL_PATHS.cancel(broadcastId), {
    method: "POST",
  });
  const parsed = parseEmailCancelResult(raw);
  if (!parsed) throw new Error("Phản hồi từ máy chủ không hợp lệ.");
  return parsed;
}

export function adminEmailsApi(fetcher: ApiFetch) {
  return {
    list: async (options?: {
      cursor?: string | null;
      limit?: number;
      status?: EmailBroadcastStatus | null;
      signal?: AbortSignal;
    }): Promise<EmailListPage> => {
      const path = ADMIN_EMAIL_PATHS.list(options);
      const raw = await (options?.signal ? fetcher(path, { signal: options.signal }) : fetcher(path));
      const parsed = parseEmailListPage(raw);
      if (!parsed) throw new Error("Phản hồi từ máy chủ không hợp lệ.");
      return parsed;
    },
    preview: async (
      input: { audience: EmailAudience; department_key?: string | null },
      signal?: AbortSignal,
    ): Promise<EmailPreviewResult> => {
      const payload: { audience: EmailAudience; department_key?: string | null } = {
        audience: input.audience,
        ...(input.audience === "department" ? { department_key: input.department_key ?? null } : {}),
      };
      const raw = await fetcher(ADMIN_EMAIL_PATHS.preview, {
        method: "POST",
        body: JSON.stringify(payload),
        ...(signal ? { signal } : {}),
      });
      const parsed = parseEmailPreview(raw);
      if (!parsed) throw new Error("Phản hồi từ máy chủ không hợp lệ.");
      return parsed;
    },
    send: async (input: EmailSendInput): Promise<EmailSendResult> => {
      const testOnly = Boolean(input.test_only);
      const payload: Record<string, unknown> = {
        subject: input.subject.trim(),
        body_markdown: input.body_markdown.trim(),
        audience: input.audience,
        test_only: testOnly,
      };
      const ctaLabel = input.cta_label?.trim() ?? "";
      const ctaUrl = input.cta_url?.trim() ?? "";
      if (ctaLabel || ctaUrl) {
        payload.cta_label = ctaLabel || null;
        payload.cta_url = ctaUrl || null;
      }
      if (input.audience === "department") {
        payload.department_key = input.department_key ?? null;
      }
      if (!testOnly && input.scheduled_at) {
        payload.scheduled_at = input.scheduled_at;
      }
      const raw = await fetcher(ADMIN_EMAIL_PATHS.send, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const parsed = parseEmailSendResult(raw);
      if (!parsed) throw new Error("Phản hồi từ máy chủ không hợp lệ.");
      return parsed;
    },
    update: (broadcastId: string, input: EmailUpdateInput) => updateScheduledEmail(fetcher, broadcastId, input),
    cancel: (broadcastId: string) => cancelEmailBroadcast(fetcher, broadcastId),
  };
}

/* ---------- errors & formatting ---------- */

export function emailErrorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === "email_not_configured" || err.status === 503) {
      return "Chưa cấu hình Resend trên server.";
    }
    if (err.code === "admin_email_missing") {
      return "Tài khoản Admin hiện tại chưa có email để nhận mail thử.";
    }
    if (err.code === "no_recipients") {
      return "Không có người nhận hợp lệ trong nhóm đã chọn.";
    }
    if (err.code === "rate_limited" || err.status === 429) {
      return "Bạn vừa gửi email, vui lòng đợi một lát trước khi gửi lại.";
    }
    if (err.code === "email_delivery_failed") {
      return "Không thể gửi email qua Resend. Vui lòng thử lại sau.";
    }
    if (err.code === "invalid_scheduled_at" || (err.code === "invalid_field" && err.field === "scheduled_at")) {
      return "Thời gian hẹn lịch phải sau hiện tại ít nhất 1 phút và không quá 90 ngày.";
    }
    if (err.code === "broadcast_not_scheduled") {
      return "Email này không còn ở trạng thái hẹn lịch nên không thể chỉnh sửa hoặc huỷ.";
    }
    return err.message;
  }
  return err instanceof Error ? err.message : "Thao tác gửi email không thành công.";
}

export function formatPublishEmailNotice(notification: CoursePublishEmailNotification | null | undefined): string {
  if (!notification) return "Đã xuất bản. Học viên thấy bản mới ngay.";
  if (notification.status === "sent") {
    return `Đã xuất bản khoá học và gửi email tới ${notification.sent_count} học viên.`;
  }
  const detail = notification.error?.trim();
  return detail
    ? `Đã xuất bản khoá học (gửi email: ${notification.status} — ${detail}).`
    : `Đã xuất bản khoá học (gửi email: ${notification.status}).`;
}
