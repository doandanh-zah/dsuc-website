"use client";

import { useMemo, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from "react";
import { SocialStatusBadge } from "@/components/social/social-badges";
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
import { CheckCircleIcon, CloseIcon, FileTextIcon, PlayIcon, SearchIcon, UploadIcon } from "@/components/ui/icons";
import { SelectField } from "@/components/ui/select-field";
import { TextareaField } from "@/components/ui/textarea-field";
import { API_MOCK } from "@/lib/env";
import type { SocialMediaAsset, SocialSubmission } from "@/lib/social/types";

type UploadQueueItem = {
  id: string;
  name: string;
  kind: "image" | "video";
  size_label: string;
  progress: number; // 0..100
};

type LibraryFilter = "all" | "image" | "video" | "unused" | "mine";

const INITIAL_QUEUE: UploadQueueItem[] = [
  { id: "q-1", name: "recap-p2-01.jpg", kind: "image", size_label: "2,4 MB", progress: 100 },
  { id: "q-2", name: "recap-p2-video.mp4", kind: "video", size_label: "68 MB", progress: 60 },
];

/** Figma 77:1257 (Desktop Nộp nội dung & Thư viện) + 82:2062 (Mobile Nộp nội dung). */
export function SocialSubmitScreen() {
  const { workspace, loading, error, unavailable, actor, refresh, createSubmission, showToast } = useSocialWorkspace();
  const [queue, setQueue] = useState<UploadQueueItem[]>(API_MOCK ? INITIAL_QUEUE : []);
  const [planId, setPlanId] = useState(API_MOCK ? "plan-hackathon" : "");
  const [postId, setPostId] = useState(API_MOCK ? "post-recap-p2" : "");
  const [brief, setBrief] = useState(
    API_MOCK
      ? "Ảnh đội giải nhất và lúc trao giải. Giọng vui, ngắn, nhắc tên 3 đội top. Không gắn thẻ cá nhân khi chưa xin phép."
      : "",
  );
  const [neededBefore, setNeededBefore] = useState(API_MOCK ? "17/11 · 17:00" : "");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Media library state
  const [libFilter, setLibFilter] = useState<LibraryFilter>("all");
  const [libQuery, setLibQuery] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const seqRef = useRef(10);

  const effectivePlanId = useMemo(() => {
    const plans = workspace?.plans ?? [];
    if (planId && plans.some((p) => p.id === planId)) return planId;
    return plans[0]?.id ?? "";
  }, [workspace, planId]);

  const planPosts = useMemo(
    () => (workspace?.posts ?? []).filter((p) => p.plan_id === effectivePlanId),
    [workspace, effectivePlanId],
  );

  const effectivePostId = useMemo(() => {
    if (postId && planPosts.some((p) => p.id === postId)) return postId;
    return "";
  }, [planPosts, postId]);

  const filteredMedia = useMemo(() => {
    const q = libQuery.trim().toLowerCase();
    return (workspace?.media ?? []).filter((asset) => {
      if (libFilter === "image" && asset.kind !== "image") return false;
      if (libFilter === "video" && asset.kind !== "video") return false;
      if (libFilter === "unused" && asset.usage_status !== "unused") return false;
      if (libFilter === "mine" && asset.uploaded_by !== actor.name && (!API_MOCK || asset.uploaded_by !== "Lê Thu Hà")) return false;
      if (q && !asset.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [workspace, libFilter, libQuery, actor.name]);

  const addFiles = (files: File[]) => {
    if (!files.length) return;
    const items: UploadQueueItem[] = files.map((file, idx) => ({
      id: `q-${Date.now()}-${idx}`,
      name: file.name,
      kind: file.type.startsWith("video/") ? "video" : "image",
      size_label: `${Math.max(0.1, file.size / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`,
      progress: 100,
    }));
    setQueue((prev) => [...prev, ...items]);
    showToast(`Đã thêm ${items.length} tệp vào hàng đợi nộp.`);
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    addFiles(Array.from(e.target.files ?? []));
    e.target.value = "";
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    addFiles(Array.from(e.dataTransfer.files ?? []));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (queue.length === 0) {
      setFormError("Vui lòng chọn ít nhất một tệp ảnh hoặc video.");
      return;
    }
    if (!effectivePlanId) {
      setFormError("Vui lòng tạo hoặc chọn một kế hoạch trước khi nộp nội dung.");
      return;
    }
    if (!brief.trim()) {
      setFormError("Vui lòng viết brief ngắn cho agent.");
      return;
    }
    setSubmitting(true);
    try {
      await createSubmission({
        files: queue.map((q) => ({ name: q.name, kind: q.kind, size_label: q.size_label })),
        plan_id: effectivePlanId,
        post_id: effectivePostId || null,
        brief: brief.trim(),
        needed_before: neededBefore.trim(),
      });
      setQueue([]);
      setBrief("");
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Không thể gửi nội dung.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleResubmit = (sub: SocialSubmission) => {
    setPlanId(sub.plan_id);
    setPostId(sub.post_id ?? "");
    setBrief(sub.brief);
    setNeededBefore(sub.needed_before);
    seqRef.current += 1;
    setQueue([
      {
        id: `resub-${seqRef.current}`,
        name: sub.title.includes(".") ? sub.title : `${sub.title}-v3.png`,
        kind: sub.media_kind === "video" ? "video" : "image",
        size_label: "2,1 MB",
        progress: 100,
      },
    ]);
    showToast("Đã điền lại thông tin bài nộp để gửi lại cho agent.");
  };

  const mediaUsageLabel = (asset: SocialMediaAsset) => {
    if (asset.usage_status === "processing") return "Agent đang xử lí";
    if (asset.usage_count === 0) return "Chưa dùng";
    return `Dùng ${asset.usage_count} lần`;
  };

  return (
    <>
      <SocialPageHeader
        breadcrumbs={[{ label: "Nộp nội dung" }]}
        title="Nộp nội dung"
        subtitle="Tải ảnh, video, viết brief rồi gửi cho agent. Agent gắn vào bài theo kế hoạch đã duyệt."
      />

      {unavailable ? (
        <SocialApiUnavailableState onRetry={() => void refresh("submit")} />
      ) : error ? (
        <SocialErrorState
          title="Không tải được trang nộp nội dung"
          message={error.message}
          onRetry={() => void refresh("submit")}
        />
      ) : loading || !workspace ? (
        <SocialOverviewSkeleton />
      ) : (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-[400px_1fr]">
          {/* LEFT: Nộp mới form */}
          <form
            id="social-submit-form"
            onSubmit={handleSubmit}
            className="flex flex-col gap-4 rounded-lg border border-line-subtle bg-surface p-5"
          >
            <h2 className="type-h4 hidden text-fg xl:block">Nộp mới</h2>

            {/* Dropzone */}
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDrop}
              className="flex flex-col items-center gap-2.5 rounded-lg border border-dashed border-line bg-bg/40 px-4 py-6 text-center"
            >
              <UploadIcon size={22} className="text-soft" />
              <p className="type-label-s text-fg">
                <span className="hidden md:inline">Kéo thả ảnh hoặc video vào đây</span>
                <span className="md:hidden">Chọn ảnh hoặc video</span>
              </p>
              <p className="type-body-s text-dim">JPG, PNG, WebP, MP4 · tối đa 200 MB mỗi tệp</p>
              <div className="mt-1 hidden md:block">
                <Button variant="secondary" size="s" onClick={() => fileInputRef.current?.click()}>
                  Chọn tệp
                </Button>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="type-micro mt-1 text-link hover:underline md:hidden"
              >
                Mở thư viện thiết bị
              </button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/png,image/jpeg,image/webp,video/mp4"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>

            {/* Queue items */}
            {queue.length > 0 && (
              <div className="flex flex-col gap-2.5">
                {queue.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col gap-2 rounded-md border border-line-subtle bg-bg/60 p-3"
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`flex size-9 shrink-0 items-center justify-center rounded-sm ${
                          item.kind === "image" ? "bg-[var(--blue-muted)]" : "bg-surface-hover"
                        }`}
                      >
                        {item.kind === "video" ? (
                          <PlayIcon size={16} className="text-soft" />
                        ) : (
                          <FileTextIcon size={16} className="text-soft" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="type-label-s truncate text-fg">{item.name}</p>
                        <p className="type-body-s text-dim">
                          {item.size_label} · {item.progress >= 100 ? "xong" : `đang tải ${item.progress}%`}
                        </p>
                      </div>
                      {item.progress >= 100 ? (
                        <CheckCircleIcon size={18} className="shrink-0 text-success" />
                      ) : (
                        <button
                          type="button"
                          aria-label={`Huỷ tải ${item.name}`}
                          onClick={() => setQueue((prev) => prev.filter((q) => q.id !== item.id))}
                          className="rounded-sm p-1 text-dim hover:text-fg"
                        >
                          <CloseIcon size={15} />
                        </button>
                      )}
                    </div>
                    {item.progress < 100 && (
                      <div className="h-1 w-full overflow-hidden rounded-full bg-surface-hover">
                        <div className="h-full bg-accent" style={{ width: `${item.progress}%` }} />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <SelectField
              label="Gắn vào kế hoạch"
              value={effectivePlanId}
              onChange={(e) => {
                setPlanId(e.target.value);
                setPostId("");
              }}
              options={workspace.plans.map((p) => ({ value: p.id, label: p.title }))}
            />

            <SelectField
              label="Gắn vào bài (không bắt buộc)"
              value={effectivePostId}
              onChange={(e) => setPostId(e.target.value)}
              placeholder="Để agent tự gắn vào bài phù hợp"
              options={planPosts.map((p) => ({ value: p.id, label: p.title }))}
            />

            <TextareaField
              label="Brief cho agent"
              placeholder="Mô tả bối cảnh, tông giọng, lưu ý gắn thẻ..."
              helper="Agent đọc brief này để viết caption"
              value={brief}
              onChange={(e) => setBrief(e.target.value)}
            />

            <Field
              label="Cần trước"
              placeholder="17/11 · 17:00"
              value={neededBefore}
              onChange={(e) => setNeededBefore(e.target.value)}
              className="hidden md:flex"
            />

            {formError && <p role="alert" className="type-body-s text-danger">{formError}</p>}

            <div className="hidden md:block">
              <Button type="submit" variant="primary" size="m" disabled={submitting} className="w-full justify-start">
                {submitting ? "Đang gửi..." : "Gửi cho agent"}
              </Button>
            </div>
          </form>

          {/* RIGHT: Bài nộp của tôi + Thư viện media */}
          <div className="flex min-w-0 flex-col gap-5">
            {/* Bài nộp của tôi */}
            <section className="rounded-lg border border-line-subtle bg-surface p-5">
              <div className="mb-3 flex items-center gap-2">
                <h2 className="type-h4 text-fg">Bài nộp của tôi</h2>
                <span className="type-micro text-dim">{workspace.submissions.length}</span>
              </div>

              <div className="divide-y divide-line-subtle">
                {workspace.submissions.map((sub) => (
                  <div key={sub.id} className="flex flex-col gap-2.5 py-3.5 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="mt-0.5 hidden size-9 shrink-0 items-center justify-center rounded-sm bg-[var(--blue-muted)] sm:flex">
                        {sub.media_kind === "video" ? (
                          <PlayIcon size={16} className="text-soft" />
                        ) : (
                          <FileTextIcon size={16} className="text-soft" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="type-label-s font-medium text-fg">{sub.title}</p>
                        <p className="type-body-s text-dim">
                          {sub.plan_title} · {sub.submitted_at}
                        </p>
                        {sub.feedback && <p className="type-body-s mt-1 text-danger">{sub.feedback}</p>}
                        {sub.used_in_note && <p className="type-body-s mt-1 text-soft">{sub.used_in_note}</p>}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-row items-center gap-2 sm:flex-col sm:items-end">
                      <SocialStatusBadge status={sub.status} />
                      {sub.status === "changes_requested" && (
                        <Button variant="secondary" size="s" onClick={() => handleResubmit(sub)}>
                          Nộp lại
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>

            {/* Thư viện media */}
            <section className="flex flex-col gap-4 rounded-lg border border-line-subtle bg-surface p-5">
              <div className="flex items-center gap-2">
                <h2 className="type-h4 text-fg">Thư viện media</h2>
                <span className="type-micro text-dim">
                  {API_MOCK ? workspace.media.length + 119 : workspace.media.length} tệp
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap gap-1.5">
                  {([
                    ["all", "Tất cả"],
                    ["image", "Ảnh"],
                    ["video", "Video"],
                    ["unused", "Chưa dùng"],
                    ["mine", "Của tôi"],
                  ] as const).map(([key, label]) => (
                    <FilterChip key={key} selected={libFilter === key} onClick={() => setLibFilter(key)}>
                      {label}
                    </FilterChip>
                  ))}
                </div>

                <div className="relative w-full sm:w-[190px]">
                  <SearchIcon size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-dim" />
                  <input
                    type="search"
                    value={libQuery}
                    onChange={(e) => setLibQuery(e.target.value)}
                    placeholder="Tìm tệp"
                    aria-label="Tìm tệp trong thư viện media"
                    className="type-body-s h-[34px] w-full rounded-sm border border-line bg-bg/60 pr-3 pl-8 text-fg outline-none placeholder:text-dim focus-visible:border-accent focus-visible:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {filteredMedia.slice(0, 8).map((asset) => (
                  <div key={asset.id} className="flex flex-col gap-1.5">
                    <div
                      className={`flex aspect-[4/3] items-center justify-center rounded-md border border-line-subtle ${
                        asset.usage_status === "unused"
                          ? "bg-surface-hover"
                          : asset.kind === "image"
                            ? "bg-[var(--blue-muted)]"
                            : "bg-surface-hover"
                      }`}
                    >
                      {asset.kind === "video" ? (
                        <PlayIcon size={20} className="text-soft" />
                      ) : (
                        <FileTextIcon size={20} className="text-soft" />
                      )}
                    </div>
                    <p className="type-label-s truncate text-fg">{asset.name}</p>
                    <p className="type-body-s text-[12px] text-dim">{mediaUsageLabel(asset)}</p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      )}

      {/* Mobile sticky bottom CTA (Figma 82:2062) */}
      {!unavailable && !error && !loading && workspace && (
        <div className="sticky bottom-0 z-20 -mx-4 mt-2 border-t border-line-subtle bg-bg/95 px-4 py-3 backdrop-blur-sm md:hidden">
          <Button
            type="submit"
            form="social-submit-form"
            variant="primary"
            size="m"
            disabled={submitting}
            className="w-full justify-start"
          >
            {submitting ? "Đang gửi..." : "Gửi cho agent"}
          </Button>
        </div>
      )}
    </>
  );
}
