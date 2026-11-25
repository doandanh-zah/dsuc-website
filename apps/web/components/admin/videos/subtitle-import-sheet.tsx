"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { AlertCircleIcon, UploadIcon } from "@/components/ui/icons";
import { SelectField } from "@/components/ui/select-field";
import { Sheet } from "@/components/ui/sheet";
import type { PutSubtitleInput, SubtitleFormat, SubtitleTrackSummary } from "@/lib/admin/subtitles";

type ImportFormat = Exclude<SubtitleFormat, "manual">;

/**
 * Import SRT / VTT / raw timestamped transcript into the current subtitle track,
 * with optional split_options (max_chars, max_duration_ms) and align_with_lang.
 */
export function SubtitleImportSheet({
  open,
  lang,
  otherTracks,
  baseUpdatedAt,
  onClose,
  onImport,
}: {
  open: boolean;
  lang: string;
  otherTracks: SubtitleTrackSummary[];
  baseUpdatedAt?: string;
  onClose: () => void;
  onImport: (payload: PutSubtitleInput) => Promise<void>;
}) {
  return (
    <Sheet open={open} onClose={onClose} label={`Import phụ đề (${lang.toUpperCase()})`} variant="responsive">
      <ImportForm
        lang={lang}
        otherTracks={otherTracks}
        baseUpdatedAt={baseUpdatedAt}
        onCancel={onClose}
        onImport={onImport}
      />
    </Sheet>
  );
}

function ImportForm({
  lang,
  otherTracks,
  baseUpdatedAt,
  onCancel,
  onImport,
}: {
  lang: string;
  otherTracks: SubtitleTrackSummary[];
  baseUpdatedAt?: string;
  onCancel: () => void;
  onImport: (payload: PutSubtitleInput) => Promise<void>;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [format, setFormat] = useState<ImportFormat>("srt");
  const [rawContent, setRawContent] = useState("");
  const [enableSplit, setEnableSplit] = useState(false);
  const [maxChars, setMaxChars] = useState("84");
  const [maxDurationMs, setMaxDurationMs] = useState("7000");
  const [alignWithLang, setAlignWithLang] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError("Tệp vượt quá giới hạn 2 MB.");
      return;
    }
    const lower = file.name.toLowerCase();
    if (lower.endsWith(".vtt")) setFormat("vtt");
    else if (lower.endsWith(".srt")) setFormat("srt");
    else if (lower.endsWith(".json")) setFormat("cues_json");
    else setFormat("transcript");
    setRawContent(await file.text());
    setError(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!rawContent.trim()) {
      setError("Dán nội dung phụ đề hoặc chọn tệp .srt / .vtt / .txt.");
      return;
    }
    const payload: PutSubtitleInput = {
      raw_content: rawContent,
      format,
      ...(baseUpdatedAt ? { base_updated_at: baseUpdatedAt } : {}),
    };
    if (enableSplit) {
      const mc = Number(maxChars);
      const md = Number(maxDurationMs);
      if (!Number.isInteger(mc) || mc < 20 || mc > 500) {
        setError("Số ký tự tối đa mỗi cue phải từ 20 đến 500.");
        return;
      }
      if (!Number.isInteger(md) || md < 1000 || md > 60000) {
        setError("Thời lượng tối đa mỗi cue phải từ 1000 đến 60000 ms.");
        return;
      }
      payload.split_options = { max_chars: mc, max_duration_ms: md };
    }
    if (alignWithLang) {
      payload.align_with_lang = alignWithLang;
    }

    setBusy(true);
    try {
      await onImport(payload);
      onCancel();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể import phụ đề.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="flex h-full flex-col" onSubmit={(e) => void submit(e)}>
      <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-6">
        <div>
          <h2 className="type-h3 text-fg">Import phụ đề ({lang.toUpperCase()})</h2>
          <p className="type-body-s mt-1 text-soft">
            Ghi đè bản nháp hiện tại bằng tệp .srt, .vtt, transcript có mốc thời gian hoặc JSON. Bản đang Live không thay đổi cho tới khi bạn bấm Xuất bản.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <SelectField
            label="Định dạng nguồn"
            value={format}
            onChange={(e) => setFormat(e.target.value as ImportFormat)}
            options={[
              { value: "srt", label: "SubRip (.srt)" },
              { value: "vtt", label: "WebVTT (.vtt)" },
              { value: "transcript", label: "Transcript có mốc ([00:12] …)" },
              { value: "cues_json", label: "JSON cues[]" },
            ]}
          />
          <div className="flex flex-col justify-end gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".srt,.vtt,.txt,.json,text/plain"
              className="sr-only"
              onChange={(e) => void onFile(e.target.files?.[0])}
            />
            <Button type="button" variant="secondary" icon={<UploadIcon size={16} />} onClick={() => fileRef.current?.click()}>
              Chọn tệp từ máy (≤ 2 MB)
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="subtitle-import-raw" className="type-label-s text-soft">
            Nội dung phụ đề
          </label>
          <textarea
            id="subtitle-import-raw"
            value={rawContent}
            onChange={(e) => setRawContent(e.target.value)}
            rows={9}
            spellCheck={false}
            placeholder={
              format === "srt"
                ? "1\n00:00:00,000 --> 00:00:04,200\nChào mừng đến với DSUC Academy."
                : format === "vtt"
                  ? "WEBVTT\n\n00:00.000 --> 00:04.200\nWelcome to DSUC Academy."
                  : "[00:00] Chào mừng đến với DSUC Academy.\n[00:04] Hôm nay chúng ta học về Solana."
            }
            className="type-code min-h-[180px] w-full resize-y rounded-md border border-line bg-[var(--code-bg)] p-3 text-xs text-fg outline-none focus-visible:border-accent focus-visible:shadow-[0_0_0_2px_#02040b,0_0_0_4px_var(--yellow)]"
          />
        </div>

        {/* Optional split_options */}
        <div className="flex flex-col gap-3 rounded-md border border-line-subtle bg-surface p-3.5">
          <label className="flex cursor-pointer items-center gap-2.5">
            <input
              type="checkbox"
              checked={enableSplit}
              onChange={(e) => setEnableSplit(e.target.checked)}
              className="size-4 accent-accent"
            />
            <span className="type-label-s text-fg">Tự động chia nhỏ cue dài (split_options)</span>
          </label>
          {enableSplit && (
            <div className="grid gap-3 pt-1 sm:grid-cols-2">
              <Field
                label="Số ký tự tối đa (20–500)"
                value={maxChars}
                onChange={(e) => setMaxChars(e.target.value)}
                inputMode="numeric"
              />
              <Field
                label="Thời lượng tối đa (ms, 1000–60000)"
                value={maxDurationMs}
                onChange={(e) => setMaxDurationMs(e.target.value)}
                inputMode="numeric"
              />
            </div>
          )}
        </div>

        {/* Optional align_with_lang */}
        {otherTracks.length > 0 && (
          <SelectField
            label="Căn mốc thời gian theo ngôn ngữ khác (align_with_lang · tuỳ chọn)"
            value={alignWithLang}
            onChange={(e) => setAlignWithLang(e.target.value)}
            options={[
              { value: "", label: "Không căn mốc (giữ nguyên timestamp của nguồn)" },
              ...otherTracks.map((t) => ({
                value: t.lang,
                label: `${t.lang.toUpperCase()} — ${t.label} (${t.draft_cue_count} cue)`,
              })),
            ]}
          />
        )}

        {error && (
          <p role="alert" className="type-body-s flex items-start gap-2 rounded-md bg-danger/10 px-3 py-2 text-danger">
            <AlertCircleIcon size={16} className="mt-[2px] shrink-0" />
            {error}
          </p>
        )}
      </div>

      <div className="flex justify-end gap-3 border-t border-line-subtle px-6 py-4">
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          Huỷ
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? "Đang import…" : "Import vào bản nháp"}
        </Button>
      </div>
    </form>
  );
}
