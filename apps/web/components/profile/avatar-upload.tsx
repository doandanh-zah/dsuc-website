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
  disabled = false,
  onBusyChange,
  onErrorChange,
  addPhotoLabel,
  uploadErrorMessage,
}: {
  name: string;
  url: string;
  onChange: (url: string) => void;
  disabled?: boolean;
  onBusyChange?: (busy: boolean) => void;
  onErrorChange?: (error: string | null) => void;
  addPhotoLabel?: string;
  uploadErrorMessage?: string;
}) {
  const { locale } = useLocale();
  const copy = getProfileCopy(locale).avatar;
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const pick = async (file: File | undefined) => {
    if (!file || disabled || inFlight.current) return;
    inFlight.current = true;
    setError(null);
    onErrorChange?.(null);
    setPreview(URL.createObjectURL(file));
    setBusy(true);
    onBusyChange?.(true);
    try {
      const uploaded = await uploadImage(file);
      if (!mounted.current) return;
      onChange(uploaded.url);
    } catch (e) {
      if (!mounted.current) return;
      setPreview(null);
      const message = uploadErrorMessage ?? (e instanceof Error ? e.message : copy.uploadFailed);
      setError(message);
      onErrorChange?.(message);
    } finally {
      inFlight.current = false;
      if (mounted.current) {
        setBusy(false);
        onBusyChange?.(false);
        if (inputRef.current) inputRef.current.value = "";
      }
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
          disabled={disabled || busy}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => void pick(e.target.files?.[0])}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="s"
            disabled={disabled || busy}
            aria-busy={busy || undefined}
            onClick={() => inputRef.current?.click()}
            icon={<UploadIcon size={16} />}
          >
            {busy ? copy.uploading : !url && addPhotoLabel ? addPhotoLabel : copy.changePhoto}
          </Button>
          {url && !busy && (
            <Button variant="ghost" size="s" disabled={disabled} onClick={() => { setError(null); onErrorChange?.(null); onChange(""); }}>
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
