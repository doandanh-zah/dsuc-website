"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { CodePanel } from "@/components/academy/lesson/code-panel";
import { ReadingArticle } from "@/components/academy/lesson/reading-lesson";
import { RowMenu } from "@/components/admin/users/row-menu";
import { VideoAssetPickerSheet } from "@/components/admin/videos/video-asset-picker";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import {
  AlertCircleIcon,
  CodeIcon,
  CopyIcon,
  FileTextIcon,
  GripIcon,
  ListIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
  UploadIcon,
  VideoIcon,
} from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import {
  LIMITS,
  MEDIA_ID_PATTERN,
  applyMarkdown,
  highlightText,
  imageMarkdown,
  isSvgUrl,
  languageOf,
  learnerContent,
  parseHighlight,
  urlError,
  videoSource,
  type FileDraft,
  type MarkdownAction,
  type ReadingDraft,
  type ReadingMediaDraft,
  absoluteUpload,
} from "@/lib/admin/lesson-content";
import { moveItem } from "@/lib/admin/courses";
import { uploadImage } from "@/lib/api/upload";
import { ACCEPTED_TYPES } from "@/lib/upload/rules";
import { useReorder } from "./use-reorder";

export type ReadingMode = "edit" | "split" | "preview";

const TOOLS: { action: MarkdownAction; label: string; text: ReactNode; mobile: boolean }[] = [
  { action: "h2", label: "Tiêu đề mục (H2)", text: "H2", mobile: true },
  { action: "h3", label: "Tiêu đề nhỏ (H3)", text: "H3", mobile: false },
  { action: "bold", label: "In đậm", text: <b className="font-bold">B</b>, mobile: true },
  { action: "italic", label: "In nghiêng", text: <i className="font-serif italic">I</i>, mobile: true },
  { action: "link", label: "Chèn link", text: "Link", mobile: true },
  { action: "list", label: "Danh sách", text: <ListIcon size={16} />, mobile: true },
];

const toolButton = "type-micro inline-flex h-8 min-w-8 items-center justify-center gap-1.5 rounded-sm px-2 text-soft transition-colors hover:bg-surface-hover hover:text-fg";

/**
 * Figma 142:4654 / 142:5019 "Sửa bài Đọc": Markdown with a toolbar, a live preview with the learner
 * renderer (raw HTML never rendered), image upload through /api/upload, and the "Khối code" list that
 * feeds the learner code panel (`files[]`).
 */
export function ReadingEditor({
  draft,
  onChange,
  mode,
  errors,
}: {
  draft: ReadingDraft;
  onChange: (next: ReadingDraft) => void;
  /** Desktop layout; under 1024px the screen shows one pane at a time through `mode` too. */
  mode: ReadingMode;
  /** Problems by field (`markdown`, `files.0.name` …), shown once the user tried to save or publish. */
  errors: Map<string, string>;
}) {
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [imageOpen, setImageOpen] = useState(false);
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [editingMedia, setEditingMedia] = useState<number | "new" | null>(null);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);
  const markdownError = errors.get("markdown");
  const editorId = useId();
  const mediaList = draft.media ?? [];

  const set = (patch: Partial<ReadingDraft>) => onChange({ ...draft, ...patch });

  const act = (action: MarkdownAction) => {
    const el = textRef.current;
    const sel = el ? { start: el.selectionStart, end: el.selectionEnd } : { start: draft.markdown.length, end: draft.markdown.length };
    const next = applyMarkdown(draft.markdown, sel, action);
    set({ markdown: next.value });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(next.selection.start, next.selection.end);
    });
  };

  const insertImage = (url: string, alt: string) => {
    const at = textRef.current?.selectionStart ?? draft.markdown.length;
    const next = imageMarkdown(draft.markdown, at, url, alt);
    set({ markdown: next.value });
    requestAnimationFrame(() => {
      textRef.current?.focus();
      textRef.current?.setSelectionRange(next.caret, next.caret);
    });
  };

  const preview = learnerContent(draft);
  const showEdit = mode !== "preview";
  const showPreview = mode !== "edit";

  return (
    <div className="flex flex-col gap-6">
      <section aria-label="Nội dung bài đọc" className="overflow-hidden rounded-lg border border-line-subtle bg-raised">
        {showEdit && (
          <div role="toolbar" aria-label="Định dạng Markdown" aria-controls={editorId} className="flex flex-wrap items-center gap-1 border-b border-line-subtle px-3 py-2">
            {TOOLS.map((t) => (
              <button key={t.action} type="button" aria-label={t.label} title={t.label} onClick={() => act(t.action)} className={`${toolButton} ${t.mobile ? "" : "max-md:hidden"}`}>
                {t.text}
              </button>
            ))}
            <span aria-hidden="true" className="mx-1 h-4 w-px bg-line-subtle" />
            <button type="button" onClick={() => act("code")} className={toolButton} aria-label="Chèn khối code">
              <CodeIcon size={16} />
              <span className="max-md:hidden">Khối code</span>
            </button>
            <button type="button" onClick={() => setImageOpen(true)} className={toolButton} aria-label="Chèn ảnh">
              <UploadIcon size={16} />
              <span className="max-md:hidden">Chèn ảnh</span>
            </button>
          </div>
        )}
        <div className={showEdit && showPreview ? "grid lg:grid-cols-2" : ""}>
          {showEdit && (
            <div className="flex flex-col">
              <label htmlFor={editorId} className="sr-only">
                Nội dung Markdown
              </label>
              <textarea
                id={editorId}
                ref={textRef}
                value={draft.markdown}
                onChange={(e) => set({ markdown: e.target.value })}
                onKeyDown={(e) => {
                  if ((e.metaKey || e.ctrlKey) && (e.key === "b" || e.key === "i")) {
                    e.preventDefault();
                    act(e.key === "b" ? "bold" : "italic");
                  }
                }}
                spellCheck={false}
                aria-invalid={markdownError ? true : undefined}
                aria-describedby={`${editorId}-help${markdownError ? ` ${editorId}-error` : ""}`}
                placeholder={"## Tiêu đề mục\n\nNội dung bài đọc…"}
                className="type-code min-h-[420px] w-full flex-1 resize-y bg-[var(--code-bg)] p-4 leading-7 text-fg outline-none placeholder:text-dim focus-visible:shadow-[inset_0_0_0_2px_var(--yellow)] lg:min-h-[520px]"
              />
              <p id={`${editorId}-help`} className="type-micro border-t border-line-subtle px-4 py-2 text-dim">
                Markdown · {draft.markdown.length.toLocaleString("vi-VN")}/{LIMITS.markdown.toLocaleString("vi-VN")} ký tự · không nhận HTML · gọi code trong bài bằng [dòng 10-15](#lib.rs:L10-15)
              </p>
              {markdownError && (
                <p id={`${editorId}-error`} role="alert" className="type-body-s flex items-center gap-2 bg-danger/10 px-4 py-2 text-danger">
                  <AlertCircleIcon size={16} />
                  {markdownError}
                </p>
              )}
            </div>
          )}
          {showPreview && (
            <div className={`flex min-w-0 flex-col gap-4 p-5 ${showEdit ? "border-line-subtle max-lg:hidden lg:border-l" : ""}`}>
              <p className="type-micro text-dim">Xem trước · giống trang học viên</p>
              {preview?.type === "reading" ? (
                <>
                  <ReadingArticle markdown={preview.markdown} />
                  {preview.files.length > 0 && <CodePanel files={preview.files} focus={null} className="max-h-[420px]" />}
                </>
              ) : (
                <p className="type-body-s text-soft">Chưa có nội dung để xem trước.</p>
              )}
            </div>
          )}
        </div>
      </section>

      <FilesPanel
        files={draft.files}
        errors={errors}
        onChange={(files) => set({ files })}
        onEdit={setEditing}
      />

      <MediaPanel
        media={mediaList}
        errors={errors}
        copiedSlug={copiedSlug}
        onChange={(media) => set({ media })}
        onEdit={setEditingMedia}
        onCopySnippet={(item) => {
          const snippet = `[${item.title || item.id}](#media:${item.id})`;
          void navigator.clipboard?.writeText?.(snippet).catch(() => {});
          setCopiedSlug(item.id);
          window.setTimeout(() => setCopiedSlug((cur) => (cur === item.id ? null : cur)), 1800);
        }}
        onInsertSnippet={(item) => {
          const snippet = `[${item.title || item.id}](#media:${item.id})`;
          const at = textRef.current?.selectionStart ?? draft.markdown.length;
          const before = draft.markdown.slice(0, at);
          const after = draft.markdown.slice(at);
          const lead = before && !before.endsWith("\n") ? "\n\n" : "";
          set({ markdown: `${before}${lead}${snippet}\n${after}` });
        }}
      />

      <ImageInsertSheet open={imageOpen} onClose={() => setImageOpen(false)} onInsert={insertImage} />
      <FileSheet
        file={editing === null ? null : editing === "new" ? null : (draft.files[editing] ?? null)}
        open={editing !== null}
        index={editing === "new" ? draft.files.length : (editing ?? 0)}
        takenNames={draft.files.filter((_, i) => i !== editing).map((f) => f.name.trim())}
        onClose={() => setEditing(null)}
        onSave={(file) => {
          const files = editing === "new" || editing === null ? [...draft.files, file] : draft.files.map((f, i) => (i === editing ? file : f));
          set({ files });
          setEditing(null);
        }}
      />
      <MediaSheet
        item={editingMedia === null || editingMedia === "new" ? null : (mediaList[editingMedia] ?? null)}
        open={editingMedia !== null}
        index={editingMedia === "new" ? mediaList.length : (editingMedia ?? 0)}
        takenIds={mediaList.filter((_, i) => i !== editingMedia).map((m) => m.id.trim())}
        onClose={() => setEditingMedia(null)}
        onSave={(item) => {
          const next =
            editingMedia === "new" || editingMedia === null
              ? [...mediaList, item]
              : mediaList.map((m, i) => (i === editingMedia ? item : m));
          set({ media: next });
          setEditingMedia(null);
        }}
      />
    </div>
  );
}

function FilesPanel({
  files,
  errors,
  onChange,
  onEdit,
}: {
  files: FileDraft[];
  errors: Map<string, string>;
  onChange: (files: FileDraft[]) => void;
  onEdit: (index: number | "new") => void;
}) {
  const reorder = useReorder("file", (from, to) => onChange(moveItem(files, from, to)));
  const full = files.length >= LIMITS.files;
  const listError = errors.get("files");
  return (
    <section aria-labelledby="files-title" className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-raised p-4 md:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 id="files-title" className="type-body-m font-semibold text-fg">
          Khối code <span className="font-normal text-soft max-md:hidden">· panel bên phải của học viên</span>
        </h2>
        <Button variant="ghost" size="s" onClick={() => onEdit("new")} disabled={full} icon={<PlusIcon size={16} />}>
          Thêm file
        </Button>
      </div>
      {files.length === 0 ? (
        <p className="type-body-s text-soft">Chưa có file. Bài đọc không có khối code thì học viên chỉ thấy phần chữ.</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {files.map((f, i) => {
            const fieldError = ["name", "code", "path", "language", "highlight"].map((k) => errors.get(`files.${i}.${k}`)).find(Boolean);
            const over = reorder.over?.index === i ? reorder.over : null;
            return (
              <li
                key={i}
                {...reorder.dropProps(i)}
                className={`relative flex flex-col gap-1 rounded-md border bg-surface px-3 py-2.5 ${reorder.dragging === i ? "border-accent opacity-70" : fieldError ? "border-danger" : "border-line-subtle"}`}
              >
                {over && <span aria-hidden="true" className={`absolute inset-x-2 h-[2px] bg-accent ${over.after ? "-bottom-[5px]" : "-top-[5px]"}`} />}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    {...reorder.gripProps(i, files.length)}
                    aria-label={`Đổi thứ tự file ${f.name || i + 1}: kéo, hoặc dùng phím mũi tên lên và xuống`}
                    className="flex cursor-grab touch-none rounded-sm text-dim hover:text-fg"
                  >
                    <GripIcon size={16} />
                  </button>
                  <FileTextIcon size={16} className="shrink-0 text-soft" />
                  <span className="type-code min-w-0 flex-1 truncate text-fg">{f.path || f.name || "Chưa có tên"}</span>
                  <span className="type-micro rounded-sm bg-surface-hover px-2 py-0.5 text-soft">{(f.language || "text").toUpperCase()}</span>
                  <span className="type-micro text-dim max-md:hidden">{f.highlight.length ? `Tô dòng ${highlightText(f.highlight)}` : "—"}</span>
                  <RowMenu
                    label={`Thao tác cho file ${f.name || i + 1}`}
                    items={[
                      { label: "Sửa", icon: <PencilIcon size={16} />, onSelect: () => onEdit(i) },
                      { label: "Xoá", icon: <TrashIcon size={16} />, danger: true, onSelect: () => onChange(files.filter((_, j) => j !== i)) },
                    ]}
                  />
                </div>
                {fieldError && <p className="type-body-s text-danger">{fieldError}</p>}
              </li>
            );
          })}
        </ol>
      )}
      {listError && <p className="type-body-s text-danger">{listError}</p>}
      <p className="type-micro text-dim">
        Gọi trong bài bằng [dòng 10-15](#lib.rs:L10-15). File đầu tiên mở sẵn. Tối đa {LIMITS.files} file.
      </p>
      <p aria-live="polite" className="sr-only">
        {reorder.announcement}
      </p>
    </section>
  );
}

/** Add or edit one code file: name, path, language, highlighted lines, code. */
function FileSheet({
  file,
  open,
  index,
  takenNames,
  onClose,
  onSave,
}: {
  file: FileDraft | null;
  open: boolean;
  index: number;
  takenNames: string[];
  onClose: () => void;
  onSave: (file: FileDraft) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} label={file ? "Sửa khối code" : "Thêm khối code"} variant="responsive">
      <FileForm file={file} index={index} takenNames={takenNames} onCancel={onClose} onSave={onSave} />
    </Sheet>
  );
}

function FileForm({
  file,
  index,
  takenNames,
  onCancel,
  onSave,
}: {
  file: FileDraft | null;
  index: number;
  takenNames: string[];
  onCancel: () => void;
  onSave: (file: FileDraft) => void;
}) {
  const [name, setName] = useState(file?.name ?? "");
  const [path, setPath] = useState(file?.path ?? "");
  const [language, setLanguage] = useState(file?.language ?? "");
  const [lines, setLines] = useState(file ? highlightText(file.highlight) : "");
  const [code, setCode] = useState(file?.code ?? "");
  const [touched, setTouched] = useState(false);
  const codeId = useId();

  const ranges = parseHighlight(lines);
  const errors = {
    name: !name.trim() ? "Nhập tên file." : name.trim().length > LIMITS.fileName ? `Tối đa ${LIMITS.fileName} ký tự.` : takenNames.includes(name.trim()) ? "Tên file trùng với khối khác." : null,
    code: !code.trim() ? "Dán code của file." : code.length > LIMITS.code ? `Tối đa ${LIMITS.code.toLocaleString("vi-VN")} ký tự.` : null,
    lines: ranges === null ? "Ghi số dòng hoặc khoảng, cách nhau bằng dấu phẩy: 10-15, 20." : null,
  };
  const ok = !errors.name && !errors.code && !errors.lines;

  return (
    <form
      className="flex h-full flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        if (!ok || !ranges) return;
        onSave({ name: name.trim(), path: path.trim(), language: language.trim() || languageOf(name), code, highlight: ranges });
      }}
    >
      <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-6">
        <h2 className="type-h3 text-fg">{file ? `Sửa khối code ${index + 1}` : "Thêm khối code"}</h2>
        <Field
          label="Tên file (tab của panel code)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => !language && name && setLanguage(languageOf(name))}
          error={touched ? (errors.name ?? undefined) : undefined}
          placeholder="lib.rs"
          maxLength={LIMITS.fileName}
          spellCheck={false}
          data-autofocus
        />
        <Field label="Đường dẫn (tuỳ chọn)" value={path} onChange={(e) => setPath(e.target.value)} placeholder="programs/counter/src/lib.rs" maxLength={LIMITS.filePath} spellCheck={false} />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Ngôn ngữ" value={language} onChange={(e) => setLanguage(e.target.value)} placeholder={languageOf(name)} maxLength={LIMITS.language} spellCheck={false} />
          <Field
            label="Tô dòng (tuỳ chọn)"
            value={lines}
            onChange={(e) => setLines(e.target.value)}
            placeholder="10-15, 20"
            error={touched ? (errors.lines ?? undefined) : undefined}
            inputMode="numeric"
          />
        </div>
        <div className="flex flex-col gap-2">
          <label htmlFor={codeId} className="type-label-s text-soft">
            Code
          </label>
          <textarea
            id={codeId}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            spellCheck={false}
            aria-invalid={touched && errors.code ? true : undefined}
            aria-describedby={touched && errors.code ? `${codeId}-error` : undefined}
            className={`type-code min-h-[280px] w-full resize-y rounded-md border bg-[var(--code-bg)] p-3 text-fg outline-none focus-visible:border-accent focus-visible:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)] ${
              touched && errors.code ? "border-danger" : "border-line"
            }`}
          />
          {touched && errors.code && (
            <p id={`${codeId}-error`} className="type-body-s text-danger">
              {errors.code}
            </p>
          )}
        </div>
      </div>
      <div className="flex justify-end gap-3 border-t border-line-subtle px-6 py-4">
        <Button variant="ghost" onClick={onCancel}>
          Huỷ
        </Button>
        <Button type="submit">{file ? "Lưu file" : "Thêm file"}</Button>
      </div>
    </form>
  );
}

/**
 * "Chèn ảnh": PNG/JPG/WebP ≤ 2 MB through /api/upload (SVG refused: it can carry script), alt text
 * required, then `![alt](url)` goes in at the cursor.
 */
function ImageInsertSheet({ open, onClose, onInsert }: { open: boolean; onClose: () => void; onInsert: (url: string, alt: string) => void }) {
  return (
    <Sheet open={open} onClose={onClose} label="Chèn ảnh" variant="responsive" fit>
      <ImageForm
        onCancel={onClose}
        onInsert={(url, alt) => {
          onInsert(url, alt);
          onClose();
        }}
      />
    </Sheet>
  );
}

function ImageForm({ onCancel, onInsert }: { onCancel: () => void; onInsert: (url: string, alt: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [alt, setAlt] = useState("");
  const [touched, setTouched] = useState(false);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy(file.name);
    try {
      setUrl(absoluteUpload((await uploadImage(file)).url));
    } catch (e) {
      setError(`${file.name} — ${e instanceof Error ? e.message : "Tải ảnh lên không thành công."}`);
    } finally {
      setBusy(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const altError = !alt.trim() ? "Nhập chữ thay thế để trình đọc màn hình mô tả ảnh." : alt.length > LIMITS.alt ? `Tối đa ${LIMITS.alt} ký tự.` : null;

  return (
    <form
      className="flex flex-col gap-5 p-6"
      onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        if (url && !altError) onInsert(url, alt.trim());
      }}
    >
      <h2 className="type-h3 text-fg">Chèn ảnh</h2>
      <input ref={inputRef} type="file" accept={ACCEPTED_TYPES} className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void pick(e.target.files?.[0])} />
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- admin preview of an uploaded URL
        <img src={url} alt="" className="max-h-[220px] w-full rounded-md border border-line-subtle object-contain" />
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy !== null}
          className="flex flex-col items-center gap-2 rounded-md border border-dashed border-line px-4 py-8 text-soft transition-colors hover:border-accent hover:text-accent"
        >
          <UploadIcon size={18} />
          <span className="type-body-s">{busy ? `Đang tải ${busy}…` : "Chọn ảnh để tải lên"}</span>
          <span className="type-micro text-dim">PNG · JPG · WebP ≤ 2 MB · không nhận SVG</span>
        </button>
      )}
      {error && (
        <p role="alert" className="type-body-s flex items-start gap-2 rounded-md bg-danger/10 px-3 py-2 text-danger">
          <AlertCircleIcon size={16} className="mt-[2px] shrink-0" />
          {error}
        </p>
      )}
      <Field
        label="Chữ thay thế (alt) · bắt buộc"
        value={alt}
        onChange={(e) => setAlt(e.target.value)}
        error={touched ? (altError ?? undefined) : undefined}
        helper="Mô tả nội dung ảnh cho người không nhìn thấy."
        maxLength={LIMITS.alt}
        data-autofocus
      />
      <div className="flex justify-end gap-3">
        {url && (
          <Button variant="ghost" onClick={() => inputRef.current?.click()} disabled={busy !== null}>
            Đổi ảnh
          </Button>
        )}
        <span className="flex-1" />
        <Button variant="ghost" onClick={onCancel}>
          Huỷ
        </Button>
        <Button type="submit" disabled={!url || busy !== null}>
          Chèn vào bài
        </Button>
      </div>
    </form>
  );
}

/**
 * Figma 166:9443 — Embedded video media[] panel for Reading lessons (up to 6 items, `#media:<id>`).
 */
function MediaPanel({
  media,
  errors,
  copiedSlug,
  onChange,
  onEdit,
  onCopySnippet,
  onInsertSnippet,
}: {
  media: ReadingMediaDraft[];
  errors: Map<string, string>;
  copiedSlug: string | null;
  onChange: (media: ReadingMediaDraft[]) => void;
  onEdit: (index: number | "new") => void;
  onCopySnippet: (item: ReadingMediaDraft) => void;
  onInsertSnippet: (item: ReadingMediaDraft) => void;
}) {
  const reorder = useReorder("media", (from, to) => onChange(moveItem(media, from, to)));
  const full = media.length >= LIMITS.media;
  const listError = errors.get("media");

  return (
    <section aria-labelledby="reading-media-title" className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-raised p-4 md:p-5">
      <div className="flex items-center justify-between gap-3">
        <h2 id="reading-media-title" className="type-body-m font-semibold text-fg">
          Video nhúng trong bài đọc <span className="font-normal text-soft max-md:hidden">· media[] ({media.length}/{LIMITS.media})</span>
        </h2>
        <Button variant="ghost" size="s" onClick={() => onEdit("new")} disabled={full} icon={<PlusIcon size={16} />}>
          Thêm video nhúng
        </Button>
      </div>
      {media.length === 0 ? (
        <p className="type-body-s text-soft">
          Chưa có video nhúng. Thêm video (YouTube hoặc HTML5 có phụ đề) rồi nhúng vào Markdown bằng cú pháp <code className="type-code text-accent">[Tiêu đề](#media:slug)</code>.
        </p>
      ) : (
        <ol className="flex flex-col gap-2">
          {media.map((m, i) => {
            const fieldError = ["id", "title", "video_url", "poster_url", "start_seconds", "end_seconds"]
              .map((k) => errors.get(`media.${i}.${k}`))
              .find(Boolean);
            const over = reorder.over?.index === i ? reorder.over : null;
            return (
              <li
                key={i}
                {...reorder.dropProps(i)}
                className={`relative flex flex-col gap-1.5 rounded-md border bg-surface px-3 py-2.5 ${
                  reorder.dragging === i ? "border-accent opacity-70" : fieldError ? "border-danger" : "border-line-subtle"
                }`}
              >
                {over && <span aria-hidden="true" className={`absolute inset-x-2 h-[2px] bg-accent ${over.after ? "-bottom-[5px]" : "-top-[5px]"}`} />}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    {...reorder.gripProps(i, media.length)}
                    aria-label={`Đổi thứ tự video nhúng ${m.title || i + 1}`}
                    className="flex cursor-grab touch-none rounded-sm text-dim hover:text-fg"
                  >
                    <GripIcon size={16} />
                  </button>
                  <VideoIcon size={16} className="shrink-0 text-soft" />
                  <div className="min-w-0 flex-1">
                    <p className="type-body-s truncate font-medium text-fg">{m.title || "Chưa có tiêu đề"}</p>
                    <p className="type-code truncate text-xs text-dim">
                      #media:{m.id || "?"}
                      {m.video_asset_id ? " · Đã gắn Video Asset" : ""}
                      {m.start_seconds != null || m.end_seconds != null
                        ? ` · ${m.start_seconds ?? 0}s–${m.end_seconds ?? "hết"}s`
                        : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onCopySnippet(m)}
                    className="type-micro inline-flex items-center gap-1 rounded-sm border border-line px-2 py-1 text-soft hover:border-accent hover:text-accent"
                    title={`Sao chép [${m.title || m.id}](#media:${m.id})`}
                  >
                    <CopyIcon size={13} />
                    {copiedSlug === m.id ? "Đã chép!" : `#media:${m.id}`}
                  </button>
                  <button
                    type="button"
                    onClick={() => onInsertSnippet(m)}
                    className="type-micro rounded-sm border border-line-subtle px-2 py-1 text-dim hover:border-accent hover:text-fg"
                  >
                    Chèn
                  </button>
                  <RowMenu
                    label={`Thao tác cho video nhúng ${m.title || i + 1}`}
                    items={[
                      { label: "Sửa", icon: <PencilIcon size={16} />, onSelect: () => onEdit(i) },
                      { label: "Xoá", icon: <TrashIcon size={16} />, danger: true, onSelect: () => onChange(media.filter((_, j) => j !== i)) },
                    ]}
                  />
                </div>
                {fieldError && <p className="type-body-s text-danger">{fieldError}</p>}
              </li>
            );
          })}
        </ol>
      )}
      {listError && <p className="type-body-s text-danger">{listError}</p>}
      <p className="type-micro text-dim">
        Tối đa {LIMITS.media} video nhúng · slug chỉ gồm chữ thường, số, &ldquo;-&rdquo;, &ldquo;_&rdquo; · ảnh bìa không nhận tệp .svg.
      </p>
      <p aria-live="polite" className="sr-only">
        {reorder.announcement}
      </p>
    </section>
  );
}

function MediaSheet({
  item,
  open,
  index,
  takenIds,
  onClose,
  onSave,
}: {
  item: ReadingMediaDraft | null;
  open: boolean;
  index: number;
  takenIds: string[];
  onClose: () => void;
  onSave: (item: ReadingMediaDraft) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} label={item ? "Sửa video nhúng" : "Thêm video nhúng"} variant="responsive">
      <MediaForm item={item} index={index} takenIds={takenIds} onCancel={onClose} onSave={onSave} />
    </Sheet>
  );
}

function MediaForm({
  item,
  index,
  takenIds,
  onCancel,
  onSave,
}: {
  item: ReadingMediaDraft | null;
  index: number;
  takenIds: string[];
  onCancel: () => void;
  onSave: (item: ReadingMediaDraft) => void;
}) {
  const [slug, setSlug] = useState(item?.id ?? "");
  const [title, setTitle] = useState(item?.title ?? "");
  const [videoAssetId, setVideoAssetId] = useState<string | null>(item?.video_asset_id ?? null);
  const [videoUrl, setVideoUrl] = useState(item?.video_url ?? "");
  const [posterUrl, setPosterUrl] = useState(item?.poster_url ?? "");
  const [startSec, setStartSec] = useState(item?.start_seconds != null ? String(item.start_seconds) : "");
  const [endSec, setEndSec] = useState(item?.end_seconds != null ? String(item.end_seconds) : "");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [touched, setTouched] = useState(false);

  const trimmedSlug = slug.trim();
  const sNum = startSec.trim() ? Number(startSec.trim()) : null;
  const eNum = endSec.trim() ? Number(endSec.trim()) : null;
  const src = videoSource(videoUrl);

  const errs = {
    id: !trimmedSlug
      ? "Nhập mã slug (VD: demo-pda)."
      : !MEDIA_ID_PATTERN.test(trimmedSlug)
        ? "Slug chỉ gồm chữ thường, số, '-' hoặc '_' (tối đa 64 ký tự, bắt đầu bằng chữ/số)."
        : takenIds.includes(trimmedSlug)
          ? "Slug này đã được dùng trong bài."
          : null,
    title: !title.trim() ? "Nhập tiêu đề video." : title.trim().length > LIMITS.mediaTitle ? `Tối đa ${LIMITS.mediaTitle} ký tự.` : null,
    video_url: src.kind === "empty" ? "Nhập link video hoặc chọn từ thư viện." : src.kind === "invalid" ? src.message : null,
    poster_url: posterUrl.trim()
      ? isSvgUrl(posterUrl)
        ? "Ảnh bìa không chấp nhận tệp .svg."
        : urlError(posterUrl)
      : null,
    start_seconds: sNum !== null && (!Number.isInteger(sNum) || sNum < 0 || sNum > LIMITS.maxSeconds) ? "Số giây không hợp lệ." : null,
    end_seconds:
      eNum !== null && (!Number.isInteger(eNum) || eNum < 1 || eNum > LIMITS.maxSeconds)
        ? "Số giây không hợp lệ."
        : sNum !== null && eNum !== null && eNum <= sNum
          ? "Thời điểm kết thúc phải lớn hơn thời điểm bắt đầu."
          : null,
  };

  const valid = !errs.id && !errs.title && !errs.video_url && !errs.poster_url && !errs.start_seconds && !errs.end_seconds;

  return (
    <>
      <form
        className="flex h-full flex-col"
        onSubmit={(e) => {
          e.preventDefault();
          setTouched(true);
          if (!valid) return;
          onSave({
            id: trimmedSlug,
            title: title.trim(),
            video_asset_id: videoAssetId,
            video_url: videoUrl.trim(),
            poster_url: posterUrl.trim(),
            start_seconds: sNum,
            end_seconds: eNum,
          });
        }}
      >
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="type-h3 text-fg">{item ? `Sửa video nhúng ${index + 1}` : "Thêm video nhúng"}</h2>
            <Button type="button" variant="secondary" size="s" icon={<VideoIcon size={15} />} onClick={() => setPickerOpen(true)}>
              Chọn từ thư viện
            </Button>
          </div>
          {videoAssetId && (
            <div className="flex items-center justify-between rounded-md border border-line bg-surface px-3 py-2">
              <span className="type-micro text-fg">Đã gắn Video Asset: {videoAssetId}</span>
              <button type="button" onClick={() => setVideoAssetId(null)} className="type-micro text-dim hover:text-danger">
                Gỡ
              </button>
            </div>
          )}
          <Field
            label="Mã slug (dùng trong #media:<slug>)"
            value={slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="demo-pda"
            error={touched ? (errs.id ?? undefined) : undefined}
            spellCheck={false}
            data-autofocus
          />
          <Field
            label="Tiêu đề video"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Demo tạo PDA trên Devnet"
            error={touched ? (errs.title ?? undefined) : undefined}
            maxLength={LIMITS.mediaTitle}
          />
          <Field
            label="Link video"
            value={videoUrl}
            onChange={(e) => setVideoUrl(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=... hoặc https://cdn.../demo.mp4"
            error={touched ? (errs.video_url ?? undefined) : undefined}
            inputMode="url"
            spellCheck={false}
          />
          <Field
            label="Link ảnh bìa (poster_url · tuỳ chọn, không nhận .svg)"
            value={posterUrl}
            onChange={(e) => setPosterUrl(e.target.value)}
            placeholder="https://cdn.../poster.jpg"
            error={touched ? (errs.poster_url ?? undefined) : undefined}
            inputMode="url"
            spellCheck={false}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Bắt đầu từ giây (tuỳ chọn)"
              value={startSec}
              onChange={(e) => setStartSec(e.target.value)}
              placeholder="0"
              error={touched ? (errs.start_seconds ?? undefined) : undefined}
              inputMode="numeric"
            />
            <Field
              label="Kết thúc tại giây (tuỳ chọn)"
              value={endSec}
              onChange={(e) => setEndSec(e.target.value)}
              placeholder="120"
              error={touched ? (errs.end_seconds ?? undefined) : undefined}
              inputMode="numeric"
            />
          </div>
        </div>
        <div className="flex justify-end gap-3 border-t border-line-subtle px-6 py-4">
          <Button variant="ghost" onClick={onCancel}>
            Huỷ
          </Button>
          <Button type="submit">{item ? "Lưu video" : "Thêm video"}</Button>
        </div>
      </form>

      <VideoAssetPickerSheet
        open={pickerOpen}
        defaultUrl={videoUrl}
        defaultTitle={title}
        onClose={() => setPickerOpen(false)}
        onSelect={(video) => {
          setVideoAssetId(video.id);
          setVideoUrl(video.source_url);
          if (!title.trim()) setTitle(video.title);
          setPickerOpen(false);
        }}
      />
    </>
  );
}
