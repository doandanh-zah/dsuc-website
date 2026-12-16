"use client";

import { useMemo, useState } from "react";
import { SocialChannelChip, SocialFilterIcon, SocialStatusBadge } from "@/components/social/social-badges";
import { SocialLink } from "@/components/social/social-link";
import {
  SocialApiUnavailableState,
  SocialErrorState,
  SocialOverviewSkeleton,
  SocialPageHeader,
} from "@/components/social/social-page-parts";
import { useSocialWorkspace } from "@/components/social/social-workspace-context";
import { buttonClass } from "@/components/ui/button";
import { FilterChip } from "@/components/ui/chip";
import { SearchIcon } from "@/components/ui/icons";
import { SOCIAL_CHANNEL_ORDER, SOCIAL_CHANNELS_META } from "@/lib/social/nav";
import type { SocialChannelKey, SocialPostStatus } from "@/lib/social/types";

type PostTab = "all" | "scheduled" | "pending_review" | "draft" | "published" | "failed";

/** Posts index (/social/posts) linking into Post Detail / Composer (Figma 77:960 / 82:2283). */
export function SocialPostsListScreen() {
  const { workspace, loading, error, unavailable, refresh } = useSocialWorkspace();
  const [tab, setTab] = useState<PostTab>("all");
  const [channel, setChannel] = useState<SocialChannelKey | "all">("all");
  const [query, setQuery] = useState("");

  const posts = useMemo(() => workspace?.posts ?? [], [workspace]);

  const counts = useMemo(() => ({
    all: posts.length,
    scheduled: posts.filter((p) => p.status === "scheduled").length,
    pending_review: posts.filter((p) => p.status === "pending_review").length,
    draft: posts.filter((p) => p.status === "draft" || p.status === "changes_requested").length,
    published: posts.filter((p) => p.status === "published").length,
    failed: posts.filter((p) => p.status === "failed").length,
  }), [posts]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return posts
      .filter((p) => {
        if (tab === "draft") {
          if (p.status !== "draft" && p.status !== "changes_requested") return false;
        } else if (tab !== "all" && p.status !== (tab as SocialPostStatus)) {
          return false;
        }
        if (channel !== "all" && !p.channels.includes(channel)) return false;
        if (q && !p.title.toLowerCase().includes(q) && !(p.plan_title?.toLowerCase().includes(q))) return false;
        return true;
      })
      .sort((a, b) => `${b.scheduled_date} ${b.scheduled_time}`.localeCompare(`${a.scheduled_date} ${a.scheduled_time}`));
  }, [posts, tab, channel, query]);

  const tabs: Array<{ key: PostTab; label: string; count: number }> = [
    { key: "all", label: "Tất cả", count: counts.all },
    { key: "scheduled", label: "Đã lên lịch", count: counts.scheduled },
    { key: "pending_review", label: "Chờ duyệt", count: counts.pending_review },
    { key: "draft", label: "Nháp / Cần sửa", count: counts.draft },
    { key: "published", label: "Đã đăng", count: counts.published },
    { key: "failed", label: "Lỗi", count: counts.failed },
  ];

  return (
    <>
      <SocialPageHeader
        breadcrumbs={[{ label: "Bài đăng" }]}
        title="Bài đăng"
        subtitle="Soạn nội dung, gắn media, tuỳ biến caption theo kênh và theo dõi lịch sử duyệt."
        actions={
          <SocialLink href="/social/posts/new" className={buttonClass("primary", "m")}>
            Tạo bài đăng
          </SocialLink>
        }
      />

      {unavailable ? (
        <SocialApiUnavailableState onRetry={() => void refresh("posts")} />
      ) : error ? (
        <SocialErrorState title="Không tải được danh sách bài đăng" message={error.message} onRetry={() => void refresh("posts")} />
      ) : loading || !workspace ? (
        <SocialOverviewSkeleton />
      ) : (
        <>
          <div role="tablist" aria-label="Trạng thái bài đăng" className="flex flex-wrap gap-5 border-b border-line-subtle">
            {tabs.map((t) => {
              const active = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(t.key)}
                  className={`type-micro relative pb-3 transition-colors ${active ? "text-fg" : "text-dim hover:text-soft"}`}
                >
                  {t.label} · {t.count}
                  {active && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-accent" />}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="type-micro inline-flex items-center gap-1.5 text-dim">
                <SocialFilterIcon size={14} />
                Kênh
              </span>
              <FilterChip selected={channel === "all"} onClick={() => setChannel("all")}>
                Tất cả
              </FilterChip>
              {SOCIAL_CHANNEL_ORDER.map((ch) => (
                <FilterChip key={ch} selected={channel === ch} onClick={() => setChannel(channel === ch ? "all" : ch)}>
                  {SOCIAL_CHANNELS_META[ch].label}
                </FilterChip>
              ))}
            </div>

            <div className="relative w-full sm:w-[240px]">
              <SearchIcon size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-dim" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm tiêu đề hoặc kế hoạch..."
                aria-label="Tìm bài đăng"
                className="type-body-s h-9 w-full rounded-md border border-line bg-surface pr-3 pl-9 text-fg outline-none placeholder:text-dim focus-visible:border-accent focus-visible:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)]"
              />
            </div>
          </div>

          <div className="divide-y divide-line-subtle rounded-lg border border-line-subtle bg-surface">
            {filtered.length === 0 ? (
              <p className="type-body-s px-5 py-10 text-center text-dim">Không có bài đăng nào khớp bộ lọc.</p>
            ) : (
              filtered.map((post) => (
                <SocialLink
                  key={post.id}
                  href={`/social/posts/${post.id}`}
                  className="flex flex-col gap-2.5 px-5 py-4 transition-colors hover:bg-surface-hover/50 md:flex-row md:items-center md:gap-4"
                >
                  <span className="type-micro w-[124px] shrink-0 text-dim">
                    {post.scheduled_date.slice(8, 10)}/{post.scheduled_date.slice(5, 7)} · {post.scheduled_time}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="type-label-s font-medium text-fg">{post.title}</p>
                    <p className="type-body-s truncate text-dim">
                      {post.plan_title ? `Kế hoạch: ${post.plan_title}` : "Bài độc lập"} · {post.author.name}
                    </p>
                  </div>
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
        </>
      )}
    </>
  );
}
