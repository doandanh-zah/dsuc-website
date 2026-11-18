"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";

/** Where a dragged item would land: before or after the target. */
export type DropTarget = { key: string; after: boolean };
export type DragState = { key: string; over: DropTarget | null };

/**
 * Pointer drag between elements marked `data-drop="<group>:<id>"`: the grip starts a drag of
 * `<group>:<id>`; while moving, the element under the pointer whose group is in `accepts[group]`
 * becomes the target (before / after by its midpoint, vertical unless `data-drop-axis="x"`).
 * Esc cancels. Keyboard reordering is done by the caller (arrow keys on the grip).
 */
export function useDragDrop(accepts: Record<string, string[]>, onDrop: (key: string, target: DropTarget) => void) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const stop = useRef<(() => void) | null>(null);
  const dropRef = useRef(onDrop);
  useEffect(() => {
    dropRef.current = onDrop;
  });
  useEffect(() => () => stop.current?.(), []);

  const start = useCallback(
    (e: PointerEvent<HTMLElement>, key: string) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const group = key.split(":")[0];
      const ok = accepts[group] ?? [group];
      let over: DropTarget | null = null;
      setDrag({ key, over });

      const move = (ev: globalThis.PointerEvent) => {
        const el = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("[data-drop]");
        const target = el?.dataset.drop;
        let next: DropTarget | null = null;
        if (el && target && target !== key && ok.includes(target.split(":")[0])) {
          const r = el.getBoundingClientRect();
          const after = el.dataset.dropAxis === "x" ? ev.clientX > r.left + r.width / 2 : ev.clientY > r.top + r.height / 2;
          next = { key: target, after };
        }
        if (next?.key !== over?.key || next?.after !== over?.after) {
          over = next;
          setDrag({ key, over });
        }
      };
      const finish = (commit: boolean) => {
        stop.current?.();
        setDrag(null);
        if (commit && over) dropRef.current(key, over);
      };
      const up = () => finish(true);
      const cancel = () => finish(false);
      const esc = (ev: globalThis.KeyboardEvent) => {
        if (ev.key === "Escape") finish(false);
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", cancel);
      window.addEventListener("keydown", esc);
      stop.current = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", cancel);
        window.removeEventListener("keydown", esc);
        stop.current = null;
      };
    },
    [accepts],
  );

  return { drag, start };
}
