"use client";

import { useState } from "react";
import type { DrawerProps } from "@/components/admin/content/content-panel";
import { DrawerFrame, saveErrorMessage } from "@/components/admin/content/drawer-frame";
import { Field } from "@/components/ui/field";
import { AlertCircleIcon } from "@/components/ui/icons";
import { Toggle } from "@/components/ui/toggle";
import {
  cleanPartner,
  hasErrors,
  isHttpUrl,
  nextSortOrder,
  validatePartner,
  type PartnerInput,
} from "@/lib/api/admin-content";
import type { Partner } from "@/lib/api/types";

const LOGO_LOAD_ERROR = "Không tải được ảnh";

export function PartnerDrawer({ row, rows, onClose, onSave }: DrawerProps<Partner, PartnerInput>) {
  const [name, setName] = useState(row?.name ?? "");
  const [logoUrl, setLogoUrl] = useState(row?.logo_url ?? "");
  const [url, setUrl] = useState(row?.url ?? "");
  const [order, setOrder] = useState(String(row?.sort_order ?? nextSortOrder(rows)));
  const [visible, setVisible] = useState(row?.visible ?? true);
  // Result of loading the logo, remembered per URL so typing a new one resets it.
  const [logo, setLogo] = useState<{ url: string; ok: boolean } | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const input: PartnerInput = {
    name,
    logo_url: logoUrl,
    url,
    sort_order: order.trim() === "" ? Number.NaN : Number(order),
    visible,
  };
  const errors = validatePartner(input);
  const show = submitted ? errors : {};

  const previewUrl = isHttpUrl(logoUrl) ? logoUrl.trim() : null;
  const logoFailed = previewUrl !== null && logo?.url === previewUrl && !logo.ok;
  const logoError = logoFailed ? `${LOGO_LOAD_ERROR} từ URL này. Kiểm tra lại đường dẫn.` : show.logo_url;

  const submit = async () => {
    setSubmitted(true);
    if (hasErrors(errors) || logoFailed) return;
    setSaving(true);
    setSaveError(null);
    try {
      await onSave(cleanPartner(input));
    } catch (error) {
      setSaveError(saveErrorMessage(error));
      setSaving(false);
    }
  };

  return (
    <DrawerFrame title={row ? "Sửa đối tác" : "Thêm đối tác"} onClose={onClose} onSubmit={submit} saving={saving} error={saveError}>
      <div className="flex flex-col items-center gap-2 rounded-lg border border-line-subtle bg-bg p-5">
        <p className="type-micro text-dim">Xem trước</p>
        <div className="flex h-[100px] w-full max-w-[211px] items-center justify-center rounded-md border border-line-subtle bg-graphite p-4">
          {previewUrl && !logoFailed ? (
            // The logo host is whatever the admin typed, so next/image cannot be used here.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={previewUrl}
              src={previewUrl}
              alt={name.trim() ? `Logo ${name.trim()}` : "Logo đối tác"}
              onLoad={() => setLogo({ url: previewUrl, ok: true })}
              onError={() => setLogo({ url: previewUrl, ok: false })}
              className="max-h-full max-w-full object-contain"
            />
          ) : logoFailed ? (
            <p role="status" className="type-micro flex items-center gap-2 text-danger">
              <AlertCircleIcon />
              {LOGO_LOAD_ERROR}
            </p>
          ) : (
            <p className="type-micro text-dim">Logo đối tác</p>
          )}
        </div>
      </div>

      <Field label="Tên" value={name} onChange={(e) => setName(e.target.value)} error={show.name} data-autofocus required />
      <Field
        label="URL logo"
        type="url"
        inputMode="url"
        placeholder="https://…/logo.svg"
        value={logoUrl}
        onChange={(e) => setLogoUrl(e.target.value)}
        helper="SVG hoặc PNG nền trong suốt, tối thiểu 240px chiều ngang."
        error={logoError}
        required
      />
      <Field
        label="Link"
        type="url"
        inputMode="url"
        placeholder="https://"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        helper="Mở ở tab mới."
        error={show.url}
        required
      />
      <Field
        label="Thứ tự"
        type="number"
        inputMode="numeric"
        min={1}
        step={1}
        value={order}
        onChange={(e) => setOrder(e.target.value)}
        error={show.sort_order}
      />
      <Toggle checked={visible} onChange={setVisible} label="Hiện trên trang chủ" />
    </DrawerFrame>
  );
}
