import type { ReactNode } from "react";

/** Switch for a boolean (Figma "Toggle"): 40x24 track, yellow when on. */
export function Toggle({
  checked,
  onChange,
  label,
  disabled = false,
  className = "",
  ariaLabel,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  /** Accessible name when the visible label alone is not enough (e.g. "true" in a table cell). */
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`type-body-s group inline-flex items-center gap-[10px] rounded-full text-left text-fg disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
    >
      <span
        aria-hidden="true"
        className={`relative h-6 w-10 shrink-0 rounded-full border transition-colors duration-150 ${
          checked ? "border-accent bg-accent" : "border-line bg-surface-hover"
        }`}
      >
        <span
          className={`absolute top-1/2 size-[18px] -translate-y-1/2 rounded-full transition-[left,background-color] duration-150 ${
            checked ? "left-[18px] bg-on-accent" : "left-[3px] bg-soft"
          }`}
        />
      </span>
      <span>{label}</span>
    </button>
  );
}
