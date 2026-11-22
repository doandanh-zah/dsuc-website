import { AlertCircleIcon, CheckIcon, RefreshIcon } from "@/components/ui/icons";

export type SaveState = "saved" | "dirty" | "saving" | "error";

const timeOf = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(iso)) : "";

/**
 * Figma `Admin/SaveStatus` (140:455, 150:6201): next to the title of every lesson editor.
 * Đang lưu… / Đã lưu nháp · 14:32 / Lưu lỗi · Thử lại / Chưa lưu, then "N thay đổi chưa xuất bản"
 * from the course (`pending_changes`). The line is a polite live region.
 */
export function SaveStatus({
  state,
  savedAt,
  error,
  pending,
  onRetry,
  className = "",
}: {
  state: SaveState;
  savedAt: string | null;
  error?: string | null;
  /** Course `pending_changes`; hidden when 0 or while a save is not settled. */
  pending: number;
  onRetry?: () => void;
  className?: string;
}) {
  const pill = "type-micro inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 whitespace-nowrap";
  return (
    <p aria-live="polite" className={`flex flex-wrap items-center gap-2 ${className}`}>
      {state === "saving" && (
        <span className={`${pill} text-soft`}>
          <RefreshIcon size={14} className="motion-safe:animate-spin" />
          Đang lưu…
        </span>
      )}
      {state === "saved" && savedAt && (
        <span className={`${pill} text-soft`}>
          <CheckIcon size={14} className="text-success" />
          Đã lưu nháp · {timeOf(savedAt)}
        </span>
      )}
      {state === "dirty" && <span className={`${pill} text-soft`}>Chưa lưu</span>}
      {state === "error" && (
        <span className={`${pill} bg-danger/10 text-danger`}>
          <AlertCircleIcon size={14} />
          Lưu lỗi{error ? ` · ${error}` : ""}
          {onRetry && (
            <button type="button" onClick={onRetry} className="ml-1 rounded-sm text-accent underline underline-offset-2">
              Thử lại
            </button>
          )}
        </span>
      )}
      {pending > 0 && state !== "saving" && (
        <span className={`${pill} bg-(--warning-bg) text-(--warning)`}>
          <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
          {pending} thay đổi chưa xuất bản
        </span>
      )}
    </p>
  );
}
