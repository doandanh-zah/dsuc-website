// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CourseEditor } from "@/components/admin/courses/course-editor";
import { EmailsAdmin } from "@/components/admin/emails/emails-admin";
import type { AdminCourse } from "@/lib/admin/courses";
import { toDateTimeLocalValue, type EmailBroadcast } from "@/lib/admin/emails";
import { apiFetch } from "@/lib/api/client";

let currentPathname = "/admin/emails";

vi.mock("next/navigation", () => ({
  usePathname: () => currentPathname,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/lib/api/client", async () => ({
  ApiError: (await import("@/lib/api/errors")).ApiError,
  apiFetch: vi.fn(),
}));

const historyItem1: EmailBroadcast = {
  id: "b-1",
  kind: "manual",
  subject: "Workshop Solana Builders",
  body_markdown: "Hẹn gặp các bạn cuối tuần!",
  cta_label: "Đăng ký",
  cta_url: "https://dsuc.website/events",
  audience: "all",
  department_key: null,
  course_id: null,
  course_slug: null,
  course_title: null,
  recipient_count: 40,
  sent_count: 40,
  failed_count: 0,
  status: "sent",
  error_summary: null,
  scheduled_at: null,
  cancelled_at: null,
  cancelled_by: null,
  created_by: "u-1",
  created_by_name: "Trần Minh Khoa",
  created_at: "2026-12-01T08:00:00.000Z",
};

const historyItem2: EmailBroadcast = {
  id: "b-2",
  kind: "course_published",
  subject: "Khoá học mới trên DSUC Academy: Rust 101",
  body_markdown: "Khoá học mới vừa xuất bản.",
  cta_label: "Vào học ngay",
  cta_url: "https://dsuc.website/academy/rust-101",
  audience: "members_and_mentors",
  department_key: null,
  course_id: "c-2",
  course_slug: "rust-101",
  course_title: "Rust 101",
  recipient_count: 15,
  sent_count: 14,
  failed_count: 1,
  status: "partial",
  error_summary: "1 bounced",
  scheduled_at: null,
  cancelled_at: null,
  cancelled_by: null,
  created_by: "u-1",
  created_by_name: "Trần Minh Khoa",
  created_at: "2026-11-28T08:00:00.000Z",
};

function setInputValue(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

function setSelectValue(el: HTMLSelectElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
  setter?.call(el, value);
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  // Polyfill native <dialog> methods for JSDOM
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
  }
  if (!HTMLDialogElement.prototype.close) {
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
      this.removeAttribute("open");
    };
  }
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  vi.clearAllMocks();
});

afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

describe("EmailsAdmin UI", () => {
  it("shows unconfigured warning banner and disables send buttons while keeping preview and history", async () => {
    currentPathname = "/admin/emails";
    vi.mocked(apiFetch).mockImplementation(async <T,>(path: string): Promise<T> => {
      if (path === "/admin/emails") {
        return {
          configured: false,
          from_email: "DSUC <no-reply@dsuc.website>",
          items: [historyItem1],
          next_cursor: null,
        } as T;
      }
      if (path === "/admin/emails?limit=50&status=scheduled") {
        return {
          configured: false,
          from_email: "DSUC <no-reply@dsuc.website>",
          items: [],
          next_cursor: null,
        } as T;
      }
      if (path === "/admin/departments") return [] as T;
      if (path === "/admin/emails/preview") return { recipient_count: 40, configured: false } as T;
      throw new Error(`Unexpected request: ${path}`);
    });

    await act(async () => root.render(<EmailsAdmin />));

    expect(host.textContent).toContain("Chưa cấu hình Resend (RESEND_API_KEY) trên server");
    expect(host.textContent).toContain("Dự kiến gửi tới 40 người có email");
    expect(host.textContent).toContain("Workshop Solana Builders");

    const buttons = [...host.querySelectorAll("button")];
    const testBtn = buttons.find((b) => b.textContent?.includes("Gửi thử cho tôi"));
    const broadcastBtn = buttons.find((b) => b.textContent?.includes("Gửi hàng loạt"));
    expect(testBtn?.disabled).toBe(true);
    expect(broadcastBtn?.disabled).toBe(true);
  });

  it("updates recipient preview on audience change, sends test email, confirms broadcast, and loads more history", async () => {
    currentPathname = "/admin/emails";
    const previewCalls: Record<string, unknown>[] = [];
    const sendCalls: Record<string, unknown>[] = [];
    let listCount = 0;

    vi.mocked(apiFetch).mockImplementation(async <T,>(path: string, init?: RequestInit): Promise<T> => {
      if (path === "/admin/emails") {
        listCount += 1;
        const items = listCount >= 2 ? [{ ...historyItem1, id: "b-new", subject: "Thông báo mới nhất" }, historyItem1] : [historyItem1];
        return {
          configured: true,
          from_email: "DSUC <no-reply@dsuc.website>",
          items,
          next_cursor: "cursor-page-2",
        } as T;
      }
      if (path === "/admin/emails?limit=50&status=scheduled") {
        return {
          configured: true,
          from_email: "DSUC <no-reply@dsuc.website>",
          items: [],
          next_cursor: null,
        } as T;
      }
      if (path === "/admin/emails?cursor=cursor-page-2") {
        return {
          configured: true,
          from_email: "DSUC <no-reply@dsuc.website>",
          items: [historyItem2],
          next_cursor: null,
        } as T;
      }
      if (path === "/admin/departments") {
        return [{ key: "Media", name: "Media", lead_user_id: null, lead: null, member_count: 6 }] as T;
      }
      if (path === "/admin/emails/preview") {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        previewCalls.push(body);
        const count = body.audience === "members_and_mentors" ? 18 : body.audience === "department" ? 6 : 40;
        return { recipient_count: count, configured: true } as T;
      }
      if (path === "/admin/emails/send") {
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        sendCalls.push(body);
        if (body.test_only) {
          return { test_only: true, sent_to: "admin@dsuc.website", broadcast: null } as T;
        }
        return {
          test_only: false,
          sent_to: null,
          broadcast: { ...historyItem1, id: "b-new", subject: String(body.subject), recipient_count: 18, sent_count: 18 },
        } as T;
      }
      throw new Error(`Unexpected request: ${path}`);
    });

    await act(async () => root.render(<EmailsAdmin />));

    expect(host.textContent).toContain("Dự kiến gửi tới 40 người có email");

    // Change audience to members_and_mentors
    const audienceSelect = host.querySelector("select");
    expect(audienceSelect).not.toBeNull();
    await act(async () => {
      setSelectValue(audienceSelect!, "members_and_mentors");
    });
    expect(previewCalls.some((c) => c.audience === "members_and_mentors")).toBe(true);
    expect(host.textContent).toContain("Dự kiến gửi tới 18 người có email");

    // Fill subject and body
    const subjectInput = [...host.querySelectorAll("input")].find((i) =>
      i.placeholder.includes("Workshop Solana"),
    );
    const bodyTextarea = host.querySelector("textarea");
    expect(subjectInput).toBeDefined();
    expect(bodyTextarea).not.toBeNull();

    await act(async () => {
      setInputValue(subjectInput!, "Thông báo mới nhất");
      setInputValue(bodyTextarea!, "Chào các bạn, đây là **nội dung** thông báo.");
    });

    // Click "Gửi thử cho tôi"
    const testBtn = [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("Gửi thử cho tôi"));
    await act(async () => {
      testBtn?.click();
    });
    expect(sendCalls).toHaveLength(1);
    expect(sendCalls[0].test_only).toBe(true);
    expect(host.textContent).toContain("Đã gửi email thử tới admin@dsuc.website");

    // Click "Gửi hàng loạt" -> opens confirm modal
    const broadcastBtn = [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("Gửi hàng loạt"));
    await act(async () => {
      broadcastBtn?.click();
    });
    expect(host.textContent).toContain("Gửi email tới 18 người?");

    // Confirm broadcast
    const confirmBtn = [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Xác nhận gửi");
    expect(confirmBtn).toBeDefined();
    await act(async () => {
      confirmBtn?.click();
    });
    expect(sendCalls).toHaveLength(2);
    expect(sendCalls[1].test_only).toBe(false);
    expect(host.textContent).toContain("Đã gửi 18/18 email");
    expect(host.textContent).toContain("Thông báo mới nhất");

    // Load more history
    const loadMoreBtn = [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Xem thêm");
    expect(loadMoreBtn).toBeDefined();
    await act(async () => {
      loadMoreBtn?.click();
    });
    expect(host.textContent).toContain("Khoá học mới trên DSUC Academy: Rust 101");
  });

  it("schedules an email broadcast, renders scheduled section, edits and cancels it", async () => {
    currentPathname = "/admin/emails";
    const futureIso = new Date(Date.now() + 3 * 60 * 60_000).toISOString();
    const updatedFutureIso = new Date(Date.now() + 5 * 60 * 60_000).toISOString();

    let rows: EmailBroadcast[] = [historyItem1];
    const sendPayloads: Record<string, unknown>[] = [];
    const patchPayloads: Record<string, unknown>[] = [];
    const cancelledIds: string[] = [];

    vi.mocked(apiFetch).mockImplementation(async <T,>(path: string, init?: RequestInit): Promise<T> => {
      if (path === "/admin/emails") {
        return {
          configured: true,
          from_email: "DSUC <no-reply@dsuc.website>",
          items: rows,
          next_cursor: null,
        } as T;
      }
      if (path === "/admin/emails?limit=50&status=scheduled") {
        return {
          configured: true,
          from_email: "DSUC <no-reply@dsuc.website>",
          items: rows.filter((r) => r.status === "scheduled"),
          next_cursor: null,
        } as T;
      }
      if (path === "/admin/departments") return [] as T;
      if (path === "/admin/emails/preview") return { recipient_count: 40, configured: true } as T;
      if (path === "/admin/emails/send" && init?.method === "POST") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        sendPayloads.push(body);
        const created: EmailBroadcast = {
          ...historyItem1,
          id: "b-sched-new",
          subject: String(body.subject),
          body_markdown: String(body.body_markdown),
          status: "scheduled",
          sent_count: 0,
          scheduled_at: String(body.scheduled_at),
        };
        rows = [created, ...rows];
        return { test_only: false, sent_to: null, broadcast: created } as T;
      }
      if (path === "/admin/emails/b-sched-new" && init?.method === "PATCH") {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        patchPayloads.push(body);
        rows = rows.map((r) =>
          r.id === "b-sched-new"
            ? {
                ...r,
                subject: String(body.subject ?? r.subject),
                scheduled_at: String(body.scheduled_at ?? r.scheduled_at),
              }
            : r,
        );
        return rows.find((r) => r.id === "b-sched-new") as T;
      }
      if (path === "/admin/emails/b-sched-new/cancel" && init?.method === "POST") {
        cancelledIds.push("b-sched-new");
        rows = rows.map((r) =>
          r.id === "b-sched-new"
            ? { ...r, status: "cancelled", cancelled_at: new Date().toISOString(), cancelled_by: "u-admin" }
            : r,
        );
        const updated = rows.find((r) => r.id === "b-sched-new")!;
        return { cancelled: true, cancelled_deliveries: 0, broadcast: updated } as T;
      }
      throw new Error(`Unexpected request: ${init?.method ?? "GET"} ${path}`);
    });

    await act(async () => root.render(<EmailsAdmin />));

    // Fill subject & body
    const subjectInput = [...host.querySelectorAll("input")].find((i) => i.placeholder.includes("Workshop Solana"));
    const bodyTextarea = host.querySelector("textarea");
    await act(async () => {
      setInputValue(subjectInput!, "Thông báo Hackathon hẹn lịch");
      setInputValue(bodyTextarea!, "Hẹn gặp các bạn tại **DSUC Hackathon**.");
    });

    // Switch toggle to "Hẹn lịch gửi"
    const toggleScheduleBtn = [...host.querySelectorAll("button")].find(
      (b) => b.getAttribute("aria-pressed") !== null && b.textContent?.includes("Hẹn lịch gửi"),
    );
    expect(toggleScheduleBtn).toBeDefined();
    await act(async () => {
      toggleScheduleBtn?.click();
    });
    expect(host.textContent).toContain("Hệ thống tự động quét và gửi theo chu kỳ mỗi 15 phút");

    // Set datetime-local input to futureIso
    const dateInput = host.querySelector<HTMLInputElement>("input[type='datetime-local']");
    expect(dateInput).not.toBeNull();
    await act(async () => {
      setInputValue(dateInput!, toDateTimeLocalValue(futureIso));
    });

    // Click primary action button "Hẹn lịch gửi" (not the toggle button)
    const submitScheduleBtn = [...host.querySelectorAll("button")].find(
      (b) => b.getAttribute("aria-pressed") === null && b.textContent?.includes("Hẹn lịch gửi"),
    );
    expect(submitScheduleBtn).toBeDefined();
    await act(async () => {
      submitScheduleBtn?.click();
    });

    // Confirm schedule modal
    expect(host.textContent).toContain("Hẹn lịch gửi email tới 40 người?");
    const confirmScheduleBtn = [...host.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "Xác nhận hẹn lịch",
    );
    expect(confirmScheduleBtn).toBeDefined();
    await act(async () => {
      confirmScheduleBtn?.click();
    });

    expect(sendPayloads).toHaveLength(1);
    expect(typeof sendPayloads[0].scheduled_at).toBe("string");
    expect(host.textContent).toContain("Đã hẹn lịch gửi email lúc");
    expect(host.textContent).toContain("Email đang hẹn lịch");
    expect(host.querySelector("[data-testid='scheduled-card-b-sched-new']")).not.toBeNull();

    // Edit scheduled broadcast
    const editBtn = [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("Sửa lịch"));
    expect(editBtn).toBeDefined();
    await act(async () => {
      editBtn?.click();
    });
    const dialog = host.querySelector("dialog[open]");
    expect(dialog).not.toBeNull();
    const editSubjectInput = [...dialog!.querySelectorAll("input")].find(
      (i) => i.value === "Thông báo Hackathon hẹn lịch",
    );
    const editDateInput = dialog!.querySelector<HTMLInputElement>("input[type='datetime-local']");
    expect(editSubjectInput).toBeDefined();
    expect(editDateInput).not.toBeNull();
    await act(async () => {
      setInputValue(editSubjectInput!, "Thông báo Hackathon (đã cập nhật)");
      setInputValue(editDateInput!, toDateTimeLocalValue(updatedFutureIso));
    });
    const saveEditBtn = [...dialog!.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "Lưu thay đổi",
    );
    await act(async () => {
      saveEditBtn?.click();
    });
    expect(patchPayloads).toHaveLength(1);
    expect(patchPayloads[0].subject).toBe("Thông báo Hackathon (đã cập nhật)");
    expect(host.textContent).toContain("Thông báo Hackathon (đã cập nhật)");

    // Cancel scheduled broadcast
    const cancelBtn = [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("Huỷ lịch"));
    expect(cancelBtn).toBeDefined();
    await act(async () => {
      cancelBtn?.click();
    });
    const confirmCancelBtn = [...host.querySelectorAll("button")].find(
      (b) => b.textContent?.trim() === "Xác nhận huỷ lịch",
    );
    expect(confirmCancelBtn).toBeDefined();
    await act(async () => {
      confirmCancelBtn?.click();
    });
    expect(cancelledIds).toEqual(["b-sched-new"]);
    expect(host.textContent).toContain("Đã huỷ lịch gửi email.");
    expect(host.querySelector("[data-testid='scheduled-card-b-sched-new']")).toBeNull();
    expect(host.textContent).toContain("Đã huỷ");
  });
});

describe("CourseEditor publish email notification", () => {
  const baseDraft: AdminCourse["draft"] = {
    slug: "solana-core",
    title: "Solana Core",
    track_key: "developer",
    description: "Intro",
    cover_url: null,
    certificate: true,
    sequential: true,
    members_only: false,
    visibility: "public",
    chapters: [
      {
        id: "ch-1",
        title: "Chương 1",
        lessons: [{ id: "l-1", title: "Bài 1", kind: "video", visible: true, duration_minutes: 10, question_count: null }],
      },
    ],
  };

  it("defaults notify_learners to true on first publish and shows sent email toast", async () => {
    currentPathname = "/admin/courses/c-1";
    const firstPublishCourse: AdminCourse = {
      id: "c-1",
      status: "draft",
      created_at: "2026-11-01T00:00:00.000Z",
      updated_at: "2026-11-02T00:00:00.000Z",
      published_at: null,
      learner_count: 0,
      pending_changes: 1,
      published: null,
      draft: baseDraft,
    };

    const publishPayloads: Record<string, unknown>[] = [];
    vi.mocked(apiFetch).mockImplementation(async <T,>(path: string, init?: RequestInit): Promise<T> => {
      if (path === "/admin/courses/c-1" && (!init?.method || init.method === "GET")) return firstPublishCourse as T;
      if (path === "/admin/tracks") return [{ key: "developer", title: "Developer", description: null, course_count: 1 }] as T;
      if (path === "/admin/courses/c-1/publish" && init?.method === "POST") {
        publishPayloads.push(JSON.parse(String(init.body)) as Record<string, unknown>);
        return {
          ...firstPublishCourse,
          status: "published",
          published_at: "2026-12-01T09:00:00.000Z",
          pending_changes: 0,
          published: baseDraft,
          email_notification: {
            attempted: true,
            status: "sent",
            audience: "all",
            recipient_count: 22,
            sent_count: 22,
            failed_count: 0,
            broadcast_id: "b-10",
            error: null,
          },
        } as T;
      }
      throw new Error(`Unexpected request: ${init?.method ?? "GET"} ${path}`);
    });

    await act(async () => root.render(<CourseEditor />));

    const checkbox = host.querySelector<HTMLInputElement>("input[type='checkbox']");
    expect(checkbox).not.toBeNull();
    expect(checkbox?.checked).toBe(true);
    expect(host.textContent).toContain("Gửi email thông báo cho học viên");
    expect(host.textContent).toContain("Gửi tới toàn bộ tài khoản đang hoạt động có email.");

    const publishBtn = [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Xuất bản");
    expect(publishBtn).toBeDefined();
    await act(async () => {
      publishBtn?.click();
    });

    expect(publishPayloads).toEqual([{ notify_learners: true }]);
    expect(host.textContent).toContain("Đã xuất bản khoá học và gửi email tới 22 học viên.");
  });

  it("defaults notify_learners to false on re-publish and handles member_only helper + email failure gracefully", async () => {
    currentPathname = "/admin/courses/c-2";
    const memberDraft: AdminCourse["draft"] = {
      ...baseDraft,
      title: "Solana Core Updated",
      visibility: "member_only",
      members_only: true,
    };
    const republishCourse: AdminCourse = {
      id: "c-2",
      status: "published",
      created_at: "2026-11-01T00:00:00.000Z",
      updated_at: "2026-11-02T00:00:00.000Z",
      published_at: "2026-11-01T10:00:00.000Z",
      learner_count: 5,
      pending_changes: 1,
      published: baseDraft,
      draft: memberDraft,
    };

    const publishPayloads: Record<string, unknown>[] = [];
    vi.mocked(apiFetch).mockImplementation(async <T,>(path: string, init?: RequestInit): Promise<T> => {
      if (path === "/admin/courses/c-2" && (!init?.method || init.method === "GET")) return republishCourse as T;
      if (path === "/admin/tracks") return [{ key: "developer", title: "Developer", description: null, course_count: 1 }] as T;
      if (path === "/admin/courses/c-2/publish" && init?.method === "POST") {
        publishPayloads.push(JSON.parse(String(init.body)) as Record<string, unknown>);
        return {
          ...republishCourse,
          pending_changes: 0,
          published: memberDraft,
          email_notification: {
            attempted: true,
            status: "failed",
            audience: "members_and_mentors",
            recipient_count: 10,
            sent_count: 0,
            failed_count: 10,
            broadcast_id: null,
            error: "Resend 500",
          },
        } as T;
      }
      throw new Error(`Unexpected request: ${init?.method ?? "GET"} ${path}`);
    });

    await act(async () => root.render(<CourseEditor />));

    const checkbox = host.querySelector<HTMLInputElement>("input[type='checkbox']");
    expect(checkbox).not.toBeNull();
    expect(checkbox?.checked).toBe(false);
    expect(host.textContent).toContain("Chỉ gửi tới Member & Mentor đang hoạt động có email.");

    // Toggle checkbox on and publish
    await act(async () => {
      checkbox?.click();
    });
    expect(checkbox?.checked).toBe(true);

    const publishBtn = [...host.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Xuất bản");
    await act(async () => {
      publishBtn?.click();
    });

    expect(publishPayloads).toEqual([{ notify_learners: true }]);
    expect(host.textContent).toContain("Đã xuất bản khoá học (gửi email: failed — Resend 500).");
  });
});
