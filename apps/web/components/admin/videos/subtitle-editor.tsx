"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { AdminLink as Link } from "@/components/admin/admin-link";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import {
  AlertCircleIcon,
  CheckCircleIcon,
  ChevronRightIcon,
  ClockIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  StarIcon,
  TrashIcon,
  UploadIcon,
} from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { Toast } from "@/components/ui/toast";
import { lessonEditPath } from "@/lib/admin/lesson-content";
import {
  adminSubtitlesApi,
  COMMON_LANGUAGES,
  formatMs,
  LANG_PATTERN,
  parseTimeInput,
  videoIdFromPath,
  type PutSubtitleInput,
  type SubtitleCue,
  type SubtitleTrackDetail,
  type ValidationIssue,
  type ValidationReport,
  type VideoAssetDetail,
} from "@/lib/admin/subtitles";
import { apiFetch, ApiError } from "@/lib/api/client";
import { SubtitleImportSheet } from "./subtitle-import-sheet";
import { SubtitleRevisionsPanel } from "./subtitle-revisions-panel";
import { VideoPreview } from "./video-preview";

const api = adminSubtitlesApi(apiFetch);

const QUICK_SHIFTS = [-500, -250, 250, 500] as const;

/**
 * Figma 166:9350 (desktop) & 166:9490 (mobile) — Admin Subtitle Editor (`/admin/videos/[id]`).
 *
 * Left column: Synchronized Video Preview + Docked subtitle preview, language track switcher,
 * Import SRT/VTT/transcript, quick shift_ms controls, Revision history & Rollback.
 * Right column: Cue List Editor with search, validation issue highlights by cue_index,
 * inline timing/text editing, "Đặt mốc theo video", split/merge/add/delete cue.
 */
export function SubtitleEditor() {
  const pathname = usePathname();
  const videoId = videoIdFromPath(pathname);

  const [video, setVideo] = useState<VideoAssetDetail | null>(null);
  const [selectedLang, setSelectedLang] = useState<string | null>(null);
  const [track, setTrack] = useState<SubtitleTrackDetail | null>(null);
  const [cues, setCues] = useState<SubtitleCue[]>([]);
  const [dirty, setDirty] = useState(false);

  const [loading, setLoading] = useState(true);
  const [trackLoading, setTrackLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [conflict, setConflict] = useState(false);
  const [validation, setValidation] = useState<ValidationReport | null>(null);
  const [busy, setBusy] = useState<"save" | "validate" | "publish" | "shift" | "meta" | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [currentMs, setCurrentMs] = useState(0);
  const [seekSignal, setSeekSignal] = useState<{ ms: number; seq: number } | null>(null);
  const [cueSearch, setCueSearch] = useState("");
  const [customShift, setCustomShift] = useState("");
  const [revReloadKey, setRevReloadKey] = useState(0);

  // Modals / Drawers
  const [usagesOpen, setUsagesOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [addLangOpen, setAddLangOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishNote, setPublishNote] = useState("");
  const [deleteTrackConfirm, setDeleteTrackConfirm] = useState(false);

  const loadVideo = useCallback(
    async (preferLang?: string | null) => {
      if (!videoId) return;
      setLoading(true);
      setLoadError(null);
      try {
        const detail = await api.getVideo(videoId);
        setVideo(detail);
        const nextLang =
          preferLang && detail.tracks.some((t) => t.lang === preferLang)
            ? preferLang
            : detail.tracks.find((t) => t.is_default)?.lang ?? detail.tracks[0]?.lang ?? null;
        setSelectedLang(nextLang);
        if (!nextLang) {
          setTrack(null);
          setCues([]);
          setDirty(false);
        }
      } catch (e) {
        setLoadError(e instanceof Error ? e.message : "Không thể tải thông tin video.");
      } finally {
        setLoading(false);
      }
    },
    [videoId],
  );

  const loadTrack = useCallback(
    async (lang: string) => {
      if (!videoId) return;
      setTrackLoading(true);
      setConflict(false);
      setValidation(null);
      try {
        const t = await api.getTrack(videoId, lang);
        setTrack(t);
        setCues(t.cues);
        setDirty(false);
      } catch (e) {
        setToast(e instanceof Error ? e.message : "Không tải được track phụ đề.");
      } finally {
        setTrackLoading(false);
      }
    },
    [videoId],
  );

  useEffect(() => {
    if (!videoId) return;
    let alive = true;
    api.getVideo(videoId).then(
      (detail) => {
        if (!alive) return;
        setVideo(detail);
        setLoadError(null);
        const nextLang = detail.tracks.find((t) => t.is_default)?.lang ?? detail.tracks[0]?.lang ?? null;
        setSelectedLang(nextLang);
        if (!nextLang) {
          setTrack(null);
          setCues([]);
          setDirty(false);
        }
        setLoading(false);
      },
      (e: unknown) => {
        if (!alive) return;
        setLoadError(e instanceof Error ? e.message : "Không thể tải thông tin video.");
        setLoading(false);
      },
    );
    return () => {
      alive = false;
    };
  }, [videoId]);

  useEffect(() => {
    if (!videoId || !selectedLang) return;
    let alive = true;
    api.getTrack(videoId, selectedLang).then(
      (t) => {
        if (!alive) return;
        setTrack(t);
        setCues(t.cues);
        setDirty(false);
        setConflict(false);
        setValidation(null);
        setTrackLoading(false);
      },
      (e: unknown) => {
        if (!alive) return;
        setToast(e instanceof Error ? e.message : "Không tải được track phụ đề.");
        setTrackLoading(false);
      },
    );
    return () => {
      alive = false;
    };
  }, [videoId, selectedLang]);

  const handleApiError = (e: unknown, fallback: string) => {
    if (e instanceof ApiError && e.code === "write_conflict") {
      setConflict(true);
    }
    setToast(e instanceof Error ? e.message : fallback);
  };

  const refreshAll = async (langToKeep?: string | null) => {
    if (!videoId) return;
    const detail = await api.getVideo(videoId);
    setVideo(detail);
    const targetLang = langToKeep ?? selectedLang;
    if (targetLang && detail.tracks.some((t) => t.lang === targetLang)) {
      await loadTrack(targetLang);
      setRevReloadKey((k) => k + 1);
    }
  };

  const saveDraft = async (): Promise<boolean> => {
    if (!videoId || !track) return false;
    setBusy("save");
    try {
      const res = await api.putTrack(videoId, track.lang, {
        cues,
        base_updated_at: track.updated_at,
      });
      setTrack((prev) =>
        prev
          ? {
              ...prev,
              updated_at: res.updated_at,
              draft_cue_count: res.draft_cue_count,
              pending_changes: res.pending_changes,
            }
          : prev,
      );
      setValidation(res.validation);
      setDirty(false);
      setConflict(false);
      setToast("Đã lưu nháp phụ đề.");
      const detail = await api.getVideo(videoId);
      setVideo(detail);
      return true;
    } catch (e) {
      handleApiError(e, "Không thể lưu nháp phụ đề.");
      return false;
    } finally {
      setBusy(null);
    }
  };

  const runValidate = async () => {
    if (!videoId || !track) return;
    if (dirty) {
      const ok = await saveDraft();
      if (!ok) return;
    }
    setBusy("validate");
    try {
      const report = await api.validateTrack(videoId, track.lang);
      setValidation(report);
      if (report.valid && report.warnings.length === 0) {
        setToast(`Hợp lệ! Không có lỗi hay cảnh báo (${report.cue_count} cue).`);
      } else if (report.valid) {
        setToast(`Hợp lệ, có ${report.warnings.length} cảnh báo cần lưu ý.`);
      } else {
        setToast(`Phát hiện ${report.errors.length} lỗi cần sửa trước khi xuất bản.`);
      }
    } catch (e) {
      handleApiError(e, "Không thể kiểm tra phụ đề.");
    } finally {
      setBusy(null);
    }
  };

  const confirmPublish = async () => {
    if (!videoId || !track) return;
    setBusy("publish");
    try {
      let baseUpdatedAt = track.updated_at;
      if (dirty) {
        const saved = await api.putTrack(videoId, track.lang, {
          cues,
          base_updated_at: track.updated_at,
        });
        baseUpdatedAt = saved.updated_at;
        setValidation(saved.validation);
        setDirty(false);
      }
      const pub = await api.publishTrack(videoId, track.lang, {
        base_updated_at: baseUpdatedAt,
        ...(publishNote.trim() ? { change_note: publishNote.trim() } : {}),
      });
      setPublishOpen(false);
      setPublishNote("");
      setToast(`Đã xuất bản ${track.lang.toUpperCase()} phiên bản v${pub.version}!`);
      await refreshAll(track.lang);
    } catch (e) {
      handleApiError(e, "Xuất bản phụ đề không thành công.");
    } finally {
      setBusy(null);
    }
  };

  const applyShift = async (shiftMs: number) => {
    if (!videoId || !track || !Number.isInteger(shiftMs) || shiftMs === 0) return;
    setBusy("shift");
    try {
      let baseUpdatedAt = track.updated_at;
      if (dirty) {
        const saved = await api.putTrack(videoId, track.lang, {
          cues,
          base_updated_at: track.updated_at,
        });
        baseUpdatedAt = saved.updated_at;
        setDirty(false);
      }
      const res = await api.patchTrack(videoId, track.lang, {
        base_updated_at: baseUpdatedAt,
        shift_ms: shiftMs,
      });
      setValidation(res.validation);
      setToast(`Đã dịch toàn bộ mốc thời gian ${shiftMs > 0 ? `+${shiftMs}` : shiftMs}ms.`);
      await loadTrack(track.lang);
      const detail = await api.getVideo(videoId);
      setVideo(detail);
    } catch (e) {
      handleApiError(e, "Không thể dịch mốc thời gian.");
    } finally {
      setBusy(null);
    }
  };

  const toggleDefault = async () => {
    if (!videoId || !track) return;
    setBusy("meta");
    try {
      await api.patchTrack(videoId, track.lang, {
        base_updated_at: track.updated_at,
        is_default: !track.is_default,
      });
      setToast(track.is_default ? "Đã bỏ đặt làm ngôn ngữ mặc định." : `Đã đặt ${track.lang.toUpperCase()} làm ngôn ngữ mặc định.`);
      await refreshAll(track.lang);
    } catch (e) {
      handleApiError(e, "Không thể cập nhật trạng thái mặc định.");
    } finally {
      setBusy(null);
    }
  };

  const deleteCurrentTrack = async () => {
    if (!videoId || !track) return;
    setBusy("meta");
    try {
      await api.deleteTrack(videoId, track.lang);
      setDeleteTrackConfirm(false);
      setToast(`Đã xoá track ${track.lang.toUpperCase()}.`);
      await loadVideo(null);
    } catch (e) {
      handleApiError(e, "Không thể xoá track phụ đề.");
    } finally {
      setBusy(null);
    }
  };

  const handleImport = async (payload: PutSubtitleInput) => {
    if (!videoId || !track) return;
    const res = await api.putTrack(videoId, track.lang, payload);
    setValidation(res.validation);
    setToast(`Đã import ${res.draft_cue_count} cue vào bản nháp ${track.lang.toUpperCase()}.`);
    await refreshAll(track.lang);
  };

  // Cue manipulation helpers
  const updateCue = (index: number, patch: Partial<SubtitleCue>) => {
    setCues((prev) => prev.map((c, i) => (i === index ? { ...c, ...patch } : c)));
    setDirty(true);
  };

  const addCue = () => {
    const last = cues[cues.length - 1];
    const start_ms = last ? last.end_ms + 200 : currentMs;
    const end_ms = start_ms + 3000;
    setCues((prev) => [...prev, { start_ms, end_ms, text: "Nội dung phụ đề mới…" }]);
    setDirty(true);
  };

  const deleteCue = (index: number) => {
    setCues((prev) => prev.filter((_, i) => i !== index));
    setDirty(true);
  };

  const splitCue = (index: number) => {
    const target = cues[index];
    if (!target || target.end_ms - target.start_ms < 400) return;
    const mid = Math.floor((target.start_ms + target.end_ms) / 2);
    const words = target.text.trim().split(/\s+/);
    const half = Math.max(1, Math.ceil(words.length / 2));
    const firstText = words.slice(0, half).join(" ") || target.text;
    const secondText = words.slice(half).join(" ") || target.text;
    setCues((prev) => [
      ...prev.slice(0, index),
      { start_ms: target.start_ms, end_ms: mid, text: firstText },
      { start_ms: mid, end_ms: target.end_ms, text: secondText },
      ...prev.slice(index + 1),
    ]);
    setDirty(true);
  };

  const mergeCueWithNext = (index: number) => {
    if (index < 0 || index >= cues.length - 1) return;
    const a = cues[index];
    const b = cues[index + 1];
    const merged: SubtitleCue = {
      start_ms: a.start_ms,
      end_ms: Math.max(a.end_ms, b.end_ms),
      text: `${a.text}\n${b.text}`.trim(),
    };
    setCues((prev) => [...prev.slice(0, index), merged, ...prev.slice(index + 2)]);
    setDirty(true);
  };

  const seekTo = (ms: number) => {
    setCurrentMs(ms);
    setSeekSignal((prev) => ({ ms, seq: (prev?.seq ?? 0) + 1 }));
  };

  // Map validation issues by cue index
  const issuesByCue = useMemo(() => {
    const map = new Map<number, { errors: ValidationIssue[]; warnings: ValidationIssue[] }>();
    if (!validation) return map;
    for (const err of validation.errors) {
      if (err.index == null) continue;
      const entry = map.get(err.index) ?? { errors: [], warnings: [] };
      entry.errors.push(err);
      map.set(err.index, entry);
    }
    for (const warn of validation.warnings) {
      if (warn.index == null) continue;
      const entry = map.get(warn.index) ?? { errors: [], warnings: [] };
      entry.warnings.push(warn);
      map.set(warn.index, entry);
    }
    return map;
  }, [validation]);

  const filteredCues = useMemo(() => {
    const q = cueSearch.trim().toLowerCase();
    return cues
      .map((cue, index) => ({ cue, index }))
      .filter(({ cue, index }) => {
        if (!q) return true;
        return (
          cue.text.toLowerCase().includes(q) ||
          String(index + 1).includes(q) ||
          formatMs(cue.start_ms).includes(q)
        );
      });
  }, [cues, cueSearch]);

  if (!videoId) {
    return (
      <div className="rounded-lg border border-line-subtle bg-raised p-8 text-center">
        <p className="type-body-m text-soft">Đường dẫn video không hợp lệ.</p>
        <Link href="/admin/videos" className="type-label-s mt-3 inline-block text-accent hover:underline">
          ← Quay lại danh sách Video & Phụ đề
        </Link>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex flex-col gap-4" aria-label="Đang tải Subtitle Editor">
        <div className="h-14 animate-pulse rounded-lg bg-raised" />
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <div className="h-[420px] animate-pulse rounded-lg bg-raised" />
          <div className="h-[420px] animate-pulse rounded-lg bg-raised" />
        </div>
      </div>
    );
  }

  if (loadError || !video) {
    return (
      <div role="alert" className="flex flex-col items-center gap-3 rounded-lg border border-danger/40 bg-raised px-6 py-12 text-center">
        <AlertCircleIcon size={24} className="text-danger" />
        <p className="type-body-m text-fg">{loadError ?? "Không tìm thấy video."}</p>
        <div className="flex gap-3">
          <Link href="/admin/videos" className="type-label-s rounded-md border border-line px-4 py-2 text-fg">
            Quay lại danh sách
          </Link>
          <Button variant="secondary" onClick={() => void loadVideo()}>
            Thử lại
          </Button>
        </div>
      </div>
    );
  }

  const hasUnpublished = Boolean(dirty || track?.pending_changes);

  return (
    <div className="flex flex-col gap-5">
      {/* Top Header */}
      <header className="flex flex-col gap-3 border-b border-line-subtle pb-4">
        <nav aria-label="Breadcrumb" className="type-micro flex flex-wrap items-center gap-1.5 text-dim">
          <Link href="/admin/videos" className="hover:text-fg">
            Video & Phụ đề
          </Link>
          <ChevronRightIcon size={14} />
          <span className="truncate text-soft">{video.title}</span>
        </nav>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <h1 className="type-h2 truncate text-fg">{video.title}</h1>
            <button
              type="button"
              onClick={() => setUsagesOpen(true)}
              className="type-micro inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-soft transition-colors hover:border-accent hover:text-fg"
            >
              Đang dùng ở {video.usages.length} bài học
            </button>
            {track && (
              <span
                className={`type-micro inline-flex items-center gap-1 rounded-full border px-2.5 py-1 ${
                  hasUnpublished
                    ? "border-accent/50 bg-accent/10 text-accent"
                    : track.published_version != null
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                      : "border-line bg-surface text-soft"
                }`}
              >
                {hasUnpublished
                  ? "Có thay đổi chưa xuất bản"
                  : track.published_version != null
                    ? `v${track.published_version} · Live`
                    : "Bản nháp"}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="ghost"
              size="s"
              onClick={() => void runValidate()}
              disabled={!track || busy !== null}
            >
              {busy === "validate" ? "Đang kiểm tra…" : "Validate"}
            </Button>
            <Button
              variant="secondary"
              size="s"
              onClick={() => void saveDraft()}
              disabled={!track || !dirty || busy !== null}
            >
              {busy === "save" ? "Đang lưu…" : "Lưu nháp"}
            </Button>
            <Button
              size="s"
              onClick={() => setPublishOpen(true)}
              disabled={!track || busy !== null || (validation !== null && !validation.valid)}
            >
              Xuất bản
            </Button>
          </div>
        </div>
      </header>

      {/* 409 write_conflict reload banner */}
      {conflict && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-danger/50 bg-danger/10 px-4 py-3"
        >
          <div className="flex items-center gap-2 text-danger">
            <AlertCircleIcon size={18} />
            <p className="type-body-s font-medium">
              Phụ đề vừa được chỉnh sửa ở nơi khác (409 write_conflict). Tải lại phiên bản mới nhất trước khi tiếp tục.
            </p>
          </div>
          <Button variant="secondary" size="s" icon={<RefreshIcon size={14} />} onClick={() => void refreshAll(selectedLang)}>
            Tải lại bản mới nhất
          </Button>
        </div>
      )}

      {/* Main 2-column layout (Figma 166:9350 desktop / 166:9490 mobile) */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:items-start">
        {/* LEFT COLUMN */}
        <div className="flex flex-col gap-5">
          <VideoPreview
            provider={video.provider}
            sourceUrl={video.source_url}
            title={video.title}
            durationSeconds={video.duration_seconds}
            cues={cues}
            currentMs={currentMs}
            onTimeChange={setCurrentMs}
            seekSignal={seekSignal}
          />

          {/* Language Track Switcher */}
          <section aria-labelledby="tracks-heading" className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-raised p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 id="tracks-heading" className="type-body-m font-semibold text-fg">
                Ngôn ngữ phụ đề
              </h2>
              <Button variant="ghost" size="s" icon={<PlusIcon size={15} />} onClick={() => setAddLangOpen(true)}>
                Thêm ngôn ngữ
              </Button>
            </div>

            {video.tracks.length === 0 ? (
              <p className="type-body-s text-soft">Chưa có track ngôn ngữ nào. Bấm &ldquo;Thêm ngôn ngữ&rdquo; để bắt đầu.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {video.tracks.map((t) => {
                  const active = t.lang === selectedLang;
                  return (
                    <button
                      key={t.lang}
                      type="button"
                      onClick={() => setSelectedLang(t.lang)}
                      aria-pressed={active}
                      className={`type-label-s inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 transition-colors ${
                        active
                          ? "border-accent bg-surface-selected text-fg"
                          : "border-line bg-surface text-soft hover:border-line hover:text-fg"
                      }`}
                    >
                      <span>{t.lang.toUpperCase()}</span>
                      {t.is_default && <span className="type-micro text-accent">(Mặc định)</span>}
                      <span className="type-micro text-dim">
                        {t.published_version != null ? `v${t.published_version}` : "Nháp"}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {track && (
              <div className="flex flex-wrap items-center gap-2 border-t border-line-subtle pt-3">
                <Button variant="secondary" size="s" icon={<UploadIcon size={15} />} onClick={() => setImportOpen(true)}>
                  Import SRT / VTT / Transcript
                </Button>
                <Button
                  variant="ghost"
                  size="s"
                  icon={<StarIcon size={15} />}
                  onClick={() => void toggleDefault()}
                  disabled={busy !== null}
                >
                  {track.is_default ? "Đang là mặc định" : "Đặt làm mặc định"}
                </Button>
                <Button
                  variant="ghost"
                  size="s"
                  icon={<TrashIcon size={15} />}
                  onClick={() => setDeleteTrackConfirm(true)}
                  disabled={busy !== null}
                  className="ml-auto text-danger hover:text-danger"
                >
                  Xoá track
                </Button>
              </div>
            )}
          </section>

          {/* Shift timestamps (shift_ms) */}
          {track && (
            <section aria-labelledby="shift-heading" className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-raised p-4">
              <div className="flex items-center gap-2">
                <ClockIcon size={16} className="text-soft" />
                <h2 id="shift-heading" className="type-body-m font-semibold text-fg">
                  Dịch mốc thời gian (shift_ms)
                </h2>
              </div>
              <div className="flex flex-wrap gap-2">
                {QUICK_SHIFTS.map((ms) => (
                  <button
                    key={ms}
                    type="button"
                    disabled={busy !== null || cues.length === 0}
                    onClick={() => void applyShift(ms)}
                    className="type-code rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs text-fg transition-colors hover:border-accent hover:text-accent disabled:opacity-40"
                  >
                    {ms > 0 ? `+${ms}ms` : `${ms}ms`}
                  </button>
                ))}
              </div>
              <form
                className="flex items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const val = Number(customShift.trim());
                  if (!Number.isInteger(val) || val === 0) {
                    setToast("Nhập số nguyên ms khác 0 (VD: -300 hoặc 450).");
                    return;
                  }
                  void applyShift(val);
                  setCustomShift("");
                }}
              >
                <input
                  type="number"
                  value={customShift}
                  onChange={(e) => setCustomShift(e.target.value)}
                  placeholder="Tuỳ chỉnh ms (VD: -300 hoặc 500)"
                  aria-label="Dịch mốc thời gian tuỳ chỉnh (ms)"
                  className="type-body-s h-9 flex-1 rounded-md border border-line bg-surface px-3 text-fg outline-none focus-visible:border-accent"
                />
                <Button type="submit" variant="secondary" size="s" disabled={busy !== null || !customShift.trim()}>
                  Áp dụng
                </Button>
              </form>
            </section>
          )}

          {/* Revisions & Rollback */}
          {track && (
            <SubtitleRevisionsPanel
              videoId={video.id}
              lang={track.lang}
              reloadKey={revReloadKey}
              onRolledBack={(newVer, synced) => {
                setToast(`Đã rollback sang bản Live v${newVer}${synced ? " (đã đồng bộ nháp)" : ""}.`);
                void refreshAll(track.lang);
              }}
            />
          )}
        </div>

        {/* RIGHT COLUMN — Cue List Editor */}
        <section aria-labelledby="cues-heading" className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-raised p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="cues-heading" className="type-body-m font-semibold text-fg">
                Danh sách Cue {track ? `(${track.lang.toUpperCase()} · ${cues.length})` : ""}
              </h2>
              <p className="type-micro text-dim">
                Bấm mốc thời gian để nhảy video tới cue · Dùng &ldquo;Đặt mốc theo video&rdquo; để căn nhanh.
              </p>
            </div>
            {track && (
              <Button variant="secondary" size="s" icon={<PlusIcon size={15} />} onClick={addCue}>
                Thêm cue
              </Button>
            )}
          </div>

          {/* Validation Summary */}
          {validation && (
            <div
              className={`flex flex-wrap items-center gap-3 rounded-md border px-3 py-2 ${
                !validation.valid
                  ? "border-danger/50 bg-danger/10 text-danger"
                  : validation.warnings.length > 0
                    ? "border-accent/50 bg-accent/10 text-accent"
                    : "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
              }`}
            >
              {validation.valid ? <CheckCircleIcon size={16} /> : <AlertCircleIcon size={16} />}
              <span className="type-body-s">
                {validation.valid
                  ? validation.warnings.length === 0
                    ? `Tất cả ${validation.cue_count} cue hợp lệ.`
                    : `Hợp lệ · ${validation.warnings.length} cảnh báo.`
                  : `${validation.errors.length} lỗi · ${validation.warnings.length} cảnh báo.`}
              </span>
            </div>
          )}

          {/* Cue Search */}
          {track && (
            <div className="relative">
              <SearchIcon size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-dim" />
              <input
                type="search"
                value={cueSearch}
                onChange={(e) => setCueSearch(e.target.value)}
                placeholder="Tìm nội dung cue hoặc số thứ tự…"
                aria-label="Tìm cue phụ đề"
                className="type-body-s h-9 w-full rounded-md border border-line bg-surface pl-9 pr-3 text-fg outline-none placeholder:text-dim focus-visible:border-accent"
              />
            </div>
          )}

          {!track ? (
            <div className="flex flex-col items-center gap-3 py-14 text-center">
              <p className="type-body-s text-soft">Chọn hoặc thêm một ngôn ngữ ở cột trái để soạn phụ đề.</p>
              <Button size="s" icon={<PlusIcon size={15} />} onClick={() => setAddLangOpen(true)}>
                Thêm ngôn ngữ đầu tiên
              </Button>
            </div>
          ) : trackLoading ? (
            <div className="flex flex-col gap-2">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-24 animate-pulse rounded-md bg-surface" />
              ))}
            </div>
          ) : filteredCues.length === 0 ? (
            <p className="type-body-s py-10 text-center text-soft">
              {cueSearch ? "Không có cue nào khớp từ khoá tìm kiếm." : "Track chưa có cue nào. Import file hoặc bấm Thêm cue."}
            </p>
          ) : (
            <ol className="flex max-h-[760px] flex-col gap-2.5 overflow-y-auto pr-1">
              {filteredCues.map(({ cue, index }) => {
                const issues = issuesByCue.get(index);
                const hasError = (issues?.errors.length ?? 0) > 0;
                const hasWarn = (issues?.warnings.length ?? 0) > 0;
                const isActive = currentMs >= cue.start_ms && currentMs <= cue.end_ms;
                return (
                  <CueRow
                    key={index}
                    index={index}
                    cue={cue}
                    isActive={isActive}
                    errors={issues?.errors ?? []}
                    warnings={issues?.warnings ?? []}
                    hasNext={index < cues.length - 1}
                    currentMs={currentMs}
                    onSeek={() => seekTo(cue.start_ms)}
                    onUpdate={(patch) => updateCue(index, patch)}
                    onSplit={() => splitCue(index)}
                    onMerge={() => mergeCueWithNext(index)}
                    onDelete={() => deleteCue(index)}
                    borderClass={
                      hasError
                        ? "border-danger/60 bg-danger/5"
                        : hasWarn
                          ? "border-accent/50 bg-accent/5"
                          : isActive
                            ? "border-accent bg-surface-selected"
                            : "border-line-subtle bg-surface"
                    }
                  />
                );
              })}
            </ol>
          )}
        </section>
      </div>

      {/* Usages Drawer */}
      <Sheet open={usagesOpen} onClose={() => setUsagesOpen(false)} label="Bài học đang sử dụng video" variant="responsive" fit>
        <div className="flex flex-col gap-4 p-6">
          <h2 className="type-h3 text-fg">Đang dùng ở {video.usages.length} bài học</h2>
          {video.usages.length === 0 ? (
            <p className="type-body-s text-soft">Video này chưa được gắn vào bài học nào. Bạn có thể xoá an toàn từ trang danh sách.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {video.usages.map((u, idx) => (
                <li key={`${u.lesson_id}-${u.source}-${idx}`} className="flex items-center justify-between gap-3 rounded-md border border-line-subtle bg-surface p-3">
                  <div className="min-w-0">
                    <p className="type-body-s truncate font-medium text-fg">{u.lesson_title || u.lesson_id}</p>
                    <p className="type-micro truncate text-dim">
                      {u.course_title} · {u.lesson_kind || "lesson"} · {u.source === "published" ? "Đã xuất bản" : "Bản nháp"}
                    </p>
                  </div>
                  <Link
                    href={lessonEditPath(u.course_id, u.lesson_id)}
                    onClick={() => setUsagesOpen(false)}
                    className="type-micro shrink-0 rounded-sm border border-line px-2.5 py-1 text-accent hover:border-accent"
                  >
                    Mở bài học
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="flex justify-end pt-2">
            <Button variant="ghost" onClick={() => setUsagesOpen(false)}>
              Đóng
            </Button>
          </div>
        </div>
      </Sheet>

      {/* Import Sheet */}
      {track && (
        <SubtitleImportSheet
          open={importOpen}
          lang={track.lang}
          otherTracks={video.tracks.filter((t) => t.lang !== track.lang)}
          baseUpdatedAt={track.updated_at}
          onClose={() => setImportOpen(false)}
          onImport={handleImport}
        />
      )}

      {/* Add Language Sheet */}
      <AddLanguageSheet
        open={addLangOpen}
        existingLangs={video.tracks.map((t) => t.lang)}
        onClose={() => setAddLangOpen(false)}
        onCreate={async (lang, label, isDefault) => {
          await api.putTrack(video.id, lang, {
            label,
            is_default: isDefault,
            cues: [{ start_ms: 0, end_ms: 3000, text: "Phụ đề mở đầu…" }],
          });
          setAddLangOpen(false);
          setToast(`Đã tạo track ${lang.toUpperCase()}.`);
          await loadVideo(lang);
        }}
      />

      {/* Publish Confirmation Sheet */}
      <Sheet open={publishOpen} onClose={() => busy !== "publish" && setPublishOpen(false)} label="Xuất bản phụ đề" variant="confirm" bottomOnMobile>
        {track && (
          <div className="flex flex-col gap-4 p-6">
            <h2 className="type-h3 text-fg">Xuất bản phụ đề {track.lang.toUpperCase()}?</h2>
            <p className="type-body-s text-soft">
              Hệ thống sẽ tạo phiên bản bất biến v{track.latest_version + 1} ({cues.length} cue) và phục vụ ngay cho học viên trên mọi bài học đang gắn video này.
            </p>
            <Field
              label="Ghi chú thay đổi (tuỳ chọn)"
              value={publishNote}
              onChange={(e) => setPublishNote(e.target.value)}
              placeholder="VD: Chỉnh lại timing đoạn 02:15 và sửa chính tả"
              maxLength={500}
              data-autofocus
            />
            <div className="flex justify-end gap-3 pt-1">
              <Button variant="ghost" onClick={() => setPublishOpen(false)} disabled={busy === "publish"}>
                Huỷ
              </Button>
              <Button onClick={() => void confirmPublish()} disabled={busy === "publish"}>
                {busy === "publish" ? "Đang xuất bản…" : "Xuất bản ngay"}
              </Button>
            </div>
          </div>
        )}
      </Sheet>

      {/* Delete Track Confirmation */}
      <Sheet open={deleteTrackConfirm} onClose={() => setDeleteTrackConfirm(false)} label="Xoá track phụ đề" variant="confirm" bottomOnMobile>
        {track && (
          <div className="flex flex-col gap-4 p-6">
            <h2 className="type-h3 text-fg">Xoá track {track.lang.toUpperCase()}?</h2>
            <p className="type-body-s text-soft">
              Toàn bộ bản nháp và lịch sử phiên bản của ngôn ngữ <strong className="text-fg">{track.label}</strong> sẽ bị xoá vĩnh viễn.
            </p>
            <div className="flex justify-end gap-3 pt-1">
              <Button variant="ghost" onClick={() => setDeleteTrackConfirm(false)}>
                Huỷ
              </Button>
              <Button variant="danger" onClick={() => void deleteCurrentTrack()} disabled={busy !== null}>
                Xoá track
              </Button>
            </div>
          </div>
        )}
      </Sheet>

      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  );
}

function CueRow({
  index,
  cue,
  isActive,
  errors,
  warnings,
  hasNext,
  currentMs,
  borderClass,
  onSeek,
  onUpdate,
  onSplit,
  onMerge,
  onDelete,
}: {
  index: number;
  cue: SubtitleCue;
  isActive: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  hasNext: boolean;
  currentMs: number;
  borderClass: string;
  onSeek: () => void;
  onUpdate: (patch: Partial<SubtitleCue>) => void;
  onSplit: () => void;
  onMerge: () => void;
  onDelete: () => void;
}) {
  const [editStart, setEditStart] = useState<string | null>(null);
  const [editEnd, setEditEnd] = useState<string | null>(null);

  const startText = editStart ?? formatMs(cue.start_ms);
  const endText = editEnd ?? formatMs(cue.end_ms);

  const commitStart = () => {
    if (editStart !== null) {
      const parsed = parseTimeInput(editStart);
      if (parsed !== null && parsed >= 0) onUpdate({ start_ms: parsed });
      setEditStart(null);
    }
  };

  const commitEnd = () => {
    if (editEnd !== null) {
      const parsed = parseTimeInput(editEnd);
      if (parsed !== null && parsed > 0) onUpdate({ end_ms: parsed });
      setEditEnd(null);
    }
  };

  return (
    <li className={`flex flex-col gap-2 rounded-md border p-3 transition-colors ${borderClass}`}>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onSeek}
          title="Nhảy video tới mốc bắt đầu cue này"
          className={`type-code rounded-sm px-1.5 py-0.5 text-xs ${
            isActive ? "bg-accent text-on-accent" : "bg-raised text-soft hover:text-accent"
          }`}
        >
          #{index + 1}
        </button>

        <div className="flex items-center gap-1">
          <input
            aria-label={`Mốc bắt đầu cue ${index + 1}`}
            value={startText}
            onChange={(e) => setEditStart(e.target.value)}
            onBlur={commitStart}
            className="type-code w-[92px] rounded-sm border border-line bg-raised px-1.5 py-1 text-xs text-fg outline-none focus-visible:border-accent"
          />
          <span className="text-dim">→</span>
          <input
            aria-label={`Mốc kết thúc cue ${index + 1}`}
            value={endText}
            onChange={(e) => setEditEnd(e.target.value)}
            onBlur={commitEnd}
            className="type-code w-[92px] rounded-sm border border-line bg-raised px-1.5 py-1 text-xs text-fg outline-none focus-visible:border-accent"
          />
        </div>

        {/* Snap to current video preview time */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onUpdate({ start_ms: currentMs, end_ms: Math.max(cue.end_ms, currentMs + 500) })}
            title="Đặt mốc bắt đầu theo thời điểm video hiện tại"
            className="type-micro rounded-sm border border-line-subtle bg-raised px-2 py-1 text-soft hover:border-accent hover:text-accent"
          >
            Đặt mốc theo video (Đầu)
          </button>
          <button
            type="button"
            onClick={() => onUpdate({ end_ms: Math.max(cue.start_ms + 200, currentMs) })}
            title="Đặt mốc kết thúc theo thời điểm video hiện tại"
            className="type-micro rounded-sm border border-line-subtle bg-raised px-2 py-1 text-soft hover:border-accent hover:text-accent"
          >
            Cuối
          </button>
        </div>

        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={onSplit}
            className="type-micro rounded-sm px-1.5 py-1 text-dim hover:bg-surface-hover hover:text-fg"
          >
            Tách
          </button>
          {hasNext && (
            <button
              type="button"
              onClick={onMerge}
              className="type-micro rounded-sm px-1.5 py-1 text-dim hover:bg-surface-hover hover:text-fg"
            >
              Gộp sau
            </button>
          )}
          <button
            type="button"
            onClick={onDelete}
            aria-label={`Xoá cue ${index + 1}`}
            className="inline-flex h-6 w-6 items-center justify-center rounded-sm text-dim hover:text-danger"
          >
            <TrashIcon size={14} />
          </button>
        </div>
      </div>

      <textarea
        aria-label={`Nội dung cue ${index + 1}`}
        value={cue.text}
        onChange={(e) => onUpdate({ text: e.target.value })}
        rows={2}
        className="type-body-s w-full resize-y rounded-sm border border-line-subtle bg-raised px-2.5 py-1.5 text-fg outline-none focus-visible:border-accent"
      />

      {(errors.length > 0 || warnings.length > 0) && (
        <div className="flex flex-col gap-1">
          {errors.map((err, i) => (
            <p key={`e-${i}`} className="type-micro flex items-center gap-1.5 text-danger">
              <AlertCircleIcon size={13} />
              {err.message}
            </p>
          ))}
          {warnings.map((w, i) => (
            <p key={`w-${i}`} className="type-micro flex items-center gap-1.5 text-accent">
              <AlertCircleIcon size={13} />
              {w.message}
            </p>
          ))}
        </div>
      )}
    </li>
  );
}

function AddLanguageSheet({
  open,
  existingLangs,
  onClose,
  onCreate,
}: {
  open: boolean;
  existingLangs: string[];
  onClose: () => void;
  onCreate: (lang: string, label: string, isDefault: boolean) => Promise<void>;
}) {
  return (
    <Sheet open={open} onClose={onClose} label="Thêm ngôn ngữ phụ đề" variant="confirm" bottomOnMobile>
      <AddLanguageForm existingLangs={existingLangs} onCancel={onClose} onCreate={onCreate} />
    </Sheet>
  );
}

function AddLanguageForm({
  existingLangs,
  onCancel,
  onCreate,
}: {
  existingLangs: string[];
  onCancel: () => void;
  onCreate: (lang: string, label: string, isDefault: boolean) => Promise<void>;
}) {
  const [lang, setLang] = useState("en");
  const [label, setLabel] = useState("English");
  const [isDefault, setIsDefault] = useState(existingLangs.length === 0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const code = lang.trim();
    if (!LANG_PATTERN.test(code)) {
      setError("Mã ngôn ngữ phải theo chuẩn BCP-47 (VD: vi, en, ja, zh-Hans).");
      return;
    }
    if (existingLangs.includes(code)) {
      setError(`Ngôn ngữ '${code}' đã tồn tại trên video này.`);
      return;
    }
    setBusy(true);
    try {
      await onCreate(code, label.trim() || code.toUpperCase(), isDefault);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tạo track ngôn ngữ.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="flex flex-col gap-4 p-6" onSubmit={(e) => void submit(e)}>
      <h2 className="type-h3 text-fg">Thêm ngôn ngữ phụ đề</h2>
      <div className="flex flex-wrap gap-1.5">
        {COMMON_LANGUAGES.filter((c) => !existingLangs.includes(c.code)).map((c) => (
          <button
            key={c.code}
            type="button"
            onClick={() => {
              setLang(c.code);
              setLabel(c.label);
            }}
            className={`type-micro rounded-sm border px-2 py-1 ${
              lang === c.code ? "border-accent bg-accent/15 text-accent" : "border-line bg-surface text-soft hover:text-fg"
            }`}
          >
            {c.code.toUpperCase()} · {c.label}
          </button>
        ))}
      </div>
      <Field
        label="Mã ngôn ngữ (BCP-47)"
        value={lang}
        onChange={(e) => setLang(e.target.value)}
        placeholder="vi, en, ja, zh-Hans"
        data-autofocus
      />
      <Field
        label="Nhãn hiển thị"
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        placeholder="Tiếng Việt / English"
        maxLength={80}
      />
      <label className="flex cursor-pointer items-center gap-2">
        <input
          type="checkbox"
          checked={isDefault}
          onChange={(e) => setIsDefault(e.target.checked)}
          className="size-4 accent-accent"
        />
        <span className="type-body-s text-fg">Đặt làm ngôn ngữ mặc định</span>
      </label>
      {error && (
        <p role="alert" className="type-body-s text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-3 pt-1">
        <Button variant="ghost" onClick={onCancel} disabled={busy}>
          Huỷ
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? "Đang tạo…" : "Tạo ngôn ngữ"}
        </Button>
      </div>
    </form>
  );
}
