"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AvailabilityGrid } from "@/components/meet/availability-grid";
import { InviteSelector, type InviteSelection } from "@/components/meet/invite-selector";
import { MeetAccessGate, MeetLockedScreen } from "@/components/meet/meet-access-gate";
import { Avatar } from "@/components/ui/avatar";
import { Button, ButtonLink, buttonClass } from "@/components/ui/button";
import {
  ArrowLeftIcon,
  CalendarIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  ClockIcon,
  CloseIcon,
  CopyIcon,
  DownloadIcon,
  ExternalLinkIcon,
  SparkleIcon,
  TrashIcon,
  UsersIcon,
} from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { Toast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api/errors";
import { useMe } from "@/lib/api/use-me";
import { SITE_URL } from "@/lib/env";
import {
  consumeMeetFlashToast,
  formatMeetEmailNotice,
  meetApi,
  meetIcsUrl,
  setMeetFlashToast,
  type MeetMode,
  type MeetRoomDetail,
  type MeetRoomKind,
  type MeetWindow,
} from "@/lib/meet/api";
import { formatDateTimeParts, formatDateTimeRange, formatDeadline, isDeadlinePassed } from "@/lib/meet/grid";

const MODE_LABELS: Record<MeetMode, string> = {
  day: "Ngày",
  week: "Tuần",
  month: "Tháng",
};

const ROOM_KIND_META: Record<
  MeetRoomKind,
  {
    label: string;
    desc: string;
    badgeClass: string;
    saveToast: string;
    topWindowsTitle: string;
    windowBadgeSuffix: string;
    emptyWindowsHint: string;
  }
> = {
  availability: {
    label: "Lịch rảnh",
    desc: "Tìm giờ họp đông người rảnh nhất",
    badgeClass: "bg-emerald-500/15 text-emerald-400",
    saveToast: "Đã lưu lịch rảnh của bạn.",
    topWindowsTitle: "Khung giờ gợi ý đẹp nhất",
    windowBadgeSuffix: "rảnh",
    emptyWindowsHint: "Chưa có khung giờ gợi ý — hãy tô khung giờ rảnh bên trên.",
  },
  exam: {
    label: "Lịch thi",
    desc: "Gom lịch thi, gợi ý khung giờ ít người thi nhất",
    badgeClass: "border border-[var(--warning)]/40 bg-[var(--warning-bg)] text-[var(--warning)]",
    saveToast: "Đã lưu lịch thi của bạn.",
    topWindowsTitle: "Khung giờ ít người thi nhất",
    windowBadgeSuffix: "trống lịch",
    emptyWindowsHint: "Chưa có khung giờ gợi ý — hãy lưu lịch thi bên trên.",
  },
  busy: {
    label: "Lịch bận cố định",
    desc: "Gom lịch học / làm việc để né giờ bận",
    badgeClass: "border border-[var(--warning)]/40 bg-[var(--warning-bg)] text-[var(--warning)]",
    saveToast: "Đã lưu lịch bận của bạn.",
    topWindowsTitle: "Khung giờ ít người bận nhất",
    windowBadgeSuffix: "trống lịch",
    emptyWindowsHint: "Chưa có khung giờ gợi ý — hãy lưu lịch bận bên trên.",
  },
};

const ROOM_KIND_LIST: MeetRoomKind[] = ["availability", "exam", "busy"];

function MeetRoomContent({ slug }: { slug: string }) {
  const router = useRouter();
  const { me } = useMe();
  const [room, setRoom] = useState<MeetRoomDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [forbidden, setForbidden] = useState(false);
  const [selectedSlots, setSelectedSlots] = useState<Set<string>>(() => new Set());
  const [dirty, setDirty] = useState(false);
  const [savingSlots, setSavingSlots] = useState(false);
  const [copied, setCopied] = useState(false);
  const [toast, setToast] = useState<string | null>(() => consumeMeetFlashToast());
  const [actionError, setActionError] = useState<string | null>(null);

  // Modals
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteSelection, setInviteSelection] = useState<InviteSelection>({
    inviteUserIds: [],
    inviteDepartmentKey: "",
    inviteAllMembers: false,
  });
  const [inviting, setInviting] = useState(false);

  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const [selectedWindow, setSelectedWindow] = useState<MeetWindow | null>(null);
  const [finalizing, setFinalizing] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editKindOpen, setEditKindOpen] = useState(false);
  const [editKind, setEditKind] = useState<MeetRoomKind>("availability");
  const [editAutoFinalize, setEditAutoFinalize] = useState(true);
  const [updatingKind, setUpdatingKind] = useState(false);
  const [showFinalizedResults, setShowFinalizedResults] = useState(false);
  const [showAllWindows, setShowAllWindows] = useState(false);
  const [expandedWindowKey, setExpandedWindowKey] = useState<string | null>(null);
  const [showInvites, setShowInvites] = useState(false);

  const [revision, setRevision] = useState(0);

  const reload = useCallback(() => {
    setError(null);
    setNotFound(false);
    setLoading(true);
    setRevision((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    meetApi.getRoom(slug).then(
      (detail) => {
        if (cancelled) return;
        setRoom(detail);
        setSelectedSlots(new Set(detail.my_slots));
        setDirty(false);
        setForbidden(false);
        setNotFound(false);
        setLoading(false);
      },
      (err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiError && err.status === 403 && err.code === "members_only") {
          setForbidden(true);
        } else if (err instanceof ApiError && err.status === 404) {
          setNotFound(true);
        } else {
          setError(err instanceof Error ? err.message : "Chưa tải được thông tin phòng hẹn lịch.");
        }
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [slug, revision]);

  const memberById = useMemo(() => {
    const map = new Map<string, { display_name: string | null; handle: string | null; avatar_url: string | null }>();
    if (!room) return map;
    for (const inv of room.invites) {
      map.set(inv.user_id, { display_name: inv.display_name, handle: inv.handle, avatar_url: inv.avatar_url });
    }
    for (const v of room.votes) {
      map.set(v.user_id, { display_name: v.display_name, handle: v.handle, avatar_url: v.avatar_url });
    }
    return map;
  }, [room]);

  const votedIds = useMemo(() => {
    const isBusy = room?.room_kind === "exam" || room?.room_kind === "busy";
    return new Set(
      (room?.votes ?? [])
        .filter((v) => isBusy || v.slots.length > 0)
        .map((v) => v.user_id),
    );
  }, [room]);

  const invitedVotedCount = useMemo(
    () => (room?.invites ?? []).filter((inv) => votedIds.has(inv.user_id)).length,
    [room, votedIds],
  );

  const handleSlotsChange = (next: Set<string>) => {
    setSelectedSlots(next);
    setDirty(true);
  };

  const handleSaveAvailability = async () => {
    if (!room) return;
    setActionError(null);
    setSavingSlots(true);
    try {
      const sorted = Array.from(selectedSlots).sort();
      const updated = await meetApi.putAvailability(room.slug, sorted);
      setRoom(updated);
      setSelectedSlots(new Set(updated.my_slots));
      setDirty(false);
      setToast(ROOM_KIND_META[updated.room_kind].saveToast);
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "Chưa lưu được lịch. Vui lòng thử lại.");
    } finally {
      setSavingSlots(false);
    }
  };

  const handleUpdateKind = async () => {
    if (!room) return;
    setActionError(null);
    setUpdatingKind(true);
    try {
      const updated = await meetApi.updateRoom(room.slug, {
        room_kind: editKind,
        auto_finalize: editAutoFinalize,
      });
      setRoom(updated);
      setEditKindOpen(false);
      setToast(`Đã chuyển sang ${ROOM_KIND_META[updated.room_kind].label}.`);
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "Chưa thể cập nhật loại lịch.");
    } finally {
      setUpdatingKind(false);
    }
  };

  const handleCopyLink = async () => {
    const origin =
      typeof window !== "undefined" && window.location?.origin ? window.location.origin : SITE_URL;
    const url = `${origin.replace(/\/+$/, "")}/meet/${encodeURIComponent(slug)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setToast("Đã copy link phòng hẹn lịch.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setToast(url);
    }
  };

  const handleAddInvites = async () => {
    if (!room) return;
    setActionError(null);
    if (
      !inviteSelection.inviteAllMembers &&
      !inviteSelection.inviteDepartmentKey &&
      inviteSelection.inviteUserIds.length === 0
    ) {
      setActionError("Vui lòng chọn ít nhất một thành viên, một ban, hoặc mời toàn CLB.");
      return;
    }
    setInviting(true);
    try {
      const res = await meetApi.addInvites(room.slug, {
        invite_all_members: inviteSelection.inviteAllMembers,
        ...(!inviteSelection.inviteAllMembers && inviteSelection.inviteUserIds.length > 0
          ? { invite_user_ids: inviteSelection.inviteUserIds }
          : {}),
        ...(!inviteSelection.inviteAllMembers && inviteSelection.inviteDepartmentKey
          ? { invite_department_key: inviteSelection.inviteDepartmentKey }
          : {}),
      });
      setRoom((prev) =>
        prev
          ? {
              ...prev,
              invites: res.invites,
              invite_count: res.invites.length,
            }
          : prev,
      );
      setInviteOpen(false);
      setInviteSelection({ inviteUserIds: [], inviteDepartmentKey: "", inviteAllMembers: false });
      setToast(formatMeetEmailNotice(res.email_notification, "invite"));
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "Chưa mời thêm được thành viên.");
    } finally {
      setInviting(false);
    }
  };

  const handleFinalize = async (windowChoice: MeetWindow | null) => {
    if (!room) return;
    setActionError(null);
    setFinalizing(true);
    try {
      const payload = windowChoice
        ? { start_at: windowChoice.start_at, end_at: windowChoice.end_at }
        : {};
      const res = await meetApi.finalizeRoom(room.slug, payload);
      setRoom(res);
      setFinalizeOpen(false);
      setSelectedWindow(null);
      setToast(formatMeetEmailNotice(res.email_notification, "finalize"));
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "Chưa thể chốt lịch họp.");
    } finally {
      setFinalizing(false);
    }
  };

  const handleDelete = async () => {
    if (!room) return;
    setActionError(null);
    setDeleting(true);
    try {
      await meetApi.deleteRoom(room.slug);
      setDeleteOpen(false);
      setMeetFlashToast("Đã xoá phòng hẹn lịch.");
      router.push("/meet");
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "Chưa thể xoá phòng.");
      setDeleting(false);
    }
  };

  if (forbidden) {
    return <MeetLockedScreen />;
  }

  if (loading) {
    return (
      <div className="flex flex-col gap-5">
        <div className="h-8 w-48 animate-pulse rounded-md bg-surface" />
        <div className="h-32 animate-pulse rounded-xl bg-surface" />
        <div className="h-96 animate-pulse rounded-xl bg-surface" />
      </div>
    );
  }

  if (notFound || !room) {
    return (
      <div className="mx-auto flex max-w-[520px] flex-col items-center gap-4 rounded-xl border border-line bg-surface p-8 text-center">
        <CalendarIcon size={28} className="text-dim" />
        <h1 className="type-h2 text-fg">Không tìm thấy phòng hẹn lịch</h1>
        <p className="type-body-m text-soft">
          {error ?? "Phòng này có thể đã bị xoá hoặc đường dẫn không còn hợp lệ."}
        </p>
        <div className="flex items-center gap-3">
          <Link href="/meet" className={buttonClass("primary", "s")}>
            <ArrowLeftIcon size={14} />
            Về danh sách phòng
          </Link>
          {error && (
            <Button variant="secondary" size="s" onClick={reload}>
              Thử lại
            </Button>
          )}
        </div>
      </div>
    );
  }

  const deadlinePassed = isDeadlinePassed(room.voting_deadline);
  const editingDisabled = room.status === "finalized" || deadlinePassed;
  const kindMeta = ROOM_KIND_META[room.room_kind];
  const icsHref = meetIcsUrl(room.ics_path);
  const visibleWindows = showAllWindows ? room.top_windows : room.top_windows.slice(0, 3);
  const totalRoomPeople =
    room.invite_count > 0
      ? Math.max(room.invite_count, room.voter_count)
      : room.voter_count;

  return (
    <div className="flex min-w-0 max-w-full flex-col gap-5">
      {/* Quiet Back Breadcrumb above Header */}
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/meet"
          className="inline-flex items-center gap-1.5 text-xs text-dim transition-colors hover:text-fg"
        >
          <ArrowLeftIcon size={14} />
          Tất cả phòng hẹn lịch
        </Link>
      </div>

      {/* Clean Room Header: Clear Title + Quiet Metadata + Single Action Group */}
      <section
        aria-label="Thông tin phòng họp"
        className="flex flex-col gap-4 rounded-2xl border border-line-subtle bg-surface p-5"
      >
        <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
          <div className="flex min-w-0 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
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
                className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium ${kindMeta.badgeClass}`}
              >
                {kindMeta.label}
              </span>
            </div>

            <h1 className="type-h2 text-fg">{room.title}</h1>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-dim">
              <span>
                {MODE_LABELS[room.mode]} · {room.duration_minutes} phút
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <ClockIcon size={13} />
                Hạn {formatDeadline(room.voting_deadline, room.timezone)}
                {deadlinePassed && room.status === "open" ? " (hết hạn)" : ""}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <UsersIcon size={13} />
                {room.voter_count} đã chọn
                {room.invite_count > 0
                  ? ` · ${room.invite_count} được mời`
                  : room.is_club_visible
                    ? " · Toàn CLB"
                    : ""}
              </span>
              {room.location && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-soft">{room.location}</span>
                </>
              )}
            </div>
          </div>

          {/* Calm Secondary Actions (no competing yellow primary CTA in header) */}
          <div className="flex shrink-0 flex-wrap items-center gap-1.5">
            <Button variant="secondary" size="s" onClick={handleCopyLink} icon={<CopyIcon size={14} />}>
              {copied ? "Đã copy" : "Copy link"}
            </Button>
            {room.is_creator && room.status === "open" && (
              <>
                <Button
                  variant="ghost"
                  size="s"
                  onClick={() => {
                    setEditKind(room.room_kind);
                    setEditAutoFinalize(room.auto_finalize);
                    setEditKindOpen(true);
                  }}
                >
                  Đổi loại lịch
                </Button>
                <Button variant="ghost" size="s" onClick={() => setInviteOpen(true)} icon={<UsersIcon size={14} />}>
                  Mời thêm
                </Button>
                <Button
                  variant="secondary"
                  size="s"
                  onClick={() => {
                    setSelectedWindow(room.top_windows[0] ?? null);
                    setFinalizeOpen(true);
                  }}
                  icon={<CheckCircleIcon size={14} />}
                >
                  Chốt lịch sớm
                </Button>
              </>
            )}
            {room.is_creator && (
              <Button
                variant="ghost"
                size="s"
                aria-label="Xoá phòng"
                onClick={() => setDeleteOpen(true)}
                icon={<TrashIcon size={14} />}
                className="text-dim hover:text-danger"
              >
                Xoá
              </Button>
            )}
          </div>
        </div>

        {room.description && (
          <p className="type-body-s border-t border-line-subtle pt-3 whitespace-pre-line text-soft">
            {room.description}
          </p>
        )}
      </section>

      {actionError && (
        <p role="alert" className="type-body-s rounded-lg border border-danger/50 bg-danger/10 px-4 py-2.5 text-danger">
          {actionError}
        </p>
      )}

      {/* Finalized Banner */}
      {room.status === "finalized" && room.finalized_start_at && room.finalized_end_at && (
        <section
          aria-label="Lịch họp đã chốt"
          className="flex flex-col gap-3 rounded-xl border border-success/50 bg-success/10 p-4 md:flex-row md:items-center md:justify-between"
        >
          <div className="flex flex-col gap-1">
            <p className="type-micro inline-flex items-center gap-1.5 uppercase tracking-wider text-success">
              <CheckCircleIcon size={14} />
              Lịch họp chính thức đã được chốt
            </p>
            {(() => {
              const parts = formatDateTimeParts(room.finalized_start_at, room.finalized_end_at, room.timezone);
              return (
                <p className="type-h2 flex flex-wrap items-baseline gap-x-2 text-fg">
                  <span>
                    {parts.datePart}
                    {parts.timePart ? "," : ""}
                  </span>
                  {parts.timePart && <span className="whitespace-nowrap">{parts.timePart}</span>}
                </p>
              );
            })()}
            {room.location && <p className="type-body-s text-soft">Địa điểm: {room.location}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {room.google_calendar_url && (
              <ButtonLink
                href={room.google_calendar_url}
                target="_blank"
                rel="noopener noreferrer"
                variant="primary"
                size="s"
                icon={<ExternalLinkIcon size={14} />}
              >
                Thêm vào Google Calendar
              </ButtonLink>
            )}
            {icsHref && (
              <ButtonLink
                href={icsHref}
                download={`${room.slug}.ics`}
                variant="secondary"
                size="s"
                icon={<DownloadIcon size={14} />}
              >
                Tải file .ics
              </ButtonLink>
            )}
          </div>
        </section>
      )}

      {room.status === "finalized" && (
        <div className="flex items-center">
          <Button
            type="button"
            variant="secondary"
            size="s"
            aria-expanded={showFinalizedResults}
            onClick={() => setShowFinalizedResults((prev) => !prev)}
            icon={
              <ChevronDownIcon
                size={15}
                className={`transition-transform ${showFinalizedResults ? "rotate-180" : ""}`}
              />
            }
          >
            {showFinalizedResults ? "Ẩn kết quả bình chọn" : "Xem lại kết quả bình chọn"}
          </Button>
        </div>
      )}

      {(room.status !== "finalized" || showFinalizedResults) && (
        <>
          {/* Interactive When2Meet Grid */}
          <AvailabilityGrid
            dates={room.dates}
            startMinute={room.start_minute}
            endMinute={room.end_minute}
            slotMinutes={room.slot_minutes}
            roomKind={room.room_kind}
            votes={room.votes}
            invites={room.invites}
            selectedSlots={selectedSlots}
            onChangeSelected={handleSlotsChange}
            disabled={editingDisabled}
            hideSaveBar={room.status === "finalized"}
            dirty={dirty}
            saving={savingSlots}
            onSave={handleSaveAvailability}
            onClear={() => handleSlotsChange(new Set())}
          />

          {/* Top Recommended Windows */}
          {room.top_windows.length === 0 ? (
            <p className="text-xs text-dim">{kindMeta.emptyWindowsHint}</p>
          ) : (
            <section
              aria-label={room.room_kind === "availability" ? "Khung giờ gợi ý tốt nhất" : kindMeta.topWindowsTitle}
              className="flex min-w-0 max-w-full flex-col gap-3 overflow-hidden rounded-2xl border border-line-subtle bg-surface p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <SparkleIcon size={15} className="text-accent" />
                  <h2 className="type-h3 text-fg">{kindMeta.topWindowsTitle}</h2>
                </div>
                {room.top_windows.length > 3 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="s"
                    aria-expanded={showAllWindows}
                    onClick={() => setShowAllWindows((prev) => !prev)}
                  >
                    {showAllWindows ? "Thu gọn" : `Xem thêm (+${room.top_windows.length - 3})`}
                  </Button>
                )}
              </div>

              <ul className="flex flex-col gap-2">
                {visibleWindows.map((win, idx) => {
                  const winKey = `${win.start_at}-${win.end_at}`;
                  const isExpanded = expandedWindowKey === winKey;
                  const parts = formatDateTimeParts(win.start_at, win.end_at, room.timezone);
                  const timeLabel = parts.timePart ? `${parts.datePart} · ${parts.timePart}` : parts.datePart;
                  const denom = Math.max(totalRoomPeople, win.available_count);
                  return (
                    <li
                      key={winKey}
                      className={`flex min-w-0 flex-col rounded-xl border ${
                        idx === 0 ? "border-accent/40 bg-accent/5" : "border-line-subtle bg-bg/50"
                      }`}
                    >
                      <div className="flex min-w-0 items-center justify-between gap-2 px-3.5 py-2.5">
                        <button
                          type="button"
                          aria-expanded={isExpanded}
                          onClick={() => setExpandedWindowKey(isExpanded ? null : winKey)}
                          className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1 text-left"
                        >
                          <span className={`shrink-0 text-xs font-semibold tabular-nums ${idx === 0 ? "text-accent" : "text-dim"}`}>
                            #{idx + 1}
                          </span>
                          <span className="min-w-0 truncate text-sm font-medium text-fg">{timeLabel}</span>
                          <span className="shrink-0 rounded-full bg-success/15 px-2 py-0.5 text-xs font-medium tabular-nums text-success">
                            {win.available_count}/{denom} {kindMeta.windowBadgeSuffix}
                          </span>
                          <ChevronDownIcon
                            size={14}
                            className={`shrink-0 text-dim transition-transform ${isExpanded ? "rotate-180" : ""}`}
                          />
                        </button>

                        {room.is_creator && room.status === "open" && (
                          <Button
                            variant="secondary"
                            size="s"
                            disabled={finalizing}
                            className="shrink-0"
                            onClick={() => {
                              setSelectedWindow(win);
                              setFinalizeOpen(true);
                            }}
                          >
                            Chốt
                          </Button>
                        )}
                      </div>

                      {isExpanded && (
                        <div className="border-t border-line-subtle px-3.5 py-2.5">
                          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                            {win.available_user_ids.map((uid) => {
                              const info = memberById.get(uid);
                              return (
                                <span
                                  key={uid}
                                  className="inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-full border border-line-subtle bg-surface py-0.5 pr-2.5 pl-1 text-xs text-soft"
                                >
                                  <Avatar name={info?.display_name ?? info?.handle} src={info?.avatar_url} size={18} />
                                  <span className="min-w-0 truncate">
                                    {info?.display_name ?? (info?.handle ? `@${info.handle}` : "Thành viên")}
                                  </span>
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </>
      )}

      {/* Invites / Participants Summary */}
      {room.invites.length > 0 && (
        <section
          aria-label="Danh sách tham gia"
          className="flex min-w-0 max-w-full flex-col overflow-hidden rounded-2xl border border-line-subtle bg-surface"
        >
          <button
            type="button"
            aria-expanded={showInvites}
            onClick={() => setShowInvites((prev) => !prev)}
            className="flex w-full items-center justify-between gap-2 px-5 py-3.5 text-left transition-colors hover:bg-surface-hover/50"
          >
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h2 className="type-h3 text-fg">Thành viên được mời ({room.invites.length})</h2>
              <span className="text-xs text-dim">· {invitedVotedCount} đã chọn</span>
            </div>
            <ChevronDownIcon
              size={16}
              className={`shrink-0 text-soft transition-transform ${showInvites ? "rotate-180" : ""}`}
            />
          </button>

          {showInvites && (
            <ul className="flex flex-wrap gap-2 border-t border-line-subtle px-5 py-3.5">
              {room.invites.map((inv) => {
                const voted = votedIds.has(inv.user_id);
                return (
                  <li
                    key={inv.user_id}
                    className="flex min-w-0 max-w-full items-center gap-2 rounded-full border border-line-subtle bg-bg/50 px-3 py-1.5"
                  >
                    <Avatar name={inv.display_name ?? inv.handle} src={inv.avatar_url} size={22} />
                    <span className="min-w-0 truncate text-xs font-medium text-fg">
                      {inv.display_name ?? (inv.handle ? `@${inv.handle}` : "Thành viên")}
                    </span>
                    <span className={`shrink-0 text-xs ${voted ? "text-success" : "text-dim"}`}>
                      {voted ? "✓ Đã chọn" : "Chưa chọn"}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* Add Invites Sheet */}
      <Sheet open={inviteOpen} onClose={() => setInviteOpen(false)} label="Mời thêm thành viên" variant="review">
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between gap-3 border-b border-line-subtle px-6 py-4">
            <h2 className="type-h3 text-fg">Mời thêm người</h2>
            <Button variant="ghost" size="s" onClick={() => setInviteOpen(false)} disabled={inviting} aria-label="Đóng">
              <CloseIcon size={16} />
            </Button>
          </div>
          <div className="flex-1 overflow-y-auto px-6 py-5">
            <InviteSelector
              value={inviteSelection}
              onChange={setInviteSelection}
              excludeUserId={me?.id ?? null}
              excludeUserIds={room.invites.map((i) => i.user_id)}
            />
          </div>
          <div className="flex items-center justify-end gap-3 border-t border-line-subtle px-6 py-4">
            <Button variant="secondary" size="s" onClick={() => setInviteOpen(false)} disabled={inviting}>
              Huỷ
            </Button>
            <Button variant="primary" size="s" onClick={handleAddInvites} disabled={inviting}>
              {inviting ? "Đang gửi lời mời…" : "Gửi lời mời"}
            </Button>
          </div>
        </div>
      </Sheet>

      {/* Finalize Confirm Sheet */}
      <Sheet open={finalizeOpen} onClose={() => setFinalizeOpen(false)} label="Chốt lịch họp" variant="confirm">
        <div className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1.5">
            <h2 className="type-h3 text-fg">Chốt lịch họp sớm?</h2>
            <p className="type-body-s text-soft">
              {selectedWindow
                ? `Bạn sắp chốt lịch vào ${formatDateTimeRange(
                    selectedWindow.start_at,
                    selectedWindow.end_at,
                    room.timezone,
                  )} (${selectedWindow.available_count} người ${kindMeta.windowBadgeSuffix}).`
                : "Hệ thống sẽ tự động chọn khung giờ phù hợp nhất và gửi email kèm file .ics cho mọi người."}
            </p>
          </div>

          {room.top_windows.length > 1 && (
            <div className="flex flex-col gap-1.5">
              <p className="type-micro text-dim">Hoặc chọn khung giờ khác:</p>
              <div className="flex flex-col gap-1.5">
                {room.top_windows.map((win) => {
                  const chosen =
                    selectedWindow?.start_at === win.start_at && selectedWindow?.end_at === win.end_at;
                  return (
                    <button
                      key={`${win.start_at}-${win.end_at}`}
                      type="button"
                      onClick={() => setSelectedWindow(win)}
                      className={`type-body-s flex items-center justify-between rounded-md border px-3 py-2 text-left ${
                        chosen
                          ? "border-accent bg-accent/10 text-fg"
                          : "border-line-subtle bg-raised text-soft hover:border-line"
                      }`}
                    >
                      <span>{formatDateTimeRange(win.start_at, win.end_at, room.timezone)}</span>
                      <span className="type-micro text-success">
                        {win.available_count} {kindMeta.windowBadgeSuffix}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button variant="secondary" size="s" onClick={() => setFinalizeOpen(false)} disabled={finalizing}>
              Huỷ
            </Button>
            <Button
              variant="primary"
              size="s"
              onClick={() => handleFinalize(selectedWindow)}
              disabled={finalizing}
            >
              {finalizing ? "Đang chốt lịch…" : "Xác nhận chốt lịch"}
            </Button>
          </div>
        </div>
      </Sheet>

      {/* Edit Room Kind Sheet */}
      <Sheet open={editKindOpen} onClose={() => setEditKindOpen(false)} label="Đổi loại lịch" variant="confirm">
        <div className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1">
            <h2 className="type-h3 text-fg">Đổi loại lịch</h2>
            <p className="type-body-s text-soft">
              Toàn bộ khung giờ thành viên đã chọn sẽ được giữ nguyên và hiển thị lại theo loại lịch mới.
            </p>
          </div>

          <div className="flex flex-col gap-2">
            {ROOM_KIND_LIST.map((kind) => {
              const meta = ROOM_KIND_META[kind];
              const active = editKind === kind;
              return (
                <button
                  key={kind}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setEditKind(kind);
                    setEditAutoFinalize(kind === "availability");
                  }}
                  className={`flex flex-col items-start gap-0.5 rounded-md border px-3.5 py-2.5 text-left transition-colors ${
                    active
                      ? "border-accent bg-accent/10 text-fg"
                      : "border-line bg-raised text-soft hover:border-soft"
                  }`}
                >
                  <span className="type-label-s">{meta.label}</span>
                  <span className="type-micro text-dim">{meta.desc}</span>
                </button>
              );
            })}
          </div>

          <label className="flex cursor-pointer items-start gap-3 rounded-md border border-line bg-raised px-3.5 py-2.5">
            <input
              type="checkbox"
              checked={editAutoFinalize}
              onChange={(e) => setEditAutoFinalize(e.target.checked)}
              className="mt-0.5 size-4 accent-[var(--yellow)]"
            />
            <span className="type-body-s text-fg">Tự động chốt lịch khi hết hạn bình chọn</span>
          </label>

          <div className="flex items-center justify-end gap-3 pt-1">
            <Button variant="secondary" size="s" onClick={() => setEditKindOpen(false)} disabled={updatingKind}>
              Huỷ
            </Button>
            <Button variant="primary" size="s" onClick={handleUpdateKind} disabled={updatingKind}>
              {updatingKind ? "Đang lưu…" : "Lưu thay đổi"}
            </Button>
          </div>
        </div>
      </Sheet>

      {/* Delete Confirm Sheet */}
      <Sheet open={deleteOpen} onClose={() => setDeleteOpen(false)} label="Xoá phòng hẹn lịch" variant="confirm">
        <div className="flex flex-col gap-4 p-6">
          <div className="flex flex-col gap-1.5">
            <h2 className="type-h3 text-fg">Xoá phòng hẹn lịch này?</h2>
            <p className="type-body-s text-soft">
              Toàn bộ lượt chọn lịch và lời mời trong phòng &ldquo;{room.title}&rdquo; sẽ bị xoá vĩnh viễn.
            </p>
          </div>
          <div className="flex items-center justify-end gap-3 pt-2">
            <Button variant="secondary" size="s" onClick={() => setDeleteOpen(false)} disabled={deleting}>
              Huỷ
            </Button>
            <Button variant="danger" size="s" onClick={handleDelete} disabled={deleting}>
              {deleting ? "Đang xoá…" : "Xoá phòng"}
            </Button>
          </div>
        </div>
      </Sheet>

      <Toast message={toast} onDone={() => setToast(null)} />
    </div>
  );
}

export function MeetRoomView({ slug }: { slug: string }) {
  return (
    <MeetAccessGate>
      <MeetRoomContent slug={slug} />
    </MeetAccessGate>
  );
}
