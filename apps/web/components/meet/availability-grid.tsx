"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { CheckIcon } from "@/components/ui/icons";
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

  const slotRowHeight = slotMinutes === 60 ? "h-6" : "h-5";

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

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Left: My Availability */}
        <div
          className={`flex flex-col gap-2.5 rounded-xl border border-line bg-surface p-3.5 ${
            mobileTab === "mine" ? "flex" : "hidden lg:flex"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-col gap-0.5">
              <h2 className="type-h3 text-fg">Chọn lịch của bạn</h2>
              <p className="type-micro text-dim">
                {disabled ? "Phòng đã đóng bình chọn — chỉ xem." : "Nhấn hoặc kéo để tô khung giờ rảnh."}
              </p>
            </div>
            {!hideSaveBar && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="type-micro text-soft">
                  <strong className="text-fg">{selectedSlots.size}</strong> ô
                </span>
                {!disabled && selectedSlots.size > 0 && (
                  <Button variant="ghost" size="s" onClick={onClear} disabled={saving}>
                    Xoá chọn
                  </Button>
                )}
                <Button
                  variant="primary"
                  size="s"
                  onClick={onSave}
                  disabled={disabled || saving}
                  icon={<CheckIcon size={14} />}
                >
                  {saving ? "Đang lưu…" : dirty ? "Lưu lịch rảnh *" : "Lưu lịch rảnh"}
                </Button>
              </div>
            )}
          </div>

          <div className="overflow-x-auto pb-1">
            <table className="w-full border-collapse select-none">
              <thead>
                <tr>
                  <th className="w-12 pb-1.5 pr-1.5 text-right text-[11px] font-normal leading-none text-dim">Giờ</th>
                  {dates.map((d) => {
                    const h = formatDateHeader(d, "vi");
                    return (
                      <th key={d} className="min-w-[52px] pb-1.5 text-center font-normal">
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
        </div>

        {/* Right: Group Heatmap */}
        <div
          className={`flex flex-col gap-2.5 rounded-xl border border-line bg-surface p-3.5 ${
            mobileTab === "group" ? "flex" : "hidden lg:flex"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-col gap-0.5">
              <h2 className="type-h3 text-fg">Lịch chung (Heatmap)</h2>
              <p className="type-micro text-dim">
                Di chuột hoặc chạm ô để xem ai rảnh ({totalVoters} đã chọn).
              </p>
            </div>
            {totalVoters === 0 ? (
              <span className="type-micro text-dim">Chưa có lượt chọn</span>
            ) : (
              <div className="flex items-center gap-1.5">
                <span className="type-micro text-dim">0</span>
                <span className="size-3 rounded-xs bg-raised/60 border border-line-subtle" />
                <span className="size-3 rounded-xs bg-emerald-500/30" />
                <span className="size-3 rounded-xs bg-emerald-500/60" />
                <span className="size-3 rounded-xs bg-emerald-500/85" />
                <span className="type-micro text-dim">{Math.max(maxCount, totalVoters)}</span>
              </div>
            )}
          </div>

          <div className="overflow-x-auto pb-1">
            <table className="w-full border-collapse select-none">
              <thead>
                <tr>
                  <th className="w-12 pb-1.5 pr-1.5 text-right text-[11px] font-normal leading-none text-dim">Giờ</th>
                  {dates.map((d) => {
                    const h = formatDateHeader(d, "vi");
                    return (
                      <th key={d} className="min-w-[52px] pb-1.5 text-center font-normal">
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
                              onMouseEnter={() => setInspectedSlot(key)}
                              onFocus={() => setInspectedSlot(key)}
                              onClick={() => setInspectedSlot(key)}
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

          <div className="rounded-lg border border-line-subtle bg-raised/60 p-2.5">
            {inspectedSlot ? (
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="type-label-s text-fg">{formatSlotRange(inspectedSlot, slotMinutes)}</p>
                  <span className="type-micro text-emerald-400">
                    {inspectedVoters.length}/{Math.max(totalVoters, inspectedVoters.length)} người rảnh
                  </span>
                </div>

                {totalVoters === 0 && inspectedUnavailable.length === 0 ? (
                  <p className="type-micro text-dim">Chưa có ai bình chọn khung giờ này.</p>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="flex flex-col gap-1">
                      <p className="type-micro text-success">Ai rảnh ({inspectedVoters.length})</p>
                      {inspectedVoters.length === 0 ? (
                        <p className="type-micro text-dim">Chưa có ai chọn khung này.</p>
                      ) : (
                        <ul className="flex flex-col gap-1">
                          {inspectedVoters.map((v) => (
                            <li key={v.user_id} className="flex items-center gap-1.5">
                              <Avatar name={v.display_name ?? v.handle} src={v.avatar_url} size={20} />
                              <span className="type-body-s truncate text-fg">
                                {v.display_name ?? (v.handle ? `@${v.handle}` : "Thành viên")}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="flex flex-col gap-1">
                      <p className="type-micro text-dim">Chưa rảnh / chưa vote ({inspectedUnavailable.length})</p>
                      {inspectedUnavailable.length === 0 ? (
                        <p className="type-micro text-dim">Tất cả đều rảnh!</p>
                      ) : (
                        <ul className="flex flex-col gap-1">
                          {inspectedUnavailable.slice(0, 8).map((u) => (
                            <li key={u.user_id} className="flex items-center gap-1.5 opacity-75">
                              <Avatar name={u.display_name ?? u.handle} src={u.avatar_url} size={20} />
                              <span className="type-body-s truncate text-soft">
                                {u.display_name ?? (u.handle ? `@${u.handle}` : "Thành viên")}
                              </span>
                              {!u.voted && <span className="type-micro text-dim">(chưa vote)</span>}
                            </li>
                          ))}
                          {inspectedUnavailable.length > 8 && (
                            <li className="type-micro text-dim">+{inspectedUnavailable.length - 8} người khác</li>
                          )}
                        </ul>
                      )}
                    </div>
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
