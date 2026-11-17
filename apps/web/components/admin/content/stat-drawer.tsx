"use client";

import { useState } from "react";
import type { DrawerProps } from "@/components/admin/content/content-panel";
import { DrawerFrame, saveErrorMessage } from "@/components/admin/content/drawer-frame";
import { Field } from "@/components/ui/field";
import { Toggle } from "@/components/ui/toggle";
import {
  canShowStat,
  cleanStat,
  hasErrors,
  MAX_STAT_VALUE_LENGTH,
  nextSortOrder,
  STAT_LIMIT_MESSAGE,
  validateStat,
  type SiteStatInput,
} from "@/lib/api/admin-content";
import type { SiteStat } from "@/lib/api/types";

export function StatDrawer({ row, rows, onClose, onSave }: DrawerProps<SiteStat, SiteStatInput>) {
  const [value, setValue] = useState(row?.value ?? "");
  const [labelVi, setLabelVi] = useState(row?.label_vi ?? "");
  const [labelEn, setLabelEn] = useState(row?.label_en ?? "");
  const [order, setOrder] = useState(String(row?.sort_order ?? nextSortOrder(rows)));
  const [visible, setVisible] = useState(row?.visible ?? canShowStat(rows, null));
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const input: SiteStatInput = {
    value,
    label_vi: labelVi,
    label_en: labelEn,
    sort_order: order.trim() === "" ? Number.NaN : Number(order),
    visible,
  };
  const errors = validateStat(input);
  const overLimit = visible && !canShowStat(rows, row?.id ?? null);
  const show = submitted ? errors : {};

  const submit = async () => {
    setSubmitted(true);
    if (hasErrors(errors) || overLimit) return;
    setSaving(true);
    setSaveError(null);
    try {
      await onSave(cleanStat(input));
    } catch (error) {
      setSaveError(saveErrorMessage(error));
      setSaving(false);
    }
  };

  return (
    <DrawerFrame title={row ? "Sửa số liệu" : "Thêm số liệu"} onClose={onClose} onSubmit={submit} saving={saving} error={saveError}>
      <div aria-hidden="true" className="flex flex-col items-center gap-2 overflow-hidden rounded-lg border border-line-subtle bg-bg p-5 text-center uppercase">
        <p className="type-micro text-dim">Xem trước</p>
        <p className="max-w-full truncate font-display text-[64px] leading-none font-bold text-fg">{value.trim() || "—"}</p>
        <p className="type-micro max-w-full truncate text-fg">{labelVi.trim() || "Nhãn"}</p>
      </div>

      <Field
        label="Giá trị"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        helper="Ngắn gọn: số, có thể kèm “+” hoặc “K”."
        error={show.value}
        maxLength={MAX_STAT_VALUE_LENGTH * 2}
        data-autofocus
        required
      />
      <Field label="Nhãn (VI)" value={labelVi} onChange={(e) => setLabelVi(e.target.value)} error={show.label_vi} required />
      <Field label="Nhãn (EN)" value={labelEn} onChange={(e) => setLabelEn(e.target.value)} />
      <Field
        label="Thứ tự"
        type="number"
        inputMode="numeric"
        min={1}
        step={1}
        value={order}
        onChange={(e) => setOrder(e.target.value)}
        helper="Số nhỏ hiện trước."
        error={show.sort_order}
      />
      <div className="flex flex-col gap-2">
        <Toggle checked={visible} onChange={setVisible} label="Hiện trên trang chủ" />
        {overLimit && (
          <p role="alert" className="type-body-s text-danger">
            {STAT_LIMIT_MESSAGE}
          </p>
        )}
      </div>
    </DrawerFrame>
  );
}
