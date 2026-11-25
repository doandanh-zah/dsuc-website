"use client";

import { useEffect, useId, useState } from "react";
import { VideoPlayer } from "@/components/academy/lesson/video-lesson";
import { AdminLink as Link } from "@/components/admin/admin-link";
import { VideoAssetPickerSheet } from "@/components/admin/videos/video-asset-picker";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { ExternalLinkIcon, GripIcon, InfoIcon, PlusIcon, TrashIcon, VideoIcon } from "@/components/ui/icons";
import { SelectField } from "@/components/ui/select-field";
import { moveItem } from "@/lib/admin/courses";
import {
  LIMITS,
  RESOURCE_KINDS,
  learnerContent,
  videoSource,
  type ResourceDraft,
  type ResourceKind,
  type VideoDraft,
} from "@/lib/admin/lesson-content";
import { adminSubtitlesApi, videoEditPath, type VideoAssetDetail } from "@/lib/admin/subtitles";
import { apiFetch } from "@/lib/api/client";
import { useReorder } from "./use-reorder";

const subtitlesApi = adminSubtitlesApi(apiFetch);
const RESOURCE_LABELS: Record<ResourceKind, string> = { pdf: "PDF", github: "GitHub", link: "Link" };

function parseOptionalInt(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  return Number.isInteger(n) ? n : null;
}

/**
 * Figma 145:4873 / 145:5119 + 166:9443 "Sửa bài Video":
 * Supports picking/creating a shared `video_asset_id` (with published subtitle tracks summary &
 * "Mở Subtitle Editor ↗" link), optional `[start_seconds, end_seconds]` clip range, while keeping
 * full backward compatibility with plain `video_url` lessons.
 */
export function VideoEditor({
  draft,
  onChange,
  title,
  errors,
}: {
  draft: VideoDraft;
  onChange: (next: VideoDraft) => void;
  title: string;
  errors: Map<string, string>;
}) {
  const set = (patch: Partial<VideoDraft>) => onChange({ ...draft, ...patch });
  const source = videoSource(draft.video_url);
  const preview = learnerContent(draft);
  const summaryId = useId();
  const summaryError = errors.get("summary");

  const [pickerOpen, setPickerOpen] = useState(false);
  const [assetDetail, setAssetDetail] = useState<VideoAssetDetail | null>(null);

  useEffect(() => {
    const assetId = draft.video_asset_id;
    if (!assetId) return;
    let alive = true;
    subtitlesApi.getVideo(assetId).then(
      (detail) => alive && setAssetDetail(detail),
      () => alive && setAssetDetail(null),
    );
    return () => {
      alive = false;
    };
  }, [draft.video_asset_id]);

  const activeAsset = draft.video_asset_id && assetDetail?.id === draft.video_asset_id ? assetDetail : null;

  const urlNote =
    source.kind === "invalid"
      ? undefined
      : source.kind === "empty"
        ? "YouTube, Vimeo hoặc link file .mp4, .webm, .ogg."
        : `Nhận diện: ${source.label}`;
  const urlError = source.kind === "invalid" ? source.message : errors.get("video_url");

  const rangeInlineError =
    draft.start_seconds != null && draft.end_seconds != null && draft.end_seconds <= draft.start_seconds
      ? "Thời điểm kết thúc phải lớn hơn thời điểm bắt đầu."
      : errors.get("end_seconds");

  const publishedTracks = activeAsset?.tracks.filter((t) => t.published_version != null) ?? [];

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="video-source-title" className="flex flex-col gap-4 rounded-lg border border-line-subtle bg-raised p-4 md:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="video-source-title" className="type-body-m font-semibold text-fg">
            Nguồn video & Phụ đề
          </h2>
          <Button variant="secondary" size="s" icon={<VideoIcon size={15} />} onClick={() => setPickerOpen(true)}>
            {draft.video_asset_id ? "Đổi video từ thư viện" : "Chọn / Tạo Video Asset"}
          </Button>
        </div>

        {/* Linked Video Asset card */}
        {draft.video_asset_id && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-surface p-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="type-label-s truncate text-fg">
                  {activeAsset?.title ?? `Video Asset: ${draft.video_asset_id}`}
                </span>
                <span className="type-micro rounded-sm bg-raised px-1.5 py-0.5 text-dim">
                  {activeAsset ? (activeAsset.provider === "youtube" ? "YouTube" : "HTML5") : "Đã gắn"}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {publishedTracks.length > 0 ? (
                  publishedTracks.map((t) => (
                    <span
                      key={t.lang}
                      className="type-micro rounded-sm border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-emerald-300"
                    >
                      {t.lang.toUpperCase()} · v{t.published_version} Live
                    </span>
                  ))
                ) : (
                  <span className="type-micro text-dim">Chưa có phụ đề xuất bản</span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href={videoEditPath(draft.video_asset_id)}
                className="type-label-s inline-flex items-center gap-1 rounded-md border border-accent/50 bg-accent/10 px-3 py-1.5 text-accent hover:bg-accent/20"
              >
                Mở Subtitle Editor
                <ExternalLinkIcon size={14} />
              </Link>
              <button
                type="button"
                onClick={() => set({ video_asset_id: null })}
                className="type-micro rounded-sm px-2 py-1 text-dim hover:text-danger"
              >
                Gỡ liên kết
              </button>
            </div>
          </div>
        )}

        <Field
          label="Link video"
          value={draft.video_url}
          onChange={(e) => set({ video_url: e.target.value })}
          helper={urlNote}
          error={urlError ?? undefined}
          placeholder="https://youtu.be/…"
          inputMode="url"
          spellCheck={false}
          maxLength={LIMITS.url}
        />

        {/* Clip range: start_seconds / end_seconds */}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Bắt đầu từ giây (start_seconds · tuỳ chọn)"
            value={draft.start_seconds != null ? String(draft.start_seconds) : ""}
            onChange={(e) => set({ start_seconds: parseOptionalInt(e.target.value) })}
            placeholder="VD: 0"
            inputMode="numeric"
            error={errors.get("start_seconds")}
          />
          <Field
            label="Kết thúc tại giây (end_seconds · tuỳ chọn)"
            value={draft.end_seconds != null ? String(draft.end_seconds) : ""}
            onChange={(e) => set({ end_seconds: parseOptionalInt(e.target.value) })}
            placeholder="VD: 300"
            inputMode="numeric"
            error={rangeInlineError ?? undefined}
          />
        </div>

        {preview?.type === "video" ? (
          <VideoPlayer key={preview.video_url} content={preview} title={title || "Video bài học"} />
        ) : (
          <div className="flex aspect-video w-full items-center justify-center rounded-xl border border-line-subtle bg-surface p-6 text-center">
            <p className="type-body-s text-soft">{source.kind === "invalid" ? "Link này không phát được trên trang học viên." : "Dán link để xem trước. Player chỉ tải khi bấm Phát."}</p>
          </div>
        )}
        <p className="type-body-s flex items-start gap-2 text-dim">
          <InfoIcon size={16} className="mt-[2px] shrink-0" />
          Chỉ YouTube, Vimeo và file video được nhúng; gắn Video Asset để hiển thị phụ đề song ngữ trên trang học viên.
        </p>
      </section>

      <section aria-labelledby="video-summary-title" className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-raised p-4 md:p-5">
        <h2 id="video-summary-title" className="type-body-m font-semibold text-fg">
          Tóm tắt · ghi chú
        </h2>
        <label htmlFor={summaryId} className="type-label-s text-soft">
          Hiện dưới video
        </label>
        <textarea
          id={summaryId}
          value={draft.summary}
          onChange={(e) => set({ summary: e.target.value })}
          rows={4}
          maxLength={LIMITS.summary}
          aria-invalid={summaryError ? true : undefined}
          aria-describedby={`${summaryId}-note`}
          className={`type-body-m min-h-[112px] w-full resize-y rounded-md border bg-surface px-[14px] py-3 text-fg outline-none focus-visible:border-accent focus-visible:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)] ${summaryError ? "border-danger" : "border-line"}`}
        />
        <p id={`${summaryId}-note`} className={`type-body-s ${summaryError ? "text-danger" : "text-dim"}`}>
          {summaryError ?? `Học viên thấy dạng chữ thường (không định dạng, không HTML). ${draft.summary.length.toLocaleString("vi-VN")}/${LIMITS.summary.toLocaleString("vi-VN")}`}
        </p>
      </section>

      <ResourcesPanel resources={draft.resources} errors={errors} onChange={(resources) => set({ resources })} />

      <VideoAssetPickerSheet
        open={pickerOpen}
        defaultUrl={draft.video_url}
        defaultTitle={title}
        onClose={() => setPickerOpen(false)}
        onSelect={(video) => {
          set({
            video_asset_id: video.id,
            video_url: video.source_url,
          });
          setPickerOpen(false);
        }}
      />
    </div>
  );
}

function ResourcesPanel({ resources, errors, onChange }: { resources: ResourceDraft[]; errors: Map<string, string>; onChange: (r: ResourceDraft[]) => void }) {
  const reorder = useReorder("resource", (from, to) => onChange(moveItem(resources, from, to)));
  const update = (i: number, patch: Partial<ResourceDraft>) => onChange(resources.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <section aria-labelledby="resources-title" className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-raised p-4 md:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 id="resources-title" className="type-body-m font-semibold text-fg">
          Tài liệu kèm
        </h2>
        <Button variant="ghost" size="s" icon={<PlusIcon size={16} />} onClick={() => onChange([...resources, { title: "", url: "", kind: "link" }])}>
          Thêm tài liệu
        </Button>
      </div>
      {resources.length === 0 && <p className="type-body-s text-soft">Chưa có tài liệu. Thêm slide PDF, repo GitHub hoặc link đọc thêm.</p>}
      <ol className="flex flex-col gap-2">
        {resources.map((r, i) => {
          const over = reorder.over?.index === i ? reorder.over : null;
          return (
            <li
              key={i}
              {...reorder.dropProps(i)}
              className={`relative flex items-start gap-2 rounded-md border bg-surface p-3 ${reorder.dragging === i ? "border-accent opacity-70" : "border-line-subtle"}`}
            >
              {over && <span aria-hidden="true" className={`absolute inset-x-2 h-[2px] bg-accent ${over.after ? "-bottom-[5px]" : "-top-[5px]"}`} />}
              <button
                type="button"
                {...reorder.gripProps(i, resources.length)}
                aria-label={`Đổi thứ tự tài liệu ${i + 1}: kéo, hoặc dùng phím mũi tên lên và xuống`}
                className="mt-[42px] flex cursor-grab touch-none rounded-sm text-dim hover:text-fg"
              >
                <GripIcon size={16} />
              </button>
              <div className="grid min-w-0 flex-1 gap-3 md:grid-cols-[120px_minmax(0,1fr)_minmax(0,1.4fr)]">
                <SelectField
                  label="Loại"
                  value={r.kind}
                  onChange={(e) => update(i, { kind: e.target.value as ResourceKind })}
                  options={RESOURCE_KINDS.map((k) => ({ value: k, label: RESOURCE_LABELS[k] }))}
                />
                <Field label="Tên" value={r.title} onChange={(e) => update(i, { title: e.target.value })} error={errors.get(`resources.${i}.title`)} maxLength={LIMITS.resourceTitle} />
                <Field
                  label="Link"
                  value={r.url}
                  onChange={(e) => update(i, { url: e.target.value })}
                  error={errors.get(`resources.${i}.url`)}
                  placeholder="https://"
                  inputMode="url"
                  spellCheck={false}
                  maxLength={LIMITS.url}
                />
              </div>
              <button
                type="button"
                onClick={() => onChange(resources.filter((_, j) => j !== i))}
                aria-label={`Xoá tài liệu ${r.title || i + 1}`}
                className="mt-[42px] flex rounded-sm text-dim hover:text-danger"
              >
                <TrashIcon size={16} />
              </button>
            </li>
          );
        })}
      </ol>
      <p aria-live="polite" className="sr-only">
        {reorder.announcement}
      </p>
    </section>
  );
}
