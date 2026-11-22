"use client";

import { useEffect, useRef, useState, type DragEvent } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { AlertCircleIcon, CheckCircleIcon, GripIcon, TrashIcon, UploadIcon } from "@/components/ui/icons";
import { moveItem } from "@/lib/admin/courses";
import { LIMITS, absoluteUpload, pageLabel, urlError, type SlideDraft } from "@/lib/admin/lesson-content";
import { uploadImage } from "@/lib/api/upload";
import { ACCEPTED_TYPES } from "@/lib/upload/rules";
import { useReorder } from "./use-reorder";

/**
 * Figma 146:5074 / 146:5462 "Sửa bài Slide", main column: drop or pick one image per page
 * (PNG/JPG/WebP ≤ 2 MB each, uploaded one by one through /api/upload, added at the end), the PDF link,
 * and the page grid (drag ⋮⋮ or ←→/↑↓ on the grip to reorder; yellow bar where it lands).
 */
export function SlideEditor({
  draft,
  onChange,
  selected,
  onSelect,
  errors,
}: {
  draft: SlideDraft;
  onChange: (next: SlideDraft) => void;
  selected: number | null;
  onSelect: (index: number | null) => void;
  errors: Map<string, string>;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [failures, setFailures] = useState<string[]>([]);
  const [dragOver, setDragOver] = useState(false);
  // Uploads run one after another; each adds its page to the newest draft, not the one at the start.
  const latest = useRef(draft);
  useEffect(() => {
    latest.current = draft;
  }, [draft]);

  const reorder = useReorder(
    "page",
    (from, to) => {
      onChange({ ...draft, pages: moveItem(draft.pages, from, to) });
      if (selected === from) onSelect(to);
    },
    "x",
  );

  const upload = async (files: File[]) => {
    if (!files.length) return;
    setFailures([]);
    const failed: string[] = [];
    for (const [i, file] of files.entries()) {
      setProgress(`Đang tải ${file.name} (${i + 1}/${files.length})…`);
      try {
        const url = absoluteUpload((await uploadImage(file)).url);
        const current = latest.current;
        const next = { ...current, pages: [...current.pages, { image_url: url, alt: "" }] };
        latest.current = next;
        onChange(next);
      } catch (e) {
        failed.push(`${file.name} — ${e instanceof Error ? e.message : "Tải ảnh lên không thành công."}`);
      }
    }
    setProgress(null);
    setFailures(failed);
    if (inputRef.current) inputRef.current.value = "";
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    void upload([...e.dataTransfer.files]);
  };

  const pdfError = draft.pdf_url.trim() ? urlError(draft.pdf_url) : null;
  const pagesError = errors.get("pages");

  return (
    <div className="flex flex-col gap-6">
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_TYPES}
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => void upload([...(e.target.files ?? [])])}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        disabled={progress !== null}
        className={`flex flex-col items-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center transition-colors hover:border-accent ${dragOver ? "border-accent bg-surface-hover" : "border-line"}`}
      >
        <UploadIcon size={20} className="text-soft" />
        <span className="type-body-m text-fg">{progress ?? "Kéo thả ảnh từng trang vào đây hoặc bấm để chọn"}</span>
        <span className="type-micro text-dim">PNG · JPG · WebP ≤ 2 MB mỗi ảnh · không nhận SVG · tỉ lệ 16:9 · thêm vào cuối</span>
      </button>
      <p aria-live="polite" className="sr-only">
        {progress ?? ""}
      </p>
      {failures.length > 0 && (
        <div role="alert" className="type-body-s flex items-start gap-2 rounded-md bg-danger/10 px-3 py-2 text-danger">
          <AlertCircleIcon size={16} className="mt-[2px] shrink-0" />
          <ul>
            {failures.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
      )}

      <Field
        label="Link PDF để học viên tải về (tuỳ chọn)"
        value={draft.pdf_url}
        onChange={(e) => onChange({ ...draft, pdf_url: e.target.value })}
        helper="Dán URL http(s). Không tải file lên."
        error={pdfError ?? errors.get("pdf_url")}
        placeholder="https://"
        inputMode="url"
        spellCheck={false}
        maxLength={LIMITS.url}
      />

      <section aria-labelledby="pages-title" className="flex flex-col gap-4 rounded-lg border border-line-subtle bg-raised p-4 md:p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="pages-title" className="type-body-m font-semibold text-fg">
            {draft.pages.length} trang
          </h2>
          <p className="type-micro flex items-center gap-1 text-dim">
            Kéo <GripIcon size={12} /> hoặc phím mũi tên trên nút kéo để đổi thứ tự
          </p>
        </div>
        {draft.pages.length === 0 ? (
          <p className={`type-body-s ${pagesError ? "text-danger" : "text-soft"}`}>{pagesError ?? "Chưa có trang nào. Tải ảnh từng trang lên ở ô phía trên."}</p>
        ) : (
          <ol className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3 xl:grid-cols-5">
            {draft.pages.map((p, i) => {
              const over = reorder.over?.index === i ? reorder.over : null;
              const missingAlt = !p.alt.trim();
              return (
                <li key={`${p.image_url}-${i}`} {...reorder.dropProps(i)} className={`relative flex flex-col gap-1.5 ${reorder.dragging === i ? "opacity-60" : ""}`}>
                  {over && <span aria-hidden="true" className={`absolute inset-y-0 w-[2px] bg-accent ${over.after ? "-right-[7px]" : "-left-[7px]"}`} />}
                  <button
                    type="button"
                    onClick={() => onSelect(i)}
                    aria-pressed={selected === i}
                    aria-label={`Trang ${pageLabel(i)}${missingAlt ? ", thiếu chữ thay thế" : ""}`}
                    className={`aspect-video overflow-hidden rounded-md border bg-surface ${selected === i ? "border-accent shadow-[0_0_0_1px_var(--yellow)]" : "border-line-subtle hover:border-line"}`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- uploaded slide page */}
                    <img src={p.image_url} alt="" className="size-full object-cover" loading="lazy" />
                  </button>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      {...reorder.gripProps(i, draft.pages.length)}
                      aria-label={`Đổi thứ tự trang ${pageLabel(i)}: kéo, hoặc dùng phím mũi tên`}
                      className="flex cursor-grab touch-none rounded-sm text-dim hover:text-fg"
                    >
                      <GripIcon size={14} />
                    </button>
                    <span className="type-micro flex-1 text-soft">{pageLabel(i)}</span>
                    {missingAlt && <AlertCircleIcon size={14} className="text-(--warning)" aria-hidden="true" />}
                    <button
                      type="button"
                      onClick={() => {
                        onChange({ ...draft, pages: draft.pages.filter((_, j) => j !== i) });
                        onSelect(selected === i ? null : selected !== null && selected > i ? selected - 1 : selected);
                      }}
                      aria-label={`Xoá trang ${pageLabel(i)}`}
                      className="flex rounded-sm text-dim hover:text-danger"
                    >
                      <TrashIcon size={14} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        <p aria-live="polite" className="sr-only">
          {reorder.announcement}
        </p>
      </section>
    </div>
  );
}

/** Aside panel for the selected page: preview, alt text (required), move up / down, delete. */
export function SlidePagePanel({
  draft,
  onChange,
  selected,
  onSelect,
  errors,
}: {
  draft: SlideDraft;
  onChange: (next: SlideDraft) => void;
  selected: number | null;
  onSelect: (index: number | null) => void;
  errors: Map<string, string>;
}) {
  const page = selected !== null ? draft.pages[selected] : undefined;
  if (selected === null || !page) {
    return <p className="type-body-s text-soft">Chọn một trang để sửa chữ thay thế hoặc đổi vị trí.</p>;
  }
  const move = (to: number) => {
    onChange({ ...draft, pages: moveItem(draft.pages, selected, to) });
    onSelect(to);
  };
  const altError = !page.alt.trim() ? "Bắt buộc: mô tả nội dung trang cho trình đọc màn hình." : errors.get(`pages.${selected}.alt`);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="type-body-m font-semibold text-fg">Trang {pageLabel(selected)}</h2>
        <span className="type-micro rounded-sm bg-surface-hover px-2 py-1 text-soft">Đang chọn</span>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- uploaded slide page */}
      <img src={page.image_url} alt="" className="aspect-video w-full rounded-md border border-line-subtle object-cover" />
      <label className="flex flex-col gap-2">
        <span className="type-label-s text-soft">Chữ thay thế (alt) · bắt buộc</span>
        <textarea
          value={page.alt}
          onChange={(e) => onChange({ ...draft, pages: draft.pages.map((p, i) => (i === selected ? { ...p, alt: e.target.value } : p)) })}
          rows={4}
          maxLength={LIMITS.alt}
          aria-invalid={altError ? true : undefined}
          className={`type-body-m w-full resize-y rounded-md border bg-surface px-[14px] py-3 text-fg outline-none focus-visible:border-accent focus-visible:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)] ${altError ? "border-danger" : "border-line"}`}
        />
        <span className={`type-body-s ${altError ? "text-danger" : "text-dim"}`}>{altError ?? "Dùng cho trình đọc màn hình."}</span>
      </label>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="s" onClick={() => move(selected - 1)} disabled={selected === 0}>
          Lên
        </Button>
        <Button variant="secondary" size="s" onClick={() => move(selected + 1)} disabled={selected === draft.pages.length - 1}>
          Xuống
        </Button>
        <span className="flex-1" />
        <Button
          variant="danger"
          size="s"
          onClick={() => {
            onChange({ ...draft, pages: draft.pages.filter((_, i) => i !== selected) });
            onSelect(null);
          }}
        >
          Xoá trang
        </Button>
      </div>
    </div>
  );
}

/** "Kiểm tra trước khi xuất bản" for a slide lesson. */
export function SlideChecklist({ draft }: { draft: SlideDraft }) {
  const missing = draft.pages.map((p, i) => (p.alt.trim() ? null : pageLabel(i))).filter((x): x is string => x !== null);
  const rows: { ok: boolean; text: string }[] = [
    { ok: draft.pages.length > 0, text: draft.pages.length ? `${draft.pages.length} trang` : "Chưa có trang nào" },
    { ok: missing.length === 0, text: missing.length ? `${missing.length} trang thiếu chữ thay thế: ${missing.join(", ")}` : "Mọi trang có chữ thay thế" },
    { ok: Boolean(draft.pdf_url.trim()) && !urlError(draft.pdf_url), text: draft.pdf_url.trim() ? (urlError(draft.pdf_url) ? "Link PDF chưa hợp lệ" : "Có file PDF để tải") : "Chưa có PDF (tuỳ chọn)" },
  ];
  return (
    <ul className="flex flex-col gap-2">
      {rows.map((r) => (
        <li key={r.text} className="type-body-s flex items-start gap-2 text-soft">
          {r.ok ? <CheckCircleIcon size={16} className="mt-[2px] shrink-0 text-success" /> : <AlertCircleIcon size={16} className="mt-[2px] shrink-0 text-(--warning)" />}
          <span>{r.text}</span>
        </li>
      ))}
    </ul>
  );
}
