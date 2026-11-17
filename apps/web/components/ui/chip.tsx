import type { ButtonHTMLAttributes } from "react";
import { CheckIcon } from "./icons";

/** Figma "Chip" (5:317): a filter toggle, 34px tall; yellow with a check when selected. */
export function FilterChip({
  selected,
  className = "",
  children,
  ...rest
}: { selected: boolean } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={`type-label-s inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-sm border px-[14px] whitespace-nowrap transition-colors ${
        selected
          ? "border-accent bg-[rgba(249,254,77,0.12)] text-[var(--accent-text)]"
          : "border-line text-soft hover:border-soft hover:text-fg"
      } ${className}`}
      {...rest}
    >
      {selected && <CheckIcon size={14} />}
      {children}
    </button>
  );
}

/** Figma "Tag" (7:122): a non-interactive label for skills and topics. */
export function Tag({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={`type-label-s inline-flex items-center rounded-sm bg-surface-hover px-2 py-0.5 text-soft ${className}`}>
      {children}
    </span>
  );
}
