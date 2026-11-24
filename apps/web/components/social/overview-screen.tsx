"use client";

import { SocialChannelChip, SocialStatusBadge } from "@/components/social/social-badges";
import { SocialLink } from "@/components/social/social-link";
import {
  SocialApiUnavailableState,
  SocialErrorState,
  SocialOverviewSkeleton,
  SocialPageHeader,
  useSocialQueryParam,
} from "@/components/social/social-page-parts";
import { useSocialWorkspace } from "@/components/social/social-workspace-context";
import { buttonClass } from "@/components/ui/button";
import { AlertCircleIcon, CheckCircleIcon } from "@/components/ui/icons";
import { API_MOCK } from "@/lib/env";
import { SOCIAL_CHANNELS_META } from "@/lib/social/nav";
import type { SocialPost } from "@/lib/social/types";

function formatUpcomingTime(post: SocialPost, referenceDate: string): string {
  if (post.scheduled_date === referenceDate) return `HÔM NAY ${post.scheduled_time}`;
  const ref = new Date(`${referenceDate}T00:00:00`);
  const d = new Date(`${post.scheduled_date}T00:00:00`);
  const diffDays = Math.round((d.getTime() - ref.getTime()) / 86_400_000);
  if (diffDays === 1) return `MAI ${post.scheduled_time}`;
  const weekdayMap = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  const wd = weekdayMap[d.getDay()] ?? "";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${wd} ${dd}/${mm} ${post.scheduled_time}`;
}

/** Figma 70:175 (Overview Desktop) + 80:4905 (Overview Loading) + responsive mobile. */
export function SocialOverviewScreen() {
  const { workspace, loading, error, unavailable, refresh } = useSocialWorkspace();
  const mockState = useSocialQueryParam("state");
  const isLoading = loading || (API_MOCK && mockState === "loading");

  const upcomingPosts = (workspace?.posts ?? [])
    .filter((p) => p.scheduled_date >= (workspace?.reference_date ?? "2026-11-17") && p.status !== "published" && p.status !== "failed")
    .sort((a, b) => `${a.scheduled_date} ${a.scheduled_time}`.localeCompare(`${b.scheduled_date} ${b.scheduled_time}`))
    .slice(0, 5);

  const upcoming7DaysCount = (workspace?.posts ?? []).filter((p) => {
    if (p.status === "published" || p.status === "failed") return false;
    const ref = new Date(`${workspace?.reference_date ?? "2026-11-17"}T00:00:00`);
    const d = new Date(`${p.scheduled_date}T00:00:00`);
    const diff = (d.getTime() - ref.getTime()) / 86_400_000;
    return diff >= 0 && diff <= 7;
  }).length;

  const todayTomorrowCount = (workspace?.posts ?? []).filter((p) => {
    if (p.status === "published" || p.status === "failed") return false;
    const ref = new Date(`${workspace?.reference_date ?? "2026-11-17"}T00:00:00`);
    const d = new Date(`${p.scheduled_date}T00:00:00`);
    const diff = (d.getTime() - ref.getTime()) / 86_400_000;
    return diff >= 0 && diff <= 1 && p.status === "scheduled";
  }).length;

  const pendingPlans = (workspace?.plans ?? []).filter((p) => p.status === "pending_review");
  const pendingPosts = (workspace?.posts ?? []).filter((p) => p.status === "pending_review");
  const pendingTotal = pendingPlans.length + pendingPosts.length;

  const failedPosts = (workspace?.posts ?? []).filter((p) => p.status === "failed");
  const recoveredPosts = (workspace?.posts ?? []).filter((p) => p.recovered_message);
  const connectedCount = (workspace?.channels ?? []).filter((c) => c.status === "connected" || c.status === "expiring").length;

  return (
    <>
      <SocialPageHeader
        breadcrumbs={[{ label: "Tổng quan" }]}
        title="Tổng quan"
        subtitle={
          isLoading
            ? "Đang tải dữ liệu..."
            : `${workspace?.reference_label ?? "Thứ Ba, 17/11/2026"} · ${upcoming7DaysCount} bài sẽ đăng trong 7 ngày tới`
        }
        actions={
          <>
            <SocialLink href="/social/submit" className={buttonClass("secondary", "m")}>
              Nộp nội dung
            </SocialLink>
            <SocialLink href="/social/posts/new" className={buttonClass("primary", "m")}>
              Tạo bài đăng
            </SocialLink>
          </>
        }
      />

      {unavailable ? (
        <SocialApiUnavailableState onRetry={() => void refresh("overview")} />
      ) : error ? (
        <SocialErrorState
          title="Không tải được dữ liệu tổng quan"
          message={error.message}
          onRetry={() => void refresh("overview")}
        />
      ) : isLoading || !workspace ? (
        <SocialOverviewSkeleton />
      ) : (
        <>
          <section aria-label="Chỉ số nhanh" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="flex flex-col gap-1.5 rounded-lg border border-line-subtle bg-surface p-5">
              <p className="type-micro text-dim">Sắp đăng · 7 ngày</p>
              <p className="font-display text-[32px] leading-tight font-bold text-fg">{upcoming7DaysCount}</p>
              <p className="type-body-s text-soft">{todayTomorrowCount} bài hôm nay và ngày mai</p>
            </div>
            <div className="flex flex-col gap-1.5 rounded-lg border border-line-subtle bg-surface p-5">
              <p className="type-micro text-dim">Chờ duyệt</p>
              <p className="font-display text-[32px] leading-tight font-bold text-[var(--warning)]">{pendingTotal}</p>
              <p className="type-body-s text-soft">
                {pendingPlans.length} kế hoạch · {pendingPosts.length} bài
              </p>
            </div>
            <div className="flex flex-col gap-1.5 rounded-lg border border-line-subtle bg-surface p-5">
              <p className="type-micro text-dim">
                Đã đăng tháng {Number(workspace.reference_date.slice(5, 7)) || 11}
              </p>
              <p className="font-display text-[32px] leading-tight font-bold text-fg">{workspace.published_month_count}</p>
              <p className="type-body-s text-soft">Trên {API_MOCK ? connectedCount + 1 : connectedCount} kênh</p>
            </div>
            <div className="flex flex-col gap-1.5 rounded-lg border border-line-subtle bg-surface p-5">
              <p className="type-micro text-dim">Lỗi đăng · 7 ngày</p>
              <p className="font-display text-[32px] leading-tight font-bold text-danger">{failedPosts.length}</p>
              <p className="type-body-s text-soft">
                {failedPosts[0]
                  ? `${SOCIAL_CHANNELS_META[failedPosts[0].primary_channel].label}: token bị thu hồi`
                  : "Không có lỗi gần đây"}
              </p>
            </div>
          </section>

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1fr_340px]">
            <div className="flex min-w-0 flex-col gap-5">
              {/* Bài sắp đăng */}
              <section className="rounded-lg border border-line-subtle bg-surface p-5">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <h2 className="type-h4 text-fg">Bài sắp đăng</h2>
                  <SocialLink href="/social/calendar" className="type-micro text-dim transition-colors hover:text-fg">
                    Xem lịch
                  </SocialLink>
                </div>

                <div className="divide-y divide-line-subtle">
                  {upcomingPosts.length === 0 ? (
                    <p className="type-body-s py-6 text-center text-dim">Chưa có bài sắp đăng trong 7 ngày tới.</p>
                  ) : (
                    upcomingPosts.map((post) => (
                      <SocialLink
                        key={post.id}
                        href={`/social/posts/${post.id}`}
                        className="flex flex-col gap-2 py-3.5 transition-colors hover:bg-surface-hover/50 sm:flex-row sm:items-center sm:gap-3"
                      >
                        <span className="type-micro w-[136px] shrink-0 text-dim">
                          {formatUpcomingTime(post, workspace.reference_date)}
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

              {/* Lỗi đăng gần đây */}
              <section className="rounded-lg border border-line-subtle bg-surface p-5">
                <div className="mb-3 flex items-center gap-2">
                  <h2 className="type-h4 text-fg">Lỗi đăng gần đây</h2>
                  <span className="type-micro text-dim">7 ngày</span>
                </div>

                <div className="divide-y divide-line-subtle">
                  {failedPosts.map((post) => (
                    <div key={post.id} className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center">
                      <AlertCircleIcon size={18} className="shrink-0 text-danger" />
                      <div className="min-w-0 flex-1">
                        <p className="type-label-s font-medium text-fg">
                          {SOCIAL_CHANNELS_META[post.primary_channel].label} · {post.title}
                        </p>
                        <p className="type-body-s text-soft">
                          {post.error_message ?? "Token hết hạn hoặc bị thu hồi. Cần kết nối lại kênh."}
                        </p>
                      </div>
                      <SocialLink href="/social/channels" className={buttonClass("secondary", "s", "shrink-0 self-start sm:self-center")}>
                        Kết nối lại
                      </SocialLink>
                    </div>
                  ))}
                  {recoveredPosts.map((post) => (
                    <div key={post.id} className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center">
                      <CheckCircleIcon size={18} className="shrink-0 text-success" />
                      <div className="min-w-0 flex-1">
                        <p className="type-label-s font-medium text-fg">
                          {SOCIAL_CHANNELS_META[post.primary_channel].label} · {post.title}
                        </p>
                        <p className="type-body-s text-soft">{post.recovered_message}</p>
                      </div>
                      <SocialStatusBadge status="published" className="self-start sm:self-center" />
                    </div>
                  ))}
                  {failedPosts.length === 0 && recoveredPosts.length === 0 && (
                    <p className="type-body-s py-5 text-center text-dim">Không có lỗi đăng nào trong 7 ngày qua.</p>
                  )}
                </div>
              </section>
            </div>

            <div className="flex flex-col gap-5">
              {/* Chờ duyệt */}
              <section className="rounded-lg border border-line-subtle bg-surface p-5">
                <div className="mb-3 flex items-center gap-2">
                  <h2 className="type-h4 text-fg">Chờ duyệt</h2>
                  <span className="type-micro text-dim">{pendingTotal}</span>
                </div>
                <div className="divide-y divide-line-subtle">
                  {pendingPlans.slice(0, 1).map((plan) => (
                    <div key={plan.id} className="flex flex-col items-start gap-1.5 py-3">
                      <SocialLink href={`/social/plans/${plan.id}`} className="type-label-s font-medium text-fg hover:text-accent">
                        {plan.title}
                      </SocialLink>
                      <p className="type-micro text-dim">Kế hoạch · {plan.owner.name}</p>
                      <SocialStatusBadge status="pending_review" />
                    </div>
                  ))}
                  {pendingPosts.slice(0, 2).map((post) => (
                    <div key={post.id} className="flex flex-col items-start gap-1.5 py-3">
                      <SocialLink href={`/social/posts/${post.id}`} className="type-label-s font-medium text-fg hover:text-accent">
                        {post.title}
                      </SocialLink>
                      <p className="type-micro text-dim">
                        Bài · {SOCIAL_CHANNELS_META[post.primary_channel].label} · {formatUpcomingTime(post, workspace.reference_date)}
                      </p>
                      <SocialStatusBadge status="pending_review" />
                    </div>
                  ))}
                  {pendingTotal === 0 && (
                    <p className="type-body-s py-4 text-dim">Hàng đợi duyệt đang trống.</p>
                  )}
                </div>
                <SocialLink href="/social/approvals" className={buttonClass("secondary", "s", "mt-3 w-full")}>
                  Mở hàng đợi duyệt
                </SocialLink>
              </section>

              {/* Agents */}
              <section className="rounded-lg border border-line-subtle bg-surface p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="type-h4 text-fg">Agents</h2>
                </div>
                <div className="divide-y divide-line-subtle">
                  {workspace.agents.map((agent) => (
                    <SocialLink
                      key={agent.id}
                      href="/social/agents"
                      className="flex items-start justify-between gap-3 py-3 transition-colors hover:bg-surface-hover/40"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="type-label-s font-medium text-fg">{agent.name}</p>
                        <p className="type-body-s text-dim">{agent.summary_line}</p>
                      </div>
                      <SocialStatusBadge status={agent.status} />
                    </SocialLink>
                  ))}
                </div>
              </section>

              {/* Kết nối kênh */}
              <section className="rounded-lg border border-line-subtle bg-surface p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="type-h4 text-fg">Kết nối kênh</h2>
                </div>
                <div className="divide-y divide-line-subtle">
                  {workspace.channels.map((ch) => (
                    <SocialLink
                      key={ch.key}
                      href="/social/channels"
                      className="flex items-center justify-between gap-2 py-2.5 transition-colors hover:bg-surface-hover/40"
                    >
                      <SocialChannelChip channel={ch.key} size="xs" />
                      <SocialStatusBadge status={ch.status} />
                    </SocialLink>
                  ))}
                </div>
              </section>
            </div>
          </div>
        </>
      )}
    </>
  );
}
