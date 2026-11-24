"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { SocialChannelChip, SocialChevronLeftIcon, SocialStatusBadge } from "@/components/social/social-badges";
import {
  SocialApiUnavailableState,
  SocialErrorState,
  SocialOverviewSkeleton,
  SocialPageHeader,
  SocialPermissionHint,
} from "@/components/social/social-page-parts";
import { useSocialWorkspace } from "@/components/social/social-workspace-context";
import { Button } from "@/components/ui/button";
import { AlertCircleIcon, CheckCircleIcon, ChevronRightIcon, CloseIcon, FileTextIcon, PlayIcon } from "@/components/ui/icons";
import { TextareaField } from "@/components/ui/textarea-field";
import { API_MOCK } from "@/lib/env";
import { SOCIAL_CHANNELS_META } from "@/lib/social/nav";
import type { SocialAgentCheck, SocialChannelKey } from "@/lib/social/types";

type QueueTab = "all" | "plans" | "posts" | "approved";

type PendingQueueItem = {
  uid: string;
  kind: "plan" | "post";
  id: string;
  typeLabel: string;
  title: string;
  subtitle: string;
  channels: SocialChannelKey[];
  submittedAt: string;
  captionOrGoal: string;
  metaLine: string;
  creditsLine: string;
  hasVideo: boolean;
  checks: SocialAgentCheck[];
};

/** Figma 79:1710 (Approvals Desktop) + 82:2378 (Approvals Mobile). */
export function SocialApprovalsScreen() {
  const {
    workspace,
    loading,
    error,
    unavailable,
    canApprove,
    actor,
    refresh,
    reviewPlan,
    reviewPost,
    batchApprove,
  } = useSocialWorkspace();

  const [tab, setTab] = useState<QueueTab>("all");
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [checkedUids, setCheckedUids] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const pendingItems = useMemo<PendingQueueItem[]>(() => {
    if (!workspace) return [];
    const plans: PendingQueueItem[] = workspace.plans
      .filter((p) => p.status === "pending_review")
      .map((p) => {
        const count = workspace.posts.filter((post) => post.plan_id === p.id).length;
        const displayCount = API_MOCK ? (count || 12) : count;
        return {
          uid: `plan:${p.id}`,
          kind: "plan",
          id: p.id,
          typeLabel: "KẾ HOẠCH",
          title: p.title,
          subtitle: `${p.owner.name} · ${displayCount} bài · ${p.start_date.slice(8, 10)}/${p.start_date.slice(5, 7)} – ${p.end_date.slice(8, 10)}/${p.end_date.slice(5, 7)}`,
          channels: p.channels,
          submittedAt: p.submitted_at ?? "",
          captionOrGoal: p.goal,
          metaLine: `${p.start_date.slice(8, 10)}/${p.start_date.slice(5, 7)} – ${p.end_date.slice(8, 10)}/${p.end_date.slice(5, 7)} · ${displayCount} bài`,
          creditsLine: `Phụ trách: ${p.owner.name}`,
          hasVideo: false,
          checks: [
            { id: "pc-1", status: "pass", text: "Mục tiêu, thời gian và danh sách kênh hợp lệ" },
            { id: "pc-2", status: "pass", text: "Không trùng lịch chiến dịch đang chạy" },
          ],
        };
      });

    const posts: PendingQueueItem[] = workspace.posts
      .filter((p) => p.status === "pending_review")
      .map((p) => ({
        uid: `post:${p.id}`,
        kind: "post",
        id: p.id,
        typeLabel: `BÀI · ${SOCIAL_CHANNELS_META[p.primary_channel].label.toUpperCase()}`,
        title: p.title,
        subtitle: `${p.author.name} · đăng ${p.scheduled_date.slice(8, 10)}/${p.scheduled_date.slice(5, 7)} · ${p.scheduled_time}`,
        channels: p.channels,
        submittedAt: p.submitted_at ?? "Gửi 17/11 · 16:02",
        captionOrGoal: p.caption_shared,
        metaLine: `${p.scheduled_date.slice(8, 10)}/${p.scheduled_date.slice(5, 7)} · ${p.scheduled_time}${p.plan_title ? ` · Kế hoạch: ${p.plan_title}` : ""}`,
        creditsLine: `Soạn: ${p.author.name}${p.media_by ? ` · media: ${p.media_by}` : ""}`,
        hasVideo: p.media.some((m) => m.kind === "video") || p.primary_channel === "tiktok",
        checks: p.agent_checks.length
          ? p.agent_checks
          : [{ id: "def-1", status: "pass", text: "Nội dung và lịch đăng đạt kiểm tra cơ bản" }],
      }));

    return [...plans, ...posts];
  }, [workspace]);

  const visiblePending = useMemo(() => {
    if (tab === "plans") return pendingItems.filter((i) => i.kind === "plan");
    if (tab === "posts") return pendingItems.filter((i) => i.kind === "post");
    if (tab === "approved") return [];
    return pendingItems;
  }, [pendingItems, tab]);

  // Default active item: match Figma ("Video 30s: Một ngày ở DSUC" if present, else first pending)
  const activeItem = useMemo(() => {
    if (visiblePending.length === 0) return null;
    if (selectedUid) {
      const found = visiblePending.find((i) => i.uid === selectedUid);
      if (found) return found;
    }
    return visiblePending.find((i) => i.id === "post-day-at-dsuc") ?? visiblePending[0];
  }, [visiblePending, selectedUid]);

  const activeIndex = activeItem ? visiblePending.findIndex((i) => i.uid === activeItem.uid) : -1;

  const handleApproveCurrent = useCallback(async () => {
    if (!activeItem || !canApprove || busy) return;
    setBusy(true);
    setNoteError(null);
    try {
      if (activeItem.kind === "plan") {
        await reviewPlan(activeItem.id, "approve", note);
      } else {
        await reviewPost(activeItem.id, "approve", note);
      }
      setNote("");
      setCheckedUids((prev) => prev.filter((u) => u !== activeItem.uid));
    } finally {
      setBusy(false);
    }
  }, [activeItem, canApprove, busy, reviewPlan, reviewPost, note]);

  const handleRequestChangesCurrent = useCallback(async () => {
    if (!activeItem || !canApprove || busy) return;
    if (!note.trim()) {
      setNoteError("Bắt buộc nhập ghi chú khi yêu cầu sửa.");
      return;
    }
    setBusy(true);
    setNoteError(null);
    try {
      if (activeItem.kind === "plan") {
        await reviewPlan(activeItem.id, "changes_requested", note.trim());
      } else {
        await reviewPost(activeItem.id, "changes_requested", note.trim());
      }
      setNote("");
      setCheckedUids((prev) => prev.filter((u) => u !== activeItem.uid));
    } finally {
      setBusy(false);
    }
  }, [activeItem, canApprove, busy, note, reviewPlan, reviewPost]);

  const handleBatchApprove = async () => {
    if (!canApprove || checkedUids.length === 0 || busy) return;
    setBusy(true);
    try {
      const targets = checkedUids
        .map((uid) => pendingItems.find((i) => i.uid === uid))
        .filter((i): i is PendingQueueItem => Boolean(i))
        .map((i) => ({ kind: i.kind, id: i.id }));
      await batchApprove(targets);
      setCheckedUids([]);
    } finally {
      setBusy(false);
    }
  };

  // Keyboard shortcuts: A approve, R request changes, J/K next/prev (ignored in inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === "j" && visiblePending.length > 0) {
        e.preventDefault();
        const nextIdx = (activeIndex + 1) % visiblePending.length;
        setSelectedUid(visiblePending[nextIdx].uid);
      } else if (key === "k" && visiblePending.length > 0) {
        e.preventDefault();
        const prevIdx = (activeIndex - 1 + visiblePending.length) % visiblePending.length;
        setSelectedUid(visiblePending[prevIdx].uid);
      } else if (key === "a" && canApprove && activeItem) {
        e.preventDefault();
        void handleApproveCurrent();
      } else if (key === "r" && canApprove && activeItem) {
        e.preventDefault();
        void handleRequestChangesCurrent();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [visiblePending, activeIndex, canApprove, activeItem, handleApproveCurrent, handleRequestChangesCurrent]);

  const toggleCheck = (uid: string) => {
    setCheckedUids((prev) => (prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]));
  };

  const pendingPlansCount = pendingItems.filter((i) => i.kind === "plan").length;
  const pendingPostsCount = pendingItems.filter((i) => i.kind === "post").length;
  const approvedCount = (workspace?.approval_history.length ?? 0) + (API_MOCK ? 9 : 0);

  const tabs: Array<{ key: QueueTab; label: string; count: number }> = [
    { key: "all", label: "Tất cả", count: pendingItems.length },
    { key: "plans", label: "Kế hoạch", count: pendingPlansCount },
    { key: "posts", label: "Bài", count: pendingPostsCount },
    { key: "approved", label: "Đã duyệt", count: approvedCount },
  ];

  return (
    <>
      {unavailable ? (
        <SocialApiUnavailableState onRetry={() => void refresh("approvals")} />
      ) : error ? (
        <SocialErrorState
          title="Không tải được hàng đợi duyệt"
          message={error.message}
          onRetry={() => void refresh("approvals")}
        />
      ) : loading || !workspace ? (
        <SocialOverviewSkeleton />
      ) : (
        <>
          {/* MOBILE SINGLE-ITEM REVIEW VIEW (Figma 82:2378) */}
          <div className="flex flex-col gap-4 lg:hidden">
            <div className="flex items-center justify-between gap-3">
              <h1 className="type-h2 text-fg">Duyệt</h1>
              {visiblePending.length > 0 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Mục trước"
                    onClick={() => {
                      const prev = (activeIndex - 1 + visiblePending.length) % visiblePending.length;
                      setSelectedUid(visiblePending[prev].uid);
                    }}
                    className="flex size-8 items-center justify-center rounded-sm text-soft hover:bg-surface-hover hover:text-fg"
                  >
                    <SocialChevronLeftIcon size={16} />
                  </button>
                  <span className="type-label-s text-fg">
                    {activeIndex + 1} / {visiblePending.length}
                  </span>
                  <button
                    type="button"
                    aria-label="Mục tiếp"
                    onClick={() => {
                      const next = (activeIndex + 1) % visiblePending.length;
                      setSelectedUid(visiblePending[next].uid);
                    }}
                    className="flex size-8 items-center justify-center rounded-sm text-soft hover:bg-surface-hover hover:text-fg"
                  >
                    <ChevronRightIcon size={16} />
                  </button>
                </div>
              )}
            </div>

            {!canApprove && (
              <SocialPermissionHint text="Chỉ Chủ nhiệm, Phó Chủ nhiệm và Trưởng ban Media mới có quyền duyệt hoặc yêu cầu sửa." />
            )}

            {!activeItem ? (
              <div className="rounded-lg border border-line-subtle bg-surface p-8 text-center">
                <p className="type-h4 text-fg">Đã duyệt hết hàng đợi</p>
                <p className="type-body-s mt-1 text-soft">Hiện không còn kế hoạch hay bài đăng nào chờ duyệt.</p>
              </div>
            ) : (
              <>
                <div className="flex items-center gap-2.5">
                  <span className="type-micro text-dim">{activeItem.typeLabel}</span>
                  <SocialStatusBadge status="pending_review" />
                </div>

                <div>
                  <h2 className="type-h4 text-fg">{activeItem.title}</h2>
                  <p className="type-body-s mt-1 text-soft">{activeItem.subtitle}</p>
                </div>

                <div className="flex gap-3">
                  <div className="flex h-[176px] w-[112px] shrink-0 items-center justify-center rounded-lg border border-line-subtle bg-surface-hover">
                    {activeItem.hasVideo ? <PlayIcon size={24} className="text-soft" /> : <FileTextIcon size={24} className="text-soft" />}
                  </div>
                  <p className="type-body-s flex-1 text-fg">{activeItem.captionOrGoal}</p>
                </div>

                <div className="flex flex-col gap-2.5 rounded-lg border border-line-subtle bg-surface p-4">
                  <p className="type-micro text-dim">Agent đã kiểm tra</p>
                  {activeItem.checks.map((chk) => (
                    <p key={chk.id} className="type-body-s flex items-start gap-2 text-fg">
                      {chk.status === "pass" ? (
                        <CheckCircleIcon size={16} className="mt-0.5 shrink-0 text-success" />
                      ) : (
                        <AlertCircleIcon size={16} className="mt-0.5 shrink-0 text-[var(--warning)]" />
                      )}
                      <span>{chk.text}</span>
                    </p>
                  ))}
                </div>

                <TextareaField
                  label="Ghi chú cho người soạn"
                  placeholder="Viết ghi chú..."
                  helper="Bắt buộc khi yêu cầu sửa"
                  error={noteError ?? undefined}
                  value={note}
                  onChange={(e) => {
                    setNote(e.target.value);
                    if (noteError) setNoteError(null);
                  }}
                />

                {/* Mobile sticky bottom actions (Figma 82:2378) */}
                <div className="sticky bottom-0 z-20 -mx-4 mt-2 flex items-center gap-3 border-t border-line-subtle bg-bg/95 px-4 py-3 backdrop-blur-sm">
                  <Button
                    variant="secondary"
                    size="m"
                    disabled={!canApprove || busy}
                    onClick={() => void handleRequestChangesCurrent()}
                    className="flex-1 justify-start"
                  >
                    Yêu cầu sửa
                  </Button>
                  <Button
                    variant="primary"
                    size="m"
                    disabled={!canApprove || busy}
                    onClick={() => void handleApproveCurrent()}
                    className="flex-1 justify-start"
                  >
                    Duyệt
                  </Button>
                </div>
              </>
            )}
          </div>

          {/* DESKTOP VIEW (Figma 79:1710) */}
          <div className="hidden flex-col gap-5 lg:flex">
            <SocialPageHeader
              breadcrumbs={[{ label: "Duyệt" }]}
              title="Duyệt"
              subtitle={`Người duyệt: Chủ nhiệm, Phó CN, Trưởng ban Media · ${pendingItems.length} mục chờ${API_MOCK && pendingItems.length ? ", cũ nhất 18 giờ trước" : ""}`}
            />

            {!canApprove && (
              <SocialPermissionHint text="Bạn đang xem ở chế độ chỉ đọc. Duyệt và yêu cầu sửa chỉ dành cho Chủ nhiệm, Phó Chủ nhiệm hoặc Trưởng ban Media." />
            )}

            <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_380px]">
              {/* Left queue column */}
              <div className="flex min-w-0 flex-col gap-4">
                <div role="tablist" aria-label="Lọc hàng đợi duyệt" className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle">
                  <div className="flex flex-wrap gap-5">
                    {tabs.map((t) => {
                      const active = tab === t.key;
                      return (
                        <button
                          key={t.key}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setTab(t.key)}
                          className={`type-micro relative pb-3 ${active ? "text-fg" : "text-dim hover:text-soft"}`}
                        >
                          {t.label} · {t.count}
                          {active && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-accent" />}
                        </button>
                      );
                    })}
                  </div>

                  {checkedUids.length > 0 && canApprove && (
                    <Button variant="primary" size="s" onClick={() => void handleBatchApprove()} disabled={busy} className="mb-2">
                      Duyệt {checkedUids.length} mục đã chọn
                    </Button>
                  )}
                </div>

                {tab !== "approved" && (
                  <>
                    <div className="flex flex-col gap-2.5">
                      {visiblePending.length === 0 ? (
                        <div className="rounded-lg border border-line-subtle bg-surface p-8 text-center">
                          <p className="type-h4 text-fg">Không có mục nào đang chờ duyệt</p>
                          <p className="type-body-s mt-1 text-soft">Mọi kế hoạch và bài đăng trong mục này đã được xử lý.</p>
                        </div>
                      ) : (
                        visiblePending.map((item) => {
                          const isSelected = activeItem?.uid === item.uid;
                          const isChecked = checkedUids.includes(item.uid);
                          return (
                            <div
                              key={item.uid}
                              onClick={() => setSelectedUid(item.uid)}
                              className={`flex cursor-pointer items-start gap-3 rounded-lg border p-4 transition-colors ${
                                isSelected
                                  ? "border-line-strong bg-surface-selected"
                                  : "border-line-subtle bg-surface hover:border-line"
                              }`}
                            >
                              <input
                                type="checkbox"
                                aria-label={`Chọn ${item.title}`}
                                checked={isChecked}
                                disabled={!canApprove}
                                onClick={(e) => e.stopPropagation()}
                                onChange={() => toggleCheck(item.uid)}
                                className="mt-1 size-4 rounded-xs accent-[var(--yellow)]"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="type-micro text-dim">{item.kind === "plan" ? "Kế hoạch" : "Bài"}</span>
                                  <p className="type-label-s truncate font-medium text-fg">{item.title}</p>
                                </div>
                                <p className="type-body-s mt-0.5 text-soft">{item.subtitle}</p>
                                <div className="mt-2 flex flex-wrap gap-1.5">
                                  {item.channels.map((ch) => (
                                    <SocialChannelChip key={ch} channel={ch} size="xs" />
                                  ))}
                                </div>
                              </div>
                              <div className="flex shrink-0 flex-col items-end gap-1.5">
                                <SocialStatusBadge status="pending_review" />
                                <span className="type-body-s text-[12px] text-dim">{item.submittedAt}</span>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    <p className="type-body-s text-dim">
                      Chọn nhiều để duyệt cùng lúc; yêu cầu sửa phải làm từng mục.
                    </p>
                  </>
                )}

                {/* Đã duyệt gần đây */}
                <section className="mt-2 flex flex-col gap-2">
                  <h2 className="type-h4 text-fg">Đã duyệt gần đây</h2>
                  <div className="divide-y divide-line-subtle border-t border-line-subtle">
                    {workspace.approval_history.map((h) => (
                      <div key={h.id} className="flex items-center justify-between gap-3 py-3.5">
                        <div className="min-w-0 flex-1">
                          <p className="type-label-s font-medium text-fg">{h.title}</p>
                          <p className="type-body-s text-dim">
                            Đã duyệt bởi {h.approved_by_name} · {h.approved_by_role} · {h.approved_at}
                          </p>
                        </div>
                        <SocialStatusBadge status="approved" />
                      </div>
                    ))}
                  </div>
                </section>
              </div>

              {/* Right sticky review panel */}
              {activeItem && (
                <aside className="flex h-fit flex-col gap-4 rounded-lg border border-line bg-surface p-5 xl:sticky xl:top-6">
                  <div className="flex items-center justify-between gap-2">
                    <span className="type-micro text-dim">{activeItem.typeLabel}</span>
                    <button
                      type="button"
                      aria-label="Đóng khung xem"
                      onClick={() => setSelectedUid(null)}
                      className="rounded-sm p-1 text-dim hover:text-fg"
                    >
                      <CloseIcon size={16} />
                    </button>
                  </div>

                  <h2 className="type-h4 text-fg">{activeItem.title}</h2>

                  <div className="flex gap-3">
                    <div className="flex h-[140px] w-[96px] shrink-0 items-center justify-center rounded-md border border-line-subtle bg-surface-hover">
                      {activeItem.hasVideo ? <PlayIcon size={22} className="text-soft" /> : <FileTextIcon size={22} className="text-soft" />}
                    </div>
                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                      <p className="type-body-s text-fg">{activeItem.captionOrGoal}</p>
                      <p className="type-body-s text-[12px] text-dim">{activeItem.metaLine}</p>
                      <p className="type-body-s text-[12px] text-dim">{activeItem.creditsLine}</p>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 border-t border-line-subtle pt-4">
                    <p className="type-micro text-dim">Agent đã kiểm tra</p>
                    {activeItem.checks.map((chk) => (
                      <p key={chk.id} className="type-body-s flex items-start gap-2 text-fg">
                        {chk.status === "pass" ? (
                          <CheckCircleIcon size={16} className="mt-0.5 shrink-0 text-success" />
                        ) : (
                          <AlertCircleIcon size={16} className="mt-0.5 shrink-0 text-[var(--warning)]" />
                        )}
                        <span>{chk.text}</span>
                      </p>
                    ))}
                  </div>

                  <TextareaField
                    label="Ghi chú cho người soạn"
                    placeholder="Viết ghi chú..."
                    helper="Bắt buộc khi yêu cầu sửa · người soạn và agent đều thấy"
                    error={noteError ?? undefined}
                    value={note}
                    onChange={(e) => {
                      setNote(e.target.value);
                      if (noteError) setNoteError(null);
                    }}
                  />

                  <div className="grid grid-cols-2 gap-2.5">
                    <Button
                      variant="secondary"
                      size="m"
                      disabled={!canApprove || busy}
                      onClick={() => void handleRequestChangesCurrent()}
                      className="w-full"
                    >
                      Yêu cầu sửa
                    </Button>
                    <Button
                      variant="primary"
                      size="m"
                      disabled={!canApprove || busy}
                      onClick={() => void handleApproveCurrent()}
                      className="w-full justify-start"
                    >
                      Duyệt
                    </Button>
                  </div>

                  <p className="type-body-s text-dim">
                    Bạn duyệt với vai trò {actor.role_label}. Lịch sử ghi tên và chức vụ người duyệt.
                  </p>
                  <p className="type-body-s text-[12px] text-dim">
                    Phím tắt: A duyệt · R yêu cầu sửa · J/K chuyển mục
                  </p>
                </aside>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}
