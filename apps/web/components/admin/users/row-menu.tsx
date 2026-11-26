"use client";

import { AdminLink as Link } from "@/components/admin/admin-link";
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { MoreIcon } from "@/components/ui/icons";

export type RowMenuItem =
  | { label: string; icon: ReactNode; onSelect: () => void; danger?: boolean; disabled?: string; description?: string }
  | { label: string; icon: ReactNode; href: string };

const itemClass =
  "type-body-s flex w-full gap-[10px] rounded-md px-3 py-[10px] text-left transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:text-disabled disabled:hover:bg-transparent";

/**
 * Figma "Menu thao tác" (73:1301): the "…" button of a table row and its action list.
 * Fixed to the viewport so the table's scroll box does not clip it; closes on Esc, outside
 * click, focus leaving, scroll and resize. A disclosure (Tab through items), like the user menu.
 */
export function RowMenu({ label, items }: { label: string; items: RowMenuItem[] }) {
  const [pos, setPos] = useState<{ top: number; right: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const open = pos !== null;

  useLayoutEffect(() => {
    if (!open || !panelRef.current || !buttonRef.current) return;
    const height = Math.min(panelRef.current.scrollHeight, window.innerHeight - 16);
    if (!height) return;
    const button = buttonRef.current.getBoundingClientRect();
    const below = button.bottom + 4;
    const top = below + height <= window.innerHeight - 8 ? Math.max(8, below) : Math.max(8, button.top - height - 4);
    setPos((current) => current && current.top !== top ? { ...current, top } : current);
  }, [open, items]);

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
    const onScroll = (event: Event) => {
      if (!(event.target instanceof Node) || !rootRef.current?.contains(event.target)) close();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", onScroll, true);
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
        ref={panelRef}
        id={panelId}
        hidden={!open}
        style={pos ? { ...pos, maxHeight: "calc(100dvh - 16px)" } : undefined}
        className="fixed z-50 w-[220px] max-w-[calc(100vw-16px)] overflow-y-auto rounded-lg border border-line bg-raised p-1.5 shadow-modal"
      >
        <ul className="flex flex-col">
          {items.map((item, index) => (
            <li key={item.label}>
              {"href" in item ? (
                <Link href={item.href} onClick={close} className={`${itemClass} items-center text-fg`}>
                  {item.icon}
                  {item.label}
                </Link>
              ) : (
                <button
                  type="button"
                  disabled={Boolean(item.disabled)}
                  title={item.disabled}
                  aria-describedby={item.description ? `${panelId}-hint-${index}` : undefined}
                  onClick={() => {
                    close();
                    item.onSelect();
                  }}
                  className={`${itemClass} ${item.description ? "items-start" : "items-center"} ${item.danger ? "text-danger" : "text-fg"}`}
                >
                  <span className={`shrink-0 ${item.description ? "mt-0.5" : ""}`}>{item.icon}</span>
                  <span className="flex min-w-0 flex-col gap-1">
                    <span>{item.label}</span>
                    {item.description && <span id={`${panelId}-hint-${index}`} className="text-[12px] leading-[1.4] text-dim">{item.description}</span>}
                  </span>
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
