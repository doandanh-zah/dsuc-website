"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CreateRoomModal } from "@/components/meet/create-room-modal";
import { MeetAccessGate, MeetLockedScreen } from "@/components/meet/meet-access-gate";
import { Button, ButtonLink, buttonClass } from "@/components/ui/button";
import {
  CalendarIcon,
  CheckCircleIcon,
  ClockIcon,
  DownloadIcon,
  ExternalLinkIcon,
  PlusIcon,
  TrashIcon,
  UsersIcon,
} from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { Toast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api/errors";
import {
  consumeMeetFlashToast,
  meetApi,
  meetIcsUrl,
  type MeetMode,
  type MeetRoomActionResponse,
  type MeetRoomKind,
  type MeetRoomSummary,
} from "@/lib/meet/api";
import { formatDateTimeRange, formatDeadline, isDeadlinePassed } from "@/lib/meet/grid";

type StatusFilter = "all" | "open" | "finalized";

const MODE_LABELS: Record<MeetMode, string> = {
  day: "Ngày",
  week: "Tuần",
  month: "Tháng",
};

const KIND_META: Record<MeetRoomKind, { label: string; cta: string; badgeClass: string }> = {
  availability: {
    label: "Lịch rảnh",
    cta: "Chọn lịch rảnh",
    badgeClass: "bg-emerald-500/15 text-emerald-400",
  },
  exam: {
    label: "Lịch thi",
    cta: "Điền lịch thi",
    badgeClass: "border border-[var(--warning)]/40 bg-[var(--warning-bg)] text-[var(--warning)]",
  },
  busy: {
    label: "Lịch bận",
    cta: "Điền lịch bận",
    badgeClass: "border border-[var(--warning)]/40 bg-[var(--warning-bg)] text-[var(--warning)]",
  },
};

function MeetListContent() {
  const router = useRouter();
  const [rooms, setRooms] = useState<MeetRoomSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<MeetRoomSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(() => consumeMeetFlashToast());
  const [revision, setRevision] = useState(0);

  const reload = useCallback(() => {
    setError(null);
    setLoading(true);
    setRevision((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    meetApi.listRooms().then(
      (list) => {
        if (!cancelled) {
          setRooms(list);
          setForbidden(false);
          setLoading(false);
        }
      },
      (err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 403 && err.code === "members_only") {
          setForbidden(true);
        } else {
          setError(err instanceof Error ? err.message : "Chưa tải được danh sách phòng hẹn lịch.");
        }
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [revision]);

  const counts = useMemo(() => {
    let open = 0;
    let finalized = 0;
    for (const r of rooms) {
      if (r.status === "open") open += 1;
      else finalized += 1;
    }
    return { all: rooms.length, open, finalized };
  }, [rooms]);

  const filteredRooms = useMemo(() => {
    if (filter === "all") return rooms;
    return rooms.filter((r) => r.status === filter);
  }, [rooms, filter]);

  const handleCreated = (created: MeetRoomActionResponse) => {
    setCreateOpen(false);
    router.push(`/meet/${encodeURIComponent(created.slug)}`);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    setDeleting(true);
    try {
      await meetApi.deleteRoom(deleteTarget.slug);
      setRooms((prev) => prev.filter((r) => r.slug !== deleteTarget.slug));
      setDeleteTarget(null);
      setToast("Đã xoá phòng hẹn lịch.");
    } catch (err: unknown) {
      setDeleteError(err instanceof Error ? err.message : "Chưa thể xoá phòng. Vui lòng thử lại.");
    } finally {
      setDeleting(false);
    }
  };

  if (forbidden) {
    return <MeetLockedScreen />;
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <p className="type-micro uppercase tracking-wider text-accent">DSUC Meet</p>
          <h1 className="type-h2 text-fg">Hẹn lịch họp</h1>
          <p className="type-body-s max-w-[640px] text-soft">
            Chọn khung giờ rảnh chung cho nhóm và ban trong CLB, tự động gợi ý giờ họp đẹp nhất và gửi lịch .ics.
          </p>
        </div>
        <Button
          variant="primary"
          size="s"
          onClick={() => setCreateOpen(true)}
          icon={<PlusIcon size={15} />}
          className="self-start sm:self-auto"
        >
          Tạo phòng hẹn lịch
        </Button>
      </div>

      <div
        role="tablist"
        aria-label="Lọc phòng hẹn lịch"
        className="flex flex-nowrap items-center gap-2 overflow-x-auto border-b border-line-subtle pb-2.5"
      >
        {(
          [
            { key: "all", label: `Tất cả (${counts.all})` },
            { key: "open", label: `Đang mở (${counts.open})` },
            { key: "finalized", label: `Đã chốt (${counts.finalized})` },
          ] as const
        ).map((tab) => {
          const active = filter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(tab.key)}
              className={`type-micro shrink-0 whitespace-nowrap rounded-md border px-3 py-1.5 transition-colors ${
                active
                  ? "border-accent bg-accent/15 text-accent"
                  : "border-line bg-surface text-soft hover:border-soft hover:text-fg"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-48 animate-pulse rounded-xl border border-line-subtle bg-surface/60" />
          ))}
        </div>
      ) : error ? (
        <div className="flex flex-col items-start gap-3 rounded-xl border border-danger/40 bg-danger/10 p-6">
          <p className="type-body-m text-danger">{error}</p>
          <Button variant="secondary" size="s" onClick={reload}>
            Thử lại
          </Button>
        </div>
      ) : filteredRooms.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-xl border border-line-subtle bg-surface px-6 py-12 text-center">
          <CalendarIcon size={28} className="text-dim" />
          <div className="flex flex-col gap-1">
            <p className="type-h3 text-fg">
              {filter === "all"
                ? "Chưa có phòng hẹn lịch nào"
                : filter === "open"
                  ? "Không có phòng nào đang mở"
                  : "Chưa có phòng nào đã chốt lịch"}
            </p>
            <p className="type-body-s text-dim">
              Tạo phòng mới để mời thành viên chọn khung giờ rảnh chung.
            </p>
          </div>
          <Button variant="primary" size="s" onClick={() => setCreateOpen(true)} icon={<PlusIcon size={14} />}>
            Tạo phòng hẹn lịch
          </Button>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filteredRooms.map((room) => {
            const icsHref = meetIcsUrl(room.ics_path);
            const deadlinePassed = room.status === "open" && isDeadlinePassed(room.voting_deadline);
            return (
              <li
                key={room.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-line bg-surface p-4 transition-colors hover:border-accent/60"
              >
                <div className="flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`type-micro inline-flex items-center rounded-full px-2.5 py-0.5 ${
                          room.status === "finalized"
                            ? "bg-success/15 text-success"
                            : deadlinePassed
                              ? "border border-[var(--warning)]/40 bg-[var(--warning-bg)] text-[var(--warning)]"
                              : "bg-accent/15 text-accent"
                        }`}
                      >
                        {room.status === "finalized"
                          ? "Đã chốt"
                          : deadlinePassed
                            ? "Hết hạn chọn"
                            : "Đang mở"}
                      </span>
                      <span
                        className={`type-micro inline-flex items-center rounded-full px-2 py-0.5 ${KIND_META[room.room_kind].badgeClass}`}
                      >
                        {KIND_META[room.room_kind].label}
                      </span>
                    </div>
                    <div className="type-micro flex items-center gap-2 text-dim">
                      <span>{MODE_LABELS[room.mode]}</span>
                      <span aria-hidden="true">·</span>
                      <span className={`inline-flex items-center gap-1 ${room.has_voted ? "text-success" : "text-dim"}`}>
                        {room.has_voted && <CheckCircleIcon size={12} />}
                        {room.has_voted ? "Đã chọn" : "Chưa chọn"}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col gap-1">
                    <Link
                      href={`/meet/${encodeURIComponent(room.slug)}`}
                      className="type-h3 text-fg transition-colors hover:text-accent"
                    >
                      {room.title}
                    </Link>
                    {room.location && (
                      <p className="type-body-s truncate text-soft">Địa điểm: {room.location}</p>
                    )}
                  </div>

                  {room.status === "finalized" && room.finalized_start_at && room.finalized_end_at && (
                    <div className="rounded-lg border border-success/40 bg-success/10 px-3.5 py-2.5">
                      <p className="type-micro text-success">Thời gian đã chốt</p>
                      <p className="type-label-s text-fg">
                        {formatDateTimeRange(room.finalized_start_at, room.finalized_end_at, room.timezone)}
                      </p>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-dim">
                    <span className="type-micro inline-flex items-center gap-1.5">
                      <UsersIcon size={14} />
                      {room.voter_count} đã chọn
                      {room.invite_count > 0
                        ? ` · ${room.invite_count} được mời`
                        : room.is_club_visible
                          ? " · Mở cho CLB"
                          : ""}
                    </span>
                    <span className="type-micro inline-flex items-center gap-1.5">
                      <ClockIcon size={14} />
                      Hạn: {formatDeadline(room.voting_deadline, room.timezone)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-2.5">
                  <Link
                    href={`/meet/${encodeURIComponent(room.slug)}`}
                    className={buttonClass(room.status === "open" && !deadlinePassed ? "primary" : "secondary", "s")}
                  >
                    {room.status === "open" && !deadlinePassed ? KIND_META[room.room_kind].cta : "Xem chi tiết"}
                  </Link>

                  <div className="flex flex-wrap items-center gap-2">
                    {room.status === "finalized" && (
                      <>
                        {room.google_calendar_url && (
                          <ButtonLink
                            href={room.google_calendar_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            variant="ghost"
                            size="s"
                            icon={<ExternalLinkIcon size={13} />}
                          >
                            Google Calendar
                          </ButtonLink>
                        )}
                        {icsHref && (
                          <ButtonLink
                            href={icsHref}
                            download={`${room.slug}.ics`}
                            variant="ghost"
                            size="s"
                            icon={<DownloadIcon size={13} />}
                          >
                            Tải .ics
                          </ButtonLink>
                        )}
                      </>
                    )}
                    {room.is_creator && (
                      <Button
                        type="button"
                        variant="danger"
                        size="s"
                        icon={<TrashIcon size={13} />}
                        aria-label={`Xoá phòng ${room.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteError(null);
                          setDeleteTarget(room);
                        }}
                      >
                        Xoá
                      </Button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <CreateRoomModal open={createOpen} onClose={() => setCreateOpen(false)} onCreated={handleCreated} />

      <Sheet
        open={deleteTarget !== null}
        onClose={() => {
          if (!deleting) {
            setDeleteTarget(null);
            setDeleteError(null);
          }
        }}
        label="Xoá phòng hẹn lịch"
        variant="confirm"
      >
        <div className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1.5">
            <h2 className="type-h3 text-fg">
              Xoá phòng hẹn lịch {deleteTarget ? `“${deleteTarget.title}”` : "này"}?
            </h2>
            <p className="type-body-s text-soft">
              Toàn bộ lượt chọn lịch rảnh và lời mời trong phòng sẽ bị xoá vĩnh viễn.
            </p>
          </div>
          {deleteError && (
            <p role="alert" className="type-body-s rounded-md border border-danger/50 bg-danger/10 px-3 py-2 text-danger">
              {deleteError}
            </p>
          )}
          <div className="flex items-center justify-end gap-3 pt-2">
            <Button
              variant="secondary"
              size="s"
              onClick={() => {
                setDeleteTarget(null);
                setDeleteError(null);
              }}
              disabled={deleting}
            >
              Huỷ
            </Button>
            <Button variant="danger" size="s" onClick={handleConfirmDelete} disabled={deleting}>
              {deleting ? "Đang xoá…" : "Xoá phòng"}
            </Button>
          </div>
        </div>
      </Sheet>

      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  );
}

export function MeetListView() {
  return (
    <MeetAccessGate>
      <MeetListContent />
    </MeetAccessGate>
  );
}
