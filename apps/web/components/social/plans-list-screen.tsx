"use client";

import { useMemo, useState, type FormEvent } from "react";
import { SocialAvatar, SocialChannelChip, SocialFilterIcon, SocialStatusBadge } from "@/components/social/social-badges";
import { SocialLink } from "@/components/social/social-link";
import {
  SocialApiUnavailableState,
  SocialErrorState,
  SocialOverviewSkeleton,
  SocialPageHeader,
} from "@/components/social/social-page-parts";
import { useSocialWorkspace } from "@/components/social/social-workspace-context";
import { Button } from "@/components/ui/button";
import { FilterChip } from "@/components/ui/chip";
import { Field } from "@/components/ui/field";
import { CloseIcon, InfoIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { TextareaField } from "@/components/ui/textarea-field";
import { SOCIAL_CHANNEL_ORDER, SOCIAL_CHANNELS_META } from "@/lib/social/nav";
import type { SocialChannelKey, SocialPlanStatus } from "@/lib/social/types";

type StatusTab = "all" | SocialPlanStatus;
type SortKey = "start_date" | "title" | "posts";

function formatDateRange(start: string, end: string): string {
  const s = `${start.slice(8, 10)}/${start.slice(5, 7)}`;
  const e = `${end.slice(8, 10)}/${end.slice(5, 7)}/${end.slice(0, 4)}`;
  return `${s} – ${e}`;
}

/** Figma 72:855 — Social · Kế hoạch · Danh sách · Desktop + responsive mobile. */
export function SocialPlansListScreen() {
  const { workspace, loading, error, unavailable, refresh, createPlan } = useSocialWorkspace();
  const [statusTab, setStatusTab] = useState<StatusTab>("all");
  const [channelFilter, setChannelFilter] = useState<SocialChannelKey | "all">("all");
  const [sortBy, setSortBy] = useState<SortKey>("start_date");
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Create plan form state
  const [title, setTitle] = useState("");
  const [goal, setGoal] = useState("");
  const [startDate, setStartDate] = useState("2026-11-25");
  const [endDate, setEndDate] = useState("2026-12-15");
  const [eventUrl, setEventUrl] = useState("");
  const [selectedChannels, setSelectedChannels] = useState<SocialChannelKey[]>(["facebook", "instagram"]);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const postCountByPlan = useMemo(() => {
    const map = new Map<string, number>();
    for (const post of workspace?.posts ?? []) {
      if (post.plan_id) map.set(post.plan_id, (map.get(post.plan_id) ?? 0) + 1);
    }
    return map;
  }, [workspace]);

  const counts = useMemo(() => {
    const plans = workspace?.plans ?? [];
    return {
      all: plans.length,
      draft: plans.filter((p) => p.status === "draft").length,
      pending_review: plans.filter((p) => p.status === "pending_review").length,
      approved: plans.filter((p) => p.status === "approved").length,
      changes_requested: plans.filter((p) => p.status === "changes_requested").length,
    };
  }, [workspace]);

  const filteredPlans = useMemo(() => {
    const plans = (workspace?.plans ?? []).filter((plan) => {
      if (statusTab !== "all" && plan.status !== statusTab) return false;
      if (channelFilter !== "all" && !plan.channels.includes(channelFilter)) return false;
      return true;
    });
    return [...plans].sort((a, b) => {
      if (sortBy === "title") return a.title.localeCompare(b.title, "vi");
      if (sortBy === "posts") return (postCountByPlan.get(b.id) ?? 0) - (postCountByPlan.get(a.id) ?? 0);
      return a.start_date.localeCompare(b.start_date);
    });
  }, [workspace, statusTab, channelFilter, sortBy, postCountByPlan]);

  const toggleChannel = (ch: SocialChannelKey) => {
    setSelectedChannels((prev) => (prev.includes(ch) ? prev.filter((c) => c !== ch) : [...prev, ch]));
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!title.trim()) {
      setFormError("Vui lòng nhập tên kế hoạch.");
      return;
    }
    if (selectedChannels.length === 0) {
      setFormError("Chọn ít nhất một kênh triển khai.");
      return;
    }
    setSaving(true);
    try {
      await createPlan({
        title: title.trim(),
        goal: goal.trim(),
        start_date: startDate,
        end_date: endDate,
        channels: selectedChannels,
        event_url: eventUrl.trim() || null,
      });
      setTitle("");
      setGoal("");
      setEventUrl("");
      setDrawerOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Không thể tạo kế hoạch.");
    } finally {
      setSaving(false);
    }
  };

  const tabs: Array<{ key: StatusTab; label: string; count: number }> = [
    { key: "all", label: "Tất cả", count: counts.all },
    { key: "draft", label: "Nháp", count: counts.draft },
    { key: "pending_review", label: "Chờ duyệt", count: counts.pending_review },
    { key: "approved", label: "Đã duyệt", count: counts.approved },
    { key: "changes_requested", label: "Cần sửa", count: counts.changes_requested },
  ];

  return (
    <>
      <SocialPageHeader
        breadcrumbs={[{ label: "Kế hoạch" }]}
        title="Kế hoạch & Chiến dịch"
        subtitle="Ban Media lập kế hoạch; Chủ nhiệm, Phó CN hoặc Trưởng ban Media duyệt trước khi agent được xếp lịch."
        actions={
          <Button variant="primary" size="m" onClick={() => setDrawerOpen(true)}>
            Tạo kế hoạch
          </Button>
        }
      />

      {unavailable ? (
        <SocialApiUnavailableState onRetry={() => void refresh("plans")} />
      ) : error ? (
        <SocialErrorState
          title="Không tải được danh sách kế hoạch"
          message={error.message}
          onRetry={() => void refresh("plans")}
        />
      ) : loading || !workspace ? (
        <SocialOverviewSkeleton />
      ) : (
        <>
          {/* Status tabs */}
          <div role="tablist" aria-label="Lọc theo trạng thái kế hoạch" className="flex flex-wrap items-center gap-5 border-b border-line-subtle">
            {tabs.map((tab) => {
              const active = statusTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStatusTab(tab.key)}
                  className={`type-micro relative pb-3 transition-colors ${
                    active ? "text-fg" : "text-dim hover:text-soft"
                  }`}
                >
                  {tab.label} · {tab.count}
                  {active && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-accent" />}
                </button>
              );
            })}
          </div>

          {/* Filter & sort bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="type-micro inline-flex items-center gap-1.5 text-dim">
                <SocialFilterIcon size={14} />
                Kênh
              </span>
              <FilterChip selected={channelFilter === "all"} onClick={() => setChannelFilter("all")}>
                Tất cả
              </FilterChip>
              {SOCIAL_CHANNEL_ORDER.map((ch) => (
                <FilterChip
                  key={ch}
                  selected={channelFilter === ch}
                  onClick={() => setChannelFilter(channelFilter === ch ? "all" : ch)}
                >
                  {SOCIAL_CHANNELS_META[ch].label}
                </FilterChip>
              ))}
            </div>

            <label className="type-label-s inline-flex items-center gap-2 text-soft">
              <span className="sr-only">Sắp xếp kế hoạch</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortKey)}
                className="type-label-s rounded-md border border-line-subtle bg-surface px-3 py-1.5 text-soft outline-none focus-visible:border-accent focus-visible:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)]"
              >
                <option value="start_date">Sắp xếp: Ngày bắt đầu</option>
                <option value="title">Sắp xếp: Tên kế hoạch</option>
                <option value="posts">Sắp xếp: Số bài</option>
              </select>
            </label>
          </div>

          {/* Desktop table */}
          <div className="hidden overflow-x-auto rounded-lg border border-line-subtle bg-surface md:block">
            <table className="w-full min-w-[760px] border-collapse text-left">
              <thead>
                <tr className="border-b border-line-subtle bg-surface-hover/50">
                  <th className="type-micro px-5 py-3 text-dim">Kế hoạch</th>
                  <th className="type-micro px-4 py-3 text-dim">Thời gian</th>
                  <th className="type-micro px-4 py-3 text-dim">Kênh</th>
                  <th className="type-micro px-4 py-3 text-dim">Phụ trách</th>
                  <th className="type-micro px-5 py-3 text-dim">Trạng thái</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-subtle">
                {filteredPlans.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="type-body-s px-5 py-10 text-center text-dim">
                      Không có kế hoạch nào khớp bộ lọc hiện tại.
                    </td>
                  </tr>
                ) : (
                  filteredPlans.map((plan) => {
                    const postCount = postCountByPlan.get(plan.id) ?? 0;
                    const visibleChannels = plan.channels.slice(0, 2);
                    const overflow = plan.channels.length - visibleChannels.length;
                    return (
                      <tr key={plan.id} className="transition-colors hover:bg-surface-hover/50">
                        <td className="px-5 py-4">
                          <SocialLink href={`/social/plans/${plan.id}`} className="group block">
                            <p className="type-label-s font-medium text-fg group-hover:text-accent">{plan.title}</p>
                            <p className="type-body-s text-dim">
                              {plan.goal} · {postCount} bài
                            </p>
                          </SocialLink>
                        </td>
                        <td className="type-body-s px-4 py-4 whitespace-nowrap text-soft">
                          {formatDateRange(plan.start_date, plan.end_date)}
                        </td>
                        <td className="px-4 py-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {visibleChannels.map((ch) => (
                              <SocialChannelChip key={ch} channel={ch} size="xs" />
                            ))}
                            {overflow > 0 && <span className="type-label-s text-dim">+{overflow}</span>}
                          </div>
                        </td>
                        <td className="px-4 py-4">
                          <div className="flex items-center gap-2.5">
                            <SocialAvatar initials={plan.owner.initials} size={28} />
                            <span className="type-body-s text-fg">{plan.owner.name}</span>
                          </div>
                        </td>
                        <td className="px-5 py-4">
                          <SocialStatusBadge status={plan.status} />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="flex flex-col gap-3 md:hidden">
            {filteredPlans.length === 0 ? (
              <p className="type-body-s rounded-lg border border-line-subtle bg-surface p-6 text-center text-dim">
                Không có kế hoạch nào khớp bộ lọc.
              </p>
            ) : (
              filteredPlans.map((plan) => {
                const postCount = postCountByPlan.get(plan.id) ?? 0;
                return (
                  <SocialLink
                    key={plan.id}
                    href={`/social/plans/${plan.id}`}
                    className="flex flex-col gap-2.5 rounded-lg border border-line-subtle bg-surface p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="type-label-s font-medium text-fg">{plan.title}</p>
                      <SocialStatusBadge status={plan.status} />
                    </div>
                    <p className="type-body-s text-dim">
                      {plan.goal} · {postCount} bài
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {plan.channels.map((ch) => (
                        <SocialChannelChip key={ch} channel={ch} size="xs" />
                      ))}
                    </div>
                    <div className="flex items-center justify-between pt-1 text-dim">
                      <span className="type-micro">{formatDateRange(plan.start_date, plan.end_date)}</span>
                      <span className="type-label-s text-soft">{plan.owner.name}</span>
                    </div>
                  </SocialLink>
                );
              })
            )}
          </div>

          <p className="type-body-s flex items-center gap-2 text-dim">
            <InfoIcon size={16} className="shrink-0" />
            <span>Chỉ kế hoạch “Đã duyệt” mới được agent Lên lịch xếp bài vào lịch đăng.</span>
          </p>
        </>
      )}

      {/* Create plan drawer */}
      <Sheet open={drawerOpen} onClose={() => setDrawerOpen(false)} label="Tạo kế hoạch mới" variant="responsive">
        <form onSubmit={handleCreate} className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-line-subtle px-6 py-4">
            <h2 className="type-h4 text-fg">Tạo kế hoạch mới</h2>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label="Đóng"
              className="rounded-sm p-1.5 text-soft hover:bg-surface-hover hover:text-fg"
            >
              <CloseIcon size={18} />
            </button>
          </div>

          <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
            <Field
              label="Tên kế hoạch"
              placeholder="Ví dụ: Workshop Solana Anchor tháng 12"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              data-autofocus=""
            />
            <TextareaField
              label="Mục tiêu"
              placeholder="Ví dụ: 100 đăng ký Luma, 5 bài recap..."
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Ngày bắt đầu" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              <Field label="Ngày kết thúc" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </div>
            <div className="flex flex-col gap-2">
              <span className="type-label-s text-soft">Kênh triển khai</span>
              <div className="flex flex-wrap gap-2">
                {SOCIAL_CHANNEL_ORDER.map((ch) => (
                  <FilterChip key={ch} selected={selectedChannels.includes(ch)} onClick={() => toggleChannel(ch)}>
                    {SOCIAL_CHANNELS_META[ch].label}
                  </FilterChip>
                ))}
              </div>
            </div>
            <Field
              label="Link sự kiện (không bắt buộc)"
              placeholder="https://lu.ma/..."
              value={eventUrl}
              onChange={(e) => setEventUrl(e.target.value)}
            />
            {formError && <p role="alert" className="type-body-s text-danger">{formError}</p>}
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-line-subtle px-6 py-4">
            <Button variant="ghost" size="s" onClick={() => setDrawerOpen(false)}>
              Huỷ
            </Button>
            <Button type="submit" variant="primary" size="s" disabled={saving}>
              {saving ? "Đang tạo..." : "Lưu bản nháp"}
            </Button>
          </div>
        </form>
      </Sheet>
    </>
  );
}
