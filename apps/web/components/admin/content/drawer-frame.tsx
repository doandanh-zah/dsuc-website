import type { FormEvent, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { CheckIcon, CloseIcon } from "@/components/ui/icons";

/** Shared drawer layout: title + close, the form body, then Huỷ / Lưu pinned to the bottom. */
export function DrawerFrame({
  title,
  onClose,
  onSubmit,
  saving,
  error,
  submitDisabled = false,
  submitLabel = "Lưu",
  savingLabel = "Đang lưu",
  closeDisabled = false,
  children,
}: {
  title: string;
  onClose: () => void;
  onSubmit: () => void;
  saving: boolean;
  error: string | null;
  submitDisabled?: boolean;
  submitLabel?: string;
  savingLabel?: string;
  closeDisabled?: boolean;
  children: ReactNode;
}) {
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSubmit();
  };
  return (
    <form noValidate onSubmit={submit} className="flex h-full flex-col gap-5 overflow-y-auto p-5 md:p-7">
      <div className="flex items-center justify-between gap-4">
        <h2 className="type-h3 text-fg">{title}</h2>
        <button
          type="button"
          onClick={onClose}
          disabled={closeDisabled}
          aria-label="Đóng"
          className="flex rounded-md border border-line-subtle p-2 text-soft transition-colors hover:border-line hover:text-fg"
        >
          <CloseIcon />
        </button>
      </div>
      {children}
      <div className="min-h-2 flex-1" />
      {error && (
        <p role="alert" className="type-body-s text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-3">
        <Button variant="ghost" onClick={onClose} disabled={closeDisabled}>
          Huỷ
        </Button>
        <Button type="submit" disabled={saving || submitDisabled} icon={<CheckIcon />}>
          {saving ? savingLabel : submitLabel}
        </Button>
      </div>
    </form>
  );
}

export function saveErrorMessage(error: unknown): string {
  const detail = error instanceof Error && error.message ? error.message : "lỗi không xác định";
  return `Không lưu được: ${detail}`;
}
