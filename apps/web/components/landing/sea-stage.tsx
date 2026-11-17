"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";

// three.js stays out of the page bundle: this chunk is fetched only once the scene is wanted.
const SeaCanvas = dynamic(() => import("@/components/landing/sea-canvas"), { ssr: false });

function supportsWebGL2(): boolean {
  try {
    return typeof WebGL2RenderingContext !== "undefined" && !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}

/**
 * Decides whether the live sea runs. It mounts when the section is near the viewport,
 * and never with `prefers-reduced-motion` or without WebGL2: then the still image
 * rendered underneath by <SeaSection> is all there is.
 */
export function SeaStage() {
  const anchorRef = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let near = false;
    let supported: boolean | null = null;

    const update = () => {
      if (!near || reduced.matches) return setLive(false);
      supported ??= supportsWebGL2();
      setLive(supported);
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        // Once near, stay mounted: the canvas pauses itself when it leaves the screen.
        if (entry.isIntersecting) near = true;
        update();
      },
      { rootMargin: "50% 0px" },
    );
    observer.observe(anchor);
    reduced.addEventListener("change", update);
    return () => {
      observer.disconnect();
      reduced.removeEventListener("change", update);
    };
  }, []);

  const [failed, setFailed] = useState(false);
  const onFail = useCallback(() => setFailed(true), []);

  return (
    <div ref={anchorRef} className="absolute inset-0" data-sea={live && !failed ? "live" : "still"}>
      {live && !failed && <SeaCanvas onFail={onFail} />}
    </div>
  );
}
