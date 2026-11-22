"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useDragDrop } from "@/components/admin/courses/use-drag-drop";

/**
 * Reordering one list by position: drag the ⋮⋮ grip (pointer), or focus it and press ↑↓
 * (←→ too when `axis` is "x"). `onMove(from, to)` gets the final index. Focus stays on the moved
 * item's grip and a polite message says where it went.
 */
export function useReorder(group: string, onMove: (from: number, to: number) => void, axis: "x" | "y" = "y") {
  const [announcement, setAnnouncement] = useState("");
  const grips = useRef(new Map<number, HTMLButtonElement>());
  const refocus = useRef<number | null>(null);
  const accepts = useMemo(() => ({ [group]: [group] }), [group]);

  useEffect(() => {
    if (refocus.current === null) return;
    grips.current.get(refocus.current)?.focus();
    refocus.current = null;
  });

  const move = (from: number, to: number) => {
    if (from === to) return;
    onMove(from, to);
    setAnnouncement(`Đã chuyển tới vị trí ${to + 1}.`);
  };

  const { drag, start } = useDragDrop(accepts, (key, target) => {
    const from = Number(key.split(":")[1]);
    let to = Number(target.key.split(":")[1]) + (target.after ? 1 : 0);
    if (to > from) to -= 1;
    move(from, to);
  });

  const keys = axis === "x" ? ["ArrowLeft", "ArrowUp", "ArrowRight", "ArrowDown"] : ["ArrowUp", "", "ArrowDown", ""];

  return {
    announcement,
    /** Index being dragged, and where it would land. */
    dragging: drag ? Number(drag.key.split(":")[1]) : null,
    over: drag?.over ? { index: Number(drag.over.key.split(":")[1]), after: drag.over.after } : null,
    move,
    dropProps: (i: number) => ({ "data-drop": `${group}:${i}`, ...(axis === "x" ? { "data-drop-axis": "x" } : {}) }),
    gripProps: (i: number, length: number) => ({
      ref: (el: HTMLButtonElement | null) => {
        if (el) grips.current.set(i, el);
        else grips.current.delete(i);
      },
      onPointerDown: (e: React.PointerEvent<HTMLElement>) => start(e, `${group}:${i}`),
      onKeyDown: (e: KeyboardEvent) => {
        const back = e.key === keys[0] || (keys[1] !== "" && e.key === keys[1]);
        const fwd = e.key === keys[2] || (keys[3] !== "" && e.key === keys[3]);
        if (!back && !fwd) return;
        e.preventDefault();
        const to = i + (back ? -1 : 1);
        if (to < 0 || to >= length) return;
        refocus.current = to;
        move(i, to);
      },
    }),
  };
}
