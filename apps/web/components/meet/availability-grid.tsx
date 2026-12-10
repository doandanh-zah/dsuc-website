"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { CheckIcon, ChevronDownIcon } from "@/components/ui/icons";
import type { MeetInvite, MeetSlotMinutes, MeetVote } from "@/lib/meet/api";
import {
  buildTimeRows,
  computeSlotHeatmap,
  formatDateHeader,
  formatMinute,
  formatSlotRange,
  slotKey,
} from "@/lib/meet/grid";

type MobileTab = "mine" | "group";

function heatStyle(count: number, maxCount: number): string {
  if (count <= 0 || maxCount <= 0) return "bg-raised/40 hover:bg-raised";
  const ratio = count / maxCount;
  if (ratio >= 0.85) return "bg-emerald-500/85 text-bg hover:bg-emerald-400";
  if (ratio >= 0.6) return "bg-emerald-500/60 text-fg hover:bg-emerald-500/75";
  if (ratio >= 0.35) return "bg-emerald-500/35 text-fg hover:bg-emerald-500/50";
  return "bg-emerald-500/20 text-fg hover:bg-emerald-500/30";
}

export function AvailabilityGrid({
  dates,
  startMinute,
  endMinute,
  slotMinutes,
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
  const [mobileTab, setMobileTab] = useState<MobileTab>("mine");
  const [inspectedSlot, setInspectedSlot] = useState<string | null>(null);
  const [showUnavailable, setShowUnavailable] = useState(false);
  const dragModeRef = useRef<"add" | "remove" | null>(null);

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

  const timeRows = useMemo(
    () => buildTimeRows(startMinute, endMinute, slotMinutes),
    [startMinute, endMinute, slotMinutes],
  );

  const { bySlot, maxCount } = useMemo(() => computeSlotHeatmap(votes), [votes]);
  const totalVoters = useMemo(() => votes.filter((v) => v.slots.length > 0).length, [votes]);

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
    const availableIds = new Set(inspectedVoters.map((v) => v.user_id));
    const list: Array<{ user_id: string; display_name: string | null; handle: string | null; avatar_url: string | null; voted: boolean }> = [];
    const seen = new Set<string>();
    for (const v of votes) {
      if (!availableIds.has(v.user_id)) {
        seen.add(v.user_id);
        list.push({
          user_id: v.user_id,
          display_name: v.display_name,
          handle: v.handle,
          avatar_url: v.avatar_url,
          voted: v.slots.length > 0,
        });
      }
    }
    for (const inv of invites) {
      if (!availableIds.has(inv.user_id) && !seen.has(inv.user_id)) {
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
  }, [inspectedSlot, inspectedVoters, votes, invites]);

  const handleInspectSlot = (key: string) => {
    if (key !== inspectedSlot) {
      setInspectedSlot(key);
      setShowUnavailable(false);
    }
  };

  const slotRowHeight = slotMinutes === 60 ? "h-6" : "h-5";
  const tableWidthClass =
    dates.length <= 1
      ? "w-full max-w-[260px]"
      : dates.length === 2
        ? "w-full max-w-[360px]"
        : dates.length === 3
          ? "w-full max-w-[440px]"
          : "w-full";

  return (
    <section aria-label="Bảng chọn lịch rảnh" className="flex flex-col gap-3">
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
        {/* Left: My Availability */}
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
                  {saving ? "Đang lưu…" : dirty ? "Lưu lịch rảnh *" : "Lưu lịch rảnh"}
                </Button>
              </div>
            )}
          </div>

          <div className="min-w-0 max-w-full overflow-x-auto pb-1">
            <table className={`${tableWidthClass} border-collapse select-none`}>
              <thead>
                <tr>
                  <th className="w-12 pb-1.5 pr-1.5 text-right text-[11px] font-normal leading-none text-dim">Giờ</th>
                  {dates.map((d) => {
                    const h = formatDateHeader(d, "vi");
                    return (
                      <th key={d} className="min-w-[56px] pb-1.5 text-center font-normal">
                        <div className="text-[11px] leading-tight text-dim">{h.weekday}</div>
                        <div className="type-label-s leading-tight text-fg">{h.dayMonth}</div>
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
                        className={`pr-1.5 text-right align-top text-[11px] leading-none ${
                          isHour ? "text-soft" : "text-dim/50"
                        }`}
                      >
                        {isHour || slotMinutes === 60 ? formatMinute(minute) : ""}
                      </td>
                      {dates.map((date) => {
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
                              } ${
                                active
                                  ? "bg-accent/85 hover:bg-accent"
                                  : "bg-raised/40 hover:bg-raised"
                              }`}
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
            {disabled ? "Phòng đã đóng bình chọn — chỉ xem." : "Nhấn hoặc kéo để tô khung giờ rảnh."}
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
                <span className="size-3 rounded-xs bg-emerald-500/30" />
                <span className="size-3 rounded-xs bg-emerald-500/60" />
                <span className="size-3 rounded-xs bg-emerald-500/85" />
                <span className="type-micro text-dim">{Math.max(maxCount, totalVoters)}</span>
              </div>
            )}
          </div>

          <div className="min-w-0 max-w-full overflow-x-auto pb-1">
            <table className={`${tableWidthClass} border-collapse select-none`}>
              <thead>
                <tr>
                  <th className="w-12 pb-1.5 pr-1.5 text-right text-[11px] font-normal leading-none text-dim">Giờ</th>
                  {dates.map((d) => {
                    const h = formatDateHeader(d, "vi");
                    return (
                      <th key={d} className="min-w-[56px] pb-1.5 text-center font-normal">
                        <div className="text-[11px] leading-tight text-dim">{h.weekday}</div>
                        <div className="type-label-s leading-tight text-fg">{h.dayMonth}</div>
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
                        className={`pr-1.5 text-right align-top text-[11px] leading-none ${
                          isHour ? "text-soft" : "text-dim/50"
                        }`}
                      >
                        {isHour || slotMinutes === 60 ? formatMinute(minute) : ""}
                      </td>
                      {dates.map((date) => {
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
                              aria-label={`Heatmap ${formatSlotRange(key, slotMinutes)}: ${voters.length} người rảnh`}
                              onMouseEnter={() => handleInspectSlot(key)}
                              onFocus={() => handleInspectSlot(key)}
                              onClick={() => handleInspectSlot(key)}
                              className={`flex ${slotRowHeight} w-full items-center justify-center text-[11px] leading-none transition-colors ${heatStyle(
                                voters.length,
                                Math.max(maxCount, totalVoters),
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
                  <span className="type-micro shrink-0 text-emerald-400">
                    {inspectedVoters.length}/{Math.max(totalVoters, inspectedVoters.length)} người rảnh
                  </span>
                </div>

                {totalVoters === 0 && inspectedUnavailable.length === 0 ? (
                  <p className="type-micro text-dim">Chưa có ai bình chọn khung giờ này.</p>
                ) : (
                  <div className="flex min-w-0 flex-col gap-2">
                    <div className="flex min-w-0 flex-col gap-1.5">
                      <p className="type-micro text-success">Ai rảnh ({inspectedVoters.length})</p>
                      {inspectedVoters.length === 0 ? (
                        <p className="type-micro text-dim">Chưa có ai chọn khung này.</p>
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
                              ? `Ẩn ${inspectedUnavailable.length} người chưa rảnh`
                              : `Xem ${inspectedUnavailable.length} người chưa rảnh`}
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
                                {!u.voted && <span className="shrink-0 text-dim">(chưa vote)</span>}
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
              <p className="type-micro text-dim">
                Di chuột hoặc chạm vào một ô trên bảng Lịch chung để xem danh sách người rảnh.
              </p>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
