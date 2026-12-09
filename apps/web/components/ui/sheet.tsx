"use client";

import { useEffect, useRef, type MouseEvent, type ReactNode } from "react";

/**
 * A modal <dialog> controlled by `open`. The browser traps focus, closes on Esc and
 * returns focus to the opener; a click on the backdrop closes too. `variant` picks the
 * look: a right-hand drawer, a left-hand panel, or a small centred confirm box.
 */
export function Sheet({
  open,
  onClose,
  label,
  variant = "right",
  fit = false,
  bottomOnMobile = false,
  closeDisabled = false,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  /** "responsive": right drawer from 768px, bottom sheet below. "wide": right drawer up to 1200px. "review": 600px drawer. */
  variant?: "right" | "left" | "confirm" | "responsive" | "wide" | "review";
  /** Bottom sheet only as tall as its content (variant "responsive", under 768px). */
  fit?: boolean;
  /** Variant "confirm" only: a bottom sheet under 768px (Figma 161:7288), the centred box above. */
  bottomOnMobile?: boolean;
  /** Keep an in-flight form mounted until its write completes. */
  closeDisabled?: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const dialog = ref.current;
    return () => {
      mountedRef.current = false;
      if (dialog?.open) dialog.close();
    };
  }, []);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // showModal() focuses the first control; a form wants its first field instead.
      dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const onBackdrop = (e: MouseEvent<HTMLDialogElement>) => {
    if (!closeDisabled && e.target === e.currentTarget) onClose();
  };

  const look =
    variant === "confirm"
      ? bottomOnMobile ? "confirm confirm-bottom" : "confirm"
      : variant === "left"
        ? "sheet sheet-left"
        : variant === "wide"
          ? "sheet sheet-wide"
        : variant === "review"
          ? "sheet sheet-review"
        : variant === "responsive"
          ? `sheet sheet-bottom${fit ? " sheet-fit" : ""}`
          : "sheet";
  return (
    <dialog
      ref={ref}
      aria-label={label}
      className={look}
      onClose={() => {
        if (mountedRef.current) onClose();
      }}
      onClick={onBackdrop}
      onCancel={(event) => {
        if (closeDisabled) event.preventDefault();
      }}
    >
      {/* Content is mounted only while open, so every opening starts from fresh state. */}
      {open && children}
    </dialog>
  );
}
