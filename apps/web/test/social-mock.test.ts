import { beforeEach, describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api/errors";
import {
  loadMockSocialWorkspace,
  mockBatchApprove,
  mockConnectOrRenewChannel,
  mockCreatePlan,
  mockCreateSubmission,
  mockDisconnectChannel,
  mockEmergencyPauseAll,
  mockReschedulePost,
  mockResumeAllAgents,
  mockReviewPlan,
  mockReviewPost,
  mockSavePost,
  mockSubmitPlan,
  mockUnschedulePost,
  mockUpdateAgent,
  resetMockSocialStore,
} from "@/lib/social/mock";

const APPROVER = { name: "Võ Minh Thư", initials: "MT", role_label: "Trưởng ban Media" };
const MEMBER = { name: "Lê Thu Hà", initials: "LH", role_label: "Member · Media" };

describe("DSUC Social mock store workflows", () => {
  beforeEach(() => {
    resetMockSocialStore();
  });

  it("seeds Figma reference data accurately", () => {
    const ws = loadMockSocialWorkspace();
    expect(ws.plans.length).toBe(6);
    expect(ws.agents.length).toBe(3);
    expect(ws.channels.length).toBe(6);
    expect(ws.submissions.length).toBe(4);
    const pendingPlans = ws.plans.filter((p) => p.status === "pending_review");
    const pendingPosts = ws.posts.filter((p) => p.status === "pending_review");
    expect(pendingPlans.length).toBe(1);
    expect(pendingPosts.length).toBe(3);
  });

  it("supports creating, submitting, requesting changes, and approving a plan", () => {
    const created = mockCreatePlan(
      {
        title: "Workshop Rust tháng 12",
        goal: "60 sinh viên tham gia",
        start_date: "2026-12-01",
        end_date: "2026-12-15",
        channels: ["facebook", "x"],
        event_url: "https://lu.ma/dsuc-rust",
      },
      MEMBER,
    );
    expect(created.status).toBe("draft");

    const submitted = mockSubmitPlan(created.id, MEMBER);
    expect(submitted.status).toBe("pending_review");

    expect(() => mockReviewPlan(created.id, "changes_requested", "  ", APPROVER)).toThrow(ApiError);

    const needsFix = mockReviewPlan(created.id, "changes_requested", "Cần bổ sung bài teaser trước 3 ngày", APPROVER);
    expect(needsFix.status).toBe("changes_requested");
    expect(needsFix.review_feedback?.note).toContain("teaser");

    const approved = mockReviewPlan(created.id, "approve", "", APPROVER);
    expect(approved.status).toBe("approved");
  });

  it("validates reschedule permissions, active hours, past dates, and re-approval policy", () => {
    // Locked published post cannot be rescheduled
    expect(() => mockReschedulePost("post-02-spotlight", "2026-11-24", "18:00", APPROVER, true)).toThrow(ApiError);

    // Non-approver cannot reschedule scheduled post
    expect(() => mockReschedulePost("post-congrats-hack", "2026-11-20", "14:00", MEMBER, false)).toThrow(ApiError);

    // Past date rejected
    expect(() => mockReschedulePost("post-congrats-hack", "2026-11-16", "14:00", APPROVER, true)).toThrow(ApiError);

    // Outside active hours (07:00-22:30) rejected
    expect(() => mockReschedulePost("post-congrats-hack", "2026-11-20", "23:15", APPROVER, true)).toThrow(ApiError);

    // Approver rescheduling scheduled post when require_approval=true moves it to pending_review
    const res = mockReschedulePost("post-congrats-hack", "2026-11-20", "14:00", APPROVER, true);
    expect(res.movedToPending).toBe(true);
    expect(res.post.status).toBe("pending_review");
    expect(res.post.scheduled_time).toBe("14:00");
    expect(res.post.history[0].text).toContain("12:00 → 20/11 14:00");
  });

  it("supports creating posts, unscheduling, reviewing, and batch approving", () => {
    const created = mockSavePost(
      null,
      {
        title: "Bài giới thiệu hackathon mới",
        plan_id: "plan-hackathon",
        channels: ["facebook", "instagram"],
        scheduled_date: "2026-11-26",
        scheduled_time: "19:00",
        auto_schedule: false,
        caption_shared: "Nội dung bài mẫu",
        caption_overrides: {},
        media_ids: ["m-1"],
      },
      MEMBER,
      true,
    );
    expect(created.status).toBe("pending_review");

    const approved = mockReviewPost(created.id, "approve", "", APPROVER);
    expect(approved.status).toBe("scheduled");

    const draft = mockUnschedulePost(created.id, APPROVER);
    expect(draft.status).toBe("draft");

    const count = mockBatchApprove(
      [
        { kind: "plan", id: "plan-solana101" },
        { kind: "post", id: "post-day-at-dsuc" },
      ],
      APPROVER,
    );
    expect(count).toBe(2);
    const ws = loadMockSocialWorkspace();
    expect(ws.plans.find((p) => p.id === "plan-solana101")?.status).toBe("approved");
    expect(ws.posts.find((p) => p.id === "post-day-at-dsuc")?.status).toBe("scheduled");
  });

  it("adds submitted media to both submissions and media library", () => {
    const before = loadMockSocialWorkspace();
    const sub = mockCreateSubmission(
      {
        files: [{ name: "demo-day.jpg", kind: "image", size_label: "1,5 MB" }],
        plan_id: "plan-hackathon",
        post_id: "post-recap-p2",
        brief: "Ảnh trao giải chung kết",
        needed_before: "18/11 · 12:00",
      },
      MEMBER,
    );
    const after = loadMockSocialWorkspace();
    expect(sub.status).toBe("processing");
    expect(after.submissions.length).toBe(before.submissions.length + 1);
    expect(after.media.length).toBe(before.media.length + 1);
    expect(after.media[0].name).toBe("demo-day.jpg");
  });

  it("handles agent updates, emergency pause, resume all, and channel disconnect reverting scheduled posts", () => {
    const updatedAgent = mockUpdateAgent("publisher", { llm_model: "gemini-2.5-pro", require_approval: false }, APPROVER);
    expect(updatedAgent.llm_model).toBe("gemini-2.5-pro");
    expect(updatedAgent.require_approval).toBe(false);

    expect(() => mockEmergencyPauseAll("  ", APPROVER)).toThrow(ApiError);
    const paused = mockEmergencyPauseAll("Caption bài hackathon ghi sai tên đội", APPROVER);
    expect(paused.emergency_paused).toBe(true);
    expect(paused.agents.every((a) => a.status === "paused")).toBe(true);

    const resumed = mockResumeAllAgents(true, APPROVER);
    expect(resumed.emergency_paused).toBe(false);
    expect(resumed.agents.every((a) => a.status === "running")).toBe(true);

    const reconnected = mockConnectOrRenewChannel("linkedin", "DSUC", APPROVER);
    expect(reconnected.channels.find((c) => c.key === "linkedin")?.status).toBe("connected");
    expect(reconnected.posts.find((p) => p.id === "post-16-solana101-li")?.status).toBe("scheduled");

    const disconnected = mockDisconnectChannel("facebook", APPROVER);
    expect(disconnected.channels.find((c) => c.key === "facebook")?.status).toBe("disconnected");
    expect(disconnected.posts.find((p) => p.id === "post-recap-p2")?.status).toBe("draft");
  });
});
