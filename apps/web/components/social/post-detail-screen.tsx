"use client";

import { usePathname, useRouter } from "next/navigation";
import { useMemo, useRef, useState, type ChangeEvent } from "react";
import { SocialAvatar, SocialChannelChip, SocialStatusBadge } from "@/components/social/social-badges";
import { SocialLink, useSocialHref } from "@/components/social/social-link";
import {
  SocialApiUnavailableState,
  SocialErrorState,
  SocialOverviewSkeleton,
  SocialPageHeader,
  SocialPermissionHint,
  useSocialQueryParam,
} from "@/components/social/social-page-parts";
import { useSocialWorkspace } from "@/components/social/social-workspace-context";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import {
  AlertCircleIcon,
  CalendarIcon,
  CheckCircleIcon,
  CheckIcon,
  CloseIcon,
  FileTextIcon,
  InfoIcon,
  PencilIcon,
  PlayIcon,
  SparkleIcon,
  UploadIcon,
} from "@/components/ui/icons";
import { SelectField } from "@/components/ui/select-field";
import { Sheet } from "@/components/ui/sheet";
import { Toggle } from "@/components/ui/toggle";
import { ApiError } from "@/lib/api/errors";
import { API_MOCK } from "@/lib/env";
import { SOCIAL_CHANNEL_ORDER, SOCIAL_CHANNELS_META } from "@/lib/social/nav";
import type {
  SocialChannelKey,
  SocialDraftCaptionResult,
  SocialMediaAsset,
  SocialPost,
  SocialSuggestScheduleResult,
  SocialWorkspace,
} from "@/lib/social/types";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function addDaysIso(isoDate: string, days: number): string {
  const parts = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(parts[0] ?? 2026, (parts[1] ?? 1) - 1, (parts[2] ?? 1) + days));
  return dt.toISOString().slice(0, 10);
}

function buildDateOptions(referenceDate: string, selectedDate: string): string[] {
  const dates: string[] = [];
  for (let i = 0; i < 30; i += 1) {
    dates.push(addDaysIso(referenceDate, i));
  }
  if (selectedDate && !dates.includes(selectedDate)) {
    dates.unshift(selectedDate);
  }
  return dates;
}

function formatSocialAiError(err: unknown): { message: string; isAgentPaused: boolean } {
  if (err instanceof ApiError) {
    if (err.status === 503 || err.code === "llm_not_configured") {
      return {
        message: "Máy chủ chưa cấu hình khóa API cho Social LLM (SOCIAL_LLM_API_KEY). Liên hệ Ban kỹ thuật để kích hoạt.",
        isAgentPaused: false,
      };
    }
    if (err.status === 409 || err.code === "agent_paused") {
      return {
        message: "Agent Social đang tạm dừng. Vui lòng bật lại agent trước khi sử dụng tính năng AI.",
        isAgentPaused: true,
      };
    }
    if (err.status === 429) {
      return {
        message: "Bạn gửi quá nhiều yêu cầu AI liên tiếp. Vui lòng thử lại sau ít phút.",
        isAgentPaused: false,
      };
    }
    if (err.status === 502 || err.code === "llm_upstream_error") {
      return {
        message: "Dịch vụ LLM tạm thời không phản hồi hoặc trả về dữ liệu không hợp lệ. Vui lòng thử lại sau.",
        isAgentPaused: false,
      };
    }
    return { message: err.message, isAgentPaused: false };
  }
  return {
    message: err instanceof Error ? err.message : "Không thể gọi trợ lý AI lúc này.",
    isAgentPaused: false,
  };
}

function extractPostId(pathname: string): string {
  const match = pathname.match(/\/posts\/([^/]+)/);
  return match ? decodeURIComponent(match[1]) : "";
}

function formatDateHeading(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const wd = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"][dt.getDay()] ?? "";
  return `${wd}, ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
}

function formatShortDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const wd = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"][dt.getDay()] ?? "";
  return `${wd} ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}`;
}

const TIME_OPTIONS = [
  "08:00",
  "09:00",
  "10:00",
  "12:00",
  "14:00",
  "15:00",
  "17:00",
  "17:30",
  "18:00",
  "19:00",
  "19:30",
  "20:00",
  "21:00",
];

/** Figma 77:960 (Desktop Post Detail/Composer) + 82:2283 (Mobile Post Detail). */
export function SocialPostDetailScreen() {
  const pathname = usePathname();
  const qPlan = useSocialQueryParam("plan") ?? "";
  const postId = extractPostId(pathname);
  const isNew = postId === "new";

  const { workspace, loading, error, unavailable, refresh } = useSocialWorkspace();

  const existingPost = useMemo<SocialPost | null>(
    () => (isNew ? null : workspace?.posts.find((p) => p.id === postId) ?? null),
    [workspace, postId, isNew],
  );

  if (unavailable) return <SocialApiUnavailableState onRetry={() => void refresh("posts")} />;
  if (error) return <SocialErrorState title="Không tải được bài đăng" message={error.message} onRetry={() => void refresh("posts")} />;
  if (loading || !workspace) return <SocialOverviewSkeleton />;

  if (!isNew && !existingPost) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-line-subtle bg-surface px-6 py-16 text-center">
        <p className="type-h4 text-fg">Không tìm thấy bài đăng</p>
        <p className="type-body-s text-soft">Bài đăng không tồn tại hoặc đã bị xoá.</p>
        <SocialLink href="/social/posts" className="type-label text-link hover:underline">
          Về danh sách bài đăng
        </SocialLink>
      </div>
    );
  }

  return (
    <PostDetailEditor
      key={isNew ? `new-${qPlan}` : existingPost!.id}
      workspace={workspace}
      existingPost={existingPost}
      isNew={isNew}
      initialPlanId={isNew ? qPlan : (existingPost?.plan_id ?? "")}
    />
  );
}

function PostDetailEditor({
  workspace,
  existingPost,
  isNew,
  initialPlanId,
}: {
  workspace: SocialWorkspace;
  existingPost: SocialPost | null;
  isNew: boolean;
  initialPlanId: string;
}) {
  const router = useRouter();
  const toSocialHref = useSocialHref();
  const { canApprove, savePost, unschedulePost, draftCaption, suggestSchedule, showToast } = useSocialWorkspace();

  const [mobileEditing, setMobileEditing] = useState(isNew);
  const [title, setTitle] = useState(existingPost?.title ?? "");
  const [planId, setPlanId] = useState(initialPlanId);
  const [channels, setChannels] = useState<SocialChannelKey[]>(existingPost?.channels ?? ["facebook", "instagram"]);
  const [captionTab, setCaptionTab] = useState<"shared" | SocialChannelKey>("shared");
  const [captionShared, setCaptionShared] = useState(existingPost?.caption_shared ?? "");
  const [captionOverrides, setCaptionOverrides] = useState<Partial<Record<SocialChannelKey, string>>>(
    existingPost?.caption_overrides ?? {},
  );
  const [mediaItems, setMediaItems] = useState<SocialMediaAsset[]>(existingPost?.media ?? []);
  const defaultNewDate = addDaysIso(workspace.reference_date, 1);
  const [scheduledDate, setScheduledDate] = useState(existingPost?.scheduled_date ?? defaultNewDate);
  const [scheduledTime, setScheduledTime] = useState(existingPost?.scheduled_time ?? "19:00");
  const [autoSchedule, setAutoSchedule] = useState(existingPost?.auto_schedule ?? false);
  const [previewChannel, setPreviewChannel] = useState<SocialChannelKey>(existingPost?.channels[0] ?? "facebook");
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Phase 2 AI: Draft caption state
  const [aiPanelOpen, setAiPanelOpen] = useState(isNew);
  const [aiBrief, setAiBrief] = useState("");
  const [aiDrafting, setAiDrafting] = useState(false);
  const [aiDraftResult, setAiDraftResult] = useState<SocialDraftCaptionResult | null>(null);
  const [aiDraftError, setAiDraftError] = useState<{ message: string; isAgentPaused: boolean } | null>(null);

  // Phase 2 AI: Suggest schedule state
  const [aiSuggestingSchedule, setAiSuggestingSchedule] = useState(false);
  const [aiScheduleResult, setAiScheduleResult] = useState<SocialSuggestScheduleResult | null>(null);
  const [aiScheduleError, setAiScheduleError] = useState<{ message: string; isAgentPaused: boolean } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadSeqRef = useRef(1);

  const dateSelectOptions = useMemo(() => {
    const list = buildDateOptions(workspace.reference_date, scheduledDate);
    return list.map((d) => ({ value: d, label: formatDateHeading(d) }));
  }, [workspace.reference_date, scheduledDate]);

  const timeSelectOptions = useMemo(() => {
    const list = TIME_OPTIONS.includes(scheduledTime) ? TIME_OPTIONS : [scheduledTime, ...TIME_OPTIONS];
    return list.map((t) => ({ value: t, label: `${t} (GMT+7)` }));
  }, [scheduledTime]);

  const channelStatusMap = new Map(workspace.channels.map((c) => [c.key, c.status]));
  const disconnectedNote = workspace.channels
    .filter((c) => c.status === "not_connected" || c.status === "disconnected")
    .map((c) => `${c.name} ${c.status === "not_connected" ? "chưa kết nối" : "mất kết nối"}`)
    .join(", ");

  const toggleChannel = (ch: SocialChannelKey) => {
    const st = channelStatusMap.get(ch);
    if (st === "not_connected" || st === "disconnected") return;
    setChannels((prev) => {
      const next = prev.includes(ch) ? prev.filter((c) => c !== ch) : [...prev, ch];
      if (next.length > 0 && !next.includes(previewChannel)) setPreviewChannel(next[0]);
      return next;
    });
  };

  const activeCaptionValue = captionTab === "shared" ? captionShared : (captionOverrides[captionTab] ?? "");

  const updateActiveCaption = (val: string) => {
    if (captionTab === "shared") setCaptionShared(val);
    else setCaptionOverrides((prev) => ({ ...prev, [captionTab]: val }));
  };

  const charLimit = captionTab === "shared" ? 2200 : SOCIAL_CHANNELS_META[captionTab].charLimit;

  const selectedPlan = useMemo(
    () => (planId ? workspace.plans.find((p) => p.id === planId) ?? null : null),
    [workspace.plans, planId],
  );
  const planEventHost = selectedPlan?.event_url ? selectedPlan.event_url.replace(/^https?:\/\//, "") : "";
  const previewText =
    (captionOverrides[previewChannel]?.trim() || captionShared.trim() || "Nhập caption để xem trước nội dung bài đăng...") +
    (planEventHost && !captionShared.includes(planEventHost) ? ` Đăng ký: ${planEventHost}` : "");

  const postLocked = !isNew && (existingPost?.status === "published" || existingPost?.status === "publishing");
  const scheduleLocked = postLocked || (!isNew && existingPost?.status === "scheduled" && !canApprove);
  const canUnschedule = !isNew && existingPost?.status === "scheduled" && canApprove;

  const handleSave = async (submitForReview = false) => {
    setFormError(null);
    if (postLocked) {
      setFormError("Bài đã đăng hoặc đang đăng không thể chỉnh sửa.");
      return;
    }
    if (!title.trim()) {
      setFormError("Vui lòng nhập tiêu đề bài đăng.");
      return;
    }
    if (channels.length === 0) {
      setFormError("Vui lòng chọn ít nhất một kênh đăng.");
      return;
    }
    const mediaIds = API_MOCK
      ? mediaItems.map((m) => m.id)
      : mediaItems.map((m) => m.id).filter((id) => UUID_RE.test(id));
    setSaving(true);
    try {
      const saved = await savePost(
        isNew ? null : existingPost?.id ?? null,
        {
          title: title.trim(),
          plan_id: planId || null,
          channels,
          scheduled_date: scheduledDate,
          scheduled_time: scheduledTime,
          auto_schedule: autoSchedule,
          caption_shared: captionShared,
          caption_overrides: captionOverrides,
          media_ids: mediaIds,
        },
        submitForReview,
      );
      if (isNew) {
        router.replace(toSocialHref(`/social/posts/${saved.id}`));
      } else {
        setMobileEditing(false);
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Không thể lưu bài đăng.");
    } finally {
      setSaving(false);
    }
  };

  const handleUnschedule = async () => {
    if (!existingPost || !canUnschedule) return;
    setFormError(null);
    setSaving(true);
    try {
      await unschedulePost(existingPost.id);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Không thể huỷ lên lịch bài đăng.");
    } finally {
      setSaving(false);
    }
  };

  const handleDraftCaption = async () => {
    setAiDraftError(null);
    if (channels.length === 0) {
      setAiDraftError({ message: "Vui lòng chọn ít nhất một kênh đăng trước khi soạn caption AI.", isAgentPaused: false });
      return;
    }
    const effectiveBrief = aiBrief.trim() || title.trim();
    if (!effectiveBrief) {
      setAiDraftError({ message: "Vui lòng nhập brief ngắn (hoặc tiêu đề bài đăng) để AI soạn caption.", isAgentPaused: false });
      return;
    }
    setAiDrafting(true);
    try {
      const result = await draftCaption({
        brief: effectiveBrief,
        title: title.trim() || null,
        plan_id: planId || null,
        channels,
        existing_caption: captionShared.trim() || null,
      });
      setCaptionShared(result.caption_shared);
      if (Object.keys(result.caption_overrides).length > 0) {
        setCaptionOverrides((prev) => ({ ...prev, ...result.caption_overrides }));
      }
      setAiDraftResult(result);
      showToast(`Đã soạn caption bằng AI (${result.model}).`);
    } catch (err) {
      setAiDraftError(formatSocialAiError(err));
    } finally {
      setAiDrafting(false);
    }
  };

  const handleSuggestSchedule = async () => {
    setAiScheduleError(null);
    if (channels.length === 0) {
      setAiScheduleError({ message: "Vui lòng chọn ít nhất một kênh đăng trước khi gợi ý giờ.", isAgentPaused: false });
      return;
    }
    setAiSuggestingSchedule(true);
    try {
      const result = await suggestSchedule({
        channels,
        plan_id: planId || null,
        preferred_date: scheduledDate || null,
        title: title.trim() || null,
      });
      setScheduledDate(result.scheduled_date);
      setScheduledTime(result.scheduled_time);
      setAiScheduleResult(result);
      showToast(`Đã điền khung giờ gợi ý: ${formatShortDate(result.scheduled_date)} · ${result.scheduled_time}.`);
    } catch (err) {
      setAiScheduleError(formatSocialAiError(err));
    } finally {
      setAiSuggestingSchedule(false);
    }
  };

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;
    if (!API_MOCK) {
      showToast("Trong chế độ dữ liệu thật, hãy tải media qua mục Nộp nội dung rồi chọn từ Thư viện media.");
      e.target.value = "";
      return;
    }
    const added: SocialMediaAsset[] = files.map((file) => {
      uploadSeqRef.current += 1;
      return {
        id: `local-media-${uploadSeqRef.current}`,
        name: file.name,
        kind: file.type.startsWith("video/") ? "video" : "image",
        dimensions: file.type.startsWith("video/") ? undefined : "1080×1350",
        duration: file.type.startsWith("video/") ? "0:15" : undefined,
        size_label: `${(file.size / (1024 * 1024)).toFixed(1)} MB`,
        uploaded_by: "Bạn",
        uploaded_at: "Vừa xong",
        usage_count: 1,
        usage_status: "used",
      };
    });
    setMediaItems((prev) => [...prev, ...added]);
    showToast(`Đã thêm ${added.length} tệp media.`);
    e.target.value = "";
  };

  const toggleLibraryAsset = (asset: SocialMediaAsset) => {
    setMediaItems((prev) =>
      prev.some((m) => m.id === asset.id) ? prev.filter((m) => m.id !== asset.id) : [...prev, asset],
    );
  };

  const customChannels = channels.filter((c) => Boolean(captionOverrides[c]?.trim()));

  return (
    <>
      {/* MOBILE READ VIEW (Figma 82:2283) */}
      {!isNew && existingPost && !mobileEditing && (
        <div className="flex flex-col gap-4 lg:hidden">
          <div className="flex items-center gap-2.5">
            <SocialStatusBadge status={existingPost.status} />
            <span className="type-body-s text-soft">
              {formatShortDate(existingPost.scheduled_date)} · {existingPost.scheduled_time}
            </span>
          </div>

          <h1 className="type-h3 text-fg">{existingPost.title}</h1>

          <div className="flex flex-wrap gap-1.5">
            {existingPost.channels.map((ch) => (
              <SocialChannelChip key={ch} channel={ch} size="xs" />
            ))}
          </div>

          {mediaItems.length > 0 && (
            <div className="flex gap-2.5 overflow-x-auto pb-1">
              {mediaItems.map((m) => (
                <div
                  key={m.id}
                  className={`flex h-[132px] w-[112px] shrink-0 items-center justify-center rounded-lg border border-line-subtle ${
                    m.kind === "image" ? "bg-[var(--blue-muted)]" : "bg-surface-hover"
                  }`}
                >
                  {m.kind === "video" ? (
                    <PlayIcon size={22} className="text-soft" />
                  ) : (
                    <FileTextIcon size={22} className="text-soft" />
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-col gap-2 rounded-lg border border-line-subtle bg-surface p-4">
            <p className="type-micro text-dim">Caption chung</p>
            <p className="type-body-s text-fg">{existingPost.caption_shared || "Chưa có caption."}</p>
            {customChannels.length > 0 && (
              <button
                type="button"
                onClick={() => setMobileEditing(true)}
                className="type-label-s self-start text-link hover:underline"
              >
                {customChannels.map((c) => SOCIAL_CHANNELS_META[c].label).join(", ")} dùng caption riêng
              </button>
            )}
          </div>

          <dl className="divide-y divide-line-subtle rounded-lg border border-line-subtle bg-surface px-4">
            <div className="grid grid-cols-[96px_1fr] items-center py-3">
              <dt className="type-micro text-dim">Kế hoạch</dt>
              <dd className="type-body-s text-fg">{existingPost.plan_title ?? "Bài độc lập"}</dd>
            </div>
            <div className="grid grid-cols-[96px_1fr] items-center py-3">
              <dt className="type-micro text-dim">Soạn</dt>
              <dd className="type-body-s text-fg">{existingPost.author.name}</dd>
            </div>
            {existingPost.approved_by && (
              <div className="grid grid-cols-[96px_1fr] items-center py-3">
                <dt className="type-micro text-dim">Duyệt</dt>
                <dd className="type-body-s text-fg">
                  {existingPost.approved_by.name} · {existingPost.approved_by.role}
                </dd>
              </div>
            )}
          </dl>

          <section className="flex flex-col gap-2">
            <h2 className="type-h4 text-fg">Lịch sử</h2>
            <ul className="divide-y divide-line-subtle">
              {existingPost.history.slice(0, 3).map((item) => (
                <li key={item.id} className="flex items-start gap-2.5 py-3">
                  <HistoryIcon kind={item.kind} />
                  <div className="min-w-0 flex-1">
                    <p className="type-label-s text-fg">{item.text}</p>
                    <p className="type-micro mt-0.5 text-dim">{item.at}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          <div className="sticky bottom-0 z-20 -mx-4 mt-2 flex items-center gap-3 border-t border-line-subtle bg-bg/95 px-4 py-3 backdrop-blur-sm">
            {canUnschedule && (
              <Button variant="ghost" size="m" onClick={() => void handleUnschedule()} disabled={saving} className="flex-1">
                Huỷ lên lịch
              </Button>
            )}
            <Button variant="primary" size="m" onClick={() => setMobileEditing(true)} disabled={postLocked} className="flex-1 justify-start">
              {postLocked ? "Đã khoá" : "Sửa bài"}
            </Button>
          </div>
        </div>
      )}

      {/* DESKTOP COMPOSER / DETAIL (Figma 77:960) & MOBILE EDIT MODE */}
      <div className={mobileEditing || isNew ? "flex flex-col gap-5" : "hidden flex-col gap-5 lg:flex"}>
        <SocialPageHeader
          breadcrumbs={[
            { label: "Bài đăng", href: "/social/posts" },
            { label: isNew ? "Tạo bài mới" : existingPost?.title ?? "Chi tiết" },
          ]}
          title={isNew ? "Tạo bài đăng mới" : (title || existingPost?.title || "Chi tiết bài đăng")}
          meta={
            !isNew && existingPost ? (
              <>
                <SocialStatusBadge status={existingPost.status} />
                <span className="type-body-s text-soft">
                  {existingPost.plan_title ? `Kế hoạch: ${existingPost.plan_title} · ` : ""}tạo bởi {existingPost.author.name}
                </span>
              </>
            ) : undefined
          }
          actions={
            <>
              {canUnschedule && (
                <Button variant="ghost" size="m" onClick={() => void handleUnschedule()} disabled={saving}>
                  Huỷ lên lịch
                </Button>
              )}
              {!postLocked && (isNew || existingPost?.status === "draft" || existingPost?.status === "changes_requested") && (
                <Button variant="secondary" size="m" onClick={() => void handleSave(true)} disabled={saving}>
                  Gửi duyệt
                </Button>
              )}
              <Button variant="primary" size="m" onClick={() => void handleSave(false)} disabled={saving || postLocked}>
                {saving ? "Đang lưu..." : postLocked ? "Đã đăng" : isNew ? "Lưu bản nháp" : "Lưu thay đổi"}
              </Button>
            </>
          }
        />

        {postLocked && (
          <SocialPermissionHint text="Bài đã đăng hoặc đang đăng được khoá để giữ lịch sử chính xác." />
        )}

        {formError && (
          <p role="alert" className="type-body-s rounded-md border border-danger/50 bg-[var(--danger-bg)] px-4 py-3 text-danger">
            {formError}
          </p>
        )}

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_360px]">
          <div className="flex min-w-0 flex-col gap-5">
            {(isNew || mobileEditing) && (
              <section className="grid grid-cols-1 gap-4 rounded-lg border border-line-subtle bg-surface p-5 sm:grid-cols-2">
                <Field
                  label="Tiêu đề bài đăng"
                  placeholder="Ví dụ: Recap Workshop Anchor tuần 2"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
                <SelectField
                  label="Thuộc kế hoạch"
                  value={planId}
                  onChange={(e) => setPlanId(e.target.value)}
                  placeholder="Bài độc lập"
                  options={workspace.plans.map((p) => ({ value: p.id, label: p.title }))}
                />
              </section>
            )}

            <section className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-surface p-5">
              <div className="flex items-center gap-2">
                <h2 className="type-h4 text-fg">Kênh đăng</h2>
                <span className="type-micro text-dim">{channels.length} đã chọn</span>
              </div>

              <div className="flex flex-wrap gap-2">
                {SOCIAL_CHANNEL_ORDER.map((ch) => {
                  const st = channelStatusMap.get(ch);
                  const disabled = st === "not_connected" || st === "disconnected";
                  const selected = channels.includes(ch);
                  const meta = SOCIAL_CHANNELS_META[ch];
                  return (
                    <button
                      key={ch}
                      type="button"
                      disabled={disabled}
                      aria-pressed={selected}
                      onClick={() => toggleChannel(ch)}
                      className={`type-label-s inline-flex h-[34px] items-center gap-1.5 rounded-sm border px-3.5 transition-colors ${
                        disabled
                          ? "cursor-not-allowed border-line-subtle bg-bg/50 text-disabled"
                          : selected
                            ? "border-accent bg-[rgba(249,254,77,0.12)] text-[var(--accent-text)]"
                            : "border-line bg-bg/40 text-soft hover:border-soft hover:text-fg"
                      }`}
                    >
                      {selected && <CheckIcon size={14} />}
                      {meta.fullLabel}
                    </button>
                  );
                })}
              </div>

              {disconnectedNote && (
                <p className="type-body-s flex flex-wrap items-center gap-1.5 text-dim">
                  <InfoIcon size={15} className="shrink-0" />
                  <span>{disconnectedNote} nên chưa chọn được.</span>
                  <SocialLink href="/social/channels" className="text-link hover:underline">
                    Kết nối kênh
                  </SocialLink>
                </p>
              )}
            </section>

            <section className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-surface p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="type-h4 text-fg">Caption</h2>
                <Button
                  variant="secondary"
                  size="s"
                  disabled={postLocked}
                  onClick={() => setAiPanelOpen((v) => !v)}
                  aria-expanded={aiPanelOpen}
                  aria-controls="social-ai-draft-panel"
                >
                  <SparkleIcon size={14} className="text-accent" />
                  <span>{aiPanelOpen ? "Ẩn trợ lý AI" : "Soạn caption bằng AI"}</span>
                </Button>
              </div>

              {aiPanelOpen && (
                <div
                  id="social-ai-draft-panel"
                  className="flex flex-col gap-3 rounded-md border border-line bg-raised p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <SparkleIcon size={15} className="shrink-0 text-accent" />
                      <span className="type-label-s font-medium text-fg">Soạn caption tự động theo giọng văn DSUC</span>
                    </div>
                    <span className="type-micro text-dim">
                      {channels.length} kênh · {selectedPlan ? selectedPlan.title : "Bài độc lập"}
                    </span>
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="social-ai-brief" className="type-micro text-soft">
                      Brief ngắn cho AI {captionShared.trim() ? "(sẽ cải thiện bản nháp hiện tại)" : ""}
                    </label>
                    <textarea
                      id="social-ai-brief"
                      rows={2}
                      value={aiBrief}
                      disabled={aiDrafting || postLocked}
                      onChange={(e) => {
                        setAiBrief(e.target.value);
                        if (aiDraftError) setAiDraftError(null);
                      }}
                      placeholder="Ví dụ: Recap Workshop Solana Anchor tuần 2, nhắc sinh viên đăng ký Luma trước thứ Sáu, giọng trẻ trung..."
                      className="type-body-s w-full resize-y rounded-md border border-line bg-bg/70 px-3 py-2 text-fg outline-none placeholder:text-dim focus-visible:border-accent focus-visible:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)] disabled:opacity-60"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="type-body-s text-dim">
                      Tự điền caption chung và bản rút gọn riêng cho từng kênh đã chọn.
                    </p>
                    <Button
                      variant="primary"
                      size="s"
                      disabled={aiDrafting || postLocked || channels.length === 0}
                      onClick={() => void handleDraftCaption()}
                    >
                      <SparkleIcon size={14} />
                      <span>{aiDrafting ? "Đang soạn caption..." : "Tạo caption AI"}</span>
                    </Button>
                  </div>

                  {aiDraftError && (
                    <div
                      role="alert"
                      className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-danger/50 bg-[var(--danger-bg)] px-3.5 py-2.5"
                    >
                      <p className="type-body-s flex items-start gap-2 text-danger">
                        <AlertCircleIcon size={15} className="mt-0.5 shrink-0" />
                        <span>{aiDraftError.message}</span>
                      </p>
                      {aiDraftError.isAgentPaused && (
                        <SocialLink href="/social/agents" className="type-label-s text-link hover:underline">
                          Mở trang Agents
                        </SocialLink>
                      )}
                    </div>
                  )}

                  {aiDraftResult && (
                    <div className="flex flex-col gap-2 rounded-md border border-line-subtle bg-bg/60 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="type-micro text-accent">Mô hình: {aiDraftResult.model}</span>
                        {Object.keys(aiDraftResult.caption_overrides).length > 0 && (
                          <span className="type-micro text-soft">
                            Đã tạo bản riêng:{" "}
                            {(Object.keys(aiDraftResult.caption_overrides) as SocialChannelKey[])
                              .map((ch) => SOCIAL_CHANNELS_META[ch].label)
                              .join(", ")}
                          </span>
                        )}
                      </div>
                      <ul className="flex flex-col gap-1.5">
                        {aiDraftResult.checks.map((chk) => (
                          <li key={chk.id} className="type-body-s flex items-start gap-2 text-fg">
                            {chk.status === "pass" ? (
                              <CheckCircleIcon size={15} className="mt-0.5 shrink-0 text-success" />
                            ) : (
                              <AlertCircleIcon size={15} className="mt-0.5 shrink-0 text-[var(--warning)]" />
                            )}
                            <span>{chk.text}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}

              <div role="tablist" aria-label="Tuỳ chỉnh caption theo kênh" className="flex flex-wrap gap-5 border-b border-line-subtle">
                <button
                  type="button"
                  role="tab"
                  aria-selected={captionTab === "shared"}
                  onClick={() => setCaptionTab("shared")}
                  className={`type-micro relative pb-2.5 ${captionTab === "shared" ? "text-fg" : "text-dim hover:text-soft"}`}
                >
                  Chung
                  {captionTab === "shared" && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-accent" />}
                </button>
                {channels.map((ch) => {
                  const hasCustom = Boolean(captionOverrides[ch]?.trim());
                  const active = captionTab === ch;
                  return (
                    <button
                      key={ch}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setCaptionTab(ch)}
                      className={`type-micro relative pb-2.5 ${active ? "text-fg" : "text-dim hover:text-soft"}`}
                    >
                      {SOCIAL_CHANNELS_META[ch].label} · {hasCustom ? "Riêng" : "Dùng chung"}
                      {active && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-accent" />}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col gap-2">
                <label htmlFor="social-post-caption" className="type-label-s text-soft">
                  {captionTab === "shared"
                    ? "Caption chung"
                    : `Caption riêng cho ${SOCIAL_CHANNELS_META[captionTab].label} (để trống để dùng caption chung)`}
                </label>
                <textarea
                  id="social-post-caption"
                  value={activeCaptionValue}
                  onChange={(e) => updateActiveCaption(e.target.value)}
                  rows={4}
                  placeholder={captionTab === "shared" ? "Viết nội dung bài đăng..." : "Để trống để dùng caption chung..."}
                  className="type-body-m w-full resize-y rounded-md border border-line bg-raised px-3.5 py-3 text-fg outline-none placeholder:text-dim focus-visible:border-accent focus-visible:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)]"
                />
                <p className="type-body-s text-dim">
                  {captionTab === "shared" ? "Dùng cho mọi kênh không có caption riêng" : `Giới hạn ${SOCIAL_CHANNELS_META[captionTab].label}`} ·{" "}
                  <span className={activeCaptionValue.length > charLimit ? "text-danger" : ""}>
                    {activeCaptionValue.length}/{charLimit.toLocaleString("vi-VN")} ký tự
                  </span>
                </p>
                <p className="type-body-s flex items-center gap-1.5 text-soft">
                  <SparkleIcon size={15} className="shrink-0 text-accent" />
                  <span>Agent Đăng bài thêm link Luma và hashtag theo quy tắc của từng kênh.</span>
                </p>
              </div>
            </section>

            <section className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-surface p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="type-h4 text-fg">Media</h2>
                  <span className="type-micro text-dim">{mediaItems.length} tệp</span>
                </div>
                <Button variant="secondary" size="s" onClick={() => setLibraryOpen(true)}>
                  Chọn từ thư viện
                </Button>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {mediaItems.map((m) => (
                  <div key={m.id} className="group relative flex flex-col gap-1.5">
                    <div
                      className={`relative flex aspect-square items-center justify-center rounded-md border border-line-subtle ${
                        m.kind === "image" ? "bg-[var(--blue-muted)]" : "bg-surface-hover"
                      }`}
                    >
                      {m.kind === "video" ? (
                        <PlayIcon size={22} className="text-soft" />
                      ) : (
                        <FileTextIcon size={22} className="text-soft" />
                      )}
                      <button
                        type="button"
                        aria-label={`Gỡ ${m.name}`}
                        onClick={() => setMediaItems((prev) => prev.filter((item) => item.id !== m.id))}
                        className="absolute top-1.5 right-1.5 flex size-6 items-center justify-center rounded-full bg-bg/85 text-soft opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 hover:text-fg"
                      >
                        <CloseIcon size={12} />
                      </button>
                    </div>
                    <p className="type-label-s truncate text-fg">{m.name}</p>
                    <p className="type-micro text-dim">{m.dimensions ?? m.duration ?? m.size_label}</p>
                  </div>
                ))}

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex aspect-square flex-col items-center justify-center gap-2 rounded-md border border-dashed border-line bg-bg/30 text-soft transition-colors hover:border-accent hover:text-fg"
                >
                  <UploadIcon size={20} />
                  <span className="type-label-s">Tải thêm</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/png,image/jpeg,image/webp,video/mp4"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </div>
            </section>

            <section className="flex flex-col gap-4 rounded-lg border border-line-subtle bg-surface p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="type-h4 text-fg">Giờ đăng</h2>
                <Button
                  variant="secondary"
                  size="s"
                  disabled={scheduleLocked || aiSuggestingSchedule || channels.length === 0}
                  onClick={() => void handleSuggestSchedule()}
                >
                  <SparkleIcon size={14} className="text-accent" />
                  <span>{aiSuggestingSchedule ? "Đang tìm khung giờ..." : "Gợi ý giờ bằng AI"}</span>
                </Button>
              </div>
              {scheduleLocked && !postLocked && (
                <SocialPermissionHint text="Bài đã lên lịch: chỉ Chủ nhiệm, Phó CN hoặc Trưởng ban Media được đổi ngày giờ đăng." />
              )}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <SelectField
                  label="Ngày"
                  value={scheduledDate}
                  onChange={(e) => setScheduledDate(e.target.value)}
                  options={dateSelectOptions}
                  disabled={scheduleLocked}
                />
                <SelectField
                  label="Giờ"
                  value={scheduledTime}
                  onChange={(e) => setScheduledTime(e.target.value)}
                  options={timeSelectOptions}
                  disabled={scheduleLocked}
                />
              </div>

              {aiScheduleError && (
                <div
                  role="alert"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-danger/50 bg-[var(--danger-bg)] px-3.5 py-2.5"
                >
                  <p className="type-body-s flex items-start gap-2 text-danger">
                    <AlertCircleIcon size={15} className="mt-0.5 shrink-0" />
                    <span>{aiScheduleError.message}</span>
                  </p>
                  {aiScheduleError.isAgentPaused && (
                    <SocialLink href="/social/agents" className="type-label-s text-link hover:underline">
                      Mở trang Agents
                    </SocialLink>
                  )}
                </div>
              )}

              {aiScheduleResult && (
                <div className="flex flex-col gap-1.5 rounded-md border border-line bg-raised px-3.5 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="type-label-s inline-flex items-center gap-1.5 font-medium text-fg">
                      <SparkleIcon size={14} className="text-accent" />
                      Gợi ý: {formatShortDate(aiScheduleResult.scheduled_date)} · {aiScheduleResult.scheduled_time}
                    </span>
                    <span className="type-micro rounded-full border border-line-subtle bg-bg px-2.5 py-0.5 text-soft">
                      {aiScheduleResult.source === "llm" && aiScheduleResult.model
                        ? `LLM · ${aiScheduleResult.model}`
                        : "Quy tắc lịch (fallback)"}
                    </span>
                  </div>
                  <p className="type-body-s text-soft">{aiScheduleResult.rationale}</p>
                </div>
              )}

              <Toggle
                checked={autoSchedule}
                onChange={setAutoSchedule}
                disabled={scheduleLocked}
                label="Để agent Lên lịch chọn giờ tốt nhất trong khung 18:00–21:00"
              />
            </section>
          </div>

          <div className="flex flex-col gap-5">
            <section className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-surface p-5">
              <h2 className="type-h4 text-fg">Xem trước</h2>
              <div role="tablist" aria-label="Kênh xem trước" className="flex flex-wrap gap-4 border-b border-line-subtle">
                {(channels.length ? channels : (["facebook"] as SocialChannelKey[])).map((ch) => {
                  const active = previewChannel === ch;
                  return (
                    <button
                      key={ch}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setPreviewChannel(ch)}
                      className={`type-micro relative pb-2 ${active ? "text-fg" : "text-dim hover:text-soft"}`}
                    >
                      {SOCIAL_CHANNELS_META[ch].label}
                      {active && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-accent" />}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-bg/70 p-4">
                <div className="flex items-center gap-2.5">
                  <SocialAvatar initials="DS" size={32} />
                  <div className="min-w-0">
                    <p className="type-label-s truncate font-medium text-fg">
                      {previewChannel === "x" ? "DSUC @dsuc_dut" : "DSUC – DUT Superteam University Club"}
                    </p>
                    <p className="type-body-s text-[12px] text-dim">
                      {formatDateHeading(scheduledDate)} lúc {scheduledTime} · Công khai
                    </p>
                  </div>
                </div>

                <p className="type-body-s whitespace-pre-line text-fg">{previewText}</p>

                <div className="flex aspect-square items-center justify-center rounded-md bg-[var(--blue-muted)]">
                  {mediaItems[0]?.kind === "video" ? (
                    <PlayIcon size={28} className="text-soft" />
                  ) : (
                    <FileTextIcon size={28} className="text-soft" />
                  )}
                </div>

                <div className="flex items-center gap-5 pt-1 text-dim">
                  <span className="type-label-s">Thích</span>
                  <span className="type-label-s">Bình luận</span>
                  <span className="type-label-s">Chia sẻ</span>
                </div>
              </div>

              <p className="type-body-s text-dim">
                Bản xem trước gần đúng: giao diện thật do từng mạng quyết định.
              </p>
            </section>

            {existingPost && (
              <section className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-surface p-5">
                <div className="flex items-center gap-2">
                  <h2 className="type-h4 text-fg">Lịch sử</h2>
                  <span className="type-micro text-dim">Agent + Người</span>
                </div>
                <ul className="divide-y divide-line-subtle">
                  {existingPost.history.map((item) => (
                    <li key={item.id} className="flex items-start gap-2.5 py-3">
                      <HistoryIcon kind={item.kind} />
                      <div className="min-w-0 flex-1">
                        <p className="type-label-s text-fg">{item.text}</p>
                        <p className="type-micro mt-0.5 text-dim">{item.at}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      </div>

      <Sheet open={libraryOpen} onClose={() => setLibraryOpen(false)} label="Chọn media từ thư viện" variant="responsive">
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-line-subtle px-6 py-4">
            <h2 className="type-h4 text-fg">Thư viện media</h2>
            <button
              type="button"
              onClick={() => setLibraryOpen(false)}
              aria-label="Đóng"
              className="rounded-sm p-1.5 text-soft hover:bg-surface-hover hover:text-fg"
            >
              <CloseIcon size={18} />
            </button>
          </div>
          <div className="grid flex-1 grid-cols-2 gap-3 overflow-y-auto p-6">
            {workspace.media.map((asset) => {
              const picked = mediaItems.some((m) => m.id === asset.id);
              return (
                <button
                  key={asset.id}
                  type="button"
                  aria-pressed={picked}
                  onClick={() => toggleLibraryAsset(asset)}
                  className={`flex flex-col gap-1.5 rounded-lg border p-2.5 text-left transition-colors ${
                    picked ? "border-accent bg-surface-selected" : "border-line-subtle bg-surface hover:border-line"
                  }`}
                >
                  <div
                    className={`flex aspect-video items-center justify-center rounded-md ${
                      asset.kind === "image" ? "bg-[var(--blue-muted)]" : "bg-surface-hover"
                    }`}
                  >
                    {asset.kind === "video" ? <PlayIcon size={20} className="text-soft" /> : <FileTextIcon size={20} className="text-soft" />}
                  </div>
                  <p className="type-label-s truncate text-fg">{asset.name}</p>
                  <p className="type-micro text-dim">{asset.dimensions ?? asset.duration ?? asset.size_label}</p>
                </button>
              );
            })}
          </div>
          <div className="flex justify-end border-t border-line-subtle px-6 py-4">
            <Button variant="primary" size="s" onClick={() => setLibraryOpen(false)}>
              Xong ({mediaItems.length} tệp)
            </Button>
          </div>
        </div>
      </Sheet>
    </>
  );
}

function HistoryIcon({ kind }: { kind: SocialPost["history"][number]["kind"] }) {
  switch (kind) {
    case "schedule":
      return <CalendarIcon size={16} className="mt-0.5 shrink-0 text-link" />;
    case "approve":
      return <CheckCircleIcon size={16} className="mt-0.5 shrink-0 text-success" />;
    case "agent":
      return <SparkleIcon size={16} className="mt-0.5 shrink-0 text-accent" />;
    case "upload":
      return <UploadIcon size={16} className="mt-0.5 shrink-0 text-dim" />;
    case "error":
    case "changes":
      return <AlertCircleIcon size={16} className="mt-0.5 shrink-0 text-danger" />;
    default:
      return <PencilIcon size={16} className="mt-0.5 shrink-0 text-soft" />;
  }
}
