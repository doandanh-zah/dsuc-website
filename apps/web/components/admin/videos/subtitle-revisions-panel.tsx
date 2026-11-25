"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { AlertCircleIcon, ClockIcon, RefreshIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import {
  adminSubtitlesApi,
  formatMs,
  type SubtitleRevisionDetail,
  type SubtitleRevisionSummary,
} from "@/lib/admin/subtitles";
import { apiFetch } from "@/lib/api/client";

const api = adminSubtitlesApi(apiFetch);
const PAGE_SIZE = 20;

/**
 * Append-only Revision History & Rollback panel for the active subtitle track.
 * Lists immutable revisions, lets admin inspect paginated cues (`offset`/`limit`),
 * and roll back to any previous version with `sync_draft` and `change_note`.
 */
export function SubtitleRevisionsPanel({
  videoId,
  lang,
  reloadKey,
  onRolledBack,
}: {
  videoId: string;
  lang: string;
  reloadKey: number;
  onRolledBack: (version: number, syncDraft: boolean) => void;
}) {
  const [revisions, setRevisions] = useState<SubtitleRevisionSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [inspecting, setInspecting] = useState<number | null>(null);
  const [revDetail, setRevDetail] = useState<SubtitleRevisionDetail | null>(null);
  const [revOffset, setRevOffset] = useState(0);
  const [revLoading, setRevLoading] = useState(false);

  const [rollbackTarget, setRollbackTarget] = useState<SubtitleRevisionSummary | null>(null);
  const [syncDraft, setSyncDraft] = useState(true);
  const [changeNote, setChangeNote] = useState("");
  const [rollbackBusy, setRollbackBusy] = useState(false);
  const [rollbackError, setRollbackError] = useState<string | null>(null);

  const [manualReload, setManualReload] = useState(0);

  useEffect(() => {
    let alive = true;
    api.listRevisions(videoId, lang).then(
      (res) => {
        if (!alive) return;
        setRevisions(res.items);
        setError(null);
        setLoading(false);
      },
      (e: unknown) => {
        if (!alive) return;
        setError(e instanceof Error ? e.message : "Không tải được lịch sử phiên bản.");
        setLoading(false);
      },
    );
    return () => {
      alive = false;
    };
  }, [videoId, lang, reloadKey, manualReload]);

  const loadList = useCallback(() => {
    setLoading(true);
    setManualReload((n) => n + 1);
  }, []);

  const loadRevisionPage = useCallback(
    async (version: number, offset: number) => {
      setRevLoading(true);
      try {
        const detail = await api.getRevision(videoId, lang, version, { offset, limit: PAGE_SIZE });
        setRevDetail(detail);
        setRevOffset(offset);
      } catch {
        setRevDetail(null);
      } finally {
        setRevLoading(false);
      }
    },
    [videoId, lang],
  );

  const openInspect = (version: number) => {
    setInspecting(version);
    void loadRevisionPage(version, 0);
  };

  const confirmRollback = async () => {
    if (!rollbackTarget) return;
    setRollbackBusy(true);
    setRollbackError(null);
    try {
      const res = await api.rollbackTrack(videoId, lang, {
        target_version: rollbackTarget.version,
        sync_draft: syncDraft,
        ...(changeNote.trim() ? { change_note: changeNote.trim() } : {}),
      });
      setRollbackTarget(null);
      setChangeNote("");
      onRolledBack(res.version, res.sync_draft);
      void loadList();
    } catch (e) {
      setRollbackError(e instanceof Error ? e.message : "Rollback không thành công.");
    } finally {
      setRollbackBusy(false);
    }
  };

  return (
    <section aria-labelledby="revisions-heading" className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-raised p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ClockIcon size={16} className="text-soft" />
          <h2 id="revisions-heading" className="type-body-m font-semibold text-fg">
            Lịch sử phiên bản & Rollback
          </h2>
        </div>
        <button
          type="button"
          onClick={() => void loadList()}
          aria-label="Tải lại lịch sử phiên bản"
          className="inline-flex h-7 w-7 items-center justify-center rounded-sm text-dim hover:bg-surface-hover hover:text-fg"
        >
          <RefreshIcon size={14} />
        </button>
      </div>

      {error ? (
        <p className="type-body-s text-danger">{error}</p>
      ) : loading ? (
        <div className="h-16 animate-pulse rounded-md bg-surface" />
      ) : revisions.length === 0 ? (
        <p className="type-body-s text-soft">Chưa có phiên bản xuất bản nào cho ngôn ngữ này.</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {revisions.map((r) => (
            <li
              key={r.id}
              className={`flex flex-col gap-1.5 rounded-md border p-3 ${
                r.is_published ? "border-emerald-500/40 bg-emerald-500/5" : "border-line-subtle bg-surface"
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="type-label-s font-semibold text-fg">v{r.version}</span>
                {r.is_published && (
                  <span className="type-micro rounded-sm bg-emerald-500/20 px-1.5 py-0.5 text-emerald-300">
                    Đang Live
                  </span>
                )}
                {r.rolled_back_from_version != null && (
                  <span className="type-micro rounded-sm bg-accent/15 px-1.5 py-0.5 text-accent">
                    Rollback từ v{r.rolled_back_from_version}
                  </span>
                )}
                <span className="type-micro ml-auto text-dim">{r.cue_count} cue</span>
              </div>
              {r.change_note && <p className="type-body-s text-soft">{r.change_note}</p>}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="type-micro text-dim">
                  {new Date(r.created_at).toLocaleString("vi-VN")} · {r.source_format}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openInspect(r.version)}
                    className="type-micro rounded-sm border border-line px-2 py-1 text-soft hover:border-accent hover:text-fg"
                  >
                    Xem cue
                  </button>
                  {!r.is_published && (
                    <button
                      type="button"
                      onClick={() => {
                        setRollbackError(null);
                        setSyncDraft(true);
                        setChangeNote(`Khôi phục về bản v${r.version}`);
                        setRollbackTarget(r);
                      }}
                      className="type-micro rounded-sm border border-accent/50 px-2 py-1 text-accent hover:bg-accent/10"
                    >
                      Rollback
                    </button>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}

      {/* Inspect revision cues (paginated) */}
      <Sheet
        open={inspecting !== null}
        onClose={() => {
          setInspecting(null);
          setRevDetail(null);
        }}
        label={inspecting ? `Chi tiết phiên bản v${inspecting}` : "Chi tiết phiên bản"}
        variant="review"
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-line-subtle px-6 py-4">
            <div>
              <h2 className="type-h3 text-fg">Phiên bản v{inspecting} ({lang.toUpperCase()})</h2>
              {revDetail && (
                <p className="type-micro mt-0.5 text-dim">
                  {revDetail.cue_count} cue · SHA-256: {revDetail.content_sha256.slice(0, 12)}…
                </p>
              )}
            </div>
            <Button variant="ghost" size="s" onClick={() => setInspecting(null)}>
              Đóng
            </Button>
          </div>
          <div className="flex-1 overflow-y-auto p-6">
            {revLoading ? (
              <div className="flex flex-col gap-2">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-12 animate-pulse rounded-md bg-surface" />
                ))}
              </div>
            ) : revDetail && revDetail.cues.length > 0 ? (
              <ol className="flex flex-col gap-2">
                {revDetail.cues.map((c, idx) => (
                  <li key={revOffset + idx} className="rounded-md border border-line-subtle bg-surface p-3">
                    <div className="type-code text-xs text-accent">
                      #{revOffset + idx + 1} · {formatMs(c.start_ms)} → {formatMs(c.end_ms)}
                    </div>
                    <p className="type-body-s mt-1 whitespace-pre-line text-fg">{c.text}</p>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="type-body-s text-soft">Phiên bản này không có cue nào.</p>
            )}
          </div>
          {revDetail && revDetail.cue_count > PAGE_SIZE && (
            <div className="flex items-center justify-between border-t border-line-subtle px-6 py-3">
              <span className="type-micro text-dim">
                Hiển thị {revOffset + 1}–{Math.min(revOffset + PAGE_SIZE, revDetail.cue_count)} / {revDetail.cue_count}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="ghost"
                  size="s"
                  disabled={revOffset === 0 || revLoading}
                  onClick={() => inspecting && void loadRevisionPage(inspecting, Math.max(0, revOffset - PAGE_SIZE))}
                >
                  Trang trước
                </Button>
                <Button
                  variant="ghost"
                  size="s"
                  disabled={revOffset + PAGE_SIZE >= revDetail.cue_count || revLoading}
                  onClick={() => inspecting && void loadRevisionPage(inspecting, revOffset + PAGE_SIZE)}
                >
                  Trang sau
                </Button>
              </div>
            </div>
          )}
        </div>
      </Sheet>

      {/* Rollback confirm dialog */}
      <Sheet
        open={rollbackTarget !== null}
        onClose={() => !rollbackBusy && setRollbackTarget(null)}
        label="Xác nhận Rollback"
        variant="confirm"
        bottomOnMobile
      >
        {rollbackTarget && (
          <div className="flex flex-col gap-4 p-6">
            <h2 className="type-h3 text-fg">Rollback về phiên bản v{rollbackTarget.version}?</h2>
            <p className="type-body-s text-soft">
              Hệ thống sẽ tạo một phiên bản Live mới (append-only) với nội dung của v{rollbackTarget.version} ({rollbackTarget.cue_count} cue). Lịch sử cũ vẫn được giữ nguyên.
            </p>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-md border border-line-subtle bg-surface p-3">
              <input
                type="checkbox"
                checked={syncDraft}
                onChange={(e) => setSyncDraft(e.target.checked)}
                className="mt-0.5 size-4 accent-accent"
              />
              <span className="flex flex-col gap-0.5">
                <span className="type-label-s text-fg">Đồng bộ bản nháp (sync_draft)</span>
                <span className="type-micro text-dim">
                  Ghi đè bản nháp hiện tại bằng nội dung v{rollbackTarget.version}. Bỏ chọn nếu bạn muốn giữ nguyên các sửa dở trong nháp.
                </span>
              </span>
            </label>
            <Field
              label="Ghi chú thay đổi (tuỳ chọn)"
              value={changeNote}
              onChange={(e) => setChangeNote(e.target.value)}
              maxLength={500}
            />
            {rollbackError && (
              <p role="alert" className="type-body-s flex items-start gap-2 rounded-md bg-danger/10 px-3 py-2 text-danger">
                <AlertCircleIcon size={16} className="mt-[2px] shrink-0" />
                {rollbackError}
              </p>
            )}
            <div className="flex justify-end gap-3 pt-1">
              <Button variant="ghost" onClick={() => setRollbackTarget(null)} disabled={rollbackBusy}>
                Huỷ
              </Button>
              <Button onClick={() => void confirmRollback()} disabled={rollbackBusy}>
                {rollbackBusy ? "Đang rollback…" : "Xác nhận Rollback"}
              </Button>
            </div>
          </div>
        )}
      </Sheet>
    </section>
  );
}
