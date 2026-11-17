"use client";

import { useEffect, useRef } from "react";
import { createSea, type Sea } from "@/components/landing/sea-scene";

/**
 * The WebGL sea. Renders only while it is on screen and the tab is visible, and
 * releases the WebGL context when it unmounts. Loaded on demand by <SeaStage>.
 *
 * The <canvas> is created here rather than by React: a context that has been
 * released cannot be revived, so every mount needs a canvas of its own.
 */
export default function SeaCanvas({ onFail }: { onFail: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const canvas = document.createElement("canvas");
    canvas.className = "absolute inset-0 size-full opacity-0 transition-opacity duration-1000";
    host.appendChild(canvas);

    let sea: Sea;
    try {
      sea = createSea(canvas, { small: window.innerWidth < 768 });
    } catch (error) {
      console.warn("Sea scene unavailable, keeping the still image.", error);
      canvas.remove();
      onFail();
      return;
    }

    let onScreen = false;
    const sync = () => (onScreen && !document.hidden ? sea.start() : sea.stop());
    const observer = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      sync();
    });
    observer.observe(canvas);
    document.addEventListener("visibilitychange", sync);
    canvas.addEventListener("webglcontextlost", onFail);
    // Fade in over the still image once the first frame is on the canvas.
    const shown = requestAnimationFrame(() => canvas.classList.replace("opacity-0", "opacity-100"));

    return () => {
      cancelAnimationFrame(shown);
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
      canvas.removeEventListener("webglcontextlost", onFail);
      sea.dispose();
      canvas.remove();
    };
  }, [onFail]);

  return <div ref={hostRef} aria-hidden="true" className="absolute inset-0" />;
}
