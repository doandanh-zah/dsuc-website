"use client";

import { useLocale } from "@/lib/i18n";

// Figma "Progress" (5:301): label + percentage over a 6px track. 100% turns green.

export function ProgressBar({
  value,
  label,
  showMeta = true,
  className = "",
}: {
  /** 0–100; clamped. */
  value: number;
  /** Accessible name and visible label; defaults to "Tiến độ" / "Hoàn thành" (EN: "Progress" / "Completed"). */
  label?: string;
  showMeta?: boolean;
  className?: string;
}) {
  const { locale } = useLocale();
  const pct = Number.isFinite(value) ? Math.min(100, Math.max(0, Math.round(value))) : 0;
  const done = pct >= 100;
  const text = label ?? (done ? (locale === "en" ? "Completed" : "Hoàn thành") : locale === "en" ? "Progress" : "Tiến độ");
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      {showMeta && (
        <div className="type-label-s flex justify-between gap-3" aria-hidden="true">
          <span className="text-soft">{text}</span>
          <span className={done ? "text-[var(--success-text)]" : "text-fg"}>{pct}%</span>
        </div>
      )}
      <div
        role="progressbar"
        aria-label={text}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        className="h-1.5 overflow-hidden rounded-full bg-surface-hover"
      >
        <div
          className={`h-full rounded-full ${done ? "bg-success" : "bg-accent"}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
