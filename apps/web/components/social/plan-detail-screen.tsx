"use client";

import { usePathname } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { SocialAvatar, SocialChannelChip, SocialStatusBadge } from "@/components/social/social-badges";
import { SocialLink } from "@/components/social/social-link";
import {
  SocialApiUnavailableState,
  SocialErrorState,
  SocialOverviewSkeleton,
  SocialPageHeader,
} from "@/components/social/social-page-parts";
import { useSocialWorkspace } from "@/components/social/social-workspace-context";
import { Button, buttonClass } from "@/components/ui/button";
import { FilterChip } from "@/components/ui/chip";
import { Field } from "@/components/ui/field";
import {
  AlertCircleIcon,
  CheckCircleIcon,
  ChevronRightIcon,
  CloseIcon,
  ExternalLinkIcon,
  PencilIcon,
  SendIcon,
} from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { TextareaField } from "@/components/ui/textarea-field";
import { EXTERNAL_LINK_PROPS, safeExternalUrl } from "@/lib/links";
import { SOCIAL_CHANNEL_ORDER, SOCIAL_CHANNELS_META } from "@/lib/social/nav";
import type { SocialChannelKey, SocialPlan } from "@/lib/social/types";

function extractPlanId(pathname: string): string {
  const match = pathname.match(/\/plans\/([^/]+)/);
  return match ? decodeURIComponent(match[1]) : "";
}

function formatDateRange(start: string, end: string): string {
  return `${start.slice(8, 10)}/${start.slice(5, 7)} – ${end.slice(8, 10)}/${end.slice(5, 7)}/${end.slice(0, 4)}`;
}

/** Figma 72:1168 — Social · Kế hoạch · Chi tiết (Cần sửa) · Desktop + mobile. */
export function SocialPlanDetailScreen() {
  const pathname = usePathname();
  const planId = extractPlanId(pathname);
  const { workspace, loading, error, unavailable, canApprove, refresh, updatePlan, submitPlan, reviewPlan } = useSocialWorkspace();

  const plan = useMemo(
    () => workspace?.plans.find((p) => p.id === planId) ?? null,
    [workspace, planId],
  );

  const planPosts = useMemo(
    () => (workspace?.posts ?? [])
      .filter((p) => p.plan_id === plan?.id)
      .sort((a, b) => `${a.scheduled_date} ${a.scheduled_time}`.localeCompare(`${b.scheduled_date} ${b.scheduled_time}`)),
    [workspace, plan],
  );

  const [editOpen, setEditOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [goal, setGoal] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [channels, setChannels] = useState<SocialChannelKey[]>([]);
  const [eventUrl, setEventUrl] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewNote, setReviewNote] = useState("");
  const [reviewError, setReviewError] = useState<string | null>(null);

  const openEdit = (p: SocialPlan) => {
    setTitle(p.title);
    setGoal(p.goal);
    setStartDate(p.start_date);
    setEndDate(p.end_date);
    setChannels(p.channels);
    setEventUrl(p.event_url ?? "");
    setEditOpen(true);
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!plan) return;
    setEditError(null);
    if (!title.trim()) {
      setEditError("Vui lòng nhập tên kế hoạch.");
      return;
    }
    if (channels.length === 0) {
      setEditError("Chọn ít nhất một kênh triển khai.");
      return;
    }
    if (endDate < startDate) {
      setEditError("Ngày kết thúc phải sau hoặc trùng ngày bắt đầu.");
      return;
    }
    setBusy(true);
    try {
      await updatePlan(plan.id, {
        title: title.trim(),
        goal: goal.trim(),
        start_date: startDate,
        end_date: endDate,
        channels,
        event_url: eventUrl.trim() || null,
      });
      setEditOpen(false);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : "Không thể cập nhật kế hoạch.");
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitForReview = async () => {
    if (!plan) return;
    setBusy(true);
    try {
      await submitPlan(plan.id);
    } finally {
      setBusy(false);
    }
  };

  const handleApprove = async () => {
    if (!plan) return;
    setBusy(true);
    try {
      await reviewPlan(plan.id, "approve", "");
    } finally {
      setBusy(false);
    }
  };

  const handleRequestChanges = async (e: FormEvent) => {
    e.preventDefault();
    if (!plan) return;
    if (!reviewNote.trim()) {
      setReviewError("Vui lòng nhập lý do cần sửa.");
      return;
    }
    setBusy(true);
    setReviewError(null);
    try {
      await reviewPlan(plan.id, "changes_requested", reviewNote.trim());
      setReviewNote("");
      setReviewOpen(false);
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : "Không thể gửi yêu cầu sửa.");
    } finally {
      setBusy(false);
    }
  };

  if (unavailable) return <SocialApiUnavailableState onRetry={() => void refresh("plans")} />;
  if (error) return <SocialErrorState title="Không tải được kế hoạch" message={error.message} onRetry={() => void refresh("plans")} />;
  if (loading || !workspace) return <SocialOverviewSkeleton />;

  if (!plan) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-lg border border-line-subtle bg-surface px-6 py-16 text-center">
        <p className="type-h4 text-fg">Không tìm thấy kế hoạch</p>
        <p className="type-body-s text-soft">Kế hoạch có thể đã bị xoá hoặc đường dẫn không đúng.</p>
        <SocialLink href="/social/plans" className={buttonClass("secondary", "s", "mt-2")}>
          Về danh sách kế hoạch
        </SocialLink>
      </div>
    );
  }

  const safeEvent = safeExternalUrl(plan.event_url ?? undefined, "");

  return (
    <>
      <SocialPageHeader
        breadcrumbs={[{ label: "Kế hoạch", href: "/social/plans" }, { label: plan.title }]}
        title={plan.title}
        meta={
          <>
            <SocialStatusBadge status={plan.status} />
            <span className="type-body-s text-soft">
              Tạo bởi {plan.owner.name} · {plan.created_at}
            </span>
          </>
        }
        actions={
          <>
            {(plan.status === "draft" || plan.status === "changes_requested") && (
              <>
                <Button variant="secondary" size="m" onClick={() => openEdit(plan)} disabled={busy}>
                  Sửa kế hoạch
                </Button>
                <Button variant="primary" size="m" onClick={() => void handleSubmitForReview()} disabled={busy}>
                  {plan.status === "changes_requested" ? "Gửi duyệt lại" : "Gửi duyệt"}
                </Button>
              </>
            )}
            {plan.status === "pending_review" && canApprove && (
              <>
                <Button variant="secondary" size="m" onClick={() => setReviewOpen(true)} disabled={busy}>
                  Yêu cầu sửa
                </Button>
                <Button variant="primary" size="m" onClick={() => void handleApprove()} disabled={busy}>
                  Duyệt kế hoạch
                </Button>
              </>
            )}
            {plan.status === "approved" && (
              <Button variant="secondary" size="m" onClick={() => openEdit(plan)} disabled={busy}>
                Sửa kế hoạch
              </Button>
            )}
          </>
        }
      />

      {/* Workflow stepper bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line-subtle bg-surface px-4 py-3">
        <span className="type-micro mr-1 text-dim">Quy trình</span>
        <span className="inline-flex items-center gap-1.5">
          <CheckCircleIcon size={14} className="text-success" />
          <SocialStatusBadge status="draft" />
        </span>
        <ChevronRightIcon size={14} className="text-dim" />
        <span className="inline-flex items-center gap-1.5">
          {plan.status !== "draft" && <CheckCircleIcon size={14} className="text-success" />}
          {plan.status === "draft" ? (
            <span className="type-micro inline-flex items-center gap-1.5 rounded-full border border-line-subtle bg-bg px-2.5 py-0.5 text-dim">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-dim" />
              Chờ duyệt
            </span>
          ) : (
            <SocialStatusBadge status="pending_review" />
          )}
        </span>
        {plan.status === "changes_requested" && (
          <>
            <ChevronRightIcon size={14} className="text-dim" />
            <span className="inline-flex items-center gap-1.5">
              <AlertCircleIcon size={14} className="text-danger" />
              <SocialStatusBadge status="changes_requested" />
            </span>
            <ChevronRightIcon size={14} className="text-dim" />
            <span className="type-micro inline-flex items-center gap-1.5 rounded-full border border-line-subtle bg-bg px-2.5 py-0.5 text-dim">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-[var(--warning)]" />
              Chờ duyệt
            </span>
          </>
        )}
        <span aria-hidden="true" className="type-micro text-dim">→</span>
        {plan.status === "approved" ? (
          <SocialStatusBadge status="approved" />
        ) : (
          <span className="type-micro inline-flex items-center gap-1.5 rounded-full border border-line-subtle bg-bg px-2.5 py-0.5 text-dim">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-success" />
            Đã duyệt
          </span>
        )}
      </div>

      {/* Reviewer feedback banner (when changes_requested) */}
      {plan.status === "changes_requested" && plan.review_feedback && (
        <div
          role="alert"
          className="flex flex-col gap-3 rounded-lg border border-danger/50 bg-[var(--danger-bg)] p-5"
        >
          <div className="flex flex-wrap items-center gap-2.5">
            <SocialAvatar initials={plan.review_feedback.by_initials} size={28} />
            <p className="type-label-s font-medium text-fg">
              {plan.review_feedback.by_name} · {plan.review_feedback.by_role} yêu cầu sửa
            </p>
            <span className="type-micro text-dim">{plan.review_feedback.at}</span>
          </div>
          <p className="type-body-m text-fg">{plan.review_feedback.note}</p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_340px]">
        <div className="flex min-w-0 flex-col gap-5">
          {/* Thông tin kế hoạch */}
          <section className="rounded-lg border border-line-subtle bg-surface p-5">
            <h2 className="type-h4 mb-3 text-fg">Thông tin kế hoạch</h2>
            <dl className="divide-y divide-line-subtle">
              <div className="grid grid-cols-1 gap-1.5 py-3 sm:grid-cols-[140px_1fr] sm:items-center">
                <dt className="type-micro text-dim">Mục tiêu</dt>
                <dd className="type-body-s text-fg">{plan.goal}</dd>
              </div>
              <div className="grid grid-cols-1 gap-1.5 py-3 sm:grid-cols-[140px_1fr] sm:items-center">
                <dt className="type-micro text-dim">Thời gian</dt>
                <dd className="type-body-s text-fg">
                  {formatDateRange(plan.start_date, plan.end_date)} · {planPosts.length} bài
                </dd>
              </div>
              <div className="grid grid-cols-1 gap-1.5 py-3 sm:grid-cols-[140px_1fr] sm:items-center">
                <dt className="type-micro text-dim">Kênh</dt>
                <dd className="flex flex-wrap gap-1.5">
                  {plan.channels.map((ch) => (
                    <SocialChannelChip key={ch} channel={ch} size="xs" />
                  ))}
                </dd>
              </div>
              <div className="grid grid-cols-1 gap-1.5 py-3 sm:grid-cols-[140px_1fr] sm:items-center">
                <dt className="type-micro text-dim">Phụ trách</dt>
                <dd className="flex items-center gap-2.5">
                  <SocialAvatar initials={plan.owner.initials} size={28} />
                  <span className="type-body-s text-fg">{plan.owner.name}</span>
                </dd>
              </div>
              <div className="grid grid-cols-1 gap-1.5 py-3 sm:grid-cols-[140px_1fr] sm:items-center">
                <dt className="type-micro text-dim">Thành viên</dt>
                <dd className="flex flex-wrap items-center gap-2.5">
                  <div className="flex -space-x-2">
                    {plan.members.map((m) => (
                      <SocialAvatar key={m.id} initials={m.initials} size={28} />
                    ))}
                  </div>
                  <span className="type-body-s text-soft">{plan.members.map((m) => m.name).join(", ")}</span>
                </dd>
              </div>
              {safeEvent && (
                <div className="grid grid-cols-1 gap-1.5 py-3 sm:grid-cols-[140px_1fr] sm:items-center">
                  <dt className="type-micro text-dim">Link sự kiện</dt>
                  <dd>
                    <a
                      href={safeEvent}
                      {...EXTERNAL_LINK_PROPS}
                      className="type-body-s inline-flex items-center gap-1.5 text-link hover:underline"
                    >
                      <span>{safeEvent.replace(/^https?:\/\//, "")}</span>
                      <ExternalLinkIcon size={14} />
                    </a>
                  </dd>
                </div>
              )}
            </dl>
          </section>

          {/* Bài thuộc kế hoạch */}
          <section className="rounded-lg border border-line-subtle bg-surface p-5">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <h2 className="type-h4 text-fg">Bài thuộc kế hoạch</h2>
                <span className="type-micro text-dim">{planPosts.length}</span>
              </div>
              <SocialLink
                href={`/social/posts/new?plan=${encodeURIComponent(plan.id)}`}
                className={buttonClass("secondary", "s")}
              >
                Thêm bài
              </SocialLink>
            </div>

            <div className="divide-y divide-line-subtle">
              {planPosts.length === 0 ? (
                <p className="type-body-s py-6 text-center text-dim">Chưa có bài đăng nào trong kế hoạch này.</p>
              ) : (
                planPosts.map((post) => (
                  <SocialLink
                    key={post.id}
                    href={`/social/posts/${post.id}`}
                    className="flex flex-col gap-2 py-3.5 transition-colors hover:bg-surface-hover/50 sm:flex-row sm:items-center sm:gap-3"
                  >
                    <span className="type-micro w-[112px] shrink-0 text-dim">
                      {post.scheduled_date.slice(8, 10)}/{post.scheduled_date.slice(5, 7)} · {post.scheduled_time}
                    </span>
                    <span className="type-label-s min-w-0 flex-1 font-medium text-fg">{post.title}</span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {post.channels.map((ch) => (
                        <SocialChannelChip key={ch} channel={ch} size="xs" />
                      ))}
                      <SocialStatusBadge status={post.status} />
                    </div>
                  </SocialLink>
                ))
              )}
            </div>
          </section>
        </div>

        <div className="flex flex-col gap-5">
          {/* Lịch sử duyệt */}
          <section className="rounded-lg border border-line-subtle bg-surface p-5">
            <h2 className="type-h4 mb-3 text-fg">Lịch sử duyệt</h2>
            <ul className="divide-y divide-line-subtle">
              {plan.events.map((ev) => (
                <li key={ev.id} className="flex items-start gap-2.5 py-3">
                  {ev.kind === "changes_requested" ? (
                    <AlertCircleIcon size={16} className="mt-0.5 shrink-0 text-danger" />
                  ) : ev.kind === "approved" ? (
                    <CheckCircleIcon size={16} className="mt-0.5 shrink-0 text-success" />
                  ) : ev.kind === "submitted" ? (
                    <SendIcon size={16} className="mt-0.5 shrink-0 text-soft" />
                  ) : (
                    <PencilIcon size={16} className="mt-0.5 shrink-0 text-dim" />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="type-label-s text-fg">{ev.summary}</p>
                    <p className="type-micro mt-0.5 text-dim">{ev.at}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          {/* Sau khi được duyệt */}
          <section className="rounded-lg border border-line-subtle bg-surface p-5">
            <h2 className="type-h4 mb-2 text-fg">Sau khi được duyệt</h2>
            <p className="type-body-s text-soft">
              Agent Lên lịch xếp các bài vào khung giờ đã chốt trong kế hoạch. Agent Đăng bài chỉ đăng bài ở trạng thái “Đã lên lịch”. Bài của kế hoạch chưa duyệt không bao giờ được đăng.
            </p>
          </section>
        </div>
      </div>

      {/* Edit plan drawer */}
      <Sheet open={editOpen} onClose={() => setEditOpen(false)} label="Sửa kế hoạch" variant="responsive">
        <form onSubmit={handleSaveEdit} className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-line-subtle px-6 py-4">
            <h2 className="type-h4 text-fg">Sửa kế hoạch</h2>
            <button
              type="button"
              onClick={() => setEditOpen(false)}
              aria-label="Đóng"
              className="rounded-sm p-1.5 text-soft hover:bg-surface-hover hover:text-fg"
            >
              <CloseIcon size={18} />
            </button>
          </div>
          <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
            <Field label="Tên kế hoạch" value={title} onChange={(e) => setTitle(e.target.value)} data-autofocus="" />
            <TextareaField label="Mục tiêu" value={goal} onChange={(e) => setGoal(e.target.value)} />
            <div className="grid grid-cols-2 gap-3">
              <Field label="Ngày bắt đầu" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              <Field label="Ngày kết thúc" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
            <div className="flex flex-col gap-2">
              <span className="type-label-s text-soft">Kênh</span>
              <div className="flex flex-wrap gap-2">
                {SOCIAL_CHANNEL_ORDER.map((ch) => (
                  <FilterChip
                    key={ch}
                    selected={channels.includes(ch)}
                    onClick={() =>
                      setChannels((prev) => (prev.includes(ch) ? prev.filter((c) => c !== ch) : [...prev, ch]))
                    }
                  >
                    {SOCIAL_CHANNELS_META[ch].label}
                  </FilterChip>
                ))}
              </div>
            </div>
            <Field label="Link sự kiện" value={eventUrl} onChange={(e) => setEventUrl(e.target.value)} />
            {editError && <p role="alert" className="type-body-s text-danger">{editError}</p>}
          </div>
          <div className="flex justify-end gap-2.5 border-t border-line-subtle px-6 py-4">
            <Button variant="ghost" size="s" onClick={() => setEditOpen(false)}>Huỷ</Button>
            <Button type="submit" variant="primary" size="s" disabled={busy}>Lưu thay đổi</Button>
          </div>
        </form>
      </Sheet>

      {/* Request changes confirm dialog */}
      <Sheet open={reviewOpen} onClose={() => setReviewOpen(false)} label="Yêu cầu sửa kế hoạch" variant="confirm" bottomOnMobile>
        <form onSubmit={handleRequestChanges} className="flex flex-col gap-4 p-6">
          <h2 className="type-h4 text-fg">Yêu cầu sửa kế hoạch</h2>
          <TextareaField
            label="Ghi chú cho người soạn"
            placeholder="Nêu rõ điểm cần điều chỉnh về lịch đăng, kênh hoặc nội dung..."
            value={reviewNote}
            onChange={(e) => setReviewNote(e.target.value)}
            error={reviewError ?? undefined}
            data-autofocus=""
          />
          <div className="flex justify-end gap-2.5">
            <Button variant="ghost" size="s" onClick={() => setReviewOpen(false)}>Huỷ</Button>
            <Button type="submit" variant="danger" size="s" disabled={busy}>Gửi yêu cầu sửa</Button>
          </div>
        </form>
      </Sheet>
    </>
  );
}
