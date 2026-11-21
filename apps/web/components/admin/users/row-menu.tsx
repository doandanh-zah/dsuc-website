"use client";

import { AdminLink as Link } from "@/components/admin/admin-link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { MoreIcon } from "@/components/ui/icons";

export type RowMenuItem =
  | { label: string; icon: ReactNode; onSelect: () => void; danger?: boolean; disabled?: string }
  | { label: string; icon: ReactNode; href: string };

const itemClass =
  "type-body-s flex w-full items-center gap-[10px] rounded-md px-3 py-[10px] text-left transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:text-disabled disabled:hover:bg-transparent";

/**
 * Figma "Menu thao tác" (73:1301): the "…" button of a table row and its action list.
 * Fixed to the viewport so the table's scroll box does not clip it; closes on Esc, outside
 * click, focus leaving, scroll and resize. A disclosure (Tab through items), like the user menu.
 */
export function RowMenu({ label, items }: { label: string; items: RowMenuItem[] }) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const open = pos !== null;

  useEffect(() => {
    if (!open) return;
    const close = () => setPos(null);
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        close();
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  const toggle = () => {
    if (open) return setPos(null);
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    setPos({ top: rect.bottom + 4, right: Math.max(8, window.innerWidth - rect.right) });
  };

  const close = () => setPos(null);

  return (
    <div
      ref={rootRef}
      className="flex"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) close();
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={toggle}
        className="flex rounded-md p-1.5 text-soft transition-colors hover:bg-surface-hover hover:text-fg"
      >
        <MoreIcon />
      </button>
      <div
        id={panelId}
        hidden={!open}
        style={pos ?? undefined}
        className="fixed z-50 w-[220px] rounded-lg border border-line bg-raised p-1.5 shadow-modal"
      >
        <ul className="flex flex-col">
          {items.map((item) => (
            <li key={item.label}>
              {"href" in item ? (
                <Link href={item.href} onClick={close} className={`${itemClass} text-fg`}>
                  {item.icon}
                  {item.label}
                </Link>
              ) : (
                <button
                  type="button"
                  disabled={Boolean(item.disabled)}
                  title={item.disabled}
                  onClick={() => {
                    close();
                    item.onSelect();
                  }}
                  className={`${itemClass} ${item.danger ? "text-danger" : "text-fg"}`}
                >
                  {item.icon}
                  {item.label}
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
