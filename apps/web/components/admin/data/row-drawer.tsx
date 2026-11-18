"use client";

import { useState, type FormEvent } from "react";
import { saveErrorMessage } from "@/components/admin/content/drawer-frame";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { CheckIcon, CloseIcon, LockIcon, TrashIcon } from "@/components/ui/icons";
import { SelectField } from "@/components/ui/select-field";
import { TextareaField } from "@/components/ui/textarea-field";
import { Toggle } from "@/components/ui/toggle";
import { formRecord, initialForm, shortId, validateForm, type AdminField, type AdminRow, type AdminTable, type RowForm } from "@/lib/admin/data";
import { relativeOrDate } from "./cells";

/** "title · text · bắt buộc" — the label Figma uses for generated fields. */
function fieldLabel(f: AdminField): string {
  const parts = [f.label ?? f.name, f.type];
  if (f.required) parts.push("bắt buộc");
  if (f.unique) parts.push("duy nhất");
  return parts.join(" · ");
}

/**
 * Figma "Drawer · Sửa dòng" (74:1821): a form generated from the table schema. Read-only fields
 * are shown, not edited; JSON is checked before saving; Xoá dòng asks first.
 */
export function RowDrawer({
  table,
  row,
  rows,
  onClose,
  onSave,
  onDelete,
}: {
  table: AdminTable;
  /** null when adding a row. */
  row: AdminRow | null;
  /** Loaded rows, for the `unique` check. */
  rows: AdminRow[];
  onClose: () => void;
  onSave: (record: Record<string, unknown>) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [form, setForm] = useState<RowForm>(() => initialForm(table.fields, row));
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const errors = validateForm(table.fields, form, rows, row?.id ?? null);
  const record = formRecord(table.fields, form, row);
  const dirty = row === null || Object.keys(record).length > 0;
  const invalid = Object.keys(errors).length > 0;

  const set = (name: string, value: string | boolean) => {
    setTouched(true);
    setForm((f) => ({ ...f, [name]: value }));
  };

  const run = async (action: () => Promise<void>) => {
    setSaving(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(saveErrorMessage(e));
      setSaving(false);
      setConfirmDelete(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (invalid || !dirty) return;
    void run(() => onSave(record));
  };

  // Errors show once the user has typed or tried to save, and always for JSON and unique clashes.
  const shown = (name: string) => (touched ? errors[name] : undefined);
  // Pair short selects side by side, as Figma does for track / level.
  const editable = table.fields.filter((f) => f.editable);
  const readOnly = table.fields.filter((f) => !f.editable);

  if (confirmDelete && row) {
    return (
      <div className="flex h-full flex-col gap-5 overflow-y-auto p-5 md:p-7">
        <h2 className="type-h3 text-fg">Xoá dòng {shortId(row.id)}?</h2>
        <p className="type-body-s text-soft">
          Dòng này sẽ bị xoá khỏi bảng <span className="type-code">{table.name}</span>. Thao tác được ghi vào audit log và không hoàn tác được.
        </p>
        <div className="min-h-2 flex-1" />
        {error && (
          <p role="alert" className="type-body-s text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-3">
          <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
            Quay lại
          </Button>
          <Button variant="danger" disabled={saving} onClick={() => void run(onDelete)}>
            {saving ? "Đang xoá" : "Xoá dòng"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form noValidate onSubmit={submit} className="flex h-full flex-col gap-5 overflow-y-auto p-5 md:p-7">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="type-h3 text-fg">{row ? "Sửa dòng" : "Thêm dòng"}</h2>
          <p className="type-code truncate text-dim">
            {table.name}
            {row && ` · ${shortId(row.id)}`}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng"
          className="flex rounded-md border border-line-subtle p-2 text-soft transition-colors hover:border-line hover:text-fg"
        >
          <CloseIcon size={18} />
        </button>
      </div>

      {row && (
        <p className="type-code flex items-center gap-2 overflow-hidden rounded-md border border-line-subtle bg-bg px-4 py-3 text-soft">
          <LockIcon size={14} className="text-dim" />
          <span className="type-micro text-dim">ID</span>
          <span className="truncate">{row.id}</span>
        </p>
      )}

      <div className="grid grid-cols-2 gap-x-3 gap-y-5">
        {editable.map((f, i) => {
          const value = form[f.name];
          // Two enums in a row share a line; everything else takes the full width.
          const half = f.kind === "enum" && (editable[i - 1]?.kind === "enum" || editable[i + 1]?.kind === "enum");
          const span = half ? "col-span-1" : "col-span-2";
          if (f.kind === "bool") {
            return (
              <Toggle
                key={f.name}
                className={span}
                checked={value === true}
                onChange={(v) => set(f.name, v)}
                label={`${f.label ?? f.name} · ${f.type}`}
              />
            );
          }
          if (f.kind === "enum" && f.options) {
            return (
              <SelectField
                key={f.name}
                className={span}
                label={fieldLabel(f)}
                options={f.options.map((o) => ({ value: o, label: o }))}
                placeholder={f.required ? undefined : "—"}
                value={String(value)}
                error={shown(f.name)}
                onChange={(e) => set(f.name, e.target.value)}
              />
            );
          }
          if (f.kind === "json" || f.kind === "longtext") {
            return (
              <TextareaField
                key={f.name}
                className={`${span} ${f.kind === "json" ? "[&_textarea]:font-mono [&_textarea]:text-[14px]" : ""}`}
                label={fieldLabel(f)}
                value={String(value)}
                error={f.kind === "json" ? errors[f.name] : shown(f.name)}
                helper={f.kind === "json" ? "JSON hợp lệ. Sai cú pháp sẽ báo lỗi trước khi lưu." : undefined}
                spellCheck={false}
                onChange={(e) => set(f.name, e.target.value)}
              />
            );
          }
          return (
            <Field
              key={f.name}
              className={span}
              label={fieldLabel(f)}
              value={String(value)}
              inputMode={f.kind === "number" || f.kind === "integer" ? "decimal" : undefined}
              type={f.kind === "url" ? "url" : "text"}
              error={f.unique ? errors[f.name] : shown(f.name)}
              onChange={(e) => set(f.name, e.target.value)}
              data-autofocus={i === 0 ? true : undefined}
            />
          );
        })}
      </div>

      {row && readOnly.length > 0 && (
        <dl className="flex flex-col gap-2 rounded-md border border-line-subtle p-4">
          {readOnly.map((f) => (
            <div key={f.name} className="flex justify-between gap-3">
              <dt className="type-code text-dim">{f.name}</dt>
              <dd className="type-body-s text-soft">
                {f.kind === "datetime" && typeof row[f.name] === "string" ? relativeOrDate(String(row[f.name])) : String(row[f.name] ?? "—")}
              </dd>
            </div>
          ))}
        </dl>
      )}

      <div className="min-h-2 flex-1" />
      {error && (
        <p role="alert" className="type-body-s text-danger">
          {error}
        </p>
      )}
      <div className="flex items-center gap-3">
        {row && (
          <Button variant="danger" icon={<TrashIcon size={16} />} onClick={() => setConfirmDelete(true)}>
            Xoá dòng
          </Button>
        )}
        <span className="flex-1" />
        <Button variant="ghost" onClick={onClose}>
          Huỷ
        </Button>
        <Button type="submit" disabled={saving || invalid || !dirty} icon={<CheckIcon />}>
          {saving ? "Đang lưu" : "Lưu"}
        </Button>
      </div>
    </form>
  );
}
