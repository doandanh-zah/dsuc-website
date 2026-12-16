"use client";

import { useEffect } from "react";
import { CheckIcon } from "./icons";

/**
 * A short confirmation at the bottom of the screen, read out by screen readers.
 * After `ms` it calls `onDone`; the parent clears `message` to hide it.
 */
export function Toast({ message, ms = 4000, onDone }: { message: string | null; ms?: number; onDone?: () => void }) {
  useEffect(() => {
    if (!message || !onDone) return;
    const t = setTimeout(onDone, ms);
    return () => clearTimeout(t);
  }, [message, ms, onDone]);

  return (
    <div role="status" aria-live="polite" aria-atomic="true" className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
      {message && (
        <p className="type-label-s pointer-events-auto flex items-center gap-2 rounded-lg border border-line bg-raised px-4 py-3 text-fg shadow-modal">
          <CheckIcon size={16} className="text-success" />
          {message}
        </p>
      )}
    </div>
  );
}
