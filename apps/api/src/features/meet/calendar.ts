export interface MeetWindow {
  start_at: string;
  end_at: string;
  start_slot: string;
  end_slot: string;
  date: string;
  available_count: number;
  available_user_ids: string[];
}

export interface MeetCalendarRoom {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  location: string | null;
  timezone: string;
  finalized_start_at: string | Date | null;
  finalized_end_at: string | Date | null;
}

const DEFAULT_TIMEZONE = "Asia/Ho_Chi_Minh";

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export function minuteToHHmm(minute: number): string {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function formatSlotKey(date: string, minute: number): string {
  return `${date}T${minuteToHHmm(minute)}`;
}

/**
 * Converts a local wall-clock date + minute offset (0..1440) in the given IANA timezone
 * into a UTC Date. Uses Intl.DateTimeFormat with an iterative offset refinement (2 passes)
 * so any IANA timezone (including Asia/Ho_Chi_Minh UTC+7 and DST zones) resolves accurately.
 */
export function localDateMinuteToUtc(
  dateStr: string,
  minuteOfDay: number,
  timezone = DEFAULT_TIMEZONE,
): Date {
  const [yStr, mStr, dStr] = dateStr.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const baseUtcMs = Date.UTC(year, month - 1, day, 0, 0, 0, 0) + minuteOfDay * 60_000;

  if (timezone === "Asia/Ho_Chi_Minh" || timezone === "Asia/Saigon") {
    return new Date(baseUtcMs - 7 * 60 * 60_000);
  }
  if (timezone === "UTC" || timezone === "Etc/UTC") {
    return new Date(baseUtcMs);
  }

  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });

  const wallMsAt = (utcMs: number): number => {
    const parts = fmt.formatToParts(new Date(utcMs));
    const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? "0");
    return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  };

  let guess = baseUtcMs;
  for (let i = 0; i < 3; i++) {
    const diff = wallMsAt(guess) - baseUtcMs;
    if (diff === 0) break;
    guess -= diff;
  }
  return new Date(guess);
}

export function computeTopWindows(
  room: {
    dates: readonly string[];
    start_minute: number;
    end_minute: number;
    slot_minutes: number;
    duration_minutes: number;
    timezone: string;
    room_kind?: "availability" | "exam" | "busy";
  },
  votes: ReadonlyArray<{ user_id: string; slots: readonly string[] }>,
  limit = 10,
): MeetWindow[] {
  if (votes.length === 0) return [];
  const slotsNeeded = Math.floor(room.duration_minutes / room.slot_minutes);
  if (slotsNeeded < 1) return [];

  const isBusyKind = room.room_kind === "exam" || room.room_kind === "busy";
  const voterSets = (isBusyKind ? votes : votes.filter((v) => v.slots.length > 0)).map((v) => ({
    user_id: v.user_id,
    set: new Set(v.slots),
  }));
  if (voterSets.length === 0) return [];

  const sortedDates = [...new Set(room.dates)].sort();
  const windows: MeetWindow[] = [];

  for (const date of sortedDates) {
    for (
      let startMin = room.start_minute;
      startMin + room.duration_minutes <= room.end_minute;
      startMin += room.slot_minutes
    ) {
      const requiredKeys: string[] = [];
      for (let i = 0; i < slotsNeeded; i++) {
        requiredKeys.push(formatSlotKey(date, startMin + i * room.slot_minutes));
      }

      const availableUserIds: string[] = [];
      for (const voter of voterSets) {
        let allFree = true;
        for (const key of requiredKeys) {
          const marked = voter.set.has(key);
          if (isBusyKind ? marked : !marked) {
            allFree = false;
            break;
          }
        }
        if (allFree) availableUserIds.push(voter.user_id);
      }

      if (availableUserIds.length > 0) {
        const endMin = startMin + room.duration_minutes;
        const startUtc = localDateMinuteToUtc(date, startMin, room.timezone);
        const endUtc = localDateMinuteToUtc(date, endMin, room.timezone);
        windows.push({
          start_at: startUtc.toISOString(),
          end_at: endUtc.toISOString(),
          start_slot: formatSlotKey(date, startMin),
          end_slot: formatSlotKey(date, endMin),
          date,
          available_count: availableUserIds.length,
          available_user_ids: availableUserIds,
        });
      }
    }
  }

  windows.sort((a, b) => {
    if (b.available_count !== a.available_count) {
      return b.available_count - a.available_count;
    }
    return a.start_at.localeCompare(b.start_at);
  });

  return windows.slice(0, limit);
}

function formatCompactUtc(input: string | Date): string {
  const d = input instanceof Date ? input : new Date(input);
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  );
}

export function buildGoogleCalendarUrl(room: MeetCalendarRoom): string | null {
  if (!room.finalized_start_at || !room.finalized_end_at) return null;
  const start = formatCompactUtc(room.finalized_start_at);
  const end = formatCompactUtc(room.finalized_end_at);
  const meetUrl = `https://dsuc.website/meet/${encodeURIComponent(room.slug)}`;
  const details = room.description?.trim()
    ? `${room.description.trim()}\n\nChi tiết lịch họp: ${meetUrl}`
    : `Chi tiết lịch họp DSUC Meet: ${meetUrl}`;

  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: room.title,
    dates: `${start}/${end}`,
    details,
    ctz: room.timezone || DEFAULT_TIMEZONE,
  });
  if (room.location?.trim()) {
    params.set("location", room.location.trim());
  }
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function escapeIcsText(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll("\r\n", "\\n")
    .replaceAll("\n", "\\n")
    .replaceAll("\r", "\\n")
    .replaceAll(";", "\\;")
    .replaceAll(",", "\\,");
}

function foldIcsLine(line: string): string {
  const bytes = Buffer.from(line, "utf8");
  if (bytes.length <= 75) return line;
  const parts: string[] = [];
  let current = "";
  let currentBytes = 0;
  let maxBytes = 75;
  for (const ch of line) {
    const chBytes = Buffer.byteLength(ch, "utf8");
    if (currentBytes + chBytes > maxBytes) {
      parts.push(current);
      current = " " + ch;
      currentBytes = 1 + chBytes;
      maxBytes = 75;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current) parts.push(current);
  return parts.join("\r\n");
}

export function buildIcsContent(room: MeetCalendarRoom, now = new Date()): string {
  if (!room.finalized_start_at || !room.finalized_end_at) {
    throw new Error("Room is not finalized");
  }
  const meetUrl = `https://dsuc.website/meet/${encodeURIComponent(room.slug)}`;
  const description = room.description?.trim()
    ? `${room.description.trim()}\n\nChi tiết: ${meetUrl}`
    : `Lịch họp DSUC Meet: ${meetUrl}`;

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//DUT Superteam University Club//DSUC Meet//VI",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:meet-${room.id}@dsuc.website`,
    `DTSTAMP:${formatCompactUtc(now)}`,
    `DTSTART:${formatCompactUtc(room.finalized_start_at)}`,
    `DTEND:${formatCompactUtc(room.finalized_end_at)}`,
    `SUMMARY:${escapeIcsText(room.title)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    ...(room.location?.trim() ? [`LOCATION:${escapeIcsText(room.location.trim())}`] : []),
    `URL:${meetUrl}`,
    "STATUS:CONFIRMED",
    "END:VEVENT",
    "END:VCALENDAR",
  ];

  return lines.map(foldIcsLine).join("\r\n") + "\r\n";
}

export function formatReadableRange(
  startInput: string | Date,
  endInput: string | Date,
  timezone = DEFAULT_TIMEZONE,
): string {
  const tz = isValidTimezone(timezone) ? timezone : DEFAULT_TIMEZONE;
  const start = startInput instanceof Date ? startInput : new Date(startInput);
  const end = endInput instanceof Date ? endInput : new Date(endInput);

  const dateFmt = new Intl.DateTimeFormat("vi-VN", {
    timeZone: tz,
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  const timeFmt = new Intl.DateTimeFormat("vi-VN", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const startDate = dateFmt.format(start);
  const endDate = dateFmt.format(end);
  const startTime = timeFmt.format(start);
  const endTime = timeFmt.format(end);

  if (startDate === endDate) {
    return `${startTime} – ${endTime}, ${startDate} (${tz})`;
  }
  return `${startTime} ${startDate} – ${endTime} ${endDate} (${tz})`;
}

export function formatReadableDateTime(
  input: string | Date,
  timezone = DEFAULT_TIMEZONE,
): string {
  const tz = isValidTimezone(timezone) ? timezone : DEFAULT_TIMEZONE;
  const date = input instanceof Date ? input : new Date(input);
  const fmt = new Intl.DateTimeFormat("vi-VN", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour12: false,
  });
  return `${fmt.format(date)} (${tz})`;
}
