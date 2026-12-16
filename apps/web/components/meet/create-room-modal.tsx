"use client";

import { useMemo, useState, type FormEvent } from "react";
import { InviteSelector, type InviteSelection } from "@/components/meet/invite-selector";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { ChevronDownIcon, CloseIcon } from "@/components/ui/icons";
import { SelectField } from "@/components/ui/select-field";
import { Sheet } from "@/components/ui/sheet";
import { TextareaField } from "@/components/ui/textarea-field";
import { useMe } from "@/lib/api/use-me";
import {
  formatMeetEmailNotice,
  meetApi,
  setMeetFlashToast,
  type MeetMode,
  type MeetRoomActionResponse,
  type MeetRoomCreateInput,
  type MeetRoomKind,
  type MeetSlotMinutes,
} from "@/lib/meet/api";
import {
  buildMonthCalendar,
  defaultVotingDeadlineLocal,
  formatMinute,
  localDateTimeToIso,
  presetDatesForMode,
  toLocalDateString,
} from "@/lib/meet/grid";

const MODE_OPTIONS: Array<{ value: MeetMode; label: string; desc: string }> = [
  { value: "day", label: "Trong ngày", desc: "1 ngày cụ thể" },
  { value: "week", label: "Trong tuần", desc: "Nhiều ngày trong tuần" },
  { value: "month", label: "Trong tháng", desc: "Chọn linh hoạt tới 31 ngày" },
];

const ROOM_KIND_OPTIONS: Array<{ value: MeetRoomKind; label: string; desc: string }> = [
  { value: "availability", label: "Lịch rảnh", desc: "Tìm giờ họp đông người rảnh" },
  { value: "exam", label: "Lịch thi", desc: "Gom lịch thi, né giờ bận" },
  { value: "busy", label: "Lịch bận cố định", desc: "Gom lịch học / làm việc" },
];

const SLOT_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "15", label: "15 phút" },
  { value: "30", label: "30 phút" },
  { value: "60", label: "60 phút" },
];

const DURATION_CHOICES = [30, 60, 90, 120, 180] as const;

function formatDurationLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  if (hours === 0) return `${rem} phút`;
  if (rem === 0) return `${hours} giờ`;
  return `${hours} giờ ${rem} phút`;
}

const TIME_OPTIONS = Array.from({ length: 49 }, (_, i) => {
  const m = i * 30;
  return { value: String(m), label: formatMinute(m) };
});

const WEEKDAY_HEADERS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] as const;

const TIMEZONE_OPTIONS = [
  { value: "Asia/Ho_Chi_Minh", label: "Asia/Ho_Chi_Minh (GMT+7)" },
  { value: "UTC", label: "UTC (GMT+0)" },
  { value: "Asia/Tokyo", label: "Asia/Tokyo (GMT+9)" },
  { value: "America/Los_Angeles", label: "America/Los_Angeles" },
];

function CreateRoomForm({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (room: MeetRoomActionResponse) => void;
}) {
  const { me } = useMe();
  const today = useMemo(() => new Date(), []);
  const todayStr = useMemo(() => toLocalDateString(today), [today]);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [roomKind, setRoomKind] = useState<MeetRoomKind>("availability");
  const [autoFinalize, setAutoFinalize] = useState(true);
  const [mode, setMode] = useState<MeetMode>("week");
  const [dates, setDates] = useState<string[]>(() => presetDatesForMode("week"));
  const [calMonth, setCalMonth] = useState(() => ({ year: today.getFullYear(), month: today.getMonth() }));
  const [startMinute, setStartMinute] = useState(480); // 08:00
  const [endMinute, setEndMinute] = useState(1320); // 22:00
  const [slotMinutes, setSlotMinutes] = useState<MeetSlotMinutes>(30);
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [votingDeadline, setVotingDeadline] = useState(() => defaultVotingDeadlineLocal());
  const [timezone, setTimezone] = useState("Asia/Ho_Chi_Minh");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [isClubVisible, setIsClubVisible] = useState(false);
  const [invites, setInvites] = useState<InviteSelection>({
    inviteUserIds: [],
    inviteDepartmentKey: "",
    inviteAllMembers: false,
  });
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const selectedDateSet = useMemo(() => new Set(dates), [dates]);
  const calendarWeeks = useMemo(
    () => buildMonthCalendar(calMonth.year, calMonth.month),
    [calMonth.year, calMonth.month],
  );

  const validDurationOptions = useMemo(() => {
    const maxSpan = Math.max(0, endMinute - startMinute);
    return DURATION_CHOICES.filter((d) => d % slotMinutes === 0 && d <= maxSpan).map((d) => ({
      value: String(d),
      label: formatDurationLabel(d),
    }));
  }, [slotMinutes, startMinute, endMinute]);

  const effectiveDuration = useMemo(() => {
    const allowed = validDurationOptions.map((o) => Number(o.value));
    if (allowed.includes(durationMinutes)) return durationMinutes;
    return allowed[0] ?? slotMinutes;
  }, [validDurationOptions, durationMinutes, slotMinutes]);

  const handleRoomKindChange = (nextKind: MeetRoomKind) => {
    setRoomKind(nextKind);
    setAutoFinalize(nextKind === "availability");
  };

  const handleModeChange = (nextMode: MeetMode) => {
    setMode(nextMode);
    setDates(presetDatesForMode(nextMode));
  };

  const toggleDate = (dateStr: string) => {
    if (mode === "day") {
      setDates([dateStr]);
      return;
    }
    if (selectedDateSet.has(dateStr)) {
      setDates((prev) => prev.filter((d) => d !== dateStr));
    } else if (dates.length < 31) {
      setDates((prev) => [...prev, dateStr].sort());
    }
  };

  const shiftMonth = (delta: number) => {
    setCalMonth((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError("Vui lòng nhập tiêu đề cuộc họp.");
      return;
    }
    if (dates.length === 0 || dates.length > 31) {
      setError("Vui lòng chọn từ 1 đến 31 ngày.");
      return;
    }
    if (endMinute <= startMinute) {
      setError("Giờ kết thúc phải sau giờ bắt đầu.");
      return;
    }
    if (effectiveDuration % slotMinutes !== 0 || effectiveDuration > endMinute - startMinute) {
      setError("Thời lượng cuộc họp phải là bội số của bước thời gian và không vượt quá khung giờ đã chọn.");
      return;
    }
    const deadlineIso = localDateTimeToIso(votingDeadline);
    if (!deadlineIso || Date.parse(deadlineIso) <= Date.now()) {
      setError("Hạn chót bình chọn phải là một thời điểm trong tương lai.");
      return;
    }

    const payload: MeetRoomCreateInput = {
      title: trimmedTitle,
      description: description.trim() ? description.trim() : null,
      location: location.trim() ? location.trim() : null,
      room_kind: roomKind,
      auto_finalize: autoFinalize,
      mode,
      dates: [...dates].sort(),
      start_minute: startMinute,
      end_minute: endMinute,
      slot_minutes: slotMinutes,
      duration_minutes: effectiveDuration,
      timezone,
      voting_deadline: deadlineIso,
      is_club_visible: isClubVisible,
      invite_all_members: invites.inviteAllMembers,
      ...(!invites.inviteAllMembers && invites.inviteUserIds.length > 0
        ? { invite_user_ids: invites.inviteUserIds }
        : {}),
      ...(!invites.inviteAllMembers && invites.inviteDepartmentKey
        ? { invite_department_key: invites.inviteDepartmentKey }
        : {}),
    };

    setSubmitting(true);
    try {
      const created = await meetApi.createRoom(payload);
      setMeetFlashToast(formatMeetEmailNotice(created.email_notification, "create"));
      onCreated(created);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Không thể tạo phòng hẹn lịch. Vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  };

  const monthLabel = `Tháng ${calMonth.month + 1}/${calMonth.year}`;

  return (
    <form onSubmit={handleSubmit} className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-4 border-b border-line-subtle px-6 py-4">
        <div>
          <h2 className="type-h3 text-fg">Tạo phòng hẹn lịch</h2>
          <p className="type-body-s text-dim">Chọn ngày, khung giờ và mời thành viên bình chọn lịch rảnh.</p>
        </div>
        <Button variant="ghost" size="s" onClick={onClose} disabled={submitting} aria-label="Đóng">
          <CloseIcon size={16} />
        </Button>
      </div>

      <div className="flex flex-1 flex-col gap-5 overflow-y-auto px-6 py-5">
        {error && (
          <p role="alert" className="type-body-s rounded-md border border-danger/50 bg-danger/10 px-4 py-3 text-danger">
            {error}
          </p>
        )}

        <Field
          label="Tiêu đề cuộc họp *"
          placeholder="Ví dụ: Họp Ban Kỹ thuật tuần này"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={160}
          required
          data-autofocus
        />

        <Field
          label="Địa điểm / Link họp (tuỳ chọn)"
          placeholder="Google Meet, Discord hoặc phòng học tại ĐHBK…"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          maxLength={500}
        />

        <div className="flex flex-col gap-2">
          <span className="type-label-s text-soft">Loại lịch (tuỳ chọn)</span>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {ROOM_KIND_OPTIONS.map((opt) => {
              const active = roomKind === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleRoomKindChange(opt.value)}
                  className={`flex flex-col items-start gap-0.5 rounded-md border px-3 py-2.5 text-left transition-colors ${
                    active
                      ? "border-accent bg-accent/10 text-fg"
                      : "border-line bg-raised text-soft hover:border-soft"
                  }`}
                >
                  <span className="type-label-s">{opt.label}</span>
                  <span className="type-micro text-dim">{opt.desc}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <span className="type-label-s text-soft">Chế độ lịch *</span>
          <div className="grid grid-cols-3 gap-2">
            {MODE_OPTIONS.map((opt) => {
              const active = mode === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleModeChange(opt.value)}
                  className={`flex flex-col items-start gap-0.5 rounded-md border px-3 py-2.5 text-left transition-colors ${
                    active
                      ? "border-accent bg-accent/10 text-fg"
                      : "border-line bg-raised text-soft hover:border-soft"
                  }`}
                >
                  <span className="type-label-s">{opt.label}</span>
                  <span className="type-micro text-dim">{opt.desc}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-raised/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="type-label-s text-fg">
              {mode === "day" ? "Chọn 1 ngày *" : `Chọn ngày (${dates.length}/31 ngày) *`}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDates(presetDatesForMode("day"))}
                className="type-micro text-soft underline-offset-2 hover:text-accent hover:underline"
              >
                Ngày mai
              </button>
              {mode !== "day" && (
                <>
                  <span className="text-dim">·</span>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("week");
                      setDates(presetDatesForMode("week"));
                    }}
                    className="type-micro text-soft underline-offset-2 hover:text-accent hover:underline"
                  >
                    7 ngày tới
                  </button>
                </>
              )}
              {dates.length > 0 && (
                <>
                  <span className="text-dim">·</span>
                  <button
                    type="button"
                    onClick={() => setDates([])}
                    className="type-micro text-dim underline-offset-2 hover:text-danger hover:underline"
                  >
                    Xoá hết
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between">
            <Button variant="secondary" size="s" onClick={() => shiftMonth(-1)}>
              ←
            </Button>
            <span className="type-label-s text-fg">{monthLabel}</span>
            <Button variant="secondary" size="s" onClick={() => shiftMonth(1)}>
              →
            </Button>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center">
            {WEEKDAY_HEADERS.map((wd) => (
              <span key={wd} className="type-micro py-1 text-dim">
                {wd}
              </span>
            ))}
            {calendarWeeks.flat().map((cell, idx) => {
              if (!cell) return <span key={`empty-${idx}`} />;
              const selected = selectedDateSet.has(cell);
              const isPast = cell < todayStr;
              const dayNum = Number(cell.slice(-2));
              return (
                <button
                  key={cell}
                  type="button"
                  disabled={isPast}
                  onClick={() => toggleDate(cell)}
                  aria-pressed={selected}
                  aria-label={cell}
                  className={`type-micro h-9 rounded-md border transition-colors ${
                    selected
                      ? "border-accent bg-accent text-on-accent font-semibold"
                      : isPast
                        ? "cursor-not-allowed border-transparent text-disabled"
                        : "border-line-subtle bg-surface text-fg hover:border-accent"
                  }`}
                >
                  {dayNum}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <SelectField
            label="Giờ bắt đầu *"
            value={String(startMinute)}
            onChange={(e) => setStartMinute(Number(e.target.value))}
            options={TIME_OPTIONS.slice(0, -1)}
          />
          <SelectField
            label="Giờ kết thúc *"
            value={String(endMinute)}
            onChange={(e) => setEndMinute(Number(e.target.value))}
            options={TIME_OPTIONS.slice(1)}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <SelectField
            label="Bước thời gian *"
            value={String(slotMinutes)}
            onChange={(e) => setSlotMinutes(Number(e.target.value) as MeetSlotMinutes)}
            options={SLOT_OPTIONS}
          />
          <SelectField
            label="Thời lượng họp *"
            value={String(effectiveDuration)}
            onChange={(e) => setDurationMinutes(Number(e.target.value))}
            options={validDurationOptions}
          />
        </div>

        <Field
          label="Hạn chót bình chọn *"
          type="datetime-local"
          value={votingDeadline}
          onChange={(e) => setVotingDeadline(e.target.value)}
          required
        />

        <div className="rounded-lg border border-line-subtle bg-raised/40">
          <button
            type="button"
            aria-expanded={advancedOpen}
            onClick={() => setAdvancedOpen((prev) => !prev)}
            className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-hover"
          >
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="type-label-s text-fg">Tuỳ chọn nâng cao</span>
              <span className="type-micro truncate text-dim">
                Múi giờ: {TIMEZONE_OPTIONS.find((o) => o.value === timezone)?.label ?? timezone}
              </span>
            </div>
            <ChevronDownIcon
              size={18}
              className={`shrink-0 text-soft transition-transform ${advancedOpen ? "rotate-180" : ""}`}
            />
          </button>

          {advancedOpen && (
            <div className="flex flex-col gap-4 border-t border-line-subtle px-4 py-4">
              <TextareaField
                label="Mô tả (tuỳ chọn)"
                placeholder="Nội dung chính, tài liệu chuẩn bị…"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                maxLength={4000}
              />
              <SelectField
                label="Múi giờ"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                options={TIMEZONE_OPTIONS}
              />
            </div>
          )}
        </div>

        <label className="flex cursor-pointer items-start gap-3 rounded-md border border-line bg-raised px-4 py-3">
          <input
            type="checkbox"
            checked={autoFinalize}
            onChange={(e) => setAutoFinalize(e.target.checked)}
            className="mt-0.5 size-4 accent-[var(--yellow)]"
          />
          <div className="flex flex-col gap-0.5">
            <span className="type-body-s text-fg">Tự động chốt lịch khi hết hạn bình chọn</span>
            <span className="type-micro text-dim">
              Tắt mục này nếu phòng dùng để tổng hợp, tra cứu lịch thi hoặc lịch bận (bạn vẫn có thể chốt thủ công bất cứ lúc nào).
            </span>
          </div>
        </label>

        <label className="flex cursor-pointer items-start gap-3 rounded-md border border-line bg-raised px-4 py-3">
          <input
            type="checkbox"
            checked={isClubVisible}
            onChange={(e) => setIsClubVisible(e.target.checked)}
            className="mt-0.5 size-4 accent-[var(--yellow)]"
          />
          <div className="flex flex-col gap-0.5">
            <span className="type-body-s text-fg">Hiển thị chung cho toàn CLB trên trang /meet</span>
            <span className="type-micro text-dim">
              Mọi Member &amp; Mentor đều có thể thấy phòng này trong danh sách, không cần chờ gửi link.
            </span>
          </div>
        </label>

        <InviteSelector value={invites} onChange={setInvites} excludeUserId={me?.id ?? null} />
      </div>

      <div className="flex items-center justify-end gap-3 border-t border-line-subtle px-6 py-4">
        <Button variant="secondary" size="s" onClick={onClose} disabled={submitting}>
          Huỷ
        </Button>
        <Button type="submit" variant="primary" size="s" disabled={submitting}>
          {submitting ? "Đang tạo phòng…" : "Tạo phòng hẹn lịch"}
        </Button>
      </div>
    </form>
  );
}

export function CreateRoomModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (room: MeetRoomActionResponse) => void;
}) {
  return (
    <Sheet open={open} onClose={onClose} label="Tạo phòng hẹn lịch" variant="review">
      <CreateRoomForm onClose={onClose} onCreated={onCreated} />
    </Sheet>
  );
}
