"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AdminLink as Link, useAdminHref } from "@/components/admin/admin-link";
import { AdminPageHeader } from "@/components/admin/admin-page-header";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import {
  AlertCircleIcon,
  ExternalLinkIcon,
  PlayIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  TrashIcon,
  VideoIcon,
} from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { Toast } from "@/components/ui/toast";
import {
  adminSubtitlesApi,
  detectVideoProvider,
  formatDurationSeconds,
  videoEditPath,
  type VideoAssetDetail,
  type VideoAssetItem,
  type VideoProvider,
} from "@/lib/admin/subtitles";
import { apiFetch, ApiError } from "@/lib/api/client";

const api = adminSubtitlesApi(apiFetch);

type ProviderFilter = "" | VideoProvider;

const FILTER_TABS: { value: ProviderFilter; label: string }[] = [
  { value: "", label: "Tất cả" },
  { value: "youtube", label: "YouTube" },
  { value: "html5", label: "HTML5" },
];

/**
 * Figma 166:9264 — `/admin/videos` (`/videos` on admin host):
 * Shared video asset library with search, provider filter, subtitle track badges,
 * lesson usage counts, "+ Thêm video" drawer, and guarded delete (`409 record_in_use`).
 */
export function VideosAdmin() {
  const router = useRouter();
  const adminHref = useAdminHref();
  const [query, setQuery] = useState("");
  const [provider, setProvider] = useState<ProviderFilter>("");
  const [items, setItems] = useState<VideoAssetItem[]>([]);
  const [details, setDetails] = useState<Record<string, VideoAssetDetail>>({});
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [deleting, setDeleting] = useState<VideoAssetItem | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const load = useCallback(async (opts?: { q?: string; provider?: ProviderFilter }) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listVideos({
        q: opts?.q ?? query,
        provider: opts?.provider ?? provider,
        limit: 50,
      });
      setItems(res.items);
      setNextCursor(res.next_cursor);
      // Fetch per-video details (tracks + usages) for items that didn't come pre-enriched
      const needDetail = res.items.filter((it) => it.tracks === undefined || it.usage_count === undefined).slice(0, 25);
      if (needDetail.length > 0) {
        const fetched = await Promise.allSettled(needDetail.map((it) => api.getVideo(it.id)));
        const map: Record<string, VideoAssetDetail> = {};
        fetched.forEach((r) => {
          if (r.status === "fulfilled") map[r.value.id] = r.value;
        });
        setDetails((prev) => ({ ...prev, ...map }));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể tải danh sách video.");
    } finally {
      setLoading(false);
    }
  }, [query, provider]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void load({ q: query, provider });
    }, 180);
    return () => window.clearTimeout(t);
  }, [query, provider, load]);

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await api.listVideos({ q: query, provider, cursor: nextCursor, limit: 50 });
      setItems((prev) => [...prev, ...res.items]);
      setNextCursor(res.next_cursor);
    } catch (e) {
      setToast(e instanceof Error ? e.message : "Không tải thêm được video.");
    } finally {
      setLoadingMore(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await api.deleteVideo(deleting.id);
      setItems((prev) => prev.filter((v) => v.id !== deleting.id));
      setDeleting(null);
      setToast("Đã xoá video khỏi thư viện.");
    } catch (e) {
      if (e instanceof ApiError && e.code === "record_in_use") {
        setDeleteError("Video đang được tham chiếu trong bài học (409 record_in_use). Hãy gỡ liên kết khỏi bài học trước khi xoá.");
      } else {
        setDeleteError(e instanceof Error ? e.message : "Không thể xoá video.");
      }
    } finally {
      setDeleteBusy(false);
    }
  };

  const trackBadgesFor = (item: VideoAssetItem) => {
    const d = details[item.id];
    if (d) {
      return d.tracks.map((t) => ({
        lang: t.lang,
        label: t.label,
        is_default: t.is_default,
        published_version: t.published_version,
        pending_changes: t.pending_changes,
      }));
    }
    return item.tracks ?? [];
  };

  const usageCountFor = (item: VideoAssetItem): number | null => {
    const d = details[item.id];
    if (d) return d.usages.length;
    return item.usage_count ?? null;
  };

  return (
    <div className="flex flex-col gap-6">
      <AdminPageHeader
        title="Video & Phụ đề"
        description="Kho video dùng chung cho bài Video và Bài đọc, quản lý phụ đề đa ngôn ngữ (VI / EN) và lịch sử xuất bản."
        action={
          <Button icon={<PlusIcon size={16} />} onClick={() => setCreateOpen(true)}>
            Thêm video
          </Button>
        }
      />

      {/* Search + Provider Filter */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1 max-w-[420px]">
          <SearchIcon size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-dim" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm theo tiêu đề, YouTube ID hoặc URL…"
            aria-label="Tìm video"
            className="type-body-s h-10 w-full rounded-md border border-line bg-surface pl-9 pr-3 text-fg outline-none placeholder:text-dim focus-visible:border-accent focus-visible:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)]"
          />
        </div>
        <div role="tablist" aria-label="Lọc nguồn video" className="inline-flex rounded-md border border-line-subtle bg-raised p-1">
          {FILTER_TABS.map((tab) => {
            const active = provider === tab.value;
            return (
              <button
                key={tab.value || "all"}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setProvider(tab.value)}
                className={`type-label-s rounded-sm px-3 py-1.5 transition-colors ${
                  active ? "bg-surface-selected text-fg shadow-[inset_0_0_0_1px_var(--line)]" : "text-soft hover:text-fg"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <Button variant="ghost" size="s" icon={<RefreshIcon size={16} />} onClick={() => void load()} disabled={loading}>
          Làm mới
        </Button>
      </div>

      {/* Loading / Error / Empty / List */}
      {error ? (
        <div role="alert" className="flex flex-col items-center gap-3 rounded-lg border border-danger/40 bg-raised px-6 py-12 text-center">
          <AlertCircleIcon size={24} className="text-danger" />
          <p className="type-body-m text-fg">{error}</p>
          <Button variant="secondary" size="s" onClick={() => void load()}>
            Thử lại
          </Button>
        </div>
      ) : loading ? (
        <div className="flex flex-col gap-2" aria-label="Đang tải danh sách video">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-[76px] animate-pulse rounded-lg border border-line-subtle bg-raised" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-line-subtle bg-raised px-6 py-14 text-center">
          <VideoIcon size={28} className="text-dim" />
          <p className="type-h3 text-fg">Chưa có video nào</p>
          <p className="type-body-s max-w-[420px] text-soft">
            {query || provider
              ? "Không tìm thấy video phù hợp với bộ lọc hiện tại."
              : "Thêm video YouTube hoặc HTML5 (.mp4/.webm) để soạn phụ đề song ngữ và gắn vào nhiều bài học."}
          </p>
          {!query && !provider && (
            <Button icon={<PlusIcon size={16} />} onClick={() => setCreateOpen(true)}>
              Thêm video đầu tiên
            </Button>
          )}
        </div>
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-hidden rounded-lg border border-line-subtle bg-raised md:block">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="type-micro border-b border-line-subtle bg-surface text-dim">
                  <th className="px-4 py-3 font-medium">Video</th>
                  <th className="px-4 py-3 font-medium">Nguồn & Thời lượng</th>
                  <th className="px-4 py-3 font-medium">Track phụ đề</th>
                  <th className="px-4 py-3 font-medium">Đang dùng</th>
                  <th className="px-4 py-3 text-right font-medium">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-subtle">
                {items.map((item) => {
                  const badges = trackBadgesFor(item);
                  const usages = usageCountFor(item);
                  const inUse = usages !== null && usages > 0;
                  return (
                    <tr key={item.id} className="transition-colors hover:bg-surface-hover/50">
                      <td className="px-4 py-3.5 align-top">
                        <div className="flex flex-col gap-0.5">
                          <Link href={videoEditPath(item.id)} className="type-body-m font-medium text-fg hover:text-accent">
                            {item.title}
                          </Link>
                          <span className="type-micro max-w-[360px] truncate text-dim" title={item.source_url}>
                            {item.provider === "youtube" ? `YouTube ID: ${item.external_id}` : item.source_url}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <div className="flex items-center gap-2">
                          <span
                            className={`type-micro inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 ${
                              item.provider === "youtube"
                                ? "border-line bg-surface text-fg"
                                : "border-(--position-border) bg-surface text-(--position)"
                            }`}
                          >
                            <PlayIcon size={12} />
                            {item.provider === "youtube" ? "YouTube" : "HTML5"}
                          </span>
                          <span className="type-micro text-soft">{formatDurationSeconds(item.duration_seconds)}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <div className="flex flex-wrap gap-1.5">
                          {badges.length > 0 ? (
                            badges.map((t) => (
                              <span
                                key={t.lang}
                                className={`type-micro inline-flex items-center gap-1 rounded-sm border px-2 py-0.5 ${
                                  t.published_version != null && !t.pending_changes
                                    ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                                    : t.published_version != null
                                      ? "border-accent/50 bg-accent/10 text-accent"
                                      : "border-line bg-surface text-soft"
                                }`}
                              >
                                {t.lang.toUpperCase()} ·{" "}
                                {t.published_version != null
                                  ? `v${t.published_version} Live${t.pending_changes ? "*" : ""}`
                                  : "Nháp"}
                              </span>
                            ))
                          ) : item.track_count > 0 ? (
                            <span className="type-micro rounded-sm border border-line bg-surface px-2 py-0.5 text-soft">
                              {item.published_track_count}/{item.track_count} track Live
                            </span>
                          ) : (
                            <span className="type-micro text-dim">Chưa có phụ đề</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 align-top">
                        <span className={`type-body-s ${inUse ? "text-fg" : "text-dim"}`}>
                          {usages !== null ? `${usages} bài học` : "—"}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right align-top">
                        <div className="inline-flex items-center gap-2">
                          <Link
                            href={videoEditPath(item.id)}
                            className="type-label-s inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-3 py-1.5 text-fg transition-colors hover:border-accent hover:text-accent"
                          >
                            Mở Subtitle Editor
                            <ExternalLinkIcon size={14} />
                          </Link>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteError(null);
                              setDeleting(item);
                            }}
                            disabled={inUse}
                            title={inUse ? `Đang dùng ở ${usages} bài học — gỡ khỏi bài học trước khi xoá` : "Xoá video"}
                            aria-label={`Xoá video ${item.title}`}
                            className={`inline-flex h-8 w-8 items-center justify-center rounded-md border transition-colors ${
                              inUse
                                ? "cursor-not-allowed border-line-subtle text-dim/40"
                                : "border-line text-soft hover:border-danger hover:text-danger"
                            }`}
                          >
                            <TrashIcon size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="flex flex-col gap-3 md:hidden">
            {items.map((item) => {
              const badges = trackBadgesFor(item);
              const usages = usageCountFor(item);
              const inUse = usages !== null && usages > 0;
              return (
                <article key={item.id} className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-raised p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <Link href={videoEditPath(item.id)} className="type-body-m font-semibold text-fg hover:text-accent">
                        {item.title}
                      </Link>
                      <p className="type-micro mt-0.5 truncate text-dim">
                        {item.provider === "youtube" ? `YouTube · ${item.external_id}` : `HTML5 · ${item.source_url}`}
                      </p>
                    </div>
                    <span className="type-micro shrink-0 text-soft">{formatDurationSeconds(item.duration_seconds)}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {badges.length > 0 ? (
                      badges.map((t) => (
                        <span
                          key={t.lang}
                          className={`type-micro rounded-sm border px-2 py-0.5 ${
                            t.published_version != null
                              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                              : "border-line bg-surface text-soft"
                          }`}
                        >
                          {t.lang.toUpperCase()} · {t.published_version != null ? `v${t.published_version} Live` : "Nháp"}
                        </span>
                      ))
                    ) : (
                      <span className="type-micro text-dim">Chưa có phụ đề</span>
                    )}
                    <span className="type-micro ml-auto text-soft">
                      {usages !== null ? `${usages} bài học` : ""}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <Link
                      href={videoEditPath(item.id)}
                      className="type-label-s inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-line bg-surface px-3 py-2 text-fg"
                    >
                      Mở Subtitle Editor
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteError(null);
                        setDeleting(item);
                      }}
                      disabled={inUse}
                      title={inUse ? `Đang dùng ở ${usages} bài học` : "Xoá video"}
                      aria-label={`Xoá video ${item.title}`}
                      className={`inline-flex h-9 w-9 items-center justify-center rounded-md border ${
                        inUse ? "cursor-not-allowed border-line-subtle text-dim/40" : "border-line text-soft hover:border-danger hover:text-danger"
                      }`}
                    >
                      <TrashIcon size={16} />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {nextCursor && (
            <div className="flex justify-center">
              <Button variant="secondary" size="s" onClick={() => void loadMore()} disabled={loadingMore}>
                {loadingMore ? "Đang tải thêm…" : "Tải thêm video"}
              </Button>
            </div>
          )}
        </>
      )}

      {/* Create Video Sheet */}
      <AddVideoSheet
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(video) => {
          setCreateOpen(false);
          setToast("Đã lưu video vào thư viện.");
          router.push(adminHref(videoEditPath(video.id)));
        }}
      />

      {/* Confirm Delete */}
      <Sheet open={deleting !== null} onClose={() => !deleteBusy && setDeleting(null)} label="Xoá video" variant="confirm" bottomOnMobile>
        {deleting && (
          <div className="flex flex-col gap-4 p-6">
            <h2 className="type-h3 text-fg">Xoá video này?</h2>
            <p className="type-body-s text-soft">
              Video <strong className="text-fg">{deleting.title}</strong> và toàn bộ các track phụ đề / lịch sử phiên bản của nó sẽ bị xoá vĩnh viễn.
            </p>
            {deleteError && (
              <p role="alert" className="type-body-s flex items-start gap-2 rounded-md bg-danger/10 px-3 py-2 text-danger">
                <AlertCircleIcon size={16} className="mt-[2px] shrink-0" />
                {deleteError}
              </p>
            )}
            <div className="flex justify-end gap-3 pt-2">
              <Button variant="ghost" onClick={() => setDeleting(null)} disabled={deleteBusy}>
                Huỷ
              </Button>
              <Button variant="danger" onClick={() => void confirmDelete()} disabled={deleteBusy}>
                {deleteBusy ? "Đang xoá…" : "Xoá video"}
              </Button>
            </div>
          </div>
        )}
      </Sheet>

      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  );
}

function AddVideoSheet({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (video: VideoAssetItem) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} label="Thêm video vào thư viện" variant="responsive" fit>
      <AddVideoForm onCancel={onClose} onCreated={onCreated} />
    </Sheet>
  );
}

function AddVideoForm({
  onCancel,
  onCreated,
}: {
  onCancel: () => void;
  onCreated: (video: VideoAssetItem) => void;
}) {
  const [sourceUrl, setSourceUrl] = useState("");
  const [title, setTitle] = useState("");
  const [duration, setDuration] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);

  const detected = detectVideoProvider(sourceUrl);
  const urlErr = !sourceUrl.trim()
    ? "Nhập URL video (YouTube hoặc file .mp4/.webm)."
    : !detected
      ? "URL không hợp lệ. Dán link đầy đủ bắt đầu bằng https://."
      : null;
  const titleErr = !title.trim() ? "Nhập tiêu đề video." : title.trim().length > 200 ? "Tối đa 200 ký tự." : null;
  const durNum = duration.trim() ? Number(duration.trim()) : null;
  const durErr =
    durNum !== null && (!Number.isInteger(durNum) || durNum < 1 || durNum > 86400)
      ? "Thời lượng phải là số nguyên từ 1 đến 86.400 giây."
      : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setError(null);
    if (urlErr || titleErr || durErr || !detected) return;
    setBusy(true);
    try {
      const created = await api.upsertVideo({
        source_url: sourceUrl.trim(),
        title: title.trim(),
        provider: detected,
        duration_seconds: durNum,
      });
      onCreated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể thêm video.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="flex flex-col gap-5 p-6" onSubmit={(e) => void submit(e)}>
      <div>
        <h2 className="type-h3 text-fg">Thêm video vào thư viện</h2>
        <p className="type-body-s mt-1 text-soft">
          Nếu URL đã tồn tại trong thư viện (cùng nguồn & ID), hệ thống sẽ tự mở lại bản ghi hiện có.
        </p>
      </div>
      <Field
        label="Link video (YouTube hoặc HTML5)"
        value={sourceUrl}
        onChange={(e) => setSourceUrl(e.target.value)}
        placeholder="https://www.youtube.com/watch?v=... hoặc https://cdn.../demo.mp4"
        helper={
          detected
            ? `Tự nhận diện nguồn: ${detected === "youtube" ? "YouTube" : "HTML5 Video"}`
            : "Hỗ trợ link YouTube (watch, youtu.be, embed, shorts) hoặc link trực tiếp file video."
        }
        error={touched ? (urlErr ?? undefined) : undefined}
        inputMode="url"
        spellCheck={false}
        data-autofocus
      />
      <Field
        label="Tiêu đề video"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="VD: Solana Account Model & PDA cơ bản"
        error={touched ? (titleErr ?? undefined) : undefined}
        maxLength={200}
      />
      <Field
        label="Thời lượng (giây · tuỳ chọn)"
        value={duration}
        onChange={(e) => setDuration(e.target.value)}
        placeholder="VD: 600"
        helper="Dùng để cảnh báo khi cue phụ đề vượt quá thời lượng video."
        error={touched ? (durErr ?? undefined) : undefined}
        inputMode="numeric"
      />
      {error && (
        <p role="alert" className="type-body-s flex items-start gap-2 rounded-md bg-danger/10 px-3 py-2 text-danger">
          <AlertCircleIcon size={16} className="mt-[2px] shrink-0" />
          {error}
        </p>
      )}
      <div className="flex justify-end gap-3 pt-2">
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          Huỷ
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? "Đang tạo…" : "Tiếp tục tới Subtitle Editor"}
        </Button>
      </div>
    </form>
  );
}
