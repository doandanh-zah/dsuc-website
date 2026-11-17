const formatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** "09:41" in Da Nang (Asia/Ho_Chi_Minh, GMT+7), whatever the visitor's time zone. */
export function daNangTime(date: Date): string {
  return formatter.format(date);
}

/** Milliseconds until the next minute starts, so the clock ticks on the minute. */
export function msToNextMinute(date: Date): number {
  return 60_000 - (date.getSeconds() * 1000 + date.getMilliseconds());
}
