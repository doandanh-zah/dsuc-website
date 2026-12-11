"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { SparkleIcon, UploadIcon } from "@/components/ui/icons";
import {
  mapNftResolveError,
  shortMint,
  validateHttpsImageUrl,
  type ResolvedNft,
} from "@/lib/admin/users";
import { uploadImage, type UploadedImage } from "@/lib/api/upload";
import { useLocale } from "@/lib/i18n";
import { getProfileCopy } from "@/lib/i18n/profile";
import { resolveMyNft } from "@/lib/profile/profile";
import { ACCEPTED_TYPES } from "@/lib/upload/rules";

export type NftAvatarEditorProps = {
  nftAvatarUrl: string;
  nftMint: string;
  onChange: (next: { nft_avatar_url: string; nft_mint: string }) => void;
  error?: string;
  disabled?: boolean;
  onResolveNft?: (input: string) => Promise<ResolvedNft>;
  onUploadImage?: (file: File) => Promise<UploadedImage>;
};

export function NftAvatarEditor({
  nftAvatarUrl,
  nftMint,
  onChange,
  error,
  disabled = false,
  onResolveNft = resolveMyNft,
  onUploadImage = uploadImage,
}: NftAvatarEditorProps) {
  const { locale } = useLocale();
  const copy = getProfileCopy(locale).nftAvatar;
  const [tab, setTab] = useState<"onchain" | "upload">(() =>
    nftAvatarUrl.trim() && !nftMint.trim() ? "upload" : "onchain",
  );
  const [nftInput, setNftInput] = useState(nftMint);
  const [resolvedMeta, setResolvedMeta] = useState<{
    name: string | null;
    collection: string | null;
  } | null>(null);
  const [resolving, setResolving] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  const fileRef = useRef<HTMLInputElement>(null);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const busy = disabled || resolving || uploading;
  const cleanSrc = nftAvatarUrl.trim() || null;
  const cleanMint = nftMint.trim() || null;
  const showPhoto = Boolean(cleanSrc && failedSrc !== cleanSrc);
  const urlError = cleanSrc ? validateHttpsImageUrl(cleanSrc, locale) : undefined;

  const handleResolve = async () => {
    const trimmed = nftInput.trim();
    if (!trimmed) {
      setResolveError(copy.inputRequired);
      return;
    }
    setResolving(true);
    setResolveError(null);
    setUploadError(null);
    try {
      const resolved = await onResolveNft(trimmed);
      if (!mounted.current) return;
      onChange({ nft_avatar_url: resolved.image_url, nft_mint: resolved.mint });
      setResolvedMeta({ name: resolved.name, collection: resolved.collection });
      setFailedSrc(null);
    } catch (e) {
      if (!mounted.current) return;
      setResolveError(mapNftResolveError(e, locale));
    } finally {
      if (mounted.current) setResolving(false);
    }
  };

  const handleUpload = async (file: File | undefined) => {
    if (!file || busy) return;
    setUploading(true);
    setUploadError(null);
    setResolveError(null);
    try {
      const uploaded = await onUploadImage(file);
      if (!mounted.current) return;
      onChange({ nft_avatar_url: uploaded.url, nft_mint: "" });
      setResolvedMeta(null);
      setFailedSrc(null);
    } catch (e) {
      if (!mounted.current) return;
      setUploadError(e instanceof Error && e.message ? e.message : copy.uploadFailed);
    } finally {
      if (mounted.current) {
        setUploading(false);
        if (fileRef.current) fileRef.current.value = "";
      }
    }
  };

  const handleRemove = () => {
    setResolvedMeta(null);
    setResolveError(null);
    setUploadError(null);
    setFailedSrc(null);
    onChange({ nft_avatar_url: "", nft_mint: "" });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5">
          <h3 className="type-label-s text-fg">{copy.title}</h3>
          <p className="type-body-s text-dim">{copy.helper}</p>
        </div>
        {cleanSrc && (
          <Button variant="ghost" size="s" disabled={busy} onClick={handleRemove}>
            {copy.removeNft}
          </Button>
        )}
      </div>

      <div className="flex items-center gap-4">
        <div className="relative flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-line bg-skeleton">
          {showPhoto && cleanSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={cleanSrc}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setFailedSrc(cleanSrc)}
              className="h-full w-full object-cover"
            />
          ) : (
            <span className="type-micro px-2 text-center text-dim">{copy.emptyBadge}</span>
          )}
          {showPhoto && (
            <span
              aria-hidden="true"
              className="type-micro pointer-events-none absolute right-1 bottom-1 rounded-sm border border-line bg-bg/75 px-1.5 py-0.5 text-fg backdrop-blur-sm"
            >
              NFT
            </span>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {resolvedMeta?.name && (
            <p className="type-label-s truncate text-fg">{resolvedMeta.name}</p>
          )}
          {resolvedMeta?.collection && (
            <p className="type-micro truncate text-soft">{resolvedMeta.collection}</p>
          )}
          {cleanMint ? (
            <p className="type-code truncate text-dim" title={cleanMint}>
              {copy.mintLabel}: {shortMint(cleanMint)}
            </p>
          ) : cleanSrc ? (
            <p className="type-micro text-dim">{copy.manualNote}</p>
          ) : (
            <p className="type-body-s text-dim">{copy.emptyNote}</p>
          )}
        </div>
      </div>

      <div
        role="tablist"
        aria-label={copy.sourceAria}
        className="grid grid-cols-2 gap-1 rounded-md border border-line-subtle bg-bg p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "onchain"}
          disabled={busy}
          onClick={() => setTab("onchain")}
          className={`type-label-s rounded px-3 py-1.5 transition-colors ${
            tab === "onchain" ? "bg-raised text-fg" : "text-soft hover:text-fg"
          }`}
        >
          {copy.tabOnchain}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "upload"}
          disabled={busy}
          onClick={() => setTab("upload")}
          className={`type-label-s rounded px-3 py-1.5 transition-colors ${
            tab === "upload" ? "bg-raised text-fg" : "text-soft hover:text-fg"
          }`}
        >
          {copy.tabUpload}
        </button>
      </div>

      {tab === "onchain" ? (
        <div className="flex flex-col gap-3">
          <Field
            label={copy.inputLabel}
            name="nft_input"
            placeholder={copy.inputPlaceholder}
            value={nftInput}
            disabled={busy}
            error={resolveError ?? undefined}
            onChange={(e) => {
              setNftInput(e.target.value);
              if (resolveError) setResolveError(null);
            }}
          />
          <div>
            <Button
              variant="secondary"
              size="s"
              disabled={busy}
              aria-busy={resolving || undefined}
              icon={<SparkleIcon size={16} />}
              onClick={() => void handleResolve()}
            >
              {resolving ? copy.resolving : copy.resolveBtn}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <input
            ref={fileRef}
            type="file"
            accept={ACCEPTED_TYPES}
            disabled={busy}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => void handleUpload(e.target.files?.[0])}
          />
          <div className="flex flex-col items-start gap-2">
            <Button
              variant="secondary"
              size="s"
              disabled={busy}
              aria-busy={uploading || undefined}
              icon={<UploadIcon size={16} />}
              onClick={() => fileRef.current?.click()}
            >
              {uploading ? copy.uploading : copy.uploadBtn}
            </Button>
            {uploadError && (
              <p role="alert" className="type-body-s text-danger">
                {uploadError}
              </p>
            )}
          </div>
          <Field
            label={copy.urlLabel}
            name="nft_avatar_url"
            type="url"
            placeholder={copy.urlPlaceholder}
            value={nftAvatarUrl}
            disabled={busy}
            error={urlError}
            onChange={(e) => {
              onChange({ nft_avatar_url: e.target.value, nft_mint: "" });
              setResolvedMeta(null);
              setUploadError(null);
              setFailedSrc(null);
            }}
          />
        </div>
      )}

      {error && (
        <p role="alert" className="type-body-s text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
