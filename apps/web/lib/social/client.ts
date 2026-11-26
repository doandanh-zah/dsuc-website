import { apiFetch, ApiError } from "@/lib/api/client";
import { API_MOCK } from "@/lib/env";
import {
  loadMockSocialWorkspace,
  mockBatchApprove,
  mockCompleteChannelOAuth,
  mockConnectOrRenewChannel,
  mockCreatePlan,
  mockCreateSubmission,
  mockDisconnectChannel,
  mockDraftCaption,
  mockEmergencyPauseAll,
  mockReschedulePost,
  mockResumeAllAgents,
  mockReviewPlan,
  mockReviewPost,
  mockRunPublisher,
  mockSavePost,
  mockStartChannelOAuth,
  mockSubmitPlan,
  mockSuggestSchedule,
  mockUnschedulePost,
  mockUpdateAgent,
  mockUpdatePlan,
} from "./mock";
import type {
  SocialActor,
  SocialAgent,
  SocialAgentConfigPatch,
  SocialAgentId,
  SocialChannelKey,
  SocialChannelOAuthCallbackInput,
  SocialChannelOAuthStartResult,
  SocialDraftCaptionInput,
  SocialDraftCaptionResult,
  SocialPlan,
  SocialPlanInput,
  SocialPost,
  SocialPostInput,
  SocialPublisherRunOptions,
  SocialPublisherRunReport,
  SocialSubmission,
  SocialSubmissionInput,
  SocialSuggestScheduleInput,
  SocialSuggestScheduleResult,
  SocialWorkspace,
} from "./types";

export const SOCIAL_UNAVAILABLE_TITLE = "Chưa sẵn sàng";
export const SOCIAL_UNAVAILABLE_MESSAGE = "API DSUC Social đang được xây dựng. Dữ liệu thật sẽ hoạt động ngay khi Backend hoàn tất các endpoint /social/*.";

/** Returns true when real API mode hits a 404/501 for /social/* endpoints not yet deployed on Backend. */
export function isSocialApiUnavailable(error: unknown): boolean {
  if (API_MOCK) return false;
  return error instanceof ApiError && (error.status === 404 || error.status === 501 || error.code === "not_found");
}

function maybeMockError(scope: string) {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem("dsuc.mockSocialError");
    if (!raw) return;
    if (raw === "all" || raw === scope) {
      throw new ApiError(503, "service_unavailable", "Máy chủ không phản hồi (mã 503). Agent vẫn chạy theo lịch đã lưu; thử lại sau ít phút.");
    }
  } catch (err) {
    if (err instanceof ApiError) throw err;
  }
}

export async function fetchSocialWorkspace(scope = "overview"): Promise<SocialWorkspace> {
  if (API_MOCK) {
    maybeMockError(scope);
    return loadMockSocialWorkspace();
  }
  return apiFetch<SocialWorkspace>("/social/workspace");
}

export async function createSocialPlan(input: SocialPlanInput, actor: SocialActor): Promise<SocialPlan> {
  if (API_MOCK) return mockCreatePlan(input, actor);
  return apiFetch<SocialPlan>("/social/plans", { method: "POST", body: JSON.stringify(input) });
}

export async function updateSocialPlan(id: string, patch: Partial<SocialPlanInput>, actor: SocialActor): Promise<SocialPlan> {
  if (API_MOCK) return mockUpdatePlan(id, patch, actor);
  return apiFetch<SocialPlan>(`/social/plans/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) });
}

export async function submitSocialPlan(id: string, actor: SocialActor): Promise<SocialPlan> {
  if (API_MOCK) return mockSubmitPlan(id, actor);
  return apiFetch<SocialPlan>(`/social/plans/${encodeURIComponent(id)}/submit`, { method: "POST" });
}

export async function reviewSocialPlan(
  id: string,
  decision: "approve" | "changes_requested",
  note: string,
  actor: SocialActor,
): Promise<SocialPlan> {
  if (API_MOCK) return mockReviewPlan(id, decision, note, actor);
  const endpoint = decision === "approve" ? "approve" : "request-changes";
  return apiFetch<SocialPlan>(`/social/plans/${encodeURIComponent(id)}/${endpoint}`, {
    method: "POST",
    body: JSON.stringify({ note }),
  });
}

export async function saveSocialPost(
  id: string | null,
  input: SocialPostInput,
  actor: SocialActor,
  submitForReview = false,
): Promise<SocialPost> {
  if (API_MOCK) return mockSavePost(id, input, actor, submitForReview);
  if (!id || id === "new") {
    return apiFetch<SocialPost>("/social/posts", {
      method: "POST",
      body: JSON.stringify({ ...input, submit_for_review: submitForReview }),
    });
  }
  return apiFetch<SocialPost>(`/social/posts/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: JSON.stringify({ ...input, submit_for_review: submitForReview }),
  });
}

export async function unscheduleSocialPost(id: string, actor: SocialActor): Promise<SocialPost> {
  if (API_MOCK) return mockUnschedulePost(id, actor);
  return apiFetch<SocialPost>(`/social/posts/${encodeURIComponent(id)}/unschedule`, { method: "POST" });
}

export async function rescheduleSocialPost(
  id: string,
  scheduled_date: string,
  scheduled_time: string,
  actor: SocialActor,
  isApprover: boolean,
): Promise<{ post: SocialPost; movedToPending: boolean }> {
  if (API_MOCK) return mockReschedulePost(id, scheduled_date, scheduled_time, actor, isApprover);
  return apiFetch<{ post: SocialPost; movedToPending: boolean }>(`/social/posts/${encodeURIComponent(id)}/reschedule`, {
    method: "POST",
    body: JSON.stringify({ scheduled_date, scheduled_time }),
  });
}

export async function reviewSocialPost(
  id: string,
  decision: "approve" | "changes_requested",
  note: string,
  actor: SocialActor,
): Promise<SocialPost> {
  if (API_MOCK) return mockReviewPost(id, decision, note, actor);
  const endpoint = decision === "approve" ? "approve" : "request-changes";
  return apiFetch<SocialPost>(`/social/posts/${encodeURIComponent(id)}/${endpoint}`, {
    method: "POST",
    body: JSON.stringify({ note }),
  });
}

export async function batchApproveSocialItems(
  items: Array<{ kind: "plan" | "post"; id: string }>,
  actor: SocialActor,
): Promise<number> {
  if (API_MOCK) return mockBatchApprove(items, actor);
  const res = await apiFetch<{ approved_count: number }>("/social/approvals/batch-approve", {
    method: "POST",
    body: JSON.stringify({ items }),
  });
  return res.approved_count;
}

export async function createSocialSubmission(input: SocialSubmissionInput, actor: SocialActor): Promise<SocialSubmission> {
  if (API_MOCK) return mockCreateSubmission(input, actor);
  return apiFetch<SocialSubmission>("/social/submissions", { method: "POST", body: JSON.stringify(input) });
}

export async function updateSocialAgent(id: SocialAgentId, patch: SocialAgentConfigPatch, actor: SocialActor): Promise<SocialAgent> {
  if (API_MOCK) return mockUpdateAgent(id, patch, actor);
  return apiFetch<SocialAgent>(`/social/agents/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(patch) });
}

export async function emergencyPauseSocialAgents(reason: string, actor: SocialActor): Promise<SocialWorkspace> {
  if (API_MOCK) return mockEmergencyPauseAll(reason, actor);
  return apiFetch<SocialWorkspace>("/social/agents/emergency-pause", { method: "POST", body: JSON.stringify({ reason }) });
}

export async function resumeAllSocialAgents(catchUpMissed: boolean, actor: SocialActor): Promise<SocialWorkspace> {
  if (API_MOCK) return mockResumeAllAgents(catchUpMissed, actor);
  return apiFetch<SocialWorkspace>("/social/agents/resume-all", { method: "POST", body: JSON.stringify({ catch_up_missed: catchUpMissed }) });
}

export async function connectOrRenewSocialChannel(
  key: SocialChannelKey,
  accountName: string | undefined,
  actor: SocialActor,
): Promise<SocialWorkspace> {
  if (API_MOCK) return mockConnectOrRenewChannel(key, accountName, actor);
  return apiFetch<SocialWorkspace>(`/social/channels/${encodeURIComponent(key)}/connect`, {
    method: "POST",
    body: JSON.stringify({ account_name: accountName }),
  });
}

export async function disconnectSocialChannel(key: SocialChannelKey, actor: SocialActor): Promise<SocialWorkspace> {
  if (API_MOCK) return mockDisconnectChannel(key, actor);
  return apiFetch<SocialWorkspace>(`/social/channels/${encodeURIComponent(key)}/disconnect`, { method: "POST" });
}

export async function draftSocialCaption(
  input: SocialDraftCaptionInput,
  actor: SocialActor,
  fetcher: typeof apiFetch = apiFetch,
  useMock = API_MOCK,
): Promise<SocialDraftCaptionResult> {
  if (useMock) return mockDraftCaption(input, actor);
  const payload: SocialDraftCaptionInput = {
    brief: input.brief,
    channels: input.channels,
    ...(input.title?.trim() ? { title: input.title.trim() } : {}),
    ...(input.plan_id ? { plan_id: input.plan_id } : {}),
    ...(input.existing_caption?.trim() ? { existing_caption: input.existing_caption.trim() } : {}),
  };
  return fetcher<SocialDraftCaptionResult>("/social/agents/draft-caption", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function suggestSocialSchedule(
  input: SocialSuggestScheduleInput,
  actor: SocialActor,
  fetcher: typeof apiFetch = apiFetch,
  useMock = API_MOCK,
): Promise<SocialSuggestScheduleResult> {
  if (useMock) return mockSuggestSchedule(input, actor);
  const payload: SocialSuggestScheduleInput = {
    channels: input.channels,
    ...(input.plan_id ? { plan_id: input.plan_id } : {}),
    ...(input.preferred_date ? { preferred_date: input.preferred_date } : {}),
    ...(input.title?.trim() ? { title: input.title.trim() } : {}),
  };
  return fetcher<SocialSuggestScheduleResult>("/social/agents/suggest-schedule", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function startSocialChannelOAuth(
  key: SocialChannelKey,
  redirectUri?: string,
  fetcher: typeof apiFetch = apiFetch,
  useMock = API_MOCK,
): Promise<SocialChannelOAuthStartResult> {
  if (useMock) return mockStartChannelOAuth(key, redirectUri);
  const payload = redirectUri?.trim() ? { redirect_uri: redirectUri.trim() } : {};
  return fetcher<SocialChannelOAuthStartResult>(`/social/channels/${encodeURIComponent(key)}/oauth/start`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function completeSocialChannelOAuth(
  key: SocialChannelKey,
  payload: SocialChannelOAuthCallbackInput,
  actor: SocialActor,
  fetcher: typeof apiFetch = apiFetch,
  useMock = API_MOCK,
): Promise<SocialWorkspace> {
  if (useMock) return mockCompleteChannelOAuth(key, payload, actor);
  const body: SocialChannelOAuthCallbackInput = {
    code: payload.code,
    state: payload.state,
    ...(payload.account_name?.trim() ? { account_name: payload.account_name.trim() } : {}),
  };
  return fetcher<SocialWorkspace>(`/social/channels/${encodeURIComponent(key)}/oauth/callback`, {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function runSocialPublisher(
  options: SocialPublisherRunOptions = {},
  actor?: SocialActor,
  fetcher: typeof apiFetch = apiFetch,
  useMock = API_MOCK,
): Promise<SocialPublisherRunReport> {
  if (useMock) return mockRunPublisher(options, actor);
  const payload = {
    force_outside_window: options.force_outside_window ?? true,
    limit: options.limit ?? 10,
  };
  return fetcher<SocialPublisherRunReport>("/social/publisher/run", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
