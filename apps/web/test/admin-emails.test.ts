import { describe, expect, it } from "vitest";
import { adminCoursesApi, parseAdminCourse } from "@/lib/admin/courses";
import type { ApiFetch } from "@/lib/api/client";
import {
  ADMIN_EMAIL_PATHS,
  adminEmailsApi,
  emailErrorMessage,
  formatPublishEmailNotice,
  parseEmailBroadcast,
  parseEmailListPage,
  parseEmailPreview,
  parseEmailSendResult,
  parsePublishEmailNotification,
  type EmailBroadcast,
} from "@/lib/admin/emails";
import { ApiError, apiErrorMessage } from "@/lib/api/errors";
import {
  MOCK_ADMIN_EMAILS_CONFIG_KEY,
  MOCK_ADMIN_EMAILS_STORAGE_KEY,
  mockAdminEmailsFetch,
} from "@/lib/api/mock-admin-emails";
import type { Me } from "@/lib/api/types";

const sampleBroadcast: EmailBroadcast = {
  id: "b-1",
  kind: "manual",
  subject: "Workshop Solana cuối tuần",
  body_markdown: "Chào các bạn, **hẹn gặp lại**!",
  cta_label: "Đăng ký",
  cta_url: "https://dsuc.website/events",
  audience: "members_and_mentors",
  department_key: null,
  course_id: null,
  course_slug: null,
  course_title: null,
  recipient_count: 25,
  sent_count: 25,
  failed_count: 0,
  status: "sent",
  error_summary: null,
  created_by: "u-1",
  created_by_name: "Trần Minh Khoa",
  created_at: "2026-12-01T10:00:00.000Z",
};

const adminMe: Me = {
  id: "u-admin",
  privy_did: "did:privy:admin",
  handle: "admin",
  display_name: "Admin DSUC",
  email: "admin@dsuc.website",
  avatar_url: null,
  role: "member",
  position: "president",
  status: "active",
  department: "Tech",
  title: null,
  bio: null,
  skills: [],
  socials: null,
  solana_address: null,
  show_wallet: false,
  member_number: 1,
  created_at: "2026-11-01T00:00:00.000Z",
};

describe("admin emails parsers", () => {
  it("parses valid broadcast, list page, preview, send result, and course publish notification", () => {
    expect(parseEmailBroadcast(sampleBroadcast)).toEqual(sampleBroadcast);
    expect(parseEmailBroadcast({ id: "bad", kind: "unknown" })).toBeNull();

    const page = parseEmailListPage({
      configured: true,
      from_email: "DSUC <no-reply@dsuc.website>",
      items: [sampleBroadcast, { broken: true }],
      next_cursor: "cursor-2",
    });
    expect(page).toEqual({
      configured: true,
      from_email: "DSUC <no-reply@dsuc.website>",
      items: [sampleBroadcast],
      next_cursor: "cursor-2",
    });
    expect(parseEmailListPage({ items: [] })).toBeNull();

    expect(parseEmailPreview({ recipient_count: 14, configured: true })).toEqual({
      recipient_count: 14,
      configured: true,
    });
    expect(parseEmailPreview({ recipient_count: -1, configured: true })).toBeNull();

    expect(parseEmailSendResult({ test_only: true, sent_to: "admin@dsuc.website", broadcast: null })).toEqual({
      test_only: true,
      sent_to: "admin@dsuc.website",
      broadcast: null,
    });
    expect(parseEmailSendResult({ test_only: false, sent_to: null, broadcast: sampleBroadcast })).toEqual({
      test_only: false,
      sent_to: null,
      broadcast: sampleBroadcast,
    });

    expect(
      parsePublishEmailNotification({
        attempted: true,
        status: "sent",
        audience: "all",
        recipient_count: 30,
        sent_count: 30,
        failed_count: 0,
        broadcast_id: "b-2",
        error: null,
      }),
    ).toEqual({
      attempted: true,
      status: "sent",
      audience: "all",
      recipient_count: 30,
      sent_count: 30,
      failed_count: 0,
      broadcast_id: "b-2",
      error: null,
    });

    // Also supports error_message alias
    expect(
      parsePublishEmailNotification({
        status: "failed",
        error_message: "Resend 500",
      })?.error,
    ).toBe("Resend 500");
  });
});

describe("adminEmailsApi paths and payloads", () => {
  it("builds list, preview, and send requests properly", async () => {
    const calls: { path: string; init?: RequestInit }[] = [];
    const fetcher: ApiFetch = async <T,>(path: string, init?: RequestInit): Promise<T> => {
      calls.push({ path, init });
      if (path.startsWith("/admin/emails?")) {
        return { configured: true, from_email: "DSUC <no-reply@dsuc.website>", items: [sampleBroadcast], next_cursor: null } as T;
      }
      if (path === ADMIN_EMAIL_PATHS.preview) {
        return { recipient_count: 8, configured: true } as T;
      }
      if (path === ADMIN_EMAIL_PATHS.send) {
        return { test_only: true, sent_to: "admin@dsuc.website", broadcast: null } as T;
      }
      throw new Error(`Unexpected ${path}`);
    };

    const api = adminEmailsApi(fetcher);
    const list = await api.list({ cursor: "abc", limit: 10 });
    expect(list.items).toHaveLength(1);
    expect(calls[0].path).toBe("/admin/emails?cursor=abc&limit=10");

    const preview = await api.preview({ audience: "department", department_key: "Media" });
    expect(preview.recipient_count).toBe(8);
    expect(JSON.parse(String(calls[1].init?.body))).toEqual({
      audience: "department",
      department_key: "Media",
    });

    const sent = await api.send({
      subject: "  Xin chào  ",
      body_markdown: "  Nội dung  ",
      audience: "all",
      test_only: true,
    });
    expect(sent.sent_to).toBe("admin@dsuc.website");
    expect(JSON.parse(String(calls[2].init?.body))).toEqual({
      subject: "Xin chào",
      body_markdown: "Nội dung",
      audience: "all",
      test_only: true,
    });
  });
});

describe("adminCoursesApi publish with notify_learners", () => {
  it("sends notify_learners when provided and preserves email_notification on response", async () => {
    const calls: { path: string; init?: RequestInit }[] = [];
    const fetcher: ApiFetch = async <T,>(path: string, init?: RequestInit): Promise<T> => {
      calls.push({ path, init });
      return {
        id: "c-1",
        status: "published",
        created_at: "2026-11-01T00:00:00.000Z",
        updated_at: "2026-12-01T00:00:00.000Z",
        published_at: "2026-12-01T00:00:00.000Z",
        learner_count: 0,
        pending_changes: 0,
        draft: {
          slug: "solana-core",
          title: "Solana Core",
          track_key: "dev",
          description: "Desc",
          cover_url: null,
          certificate: true,
          sequential: true,
          members_only: false,
          visibility: "public",
          chapters: [],
        },
        published: null,
        email_notification: {
          attempted: true,
          status: "sent",
          audience: "all",
          recipient_count: 12,
          sent_count: 12,
          failed_count: 0,
          broadcast_id: "b-9",
          error: null,
        },
      } as T;
    };

    const api = adminCoursesApi(fetcher);
    const res = await api.publish("c-1", { notify_learners: true });
    expect(calls[0].path).toBe("/admin/courses/c-1/publish");
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ notify_learners: true });
    expect(res.email_notification?.status).toBe("sent");
    expect(res.email_notification?.sent_count).toBe(12);

    const parsed = parseAdminCourse({
      id: "c-2",
      status: "published",
      draft: { slug: "s", title: "T", track_key: "dev", description: "", cover_url: null, certificate: false, sequential: false, visibility: "public", chapters: [] },
      published: null,
      email_notification: { status: "skipped_not_configured", error: "No key" },
    });
    expect(parsed?.email_notification?.status).toBe("skipped_not_configured");
    expect(parsed?.email_notification?.error).toBe("No key");
  });
});

describe("emailErrorMessage and formatPublishEmailNotice", () => {
  it("maps Resend email error codes to friendly Vietnamese copy", () => {
    expect(emailErrorMessage(new ApiError(503, "email_not_configured", "raw"))).toBe("Chưa cấu hình Resend trên server.");
    expect(emailErrorMessage(new ApiError(422, "admin_email_missing", "raw"))).toBe(
      "Tài khoản Admin hiện tại chưa có email để nhận mail thử.",
    );
    expect(emailErrorMessage(new ApiError(422, "no_recipients", "raw"))).toBe(
      "Không có người nhận hợp lệ trong nhóm đã chọn.",
    );
    expect(emailErrorMessage(new ApiError(429, "rate_limited", "raw"))).toBe(
      "Bạn vừa gửi email, vui lòng đợi một lát trước khi gửi lại.",
    );

    expect(apiErrorMessage(503, "email_not_configured")).toBe("Chưa cấu hình Resend trên server.");
    expect(apiErrorMessage(422, "admin_email_missing")).toBe("Tài khoản Admin hiện tại chưa có email để nhận mail thử.");
    expect(apiErrorMessage(422, "no_recipients")).toBe("Không có người nhận hợp lệ trong nhóm đã chọn.");
    expect(apiErrorMessage(429, "rate_limited")).toBe("Bạn vừa gửi email, vui lòng đợi một lát trước khi gửi lại.");
  });

  it("formats course publish notification messages", () => {
    expect(formatPublishEmailNotice(null)).toBe("Đã xuất bản. Học viên thấy bản mới ngay.");
    expect(
      formatPublishEmailNotice({
        attempted: true,
        status: "sent",
        audience: "all",
        recipient_count: 15,
        sent_count: 15,
        failed_count: 0,
        broadcast_id: "b-1",
        error: null,
      }),
    ).toBe("Đã xuất bản khoá học và gửi email tới 15 học viên.");
    expect(
      formatPublishEmailNotice({
        attempted: true,
        status: "failed",
        audience: "all",
        recipient_count: 15,
        sent_count: 0,
        failed_count: 15,
        broadcast_id: null,
        error: "Resend timeout",
      }),
    ).toBe("Đã xuất bản khoá học (gửi email: failed — Resend timeout).");
  });
});

describe("mockAdminEmailsFetch", () => {
  it("lists, previews, sends test and broadcast emails, and respects configured toggle", () => {
    globalThis.localStorage?.removeItem(MOCK_ADMIN_EMAILS_STORAGE_KEY);
    globalThis.localStorage?.removeItem(MOCK_ADMIN_EMAILS_CONFIG_KEY);

    const list = mockAdminEmailsFetch("GET", "/admin/emails", new URLSearchParams(), undefined, adminMe) as {
      configured: boolean;
      items: EmailBroadcast[];
    };
    expect(list.configured).toBe(true);
    expect(list.items.length).toBeGreaterThanOrEqual(2);

    const preview = mockAdminEmailsFetch(
      "POST",
      "/admin/emails/preview",
      new URLSearchParams(),
      { body: JSON.stringify({ audience: "members_and_mentors" }) },
      adminMe,
    ) as { recipient_count: number; configured: boolean };
    expect(preview.recipient_count).toBe(18);
    expect(preview.configured).toBe(true);

    const testRes = mockAdminEmailsFetch(
      "POST",
      "/admin/emails/send",
      new URLSearchParams(),
      {
        body: JSON.stringify({
          subject: "Test",
          body_markdown: "Hello",
          audience: "all",
          test_only: true,
        }),
      },
      adminMe,
    ) as { test_only: boolean; sent_to: string | null };
    expect(testRes.test_only).toBe(true);
    expect(testRes.sent_to).toBe("admin@dsuc.website");

    const broadcastRes = mockAdminEmailsFetch(
      "POST",
      "/admin/emails/send",
      new URLSearchParams(),
      {
        body: JSON.stringify({
          subject: "Thông báo mới",
          body_markdown: "Nội dung chi tiết",
          audience: "community",
          test_only: false,
        }),
      },
      adminMe,
    ) as { test_only: boolean; broadcast: EmailBroadcast };
    expect(broadcastRes.test_only).toBe(false);
    expect(broadcastRes.broadcast.subject).toBe("Thông báo mới");
    expect(broadcastRes.broadcast.sent_count).toBe(24);
  });
});
