export type MeetVoteLike = {
  user_id: string;
  display_name: string | null;
  handle: string | null;
  avatar_url: string | null;
  slots: string[];
};

const SLOT_KEY_RE = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})$/;

export function pad2(n: number): string {
  return String(Math.floor(n)).padStart(2, "0");
}

/** Converts minute-of-day (0..1440) to "HH:mm". */
export function formatMinute(minute: number): string {
  const clamped = Math.max(0, Math.min(1440, Math.floor(minute)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${pad2(h)}:${pad2(m)}`;
}

/** Builds a slot key "YYYY-MM-DDTHH:mm" from date and minute-of-day. */
export function slotKey(date: string, minute: number): string {
  return `${date}T${formatMinute(minute)}`;
}

export function parseSlotKey(slot: string): { date: string; minute: number } | null {
  const match = SLOT_KEY_RE.exec(slot);
  if (!match) return null;
  const hour = Number(match[2]);
  const minute = Number(match[3]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { date: match[1], minute: hour * 60 + minute };
}

/** Minute rows strictly inside [startMinute, endMinute) stepping by slotMinutes. */
export function buildTimeRows(startMinute: number, endMinute: number, slotMinutes: number): number[] {
  if (slotMinutes <= 0 || endMinute <= startMinute) return [];
  const rows: number[] = [];
  for (let m = startMinute; m < endMinute; m += slotMinutes) {
    rows.push(m);
  }
  return rows;
}

/** All valid slot keys in a room grid. */
export function buildAllSlots(
  dates: readonly string[],
  startMinute: number,
  endMinute: number,
  slotMinutes: number,
): string[] {
  const rows = buildTimeRows(startMinute, endMinute, slotMinutes);
  const out: string[] = [];
  for (const d of dates) {
    for (const m of rows) {
      out.push(slotKey(d, m));
    }
  }
  return out;
}

/** Returns YYYY-MM-DD in local time. */
export function toLocalDateString(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** Adds `days` calendar days to a Date without mutating it. */
export function addDays(base: Date, days: number): Date {
  const copy = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  copy.setDate(copy.getDate() + days);
  return copy;
}

/** Quick date presets when creating a room for day / week / month modes. */
export function presetDatesForMode(mode: "day" | "week" | "month", anchor: Date = new Date()): string[] {
  const tomorrow = addDays(anchor, 1);
  if (mode === "day") {
    return [toLocalDateString(tomorrow)];
  }
  if (mode === "week") {
    return Array.from({ length: 7 }, (_, i) => toLocalDateString(addDays(tomorrow, i)));
  }
  // Month preset: next 5 weekdays starting tomorrow so the user can adjust freely on the calendar.
  const result: string[] = [];
  for (let i = 0; i < 14 && result.length < 5; i++) {
    const candidate = addDays(tomorrow, i);
    const day = candidate.getDay();
    if (day !== 0 && day !== 6) result.push(toLocalDateString(candidate));
  }
  return result.length > 0 ? result : [toLocalDateString(tomorrow)];
}

/** Default datetime-local string (+24h rounded to next hour). */
export function defaultVotingDeadlineLocal(now: Date = new Date()): string {
  const d = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  d.setMinutes(0, 0, 0);
  d.setHours(d.getHours() + 1);
  return `${toLocalDateString(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** Converts a `<input type="datetime-local">` value to ISO 8601 string. */
export function localDateTimeToIso(value: string): string | null {
  if (!value || !value.trim()) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export function isDeadlinePassed(iso: string, nowMs: number = Date.now()): boolean {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return false;
  return ts <= nowMs;
}

const WEEKDAYS_VI = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"] as const;
const WEEKDAYS_EN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function formatDateHeader(
  dateStr: string,
  locale: "vi" | "en" = "vi",
): { weekday: string; dayMonth: string } {
  const parts = dateStr.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return { weekday: "", dayMonth: dateStr };
  }
  const [y, m, d] = parts;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const wd = (locale === "en" ? WEEKDAYS_EN : WEEKDAYS_VI)[dt.getUTCDay()];
  return { weekday: wd, dayMonth: `${pad2(d)}/${pad2(m)}` };
}

export function formatDeadline(iso: string, timeZone: string = "Asia/Ho_Chi_Minh"): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(date);
  } catch {
    return date.toLocaleString("vi-VN");
  }
}

export function formatDateTimeParts(
  startIso: string,
  endIso: string,
  timeZone: string = "Asia/Ho_Chi_Minh",
): { datePart: string; timePart: string | null } {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return { datePart: `${startIso} – ${endIso}`, timePart: null };
  }
  try {
    const dayFmt = new Intl.DateTimeFormat("vi-VN", {
      timeZone,
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
    const timeFmt = new Intl.DateTimeFormat("vi-VN", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    const startDay = dayFmt.format(start);
    const endDay = dayFmt.format(end);
    if (startDay === endDay) {
      return {
        datePart: startDay,
        timePart: `${timeFmt.format(start)} – ${timeFmt.format(end)}`,
      };
    }
    return {
      datePart: `${startDay} ${timeFmt.format(start)} – ${endDay} ${timeFmt.format(end)}`,
      timePart: null,
    };
  } catch {
    return {
      datePart: `${start.toLocaleString("vi-VN")} – ${end.toLocaleString("vi-VN")}`,
      timePart: null,
    };
  }
}

export function formatDateTimeRange(
  startIso: string,
  endIso: string,
  timeZone: string = "Asia/Ho_Chi_Minh",
): string {
  const { datePart, timePart } = formatDateTimeParts(startIso, endIso, timeZone);
  return timePart ? `${datePart}, ${timePart}` : datePart;
}

export function formatSlotRange(slot: string, slotMinutes: number): string {
  const parsed = parseSlotKey(slot);
  if (!parsed) return slot;
  const header = formatDateHeader(parsed.date, "vi");
  return `${header.weekday} ${header.dayMonth}, ${formatMinute(parsed.minute)} – ${formatMinute(parsed.minute + slotMinutes)}`;
}

/** Builds a lookup map of slotKey -> voters available at that slot, plus max voter count in any slot. */
export function computeSlotHeatmap<T extends MeetVoteLike>(
  votes: readonly T[],
): { bySlot: Map<string, T[]>; maxCount: number } {
  const bySlot = new Map<string, T[]>();
  let maxCount = 0;
  for (const vote of votes) {
    const seen = new Set<string>();
    for (const slot of vote.slots) {
      if (seen.has(slot)) continue;
      seen.add(slot);
      const list = bySlot.get(slot);
      if (list) {
        list.push(vote);
        if (list.length > maxCount) maxCount = list.length;
      } else {
        bySlot.set(slot, [vote]);
        if (1 > maxCount) maxCount = 1;
      }
    }
  }
  return { bySlot, maxCount };
}

/** Builds a month calendar matrix (weeks of YYYY-MM-DD or null padding, Monday-first). */
export function buildMonthCalendar(year: number, monthIndex: number): Array<Array<string | null>> {
  const first = new Date(year, monthIndex, 1);
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  // Monday = 0 .. Sunday = 6
  const startOffset = (first.getDay() + 6) % 7;
  const cells: Array<string | null> = Array.from({ length: startOffset }, () => null);
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(`${year}-${pad2(monthIndex + 1)}-${pad2(d)}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: Array<Array<string | null>> = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }
  return weeks;
}
