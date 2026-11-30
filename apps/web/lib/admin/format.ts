/** "Vừa xong", "5 phút trước", "2 giờ trước", "Hôm qua", "3 ngày trước", then the date (dd/mm/yyyy). */
export function relativeTime(iso: string, now: Date = new Date()): string {
  const then = new Date(iso);
  const ms = now.getTime() - then.getTime();
  if (Number.isNaN(ms)) return "";
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return "Vừa xong";
  if (minutes < 60) return `${minutes} phút trước`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ trước`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Hôm qua";
  if (days < 7) return `${days} ngày trước`;
  return formatDate(iso);
}

/** dd/mm/yyyy in Vietnam time. */
export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date(iso));
}

/** dd/mm/yyyy HH:mm in Vietnam time. */
export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(new Date(iso));
}

export const RECENTLY_ONLINE_MS = 10 * 60_000;

/**
 * Relative label for `AdminUser.last_seen_at`:
 * - null / invalid -> "Chưa từng đăng nhập"
 * - < 5 minutes    -> "Vừa xong"
 * - < 60 minutes   -> "X phút trước"
 * - < 24 hours     -> "X giờ trước"
 * - < 30 days      -> "X ngày trước"
 * - >= 30 days     -> dd/MM/yyyy
 */
export function formatLastSeen(iso: string | null | undefined, now: Date = new Date()): string {
  if (!iso) return "Chưa từng đăng nhập";
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return "Chưa từng đăng nhập";
  const ms = now.getTime() - then;
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 5) return "Vừa xong";
  if (minutes < 60) return `${minutes} phút trước`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ trước`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} ngày trước`;
  return formatDate(iso);
}

/** True when `last_seen_at` is within the last 10 minutes (allowing 1 minute of clock skew). */
export function isRecentlyOnline(iso: string | null | undefined, now: Date = new Date()): boolean {
  if (!iso) return false;
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return false;
  const ms = now.getTime() - then;
  return ms >= -60_000 && ms < RECENTLY_ONLINE_MS;
}
