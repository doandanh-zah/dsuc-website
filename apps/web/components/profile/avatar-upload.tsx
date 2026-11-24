"use client";

import { useEffect, useRef, useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { UploadIcon } from "@/components/ui/icons";
import { uploadImage } from "@/lib/api/upload";
import { useLocale } from "@/lib/i18n";
import { getProfileCopy } from "@/lib/i18n/profile";
import { ACCEPTED_TYPES } from "@/lib/upload/rules";

/** Figma 51:1153: avatar preview + "Đổi ảnh". The file is uploaded right away; the form keeps the URL. */
export function AvatarUpload({
  name,
  url,
  onChange,
}: {
  name: string;
  url: string;
  onChange: (url: string) => void;
}) {
  const { locale } = useLocale();
  const copy = getProfileCopy(locale).avatar;
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setPreview(URL.createObjectURL(file));
    setBusy(true);
    try {
      const uploaded = await uploadImage(file);
      onChange(uploaded.url);
    } catch (e) {
      setPreview(null);
      setError(e instanceof Error ? e.message : copy.uploadFailed);
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="flex items-center gap-4">
      <span className={busy ? "animate-pulse" : ""}>
        <Avatar name={name} src={preview ?? (url || null)} size={96} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPTED_TYPES}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => void pick(e.target.files?.[0])}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="s"
            disabled={busy}
            aria-busy={busy || undefined}
            onClick={() => inputRef.current?.click()}
            icon={<UploadIcon size={16} />}
          >
            {busy ? copy.uploading : copy.changePhoto}
          </Button>
          {url && !busy && (
            <Button variant="ghost" size="s" onClick={() => onChange("")}>
              {copy.removePhoto}
            </Button>
          )}
        </div>
        <p role={error ? "alert" : undefined} className={`type-body-s ${error ? "text-danger" : "text-dim"}`}>
          {error ?? copy.hint}
        </p>
      </div>
    </div>
  );
}
