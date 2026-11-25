"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { AlertCircleIcon, PlayIcon, PlusIcon, SearchIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import {
  adminSubtitlesApi,
  detectVideoProvider,
  formatDurationSeconds,
  type VideoAssetItem,
} from "@/lib/admin/subtitles";
import { apiFetch } from "@/lib/api/client";

const api = adminSubtitlesApi(apiFetch);

/**
 * Shared drawer to pick an existing Video Asset from `/admin/videos` or create/resolve a new one.
 * Used by both `VideoEditor` and `ReadingEditor` (`media[]`).
 */
export function VideoAssetPickerSheet({
  open,
  defaultUrl,
  defaultTitle,
  onClose,
  onSelect,
}: {
  open: boolean;
  defaultUrl?: string;
  defaultTitle?: string;
  onClose: () => void;
  onSelect: (video: VideoAssetItem) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} label="Chọn video từ thư viện" variant="responsive">
      <PickerBody
        defaultUrl={defaultUrl}
        defaultTitle={defaultTitle}
        onCancel={onClose}
        onSelect={onSelect}
      />
    </Sheet>
  );
}

function PickerBody({
  defaultUrl,
  defaultTitle,
  onCancel,
  onSelect,
}: {
  defaultUrl?: string;
  defaultTitle?: string;
  onCancel: () => void;
  onSelect: (video: VideoAssetItem) => void;
}) {
  const [tab, setTab] = useState<"pick" | "create">("pick");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<VideoAssetItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [newUrl, setNewUrl] = useState(defaultUrl ?? "");
  const [newTitle, setNewTitle] = useState(defaultTitle ?? "");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async (q: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listVideos({ q, limit: 50 });
      setItems(res.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không tải được thư viện video.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => void load(query), 150);
    return () => window.clearTimeout(t);
  }, [query, load]);

  const detected = detectVideoProvider(newUrl);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!detected) {
      setError("Nhập URL YouTube hoặc file video hợp lệ (https://...).");
      return;
    }
    if (!newTitle.trim()) {
      setError("Nhập tiêu đề video.");
      return;
    }
    setCreating(true);
    try {
      const created = await api.upsertVideo({
        source_url: newUrl.trim(),
        title: newTitle.trim(),
        provider: detected,
      });
      onSelect(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tạo video asset.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex flex-col gap-3 border-b border-line-subtle px-6 py-4">
        <h2 className="type-h3 text-fg">Chọn từ thư viện Video & Phụ đề</h2>
        <div role="tablist" className="inline-flex w-fit rounded-md border border-line-subtle bg-surface p-1">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "pick"}
            onClick={() => setTab("pick")}
            className={`type-label-s rounded-sm px-3 py-1 ${tab === "pick" ? "bg-surface-selected text-fg" : "text-soft hover:text-fg"}`}
          >
            Chọn có sẵn
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "create"}
            onClick={() => setTab("create")}
            className={`type-label-s inline-flex items-center gap-1 rounded-sm px-3 py-1 ${tab === "create" ? "bg-surface-selected text-fg" : "text-soft hover:text-fg"}`}
          >
            <PlusIcon size={14} />
            Tạo mới / Resolve URL
          </button>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-6">
        {tab === "pick" ? (
          <>
            <div className="relative">
              <SearchIcon size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-dim" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm video theo tiêu đề hoặc YouTube ID…"
                aria-label="Tìm video trong thư viện"
                data-autofocus
                className="type-body-s h-10 w-full rounded-md border border-line bg-surface pl-9 pr-3 text-fg outline-none focus-visible:border-accent"
              />
            </div>
            {error && (
              <p role="alert" className="type-body-s flex items-center gap-2 text-danger">
                <AlertCircleIcon size={15} />
                {error}
              </p>
            )}
            {loading ? (
              <div className="flex flex-col gap-2">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-16 animate-pulse rounded-md bg-surface" />
                ))}
              </div>
            ) : items.length === 0 ? (
              <p className="type-body-s py-8 text-center text-soft">Không có video nào khớp. Chuyển sang tab &ldquo;Tạo mới&rdquo; để thêm.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => onSelect(item)}
                      className="flex w-full items-start justify-between gap-3 rounded-md border border-line-subtle bg-surface p-3 text-left transition-colors hover:border-accent"
                    >
                      <div className="min-w-0">
                        <p className="type-body-s truncate font-medium text-fg">{item.title}</p>
                        <p className="type-micro mt-0.5 truncate text-dim">
                          {item.provider === "youtube" ? `YouTube · ${item.external_id}` : `HTML5 · ${item.source_url}`}
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          <span className="type-micro inline-flex items-center gap-1 rounded-sm bg-raised px-1.5 py-0.5 text-soft">
                            <PlayIcon size={11} />
                            {formatDurationSeconds(item.duration_seconds)}
                          </span>
                          <span className="type-micro rounded-sm bg-raised px-1.5 py-0.5 text-soft">
                            {item.published_track_count}/{item.track_count} track Live
                          </span>
                        </div>
                      </div>
                      <span className="type-micro shrink-0 rounded-sm border border-accent/50 px-2 py-1 text-accent">Chọn</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <form id="picker-create-video-form" className="flex flex-col gap-4" onSubmit={(e) => void handleCreate(e)}>
            <Field
              label="Link video (YouTube hoặc HTML5)"
              value={newUrl}
              onChange={(e) => setNewUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              helper={detected ? `Nguồn: ${detected === "youtube" ? "YouTube" : "HTML5"}` : "Dán link YouTube hoặc file .mp4/.webm."}
              inputMode="url"
              spellCheck={false}
              data-autofocus
            />
            <Field
              label="Tiêu đề video"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="VD: Solana PDA cơ bản"
              maxLength={200}
            />
            {error && (
              <p role="alert" className="type-body-s flex items-center gap-2 text-danger">
                <AlertCircleIcon size={15} />
                {error}
              </p>
            )}
          </form>
        )}
      </div>

      <div className="flex justify-end gap-3 border-t border-line-subtle px-6 py-4">
        <Button variant="ghost" onClick={onCancel}>
          Huỷ
        </Button>
        {tab === "create" && (
          <Button type="submit" form="picker-create-video-form" disabled={creating}>
            {creating ? "Đang tạo…" : "Tạo & Gắn vào bài"}
          </Button>
        )}
      </div>
    </div>
  );
}
