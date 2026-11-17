"use client";

import { useEffect, useState } from "react";
import { CheckIcon } from "./icons";

/** A short confirmation at the bottom of the screen, read out by screen readers. Hides after `ms`. */
export function Toast({ message, ms = 4000, onDone }: { message: string | null; ms?: number; onDone?: () => void }) {
  const [shown, setShown] = useState<string | null>(message);

  useEffect(() => {
    setShown(message);
    if (!message) return;
    const t = setTimeout(() => {
      setShown(null);
      onDone?.();
    }, ms);
    return () => clearTimeout(t);
  }, [message, ms, onDone]);

  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4">
      {shown && (
        <p className="type-label-s pointer-events-auto flex items-center gap-2 rounded-lg border border-line bg-raised px-4 py-3 text-fg shadow-modal">
          <CheckIcon size={16} className="text-success" />
          {shown}
        </p>
      )}
    </div>
  );
}
