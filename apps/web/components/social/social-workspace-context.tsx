"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { initials } from "@/lib/admin-nav";
import { useMe } from "@/lib/api/use-me";
import {
  batchApproveSocialItems,
  completeSocialChannelOAuth,
  connectOrRenewSocialChannel,
  createSocialPlan,
  createSocialSubmission,
  disconnectSocialChannel,
  draftSocialCaption,
  emergencyPauseSocialAgents,
  fetchSocialWorkspace,
  isSocialApiUnavailable,
  rescheduleSocialPost,
  resumeAllSocialAgents,
  reviewSocialPlan,
  reviewSocialPost,
  runSocialPublisher,
  saveSocialPost,
  startSocialChannelOAuth,
  submitSocialPlan,
  suggestSocialSchedule,
  unscheduleSocialPost,
  updateSocialAgent,
  updateSocialPlan,
} from "@/lib/social/client";
import { isSocialApprover, socialRoleBadgeText } from "@/lib/social/permissions";
import type {
  SocialActor,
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
  SocialSubmissionInput,
  SocialSuggestScheduleInput,
  SocialSuggestScheduleResult,
  SocialWorkspace,
} from "@/lib/social/types";

type SocialContextValue = {
  workspace: SocialWorkspace | null;
  loading: boolean;
  error: Error | null;
  unavailable: boolean;
  canApprove: boolean;
  actor: SocialActor;
  pendingApprovalCount: number;
  runningAgentCount: number;
  totalAgentCount: number;
  refresh: (scope?: string) => Promise<void>;
  toast: string | null;
  showToast: (msg: string) => void;
  clearToast: () => void;
  // Mutations
  createPlan: (input: SocialPlanInput) => Promise<SocialPlan>;
  updatePlan: (id: string, patch: Partial<SocialPlanInput>) => Promise<SocialPlan>;
  submitPlan: (id: string) => Promise<SocialPlan>;
  reviewPlan: (id: string, decision: "approve" | "changes_requested", note: string) => Promise<SocialPlan>;
  savePost: (id: string | null, input: SocialPostInput, submitForReview?: boolean) => Promise<SocialPost>;
  unschedulePost: (id: string) => Promise<SocialPost>;
  reschedulePost: (id: string, date: string, time: string) => Promise<{ post: SocialPost; movedToPending: boolean }>;
  reviewPost: (id: string, decision: "approve" | "changes_requested", note: string) => Promise<SocialPost>;
  batchApprove: (items: Array<{ kind: "plan" | "post"; id: string }>) => Promise<number>;
  createSubmission: (input: SocialSubmissionInput) => Promise<void>;
  updateAgent: (id: SocialAgentId, patch: SocialAgentConfigPatch) => Promise<void>;
  emergencyPause: (reason: string) => Promise<void>;
  resumeAllAgents: (catchUpMissed: boolean) => Promise<void>;
  connectChannel: (key: SocialChannelKey, accountName?: string) => Promise<void>;
  disconnectChannel: (key: SocialChannelKey) => Promise<void>;
  startChannelOAuth: (key: SocialChannelKey, redirectUri?: string) => Promise<SocialChannelOAuthStartResult>;
  completeChannelOAuth: (key: SocialChannelKey, payload: SocialChannelOAuthCallbackInput) => Promise<SocialWorkspace>;
  runPublisher: (options?: SocialPublisherRunOptions) => Promise<SocialPublisherRunReport>;
  draftCaption: (input: SocialDraftCaptionInput) => Promise<SocialDraftCaptionResult>;
  suggestSchedule: (input: SocialSuggestScheduleInput) => Promise<SocialSuggestScheduleResult>;
};

const SocialWorkspaceContext = createContext<SocialContextValue | null>(null);

export function SocialWorkspaceProvider({ children }: { children: ReactNode }) {
  const { me } = useMe();
  const [workspace, setWorkspace] = useState<SocialWorkspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const canApprove = isSocialApprover(me);
  const actor = useMemo<SocialActor>(() => {
    const name = me?.display_name?.trim() || me?.handle?.trim() || "Võ Minh Thư";
    const roleLabel = me?.position === "president"
      ? "Chủ nhiệm"
      : me?.position === "vice_president"
        ? "Phó Chủ nhiệm"
        : me?.position === "media_lead"
          ? "Trưởng ban Media"
          : socialRoleBadgeText(me);
    return {
      name,
      initials: initials(name),
      role_label: roleLabel,
    };
  }, [me]);

  const refresh = useCallback(async (scope = "overview") => {
    setLoading(true);
    setError(null);
    setUnavailable(false);
    try {
      const data = await fetchSocialWorkspace(scope);
      setWorkspace(data);
    } catch (err) {
      if (isSocialApiUnavailable(err)) {
        setUnavailable(true);
      } else {
        setError(err instanceof Error ? err : new Error("Không tải được dữ liệu DSUC Social."));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchSocialWorkspace("overview")
      .then((data) => {
        if (!active) return;
        setWorkspace(data);
        setError(null);
        setUnavailable(false);
      })
      .catch((err) => {
        if (!active) return;
        if (isSocialApiUnavailable(err)) {
          setUnavailable(true);
        } else {
          setError(err instanceof Error ? err : new Error("Không tải được dữ liệu DSUC Social."));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const showToast = useCallback((msg: string) => setToast(msg), []);
  const clearToast = useCallback(() => setToast(null), []);

  const syncAfterWrite = useCallback(async () => {
    const data = await fetchSocialWorkspace("overview");
    setWorkspace(data);
  }, []);

  const createPlan = useCallback(async (input: SocialPlanInput) => {
    const created = await createSocialPlan(input, actor);
    await syncAfterWrite();
    showToast(`Đã tạo kế hoạch “${created.title}”.`);
    return created;
  }, [actor, syncAfterWrite, showToast]);

  const updatePlan = useCallback(async (id: string, patch: Partial<SocialPlanInput>) => {
    const updated = await updateSocialPlan(id, patch, actor);
    await syncAfterWrite();
    showToast("Đã cập nhật kế hoạch.");
    return updated;
  }, [actor, syncAfterWrite, showToast]);

  const submitPlan = useCallback(async (id: string) => {
    const updated = await submitSocialPlan(id, actor);
    await syncAfterWrite();
    showToast("Đã gửi kế hoạch vào hàng đợi duyệt.");
    return updated;
  }, [actor, syncAfterWrite, showToast]);

  const reviewPlan = useCallback(async (id: string, decision: "approve" | "changes_requested", note: string) => {
    const updated = await reviewSocialPlan(id, decision, note, actor);
    await syncAfterWrite();
    showToast(decision === "approve" ? "Đã duyệt kế hoạch." : "Đã gửi yêu cầu sửa kế hoạch.");
    return updated;
  }, [actor, syncAfterWrite, showToast]);

  const savePost = useCallback(async (id: string | null, input: SocialPostInput, submitForReview = false) => {
    const saved = await saveSocialPost(id, input, actor, submitForReview);
    await syncAfterWrite();
    showToast(submitForReview ? "Đã lưu và gửi duyệt bài đăng." : "Đã lưu thay đổi bài đăng.");
    return saved;
  }, [actor, syncAfterWrite, showToast]);

  const unschedulePost = useCallback(async (id: string) => {
    const updated = await unscheduleSocialPost(id, actor);
    await syncAfterWrite();
    showToast("Đã huỷ lên lịch, bài chuyển về Nháp.");
    return updated;
  }, [actor, syncAfterWrite, showToast]);

  const reschedulePost = useCallback(async (id: string, date: string, time: string) => {
    const res = await rescheduleSocialPost(id, date, time, actor, canApprove);
    await syncAfterWrite();
    showToast(
      res.movedToPending
        ? `Đã đổi lịch sang ${date.slice(8, 10)}/${date.slice(5, 7)} · ${time} (chuyển về Chờ duyệt).`
        : `Đã đổi lịch sang ${date.slice(8, 10)}/${date.slice(5, 7)} · ${time}.`,
    );
    return res;
  }, [actor, canApprove, syncAfterWrite, showToast]);

  const reviewPost = useCallback(async (id: string, decision: "approve" | "changes_requested", note: string) => {
    const updated = await reviewSocialPost(id, decision, note, actor);
    await syncAfterWrite();
    showToast(decision === "approve" ? "Đã duyệt và lên lịch bài đăng." : "Đã gửi yêu cầu sửa bài đăng.");
    return updated;
  }, [actor, syncAfterWrite, showToast]);

  const batchApprove = useCallback(async (items: Array<{ kind: "plan" | "post"; id: string }>) => {
    const count = await batchApproveSocialItems(items, actor);
    await syncAfterWrite();
    showToast(`Đã duyệt ${count} mục.`);
    return count;
  }, [actor, syncAfterWrite, showToast]);

  const createSubmission = useCallback(async (input: SocialSubmissionInput) => {
    await createSocialSubmission(input, actor);
    await syncAfterWrite();
    showToast("Đã gửi nội dung cho agent.");
  }, [actor, syncAfterWrite, showToast]);

  const updateAgent = useCallback(async (id: SocialAgentId, patch: SocialAgentConfigPatch) => {
    await updateSocialAgent(id, patch, actor);
    await syncAfterWrite();
    showToast("Đã lưu cấu hình agent.");
  }, [actor, syncAfterWrite, showToast]);

  const emergencyPause = useCallback(async (reason: string) => {
    const ws = await emergencyPauseSocialAgents(reason, actor);
    setWorkspace(ws);
    showToast("Đã tạm dừng khẩn cấp cả 3 agent.");
  }, [actor, showToast]);

  const resumeAllAgents = useCallback(async (catchUpMissed: boolean) => {
    const ws = await resumeAllSocialAgents(catchUpMissed, actor);
    setWorkspace(ws);
    showToast("Đã bật lại tất cả agent.");
  }, [actor, showToast]);

  const connectChannel = useCallback(async (key: SocialChannelKey, accountName?: string) => {
    const ws = await connectOrRenewSocialChannel(key, accountName, actor);
    setWorkspace(ws);
    showToast("Đã cập nhật kết nối kênh.");
  }, [actor, showToast]);

  const disconnectChannel = useCallback(async (key: SocialChannelKey) => {
    const ws = await disconnectSocialChannel(key, actor);
    setWorkspace(ws);
    showToast("Đã ngắt kết nối kênh. Các bài đã lên lịch trên kênh này đã chuyển về Nháp.");
  }, [actor, showToast]);

  const startChannelOAuth = useCallback(async (key: SocialChannelKey, redirectUri?: string) => {
    return startSocialChannelOAuth(key, redirectUri);
  }, []);

  const completeChannelOAuth = useCallback(async (key: SocialChannelKey, payload: SocialChannelOAuthCallbackInput) => {
    const ws = await completeSocialChannelOAuth(key, payload, actor);
    setWorkspace(ws);
    return ws;
  }, [actor]);

  const runPublisher = useCallback(async (options?: SocialPublisherRunOptions) => {
    const report = await runSocialPublisher(options, actor);
    await syncAfterWrite();
    if (report.skipped_reason) {
      showToast("Chưa chạy đăng bài do điều kiện tạm dừng hoặc ngoài khung giờ.");
    } else if (report.processed === 0) {
      showToast("Không có bài nào đến hạn đăng.");
    } else if (report.failed === 0) {
      showToast(`Đã đăng thành công ${report.published}/${report.processed} bài.`);
    } else {
      showToast(`Đã xử lý ${report.processed} bài: ${report.published} thành công, ${report.failed} lỗi.`);
    }
    return report;
  }, [actor, syncAfterWrite, showToast]);

  const draftCaption = useCallback(async (input: SocialDraftCaptionInput) => {
    return draftSocialCaption(input, actor);
  }, [actor]);

  const suggestSchedule = useCallback(async (input: SocialSuggestScheduleInput) => {
    return suggestSocialSchedule(input, actor);
  }, [actor]);

  const pendingApprovalCount = useMemo(() => {
    if (!workspace) return 0;
    const pendingPlans = workspace.plans.filter((p) => p.status === "pending_review").length;
    const pendingPosts = workspace.posts.filter((p) => p.status === "pending_review").length;
    return pendingPlans + pendingPosts;
  }, [workspace]);

  const runningAgentCount = useMemo(() => {
    if (!workspace) return 0;
    return workspace.agents.filter((a) => a.status === "running").length;
  }, [workspace]);

  const totalAgentCount = workspace?.agents.length ?? 3;

  const value = useMemo<SocialContextValue>(() => ({
    workspace,
    loading,
    error,
    unavailable,
    canApprove,
    actor,
    pendingApprovalCount,
    runningAgentCount,
    totalAgentCount,
    refresh,
    toast,
    showToast,
    clearToast,
    createPlan,
    updatePlan,
    submitPlan,
    reviewPlan,
    savePost,
    unschedulePost,
    reschedulePost,
    reviewPost,
    batchApprove,
    createSubmission,
    updateAgent,
    emergencyPause,
    resumeAllAgents,
    connectChannel,
    disconnectChannel,
    startChannelOAuth,
    completeChannelOAuth,
    runPublisher,
    draftCaption,
    suggestSchedule,
  }), [
    workspace,
    loading,
    error,
    unavailable,
    canApprove,
    actor,
    pendingApprovalCount,
    runningAgentCount,
    totalAgentCount,
    refresh,
    toast,
    showToast,
    clearToast,
    createPlan,
    updatePlan,
    submitPlan,
    reviewPlan,
    savePost,
    unschedulePost,
    reschedulePost,
    reviewPost,
    batchApprove,
    createSubmission,
    updateAgent,
    emergencyPause,
    resumeAllAgents,
    connectChannel,
    disconnectChannel,
    startChannelOAuth,
    completeChannelOAuth,
    runPublisher,
    draftCaption,
    suggestSchedule,
  ]);

  return <SocialWorkspaceContext.Provider value={value}>{children}</SocialWorkspaceContext.Provider>;
}

export function useSocialWorkspace(): SocialContextValue {
  const ctx = useContext(SocialWorkspaceContext);
  if (!ctx) throw new Error("useSocialWorkspace must be used within SocialWorkspaceProvider");
  return ctx;
}
