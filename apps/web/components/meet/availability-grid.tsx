"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { CheckIcon, ChevronDownIcon } from "@/components/ui/icons";
import type { MeetInvite, MeetRoomKind, MeetSlotMinutes, MeetVote } from "@/lib/meet/api";
import {
  MEET_PERIOD_PRESETS,
  buildTimeRows,
  chunkDatesByPage,
  computeSlotHeatmap,
  copyPageSlotsToNext,
  filterMeetVotes,
  formatDateHeader,
  formatMinute,
  formatSlotRange,
  slotKey,
  toggleDateSlots,
  togglePeriodSlots,
  toggleRowSlots,
} from "@/lib/meet/grid";

type MobileTab = "mine" | "group";

type KindCopy = {
  isBusy: boolean;
  saveLabel: string;
  hint: string;
  selectedCell: string;
  inspectCountSuffix: string;
  markedHeading: string;
  unmarkedLabel: string;
  emptyInspect: string;
  inspectPrompt: string;
  legendSteps: [string, string, string];
  countBadgeText: string;
};

const KIND_COPY: Record<MeetRoomKind, KindCopy> = {
  availability: {
    isBusy: false,
    saveLabel: "Lưu lịch rảnh",
    hint: "Nhấn hoặc kéo để tô khung giờ rảnh. Nhấn vào ngày hoặc giờ để chọn nhanh.",
    selectedCell: "bg-accent/85 hover:bg-accent",
    inspectCountSuffix: "người rảnh",
    markedHeading: "Ai rảnh",
    unmarkedLabel: "người chưa rảnh",
    emptyInspect: "Chưa có ai chọn khung này.",
    inspectPrompt: "Di chuột hoặc chạm vào một ô trên bảng Lịch chung để xem danh sách người rảnh.",
    legendSteps: ["bg-emerald-500/30", "bg-emerald-500/60", "bg-emerald-500/85"],
    countBadgeText: "text-emerald-400",
  },
  exam: {
    isBusy: true,
    saveLabel: "Lưu lịch thi",
    hint: "Nhấn hoặc kéo để tô khung giờ có lịch thi (nếu không có lịch thi, vẫn bấm Lưu với 0 ô).",
    selectedCell: "bg-amber-400/85 hover:bg-amber-300",
    inspectCountSuffix: "người có lịch thi",
    markedHeading: "Ai có lịch thi",
    unmarkedLabel: "người không có lịch thi",
    emptyInspect: "Không có ai có lịch thi ở khung này.",
    inspectPrompt: "Di chuột hoặc chạm vào một ô trên bảng Lịch chung để xem ai có lịch thi.",
    legendSteps: ["bg-amber-500/30", "bg-orange-500/60", "bg-rose-500/85"],
    countBadgeText: "text-[var(--warning)]",
  },
  busy: {
    isBusy: true,
    saveLabel: "Lưu lịch bận",
    hint: "Nhấn hoặc kéo để tô khung giờ bận cố định (nếu trống hoàn toàn, vẫn bấm Lưu với 0 ô).",
    selectedCell: "bg-amber-400/85 hover:bg-amber-300",
    inspectCountSuffix: "người đang bận",
    markedHeading: "Ai đang bận",
    unmarkedLabel: "người đang trống",
    emptyInspect: "Không có ai bận ở khung này.",
    inspectPrompt: "Di chuột hoặc chạm vào một ô trên bảng Lịch chung để xem ai đang bận.",
    legendSteps: ["bg-amber-500/30", "bg-orange-500/60", "bg-rose-500/85"],
    countBadgeText: "text-[var(--warning)]",
  },
};

function heatStyle(count: number, maxCount: number, isBusy: boolean): string {
  if (count <= 0 || maxCount <= 0) return "bg-raised/40 hover:bg-raised";
  const ratio = count / maxCount;
  if (isBusy) {
    if (ratio >= 0.85) return "bg-rose-500/85 text-fg hover:bg-rose-500";
    if (ratio >= 0.6) return "bg-orange-500/65 text-fg hover:bg-orange-500/80";
    if (ratio >= 0.35) return "bg-amber-500/40 text-fg hover:bg-amber-500/55";
    return "bg-amber-500/20 text-fg hover:bg-amber-500/35";
  }
  if (ratio >= 0.85) return "bg-emerald-500/85 text-bg hover:bg-emerald-400";
  if (ratio >= 0.6) return "bg-emerald-500/60 text-fg hover:bg-emerald-500/75";
  if (ratio >= 0.35) return "bg-emerald-500/35 text-fg hover:bg-emerald-500/50";
  return "bg-emerald-500/20 text-fg hover:bg-emerald-500/30";
}

function formatPageRangeLabel(pageDates: readonly string[]): string {
  if (pageDates.length === 0) return "";
  const first = formatDateHeader(pageDates[0]!, "vi").dayMonth;
  if (pageDates.length === 1) return first;
  const last = formatDateHeader(pageDates[pageDates.length - 1]!, "vi").dayMonth;
  return `${first} – ${last}`;
}

export function AvailabilityGrid({
  dates,
  startMinute,
  endMinute,
  slotMinutes,
  roomKind = "availability",
  votes,
  invites,
  selectedSlots,
  onChangeSelected,
  disabled,
  hideSaveBar = false,
  dirty,
  saving,
  onSave,
  onClear,
}: {
  dates: string[];
  startMinute: number;
  endMinute: number;
  slotMinutes: MeetSlotMinutes;
  roomKind?: MeetRoomKind;
  votes: MeetVote[];
  invites: MeetInvite[];
  selectedSlots: Set<string>;
  onChangeSelected: (next: Set<string>) => void;
  disabled: boolean;
  hideSaveBar?: boolean;
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  onClear: () => void;
}) {
  const copy = KIND_COPY[roomKind];
  const [mobileTab, setMobileTab] = useState<MobileTab>("mine");
  const [inspectedSlot, setInspectedSlot] = useState<string | null>(null);
  const [showUnavailable, setShowUnavailable] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);
  const [viewAllDates, setViewAllDates] = useState(false);
  const [selectedDept, setSelectedDept] = useState<string | null>(null);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [memberFilterOpen, setMemberFilterOpen] = useState(false);

  const dragModeRef = useRef<"add" | "remove" | null>(null);
  const mineScrollRef = useRef<HTMLDivElement | null>(null);
  const groupScrollRef = useRef<HTMLDivElement | null>(null);
  const syncingScrollRef = useRef(false);

  useEffect(() => {
    const endDrag = () => {
      dragModeRef.current = null;
    };
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);
    return () => {
      window.removeEventListener("pointerup", endDrag);
      window.removeEventListener("pointercancel", endDrag);
    };
  }, []);

  const syncScroll = (source: "mine" | "group") => {
    if (syncingScrollRef.current) return;
    const from = source === "mine" ? mineScrollRef.current : groupScrollRef.current;
    const to = source === "mine" ? groupScrollRef.current : mineScrollRef.current;
    if (!from || !to) return;
    if (Math.abs(to.scrollLeft - from.scrollLeft) <= 1) return;
    syncingScrollRef.current = true;
    to.scrollLeft = from.scrollLeft;
    requestAnimationFrame(() => {
      syncingScrollRef.current = false;
    });
  };

  const pages = useMemo(() => chunkDatesByPage(dates, 7), [dates]);
  const hasMultiplePages = pages.length > 1;
  const safePageIndex = Math.min(pageIndex, Math.max(0, pages.length - 1));
  const visibleDates = useMemo(
    () => (viewAllDates || !hasMultiplePages ? dates : (pages[safePageIndex] ?? dates)),
    [viewAllDates, hasMultiplePages, dates, pages, safePageIndex],
  );

  const pageSelectedCounts = useMemo(
    () =>
      pages.map((pageDates) => {
        const set = new Set(pageDates);
        let count = 0;
        for (const slot of selectedSlots) {
          if (set.has(slot.slice(0, 10))) count += 1;
        }
        return count;
      }),
    [pages, selectedSlots],
  );

  const timeRows = useMemo(
    () => buildTimeRows(startMinute, endMinute, slotMinutes),
    [startMinute, endMinute, slotMinutes],
  );

  const availablePeriods = useMemo(
    () =>
      MEET_PERIOD_PRESETS.filter((p) =>
        timeRows.some((m) => m >= p.startMinute && m < p.endMinute),
      ),
    [timeRows],
  );

  const availableDepartments = useMemo(() => {
    const set = new Set<string>();
    for (const inv of invites) {
      if (inv.department) set.add(inv.department);
    }
    for (const v of votes) {
      if (v.department) set.add(v.department);
    }
    return Array.from(set).sort();
  }, [invites, votes]);

  const availablePeople = useMemo(() => {
    const map = new Map<string, { user_id: string; label: string; department: string | null }>();
    for (const inv of invites) {
      map.set(inv.user_id, {
        user_id: inv.user_id,
        label: inv.display_name ?? (inv.handle ? `@${inv.handle}` : "Thành viên"),
        department: inv.department,
      });
    }
    for (const v of votes) {
      if (!map.has(v.user_id)) {
        map.set(v.user_id, {
          user_id: v.user_id,
          label: v.display_name ?? (v.handle ? `@${v.handle}` : "Thành viên"),
          department: v.department ?? null,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label, "vi"));
  }, [invites, votes]);

  const hasActiveFilter = selectedDept !== null || selectedUserIds.length > 0;

  const filteredVotes = useMemo(
    () =>
      hasActiveFilter
        ? filterMeetVotes(votes, invites, { department: selectedDept, userIds: selectedUserIds })
        : votes,
    [votes, invites, hasActiveFilter, selectedDept, selectedUserIds],
  );

  const filteredInvites = useMemo(() => {
    if (!hasActiveFilter) return invites;
    const userSet = selectedUserIds.length > 0 ? new Set(selectedUserIds) : null;
    return invites.filter((inv) => {
      if (userSet && !userSet.has(inv.user_id)) return false;
      if (selectedDept && inv.department !== selectedDept) return false;
      return true;
    });
  }, [invites, hasActiveFilter, selectedDept, selectedUserIds]);

  const { bySlot, maxCount } = useMemo(() => computeSlotHeatmap(filteredVotes), [filteredVotes]);
  const totalVoters = useMemo(
    () => (copy.isBusy ? filteredVotes.length : filteredVotes.filter((v) => v.slots.length > 0).length),
    [filteredVotes, copy.isBusy],
  );

  const applySlot = (key: string, mode: "add" | "remove") => {
    const has = selectedSlots.has(key);
    if (mode === "add" && has) return;
    if (mode === "remove" && !has) return;
    const next = new Set(selectedSlots);
    if (mode === "add") next.add(key);
    else next.delete(key);
    onChangeSelected(next);
  };

  const handlePointerDown = (key: string) => {
    if (disabled) return;
    const mode: "add" | "remove" = selectedSlots.has(key) ? "remove" : "add";
    dragModeRef.current = mode;
    applySlot(key, mode);
  };

  const handlePointerEnter = (key: string) => {
    if (disabled || !dragModeRef.current) return;
    applySlot(key, dragModeRef.current);
  };

  const inspectedVoters = useMemo(
    () => (inspectedSlot ? (bySlot.get(inspectedSlot) ?? []) : []),
    [inspectedSlot, bySlot],
  );

  const inspectedUnavailable = useMemo(() => {
    if (!inspectedSlot) return [];
    const markedIds = new Set(inspectedVoters.map((v) => v.user_id));
    const list: Array<{
      user_id: string;
      display_name: string | null;
      handle: string | null;
      avatar_url: string | null;
      voted: boolean;
    }> = [];
    const seen = new Set<string>();
    for (const v of filteredVotes) {
      if (!markedIds.has(v.user_id)) {
        seen.add(v.user_id);
        list.push({
          user_id: v.user_id,
          display_name: v.display_name,
          handle: v.handle,
          avatar_url: v.avatar_url,
          voted: copy.isBusy ? true : v.slots.length > 0,
        });
      }
    }
    for (const inv of filteredInvites) {
      if (!markedIds.has(inv.user_id) && !seen.has(inv.user_id)) {
        seen.add(inv.user_id);
        list.push({
          user_id: inv.user_id,
          display_name: inv.display_name,
          handle: inv.handle,
          avatar_url: inv.avatar_url,
          voted: false,
        });
      }
    }
    return list;
  }, [inspectedSlot, inspectedVoters, filteredVotes, filteredInvites, copy.isBusy]);

  const handleInspectSlot = (key: string) => {
    if (key !== inspectedSlot) {
      setInspectedSlot(key);
      setShowUnavailable(false);
    }
  };

  const toggleUserFilter = (userId: string) => {
    setSelectedUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
    );
  };

  const slotRowHeight = slotMinutes === 60 ? "h-6" : "h-5";
  const tableWidthClass =
    visibleDates.length <= 1
      ? "w-full max-w-[260px]"
      : visibleDates.length === 2
        ? "w-full max-w-[360px]"
        : visibleDates.length === 3
          ? "w-full max-w-[440px]"
          : "w-full";

  const canCopyToNextWeek =
    !disabled && hasMultiplePages && !viewAllDates && safePageIndex < pages.length - 1;

  return (
    <section
      aria-label={
        roomKind === "availability"
          ? "Bảng chọn lịch rảnh"
          : roomKind === "exam"
            ? "Bảng chọn lịch thi"
            : "Bảng chọn lịch bận"
      }
      className="flex flex-col gap-3"
    >
      {/* Shared Week Pagination Bar for rooms with > 7 dates */}
      {hasMultiplePages && (
        <div
          aria-label="Điều hướng tuần"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface px-3.5 py-2.5"
        >
          <div className="flex flex-wrap items-center gap-1.5">
            {!viewAllDates && (
              <Button
                variant="secondary"
                size="s"
                disabled={safePageIndex === 0}
                onClick={() => setPageIndex((i) => Math.max(0, i - 1))}
                aria-label="Tuần trước"
              >
                ←
              </Button>
            )}

            <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Chọn tuần">
              {pages.map((pageDates, idx) => {
                const active = !viewAllDates && idx === safePageIndex;
                const count = pageSelectedCounts[idx] ?? 0;
                return (
                  <button
                    key={pageDates[0] ?? idx}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setViewAllDates(false);
                      setPageIndex(idx);
                    }}
                    className={`type-micro inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 transition-colors ${
                      active
                        ? "border-accent bg-accent/15 text-accent"
                        : "border-line-subtle bg-raised text-soft hover:border-line hover:text-fg"
                    }`}
                  >
                    <span>Tuần {idx + 1}</span>
                    <span className="text-dim">({formatPageRangeLabel(pageDates)})</span>
                    {count > 0 && (
                      <span
                        className={`rounded-full px-1.5 py-0.25 text-[10px] font-semibold ${
                          copy.isBusy
                            ? "bg-[var(--warning-bg)] text-[var(--warning)]"
                            : "bg-accent/20 text-accent"
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {!viewAllDates && (
              <Button
                variant="secondary"
                size="s"
                disabled={safePageIndex >= pages.length - 1}
                onClick={() => setPageIndex((i) => Math.min(pages.length - 1, i + 1))}
                aria-label="Tuần sau"
              >
                →
              </Button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setViewAllDates((prev) => !prev)}
            className="type-micro shrink-0 rounded-md border border-line-subtle bg-raised px-2.5 py-1 text-soft transition-colors hover:border-line hover:text-fg"
          >
            {viewAllDates ? "Xem theo tuần (7 ngày)" : `Xem tất cả (${dates.length} ngày)`}
          </button>
        </div>
      )}

      {/* Mobile Tab Switcher */}
      <div className="flex flex-nowrap items-center gap-2 lg:hidden" role="tablist" aria-label="Chế độ xem lưới">
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === "mine"}
          onClick={() => setMobileTab("mine")}
          className={`type-micro shrink-0 whitespace-nowrap rounded-md border px-3 py-1.5 ${
            mobileTab === "mine"
              ? "border-accent bg-accent/15 text-accent"
              : "border-line bg-surface text-soft"
          }`}
        >
          Lịch của bạn
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === "group"}
          onClick={() => setMobileTab("group")}
          className={`type-micro shrink-0 whitespace-nowrap rounded-md border px-3 py-1.5 ${
            mobileTab === "group"
              ? "border-accent bg-accent/15 text-accent"
              : "border-line bg-surface text-soft"
          }`}
        >
          Lịch chung
        </button>
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Left: My Schedule */}
        <div
          className={`flex min-w-0 max-w-full flex-col gap-2.5 overflow-hidden rounded-xl border border-line bg-surface p-3.5 ${
            mobileTab === "mine" ? "flex" : "hidden lg:flex"
          }`}
        >
          <div className="flex min-h-[44px] flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-baseline gap-2">
              <h2 className="type-h3 truncate text-fg">Chọn lịch của bạn</h2>
              {disabled && <span className="type-micro shrink-0 text-dim">(chỉ xem)</span>}
            </div>
            {!hideSaveBar && (
              <div className="flex shrink-0 items-center gap-1.5">
                <span className="type-micro whitespace-nowrap text-soft">
                  <strong className="text-fg">{selectedSlots.size}</strong> ô
                </span>
                {!disabled && selectedSlots.size > 0 && (
                  <Button variant="ghost" size="s" onClick={onClear} disabled={saving} className="px-2">
                    Xoá
                  </Button>
                )}
                <Button
                  variant="primary"
                  size="s"
                  onClick={onSave}
                  disabled={disabled || saving}
                  icon={<CheckIcon size={14} />}
                  className="whitespace-nowrap"
                >
                  {saving ? "Đang lưu…" : dirty ? `${copy.saveLabel} *` : copy.saveLabel}
                </Button>
              </div>
            )}
          </div>

          {/* Quick-Select Toolbar */}
          {!disabled && (availablePeriods.length > 0 || canCopyToNextWeek) && (
            <div className="flex flex-wrap items-center gap-1.5" aria-label="Chọn nhanh khung giờ">
              <span className="type-micro text-dim">Chọn nhanh:</span>
              {availablePeriods.map((period) => (
                <button
                  key={period.key}
                  type="button"
                  onClick={() =>
                    onChangeSelected(
                      togglePeriodSlots(
                        selectedSlots,
                        visibleDates,
                        timeRows,
                        period.startMinute,
                        period.endMinute,
                      ),
                    )
                  }
                  className="type-micro rounded-md border border-line-subtle bg-raised px-2 py-0.5 text-soft transition-colors hover:border-line hover:text-fg"
                >
                  {period.label}
                </button>
              ))}
              {canCopyToNextWeek && (
                <button
                  type="button"
                  onClick={() => {
                    const nextDates = pages[safePageIndex + 1];
                    if (!nextDates) return;
                    onChangeSelected(
                      copyPageSlotsToNext(selectedSlots, visibleDates, nextDates, timeRows),
                    );
                    setPageIndex(safePageIndex + 1);
                  }}
                  className="type-micro ml-auto rounded-md border border-line-subtle bg-raised px-2 py-0.5 text-soft transition-colors hover:border-accent hover:text-accent"
                >
                  Copy sang tuần sau →
                </button>
              )}
            </div>
          )}

          <div
            ref={mineScrollRef}
            onScroll={() => syncScroll("mine")}
            className="min-w-0 max-w-full overflow-x-auto pb-1"
          >
            <table className={`${tableWidthClass} border-collapse select-none`}>
              <thead>
                <tr>
                  <th className="sticky left-0 z-20 w-12 border-r border-line bg-surface pb-1.5 pr-1.5 text-right text-[11px] font-normal leading-none text-dim">
                    Giờ
                  </th>
                  {visibleDates.map((d) => {
                    const h = formatDateHeader(d, "vi");
                    return (
                      <th key={d} className="min-w-[56px] pb-1.5 text-center font-normal">
                        {disabled ? (
                          <div>
                            <div className="text-[11px] leading-tight text-dim">{h.weekday}</div>
                            <div className="type-label-s leading-tight text-fg">{h.dayMonth}</div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onChangeSelected(toggleDateSlots(selectedSlots, d, timeRows))}
                            title={`Chọn / bỏ cả ngày ${h.weekday} ${h.dayMonth}`}
                            aria-label={`Chọn nhanh cả ngày ${h.weekday} ${h.dayMonth}`}
                            className="w-full rounded-sm py-0.5 transition-colors hover:bg-raised"
                          >
                            <div className="text-[11px] leading-tight text-dim">{h.weekday}</div>
                            <div className="type-label-s leading-tight text-fg">{h.dayMonth}</div>
                          </button>
                        )}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {timeRows.map((minute) => {
                  const isHour = minute % 60 === 0;
                  const timeText = isHour || slotMinutes === 60 ? formatMinute(minute) : "";
                  return (
                    <tr key={minute}>
                      <td
                        className={`sticky left-0 z-10 border-r border-line bg-surface pr-1.5 text-right align-top text-[11px] leading-none ${
                          isHour ? "text-soft" : "text-dim/50"
                        }`}
                      >
                        {!disabled && timeText ? (
                          <button
                            type="button"
                            onClick={() => onChangeSelected(toggleRowSlots(selectedSlots, minute, visibleDates))}
                            title={`Chọn / bỏ hàng ${timeText}`}
                            aria-label={`Chọn nhanh hàng ${timeText}`}
                            className="w-full text-right transition-colors hover:text-accent"
                          >
                            {timeText}
                          </button>
                        ) : (
                          timeText
                        )}
                      </td>
                      {visibleDates.map((date) => {
                        const key = slotKey(date, minute);
                        const active = selectedSlots.has(key);
                        return (
                          <td
                            key={key}
                            className={`border-x border-line-subtle p-0 ${
                              isHour ? "border-t border-t-line" : "border-t border-t-line-subtle/50"
                            }`}
                          >
                            <button
                              type="button"
                              disabled={disabled}
                              aria-pressed={active}
                              aria-label={`Chọn ${formatSlotRange(key, slotMinutes)}`}
                              onPointerDown={() => handlePointerDown(key)}
                              onPointerEnter={() => handlePointerEnter(key)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  if (!disabled) applySlot(key, active ? "remove" : "add");
                                }
                              }}
                              className={`block ${slotRowHeight} w-full transition-colors ${
                                disabled ? "cursor-not-allowed" : "cursor-pointer touch-none"
                              } ${active ? copy.selectedCell : "bg-raised/40 hover:bg-raised"}`}
                            />
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="type-micro text-dim">
            {disabled ? "Phòng đã đóng bình chọn — chỉ xem." : copy.hint}
          </p>
        </div>

        {/* Right: Group Heatmap */}
        <div
          className={`flex min-w-0 max-w-full flex-col gap-2.5 overflow-hidden rounded-xl border border-line bg-surface p-3.5 ${
            mobileTab === "group" ? "flex" : "hidden lg:flex"
          }`}
        >
          <div className="flex min-h-[44px] flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-baseline gap-2">
              <h2 className="type-h3 truncate text-fg">Lịch chung</h2>
              <span className="type-micro shrink-0 text-dim">({totalVoters} đã chọn)</span>
            </div>
            {totalVoters === 0 ? (
              <span className="type-micro shrink-0 text-dim">Chưa có lượt chọn</span>
            ) : (
              <div className="flex shrink-0 items-center gap-1.5">
                <span className="type-micro text-dim">0</span>
                <span className="size-3 rounded-xs border border-line-subtle bg-raised/60" />
                <span className={`size-3 rounded-xs ${copy.legendSteps[0]}`} />
                <span className={`size-3 rounded-xs ${copy.legendSteps[1]}`} />
                <span className={`size-3 rounded-xs ${copy.legendSteps[2]}`} />
                <span className="type-micro text-dim">{Math.max(maxCount, totalVoters)}</span>
              </div>
            )}
          </div>

          {/* Filter Bar by Department / Member */}
          {(availableDepartments.length > 0 || availablePeople.length > 1) && (
            <div className="flex flex-col gap-1.5" aria-label="Bộ lọc lịch chung">
              <div className="flex flex-wrap items-center gap-1.5">
                {availableDepartments.length > 0 && (
                  <select
                    aria-label="Lọc theo ban"
                    value={selectedDept ?? ""}
                    onChange={(e) => setSelectedDept(e.target.value ? e.target.value : null)}
                    className="type-micro rounded-md border border-line-subtle bg-raised px-2 py-1 text-fg focus:border-accent focus:outline-none"
                  >
                    <option value="">Tất cả ban</option>
                    {availableDepartments.map((dept) => (
                      <option key={dept} value={dept}>
                        Ban: {dept}
                      </option>
                    ))}
                  </select>
                )}

                {availablePeople.length > 1 && (
                  <button
                    type="button"
                    aria-expanded={memberFilterOpen}
                    onClick={() => setMemberFilterOpen((prev) => !prev)}
                    className={`type-micro inline-flex items-center gap-1 rounded-md border px-2 py-1 transition-colors ${
                      selectedUserIds.length > 0
                        ? "border-accent bg-accent/15 text-accent"
                        : "border-line-subtle bg-raised text-soft hover:border-line hover:text-fg"
                    }`}
                  >
                    <span>
                      {selectedUserIds.length > 0
                        ? `Thành viên (${selectedUserIds.length})`
                        : "Lọc thành viên"}
                    </span>
                    <ChevronDownIcon
                      size={12}
                      className={`transition-transform ${memberFilterOpen ? "rotate-180" : ""}`}
                    />
                  </button>
                )}

                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDept(null);
                      setSelectedUserIds([]);
                    }}
                    className="type-micro ml-auto text-dim underline-offset-2 hover:text-accent hover:underline"
                  >
                    Xoá bộ lọc
                  </button>
                )}
              </div>

              {memberFilterOpen && (
                <div className="flex max-h-28 flex-wrap gap-1 overflow-y-auto rounded-md border border-line-subtle bg-raised/60 p-2">
                  {availablePeople.map((person) => {
                    const active = selectedUserIds.includes(person.user_id);
                    return (
                      <button
                        key={person.user_id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleUserFilter(person.user_id)}
                        className={`type-micro rounded-full border px-2 py-0.5 transition-colors ${
                          active
                            ? "border-accent bg-accent/15 text-accent"
                            : "border-line-subtle bg-surface text-soft hover:border-line hover:text-fg"
                        }`}
                      >
                        {person.label}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <div
            ref={groupScrollRef}
            onScroll={() => syncScroll("group")}
            className="min-w-0 max-w-full overflow-x-auto pb-1"
          >
            <table className={`${tableWidthClass} border-collapse select-none`}>
              <thead>
                <tr>
                  <th className="sticky left-0 z-20 w-12 border-r border-line bg-surface pb-1.5 pr-1.5 text-right text-[11px] font-normal leading-none text-dim">
                    Giờ
                  </th>
                  {visibleDates.map((d) => {
                    const h = formatDateHeader(d, "vi");
                    return (
                      <th key={d} className="min-w-[56px] pb-1.5 text-center font-normal">
                        <div className="py-0.5">
                          <div className="text-[11px] leading-tight text-dim">{h.weekday}</div>
                          <div className="type-label-s leading-tight text-fg">{h.dayMonth}</div>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {timeRows.map((minute) => {
                  const isHour = minute % 60 === 0;
                  return (
                    <tr key={minute}>
                      <td
                        className={`sticky left-0 z-10 border-r border-line bg-surface pr-1.5 text-right align-top text-[11px] leading-none ${
                          isHour ? "text-soft" : "text-dim/50"
                        }`}
                      >
                        {isHour || slotMinutes === 60 ? formatMinute(minute) : ""}
                      </td>
                      {visibleDates.map((date) => {
                        const key = slotKey(date, minute);
                        const voters = bySlot.get(key) ?? [];
                        const isInspected = inspectedSlot === key;
                        return (
                          <td
                            key={key}
                            className={`border-x border-line-subtle p-0 ${
                              isHour ? "border-t border-t-line" : "border-t border-t-line-subtle/50"
                            }`}
                          >
                            <button
                              type="button"
                              aria-label={`Heatmap ${formatSlotRange(key, slotMinutes)}: ${voters.length} ${copy.inspectCountSuffix}`}
                              onMouseEnter={() => handleInspectSlot(key)}
                              onFocus={() => handleInspectSlot(key)}
                              onClick={() => handleInspectSlot(key)}
                              className={`flex ${slotRowHeight} w-full items-center justify-center text-[11px] leading-none transition-colors ${heatStyle(
                                voters.length,
                                Math.max(maxCount, totalVoters),
                                copy.isBusy,
                              )} ${isInspected ? "ring-2 ring-inset ring-accent" : ""}`}
                            >
                              {voters.length > 0 ? voters.length : ""}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="min-w-0 max-w-full overflow-hidden rounded-lg border border-line-subtle bg-raised/60 p-2.5">
            {inspectedSlot ? (
              <div className="flex min-w-0 flex-col gap-2">
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <p className="type-label-s min-w-0 truncate text-fg">
                    {formatSlotRange(inspectedSlot, slotMinutes)}
                  </p>
                  <span className={`type-micro shrink-0 ${copy.countBadgeText}`}>
                    {inspectedVoters.length}/{Math.max(totalVoters, inspectedVoters.length)} {copy.inspectCountSuffix}
                  </span>
                </div>

                {totalVoters === 0 && inspectedUnavailable.length === 0 ? (
                  <p className="type-micro text-dim">Chưa có ai bình chọn khung giờ này.</p>
                ) : (
                  <div className="flex min-w-0 flex-col gap-2">
                    <div className="flex min-w-0 flex-col gap-1.5">
                      <p className={`type-micro ${copy.isBusy ? "text-[var(--warning)]" : "text-success"}`}>
                        {copy.markedHeading} ({inspectedVoters.length})
                      </p>
                      {inspectedVoters.length === 0 ? (
                        <p className="type-micro text-dim">{copy.emptyInspect}</p>
                      ) : (
                        <ul className="flex min-w-0 flex-wrap gap-1.5">
                          {inspectedVoters.map((v) => (
                            <li
                              key={v.user_id}
                              className="type-micro inline-flex min-w-0 max-w-full items-center gap-1 rounded-full border border-line-subtle bg-surface py-0.5 pr-2 pl-0.5 text-fg"
                            >
                              <Avatar name={v.display_name ?? v.handle} src={v.avatar_url} size={18} />
                              <span className="min-w-0 truncate">
                                {v.display_name ?? (v.handle ? `@${v.handle}` : "Thành viên")}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    {inspectedUnavailable.length > 0 && (
                      <div className="flex min-w-0 flex-col gap-1.5 border-t border-line-subtle/60 pt-2">
                        <button
                          type="button"
                          aria-expanded={showUnavailable}
                          onClick={() => setShowUnavailable((prev) => !prev)}
                          className="type-micro inline-flex w-fit items-center gap-1 text-dim transition-colors hover:text-soft"
                        >
                          <ChevronDownIcon
                            size={13}
                            className={`shrink-0 transition-transform ${showUnavailable ? "rotate-180" : ""}`}
                          />
                          <span>
                            {showUnavailable
                              ? `Ẩn ${inspectedUnavailable.length} ${copy.unmarkedLabel}`
                              : `Xem ${inspectedUnavailable.length} ${copy.unmarkedLabel}`}
                          </span>
                        </button>

                        {showUnavailable && (
                          <ul className="flex min-w-0 flex-wrap gap-1.5">
                            {inspectedUnavailable.map((u) => (
                              <li
                                key={u.user_id}
                                className="type-micro inline-flex min-w-0 max-w-full items-center gap-1 rounded-full border border-line-subtle bg-surface/60 py-0.5 pr-2 pl-0.5 text-soft opacity-80"
                              >
                                <Avatar name={u.display_name ?? u.handle} src={u.avatar_url} size={18} />
                                <span className="min-w-0 truncate">
                                  {u.display_name ?? (u.handle ? `@${u.handle}` : "Thành viên")}
                                </span>
                                {!u.voted && <span className="shrink-0 text-dim">(chưa phản hồi)</span>}
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <p className="type-micro text-dim">{copy.inspectPrompt}</p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
