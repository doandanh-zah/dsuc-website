// Mock backend for Admin Resend email broadcasts (/admin/emails/*) in NEXT_PUBLIC_API_MOCK=1 mode.

import {
  EMAIL_AUDIENCES,
  EMAIL_BROADCAST_STATUSES,
  MAX_SCHEDULE_LEAD_MS,
  MIN_SCHEDULE_LEAD_MS,
  type CoursePublishEmailNotification,
  type EmailAudience,
  type EmailBroadcast,
  type EmailBroadcastStatus,
} from "@/lib/admin/emails";
import { ApiError } from "./errors";
import type { Me } from "./types";

export const MOCK_ADMIN_EMAILS_STORAGE_KEY = "dsuc.mockAdminEmails";
export const MOCK_ADMIN_EMAILS_CONFIG_KEY = "dsuc.mockAdminEmailsConfigured";

const DEFAULT_FROM_EMAIL = "DSUC Academy <no-reply@dsuc.website>";

const SEED_BROADCASTS: EmailBroadcast[] = [
  {
    id: "email-seed-1",
    kind: "course_published",
    subject: "Khoá học mới trên DSUC Academy: Solana Core",
    body_markdown: "Khoá học nền tảng về Solana & Anchor.\n\nBấm nút bên dưới để bắt đầu học ngay!",
    cta_label: "Vào học ngay",
    cta_url: "https://dsuc.website/academy/solana-core",
    audience: "all",
    department_key: null,
    course_id: "course-solana-core",
    course_slug: "solana-core",
    course_title: "Solana Core",
    recipient_count: 42,
    sent_count: 42,
    failed_count: 0,
    status: "sent",
    error_summary: null,
    scheduled_at: null,
    cancelled_at: null,
    cancelled_by: null,
    created_by: "u-admin",
    created_by_name: "Trần Minh Khoa",
    created_at: "2026-11-28T09:00:00.000Z",
  },
  {
    id: "email-seed-2",
    kind: "manual",
    subject: "Thông báo lịch Workshop Solana Builders",
    body_markdown: "Chào các bạn,\n\nDSUC tổ chức **Workshop Solana Builders** vào thứ 7 tuần này.",
    cta_label: "Đăng ký tham gia",
    cta_url: "https://dsuc.website/events",
    audience: "members_and_mentors",
    department_key: null,
    course_id: null,
    course_slug: null,
    course_title: null,
    recipient_count: 18,
    sent_count: 17,
    failed_count: 1,
    status: "partial",
    error_summary: "1 địa chỉ bị bounce",
    scheduled_at: null,
    cancelled_at: null,
    cancelled_by: null,
    created_by: "u-admin",
    created_by_name: "Trần Minh Khoa",
    created_at: "2026-11-25T14:30:00.000Z",
  },
];

function isConfigured(): boolean {
  try {
    const raw = globalThis.localStorage?.getItem(MOCK_ADMIN_EMAILS_CONFIG_KEY);
    if (raw === "false" || raw === "0") return false;
  } catch {
    // Ignore storage errors.
  }
  return true;
}

let memoryBroadcasts: EmailBroadcast[] | null = null;

function readBroadcasts(): EmailBroadcast[] {
  try {
    if (globalThis.localStorage) {
      const raw = globalThis.localStorage.getItem(MOCK_ADMIN_EMAILS_STORAGE_KEY);
      if (!raw) return structuredClone(SEED_BROADCASTS);
      const parsed: unknown = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as EmailBroadcast[]) : structuredClone(SEED_BROADCASTS);
    }
  } catch {
    // Ignore storage errors.
  }
  return memoryBroadcasts ? structuredClone(memoryBroadcasts) : structuredClone(SEED_BROADCASTS);
}

function writeBroadcasts(rows: EmailBroadcast[]): void {
  memoryBroadcasts = structuredClone(rows);
  try {
    globalThis.localStorage?.setItem(MOCK_ADMIN_EMAILS_STORAGE_KEY, JSON.stringify(rows));
  } catch {
    // Ignore storage errors.
  }
}

function mockRecipientCount(audience: EmailAudience, departmentKey: string | null): number {
  if (audience === "all") return 42;
  if (audience === "members_and_mentors") return 18;
  if (audience === "community") return 24;
  if (audience === "department") {
    if (!departmentKey) return 0;
    return departmentKey === "Media" ? 6 : 8;
  }
  return 0;
}

function parseBody(init?: RequestInit): Record<string, unknown> {
  if (!init?.body || typeof init.body !== "string") return {};
  try {
    const parsed: unknown = JSON.parse(init.body);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function parseAudienceField(body: Record<string, unknown>): { audience: EmailAudience; department_key: string | null } {
  const audience = EMAIL_AUDIENCES.find((a) => a === body.audience);
  if (!audience) throw new ApiError(422, "invalid_field", "Nhóm nhận không hợp lệ.", "audience");
  if (audience === "department") {
    const dept = typeof body.department_key === "string" ? body.department_key.trim() : "";
    if (!dept) throw new ApiError(422, "invalid_field", "Chọn ban nhận email.", "department_key");
    return { audience, department_key: dept };
  }
  return { audience, department_key: null };
}

function parseScheduledAtField(rawValue: unknown): string | null {
  if (rawValue === undefined || rawValue === null || rawValue === "") return null;
  if (typeof rawValue !== "string") {
    throw new ApiError(422, "invalid_scheduled_at", "Thời gian hẹn lịch không hợp lệ.", "scheduled_at");
  }
  const parsed = new Date(rawValue);
  if (Number.isNaN(parsed.getTime())) {
    throw new ApiError(422, "invalid_scheduled_at", "Thời gian hẹn lịch không hợp lệ.", "scheduled_at");
  }
  const now = Date.now();
  if (parsed.getTime() <= now + MIN_SCHEDULE_LEAD_MS) {
    throw new ApiError(
      422,
      "invalid_scheduled_at",
      "Thời gian hẹn lịch phải sau hiện tại ít nhất 1 phút.",
      "scheduled_at",
    );
  }
  if (parsed.getTime() > now + MAX_SCHEDULE_LEAD_MS) {
    throw new ApiError(
      422,
      "invalid_scheduled_at",
      "Thời gian hẹn lịch không được quá 90 ngày kể từ hiện tại.",
      "scheduled_at",
    );
  }
  return parsed.toISOString();
}

export function mockAdminEmailsFetch(
  method: string,
  pathname: string,
  params: URLSearchParams,
  init: RequestInit | undefined,
  me: Me,
): unknown {
  const configured = isConfigured();

  if (pathname === "/admin/emails" && method === "GET") {
    const rawStatus = params.get("status");
    let statusFilter: EmailBroadcastStatus | null = null;
    if (rawStatus) {
      const matched = EMAIL_BROADCAST_STATUSES.find((s) => s === rawStatus);
      if (!matched) throw new ApiError(422, "invalid_field", "Trạng thái lọc không hợp lệ.", "status");
      statusFilter = matched;
    }
    const allRows = readBroadcasts();
    const rows = statusFilter ? allRows.filter((row) => row.status === statusFilter) : allRows;
    const offset = Math.max(0, Number(params.get("cursor")) || 0);
    const limit = Math.min(50, Math.max(1, Number(params.get("limit")) || 20));
    const items = rows.slice(offset, offset + limit);
    const next_cursor = offset + limit < rows.length ? String(offset + limit) : null;
    return {
      configured,
      from_email: DEFAULT_FROM_EMAIL,
      items,
      next_cursor,
    };
  }

  if (pathname === "/admin/emails/preview" && method === "POST") {
    const body = parseBody(init);
    const { audience, department_key } = parseAudienceField(body);
    return {
      recipient_count: mockRecipientCount(audience, department_key),
      configured,
    };
  }

  if (pathname === "/admin/emails/send" && method === "POST") {
    const body = parseBody(init);
    const subject = typeof body.subject === "string" ? body.subject.trim() : "";
    const bodyMarkdown = typeof body.body_markdown === "string" ? body.body_markdown.trim() : "";
    const ctaLabel = typeof body.cta_label === "string" && body.cta_label.trim() ? body.cta_label.trim() : null;
    const ctaUrl = typeof body.cta_url === "string" && body.cta_url.trim() ? body.cta_url.trim() : null;
    const testOnly = body.test_only === true;
    const scheduledAt = parseScheduledAtField(body.scheduled_at);
    const { audience, department_key } = parseAudienceField(body);

    if (!subject) throw new ApiError(422, "invalid_field", "Nhập tiêu đề email.", "subject");
    if (!bodyMarkdown) throw new ApiError(422, "invalid_field", "Nhập nội dung email.", "body_markdown");
    if ((ctaLabel === null) !== (ctaUrl === null)) {
      throw new ApiError(422, "invalid_field", "Cần nhập đủ cả nhãn nút và link CTA.");
    }
    if (ctaUrl && !/^https:\/\//i.test(ctaUrl)) {
      throw new ApiError(422, "invalid_field", "Link CTA phải bắt đầu bằng https://", "cta_url");
    }
    if (testOnly && scheduledAt) {
      throw new ApiError(422, "invalid_field", "Không thể hẹn lịch khi gửi thử.", "scheduled_at");
    }
    if (!configured) {
      throw new ApiError(503, "email_not_configured", "Chưa cấu hình Resend trên server.");
    }

    if (testOnly) {
      const adminEmail = me.email?.trim() || null;
      if (!adminEmail) {
        throw new ApiError(422, "admin_email_missing", "Tài khoản Admin hiện tại chưa có email để nhận mail thử.");
      }
      return {
        test_only: true,
        sent_to: adminEmail,
        broadcast: null,
      };
    }

    const recipients = mockRecipientCount(audience, department_key);
    if (recipients === 0) {
      throw new ApiError(422, "no_recipients", "Không có người nhận hợp lệ trong nhóm đã chọn.", "audience");
    }

    const isScheduled = scheduledAt !== null;
    const created: EmailBroadcast = {
      id: `email-${Date.now()}`,
      kind: "manual",
      subject,
      body_markdown: bodyMarkdown,
      cta_label: ctaLabel,
      cta_url: ctaUrl,
      audience,
      department_key,
      course_id: null,
      course_slug: null,
      course_title: null,
      recipient_count: recipients,
      sent_count: isScheduled ? 0 : recipients,
      failed_count: 0,
      status: isScheduled ? "scheduled" : "sent",
      error_summary: null,
      scheduled_at: scheduledAt,
      cancelled_at: null,
      cancelled_by: null,
      created_by: me.id,
      created_by_name: me.display_name || me.handle || me.email || "Admin",
      created_at: new Date().toISOString(),
    };
    const rows = [created, ...readBroadcasts()];
    writeBroadcasts(rows);

    return {
      test_only: false,
      sent_to: null,
      broadcast: created,
    };
  }

  const updateMatch = /^\/admin\/emails\/([^/]+)$/.exec(pathname);
  if (updateMatch && method === "PATCH") {
    const broadcastId = decodeURIComponent(updateMatch[1]!);
    const body = parseBody(init);
    const rows = readBroadcasts();
    const index = rows.findIndex((r) => r.id === broadcastId);
    if (index === -1) throw new ApiError(404, "not_found", "Không tìm thấy đợt gửi email.");

    const existing = rows[index]!;
    if (existing.status !== "scheduled") {
      throw new ApiError(
        409,
        "broadcast_not_scheduled",
        "Email này không còn ở trạng thái hẹn lịch nên không thể chỉnh sửa.",
      );
    }

    const nextSubject = Object.hasOwn(body, "subject")
      ? typeof body.subject === "string"
        ? body.subject.trim()
        : ""
      : existing.subject;
    const nextBody = Object.hasOwn(body, "body_markdown")
      ? typeof body.body_markdown === "string"
        ? body.body_markdown.trim()
        : ""
      : existing.body_markdown;

    if (!nextSubject) throw new ApiError(422, "invalid_field", "Nhập tiêu đề email.", "subject");
    if (!nextBody) throw new ApiError(422, "invalid_field", "Nhập nội dung email.", "body_markdown");

    const nextCtaLabel = Object.hasOwn(body, "cta_label")
      ? typeof body.cta_label === "string" && body.cta_label.trim()
        ? body.cta_label.trim()
        : null
      : existing.cta_label;
    const nextCtaUrl = Object.hasOwn(body, "cta_url")
      ? typeof body.cta_url === "string" && body.cta_url.trim()
        ? body.cta_url.trim()
        : null
      : existing.cta_url;

    if ((nextCtaLabel === null) !== (nextCtaUrl === null)) {
      throw new ApiError(422, "invalid_field", "Cần nhập đủ cả nhãn nút và link CTA.");
    }
    if (nextCtaUrl && !/^https:\/\//i.test(nextCtaUrl)) {
      throw new ApiError(422, "invalid_field", "Link CTA phải bắt đầu bằng https://", "cta_url");
    }

    const nextAudienceRaw = Object.hasOwn(body, "audience") ? body.audience : existing.audience;
    const nextDeptRaw = Object.hasOwn(body, "department_key")
      ? body.department_key
      : nextAudienceRaw === "department"
        ? existing.department_key
        : null;
    const { audience: nextAudience, department_key: nextDepartmentKey } = parseAudienceField({
      audience: nextAudienceRaw,
      department_key: nextDeptRaw,
    });

    const nextScheduledAt = Object.hasOwn(body, "scheduled_at")
      ? parseScheduledAtField(body.scheduled_at)
      : existing.scheduled_at;
    if (!nextScheduledAt) {
      throw new ApiError(422, "invalid_scheduled_at", "Thời gian hẹn lịch không hợp lệ.", "scheduled_at");
    }

    const recipients = mockRecipientCount(nextAudience, nextDepartmentKey);
    if (recipients === 0) {
      throw new ApiError(422, "no_recipients", "Không có người nhận hợp lệ trong nhóm đã chọn.", "audience");
    }

    const updated: EmailBroadcast = {
      ...existing,
      subject: nextSubject,
      body_markdown: nextBody,
      cta_label: nextCtaLabel,
      cta_url: nextCtaUrl,
      audience: nextAudience,
      department_key: nextDepartmentKey,
      scheduled_at: nextScheduledAt,
      recipient_count: recipients,
    };
    rows[index] = updated;
    writeBroadcasts(rows);
    return updated;
  }

  const cancelMatch = /^\/admin\/emails\/([^/]+)\/cancel$/.exec(pathname);
  if (cancelMatch && method === "POST") {
    const broadcastId = decodeURIComponent(cancelMatch[1]!);
    const rows = readBroadcasts();
    const index = rows.findIndex((r) => r.id === broadcastId);
    if (index === -1) throw new ApiError(404, "not_found", "Không tìm thấy đợt gửi email.");

    const existing = rows[index]!;
    if (!["scheduled", "queued", "processing"].includes(existing.status)) {
      throw new ApiError(
        409,
        "broadcast_not_scheduled",
        "Email này không còn ở trạng thái hẹn lịch nên không thể huỷ.",
      );
    }

    const updated: EmailBroadcast = {
      ...existing,
      status: "cancelled",
      cancelled_at: new Date().toISOString(),
      cancelled_by: me.id,
    };
    rows[index] = updated;
    writeBroadcasts(rows);
    return {
      cancelled: true,
      cancelled_deliveries: 0,
      broadcast: updated,
    };
  }

  return undefined;
}

export function mockNotifyCoursePublished(
  me: Me,
  course: { id: string; slug: string; title: string; description: string; members_only: boolean },
): CoursePublishEmailNotification {
  const audience: EmailAudience = course.members_only ? "members_and_mentors" : "all";
  if (!isConfigured()) {
    return {
      attempted: false,
      status: "skipped_not_configured",
      audience,
      recipient_count: 0,
      sent_count: 0,
      failed_count: 0,
      broadcast_id: null,
      error: "Chưa cấu hình Resend trên server.",
    };
  }

  const recipientCount = mockRecipientCount(audience, null);
  const broadcastId = `email-course-${Date.now()}`;
  const created: EmailBroadcast = {
    id: broadcastId,
    kind: "course_published",
    subject: `Khoá học mới trên DSUC Academy: ${course.title}`.slice(0, 200),
    body_markdown: course.description?.trim() || "Một khoá học mới vừa được xuất bản trên DSUC Academy.",
    cta_label: "Vào học ngay",
    cta_url: `https://dsuc.website/academy/${encodeURIComponent(course.slug)}`,
    audience,
    department_key: null,
    course_id: course.id,
    course_slug: course.slug,
    course_title: course.title,
    recipient_count: recipientCount,
    sent_count: recipientCount,
    failed_count: 0,
    status: "sent",
    error_summary: null,
    scheduled_at: null,
    cancelled_at: null,
    cancelled_by: null,
    created_by: me.id,
    created_by_name: me.display_name || me.handle || me.email || "Admin",
    created_at: new Date().toISOString(),
  };
  writeBroadcasts([created, ...readBroadcasts()]);

  return {
    attempted: true,
    status: "sent",
    audience,
    recipient_count: recipientCount,
    sent_count: recipientCount,
    failed_count: 0,
    broadcast_id: broadcastId,
    error: null,
  };
}
