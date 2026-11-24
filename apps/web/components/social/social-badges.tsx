import type { IconProps } from "@/components/ui/icons";
import { SOCIAL_CHANNELS_META, SOCIAL_STATUS_META, type StatusTone } from "@/lib/social/nav";
import type { SocialChannelKey, SocialStatusKey } from "@/lib/social/types";

const TONE_CLASSES: Record<StatusTone, { pill: string; dot: string }> = {
  neutral: {
    pill: "bg-surface-hover text-soft border border-line-subtle",
    dot: "bg-dim",
  },
  warning: {
    pill: "bg-[var(--warning-bg)] text-[var(--warning)] border border-[rgba(255,181,71,0.28)]",
    dot: "bg-[var(--warning)]",
  },
  success: {
    pill: "bg-[var(--success-bg)] text-[var(--success-text)] border border-[rgba(62,224,143,0.25)]",
    dot: "bg-success",
  },
  danger: {
    pill: "bg-[var(--danger-bg)] text-danger border border-danger/30",
    dot: "bg-danger",
  },
  info: {
    pill: "bg-[var(--blue-muted)] text-link border border-[rgba(138,155,255,0.28)]",
    dot: "bg-link",
  },
};

/** Figma Social/Status (70:59): status pill with leading semantic dot. */
export function SocialStatusBadge({
  status,
  className = "",
}: {
  status: SocialStatusKey;
  className?: string;
}) {
  const meta = SOCIAL_STATUS_META[status];
  const tone = TONE_CLASSES[meta.tone];
  return (
    <span
      className={`type-micro inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 whitespace-nowrap ${tone.pill} ${className}`}
    >
      <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${tone.dot}`} />
      {meta.label}
    </span>
  );
}

/** Figma Social/Channel (70:90): social network badge with colored square marker. */
export function SocialChannelChip({
  channel,
  size = "s",
  dimmed = false,
  className = "",
}: {
  channel: SocialChannelKey;
  size?: "s" | "xs";
  dimmed?: boolean;
  className?: string;
}) {
  const meta = SOCIAL_CHANNELS_META[channel];
  return (
    <span
      className={`type-label-s inline-flex shrink-0 items-center gap-1.5 rounded-full border bg-bg/60 whitespace-nowrap ${
        size === "xs" ? "px-2 py-0.5 text-[12px]" : "px-2.5 py-1"
      } ${dimmed ? "border-line-subtle text-dim" : "border-line text-fg"} ${className}`}
    >
      <span
        aria-hidden="true"
        className="size-2 shrink-0 rounded-[2px]"
        style={{ backgroundColor: meta.color }}
      />
      {meta.label}
    </span>
  );
}

/** Compact initials avatar matching Figma 5:302 (32px default, or 24px for stacked avatars). */
export function SocialAvatar({
  initials,
  size = 32,
  className = "",
}: {
  initials: string;
  size?: 24 | 28 | 32;
  className?: string;
}) {
  const dimClass = size === 24 ? "size-6 text-[11px]" : size === 28 ? "size-7 text-[12px]" : "size-8 text-[13px]";
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full border border-line bg-[var(--blue-muted)] font-medium text-[var(--role-member)] ${dimClass} ${className}`}
    >
      {initials}
    </span>
  );
}

/** Eye icon (Figma 4:170) for "Tổng quan" navigation item. */
export function SocialEyeIcon({ size = 18, className = "" }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 ${className}`}
    >
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

/** Filter funnel icon (used on Plans and Calendar filter bars). */
export function SocialFilterIcon({ size = 16, className = "" }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 ${className}`}
    >
      <path d="M3 5h18l-7 8v5l-4 2v-7L3 5Z" />
    </svg>
  );
}

/** Chevron left icon for calendar / mobile approval pagination. */
export function SocialChevronLeftIcon({ size = 18, className = "" }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 ${className}`}
    >
      <path d="M11.25 4.5L6.75 9L11.25 13.5" />
    </svg>
  );
}
