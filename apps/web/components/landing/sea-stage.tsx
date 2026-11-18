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
 * Decides whether the live sea runs. It mounts when the section is near the viewport and the
 * page has finished loading (then waits for the browser to be idle, so three.js never competes
 * with the first paint), and never with `prefers-reduced-motion` or without WebGL2: then the
 * still image rendered underneath by <SeaSection> is all there is.
 */
export function SeaStage() {
  const anchorRef = useRef<HTMLDivElement>(null);
  const [live, setLive] = useState(false);

  useEffect(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let near = false;
    let settled = false;
    let supported: boolean | null = null;

    const update = () => {
      if (!near || !settled || reduced.matches) return setLive(false);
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

    let idle: number | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = () => {
      settled = true;
      update();
    };
    const afterLoad = () => {
      if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(settle, { timeout: 3000 });
      else timer = setTimeout(settle, 1000);
    };
    if (document.readyState === "complete") afterLoad();
    else window.addEventListener("load", afterLoad, { once: true });

    return () => {
      observer.disconnect();
      reduced.removeEventListener("change", update);
      window.removeEventListener("load", afterLoad);
      if (idle !== undefined) window.cancelIdleCallback(idle);
      if (timer !== undefined) clearTimeout(timer);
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
