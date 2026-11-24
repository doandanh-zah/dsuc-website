"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ProjectCover } from "@/components/members/project-cover";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { CheckIcon, CloseIcon, TrashIcon, UploadIcon } from "@/components/ui/icons";
import { TextareaField } from "@/components/ui/textarea-field";
import { ApiError } from "@/lib/api/client";
import { uploadImage } from "@/lib/api/upload";
import { useLocale } from "@/lib/i18n";
import { getCommonCopy } from "@/lib/i18n/common";
import { getProfileCopy } from "@/lib/i18n/profile";
import {
  PROJECT_LIMITS,
  formFromProject,
  inputFromForm,
  projectErrorField,
  validateProject,
  type Project,
  type ProjectErrors,
  type ProjectForm,
  type ProjectInput,
} from "@/lib/profile/projects";
import { ACCEPTED_TYPES } from "@/lib/upload/rules";

/**
 * Figma "Dự án · Drawer sửa" (80:2912) / bottom sheet on mobile (80:2986).
 * Render inside <Sheet variant="responsive">. Lưu stays disabled until something changes.
 */
export function ProjectDrawer({
  project,
  onClose,
  onSave,
  onDelete,
}: {
  /** null when adding. */
  project: Project | null;
  onClose: () => void;
  onSave: (input: ProjectInput) => Promise<void>;
  onDelete: () => void;
}) {
  const { locale } = useLocale();
  const profileCopy = getProfileCopy(locale);
  const copy = profileCopy.projects;
  const common = getCommonCopy(locale);
  const initial = formFromProject(project);
  const [form, setForm] = useState<ProjectForm>(initial);
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [serverErrors, setServerErrors] = useState<ProjectErrors>({});
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const imageNoteId = useId();

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const errors: ProjectErrors = { ...validateProject(form), ...serverErrors };
  const shown = (k: keyof ProjectForm) => (touched || serverErrors[k] ? errors[k] : undefined);
  const dirty = JSON.stringify(inputFromForm(form)) !== JSON.stringify(inputFromForm(initial));
  const set = (k: keyof ProjectForm, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setServerErrors((previous) => {
      const next = { ...previous };
      delete next[k];
      return next;
    });
  };
  const focusInvalid = () => requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>("[aria-invalid='true']")?.focus());
  const descLength = [...form.description.trim()].length;

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setUploadError(null);
    setPreview(URL.createObjectURL(file));
    setUploading(true);
    try {
      const uploaded = await uploadImage(file);
      set("image_url", uploaded.url);
    } catch (e) {
      setPreview(null);
      setUploadError(e instanceof Error ? e.message : copy.photoUploadFailed);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setError(null);
    if (Object.keys(errors).length > 0) {
      focusInvalid();
      return;
    }
    setSaving(true);
    try {
      await onSave(inputFromForm(form));
    } catch (err) {
      setSaving(false);
      const field = err instanceof ApiError && [409, 422].includes(err.status) ? projectErrorField(err.field) : null;
      if (field && err instanceof ApiError) {
        setServerErrors({ [field]: err.message });
        focusInvalid();
      } else {
        setError(copy.saveFailed(err instanceof Error && err.message ? err.message : undefined));
      }
    }
  };

  const image = preview ?? (form.image_url || null);
  const imageError = uploadError ?? shown("image_url");

  return (
    // Header and footer stay put; only the fields scroll, so Lưu / Huỷ are always on screen
    // (drawer: full height on desktop; bottom sheet: up to 92dvh on mobile).
    <form ref={formRef} noValidate onSubmit={submit} className="flex max-h-[92dvh] flex-col md:h-full md:max-h-none">
      <div className="flex shrink-0 flex-col gap-3 px-5 pt-3 pb-4 md:px-6 md:pt-6">
        <span aria-hidden="true" className="mx-auto h-1 w-10 shrink-0 rounded-full bg-line md:hidden" />
        <div className="flex items-center gap-[10px]">
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <h2 className="type-h3 text-fg">{project ? copy.editProject : copy.addProject}</h2>
            <p className="type-micro text-dim">{copy.drawerSubtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={common.close}
            className="flex rounded-md border border-line-subtle p-2 text-soft transition-colors hover:border-line hover:text-fg"
          >
            <CloseIcon size={16} />
          </button>
        </div>
      </div>

      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-5 pb-6 md:px-6">
        <div className="flex items-center gap-3">
          <ProjectCover
            src={image}
            title={form.title}
            size="thumb"
            className={`h-[72px] w-[120px] shrink-0 rounded-md ${uploading ? "animate-pulse" : ""}`}
          />
          <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
            <input
              ref={fileRef}
              type="file"
              accept={ACCEPTED_TYPES}
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => void pick(e.target.files?.[0])}
            />
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="s" disabled={uploading} aria-invalid={shown("image_url") ? true : undefined} aria-describedby={imageNoteId} onClick={() => fileRef.current?.click()} icon={<UploadIcon size={16} />}>
                {uploading ? copy.uploading : form.image_url ? copy.changePhoto : copy.uploadPhoto}
              </Button>
              {form.image_url && !uploading && (
                <Button variant="ghost" size="s" onClick={() => set("image_url", "")}>
                  {copy.removePhoto}
                </Button>
              )}
            </div>
            <p id={imageNoteId} role={imageError ? "alert" : undefined} className={imageError ? "type-body-s text-danger" : "type-micro text-dim"}>
              {imageError ?? copy.photoHint}
            </p>
          </div>
        </div>

        <Field label={copy.nameLabel} value={form.title} onChange={(e) => set("title", e.target.value)} maxLength={PROJECT_LIMITS.title + 20} error={shown("title")} data-autofocus />
        <Field
          label={copy.resultLabel}
          placeholder={copy.resultPlaceholder}
          value={form.result}
          onChange={(e) => set("result", e.target.value)}
          error={shown("result")}
        />
        <TextareaField
          label={copy.descLabel}
          value={form.description}
          onChange={(e) => set("description", e.target.value)}
          helper={copy.descHelper(PROJECT_LIMITS.description, Math.max(0, PROJECT_LIMITS.description - descLength))}
          error={errors.description}
        />
        <Field
          label={copy.tagsLabel}
          placeholder={copy.tagsPlaceholder}
          value={form.tags}
          onChange={(e) => set("tags", e.target.value)}
          helper={copy.tagsHelper(PROJECT_LIMITS.tags)}
          error={shown("tags")}
        />
        <Field
          label={copy.repoLabel}
          placeholder="https://github.com/…"
          inputMode="url"
          autoCapitalize="none"
          spellCheck={false}
          value={form.repo_url}
          onChange={(e) => set("repo_url", e.target.value)}
          error={shown("repo_url")}
        />
        <Field
          label={copy.demoLabel}
          placeholder="https://…"
          inputMode="url"
          autoCapitalize="none"
          spellCheck={false}
          value={form.demo_url}
          onChange={(e) => set("demo_url", e.target.value)}
          error={shown("demo_url")}
        />

        {error && (
          <p role="alert" className="type-body-s text-danger">
            {error}
          </p>
        )}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-line-subtle bg-raised px-5 py-4 md:px-6">
        {project && (
          <Button variant="danger" onClick={onDelete} disabled={saving} icon={<TrashIcon />}>
            {copy.deleteBtn}
          </Button>
        )}
        <span className="flex-1" />
        <Button variant="ghost" onClick={onClose} disabled={saving} className="max-md:hidden">
          {copy.cancelBtn}
        </Button>
        <Button type="submit" disabled={!dirty || saving || uploading} aria-busy={saving || undefined} icon={<CheckIcon />}>
          {saving ? profileCopy.edit.saving : copy.saveBtn}
        </Button>
      </div>
    </form>
  );
}
