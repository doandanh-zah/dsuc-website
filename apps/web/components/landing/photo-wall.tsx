"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

const PHOTOS = Array.from({ length: 9 }, (_, i) => `/images/act-0${i + 1}.jpg`);
// Columns sit 10 degrees apart on the cylinder; -8..8 covers what the slow sway can bring into view.
const COLUMNS = Array.from({ length: 17 }, (_, i) => i - 8);
const ROWS = [0, 1, 2, 3];

function photoForTile(col: number, row: number): string {
  const index = ((col + 8) * 3 + row) % PHOTOS.length;
  return PHOTOS[index]!;
}

/**
 * A curved wall of club photos: columns on the outside of a cylinder, drawn with CSS 3D,
 * swaying slowly. Decorative, so hidden from assistive tech. Tiles mount only once the section
 * approaches the viewport (keeping initial DOM small with zero CLS), and animation pauses off-screen.
 */
export function PhotoWall() {
  const wallRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const wall = wallRef.current;
    if (!wall) return;

    const nearObserver = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setMounted(true);
          nearObserver.disconnect();
        }
      },
      { rootMargin: "400px 0px" },
    );
    nearObserver.observe(wall);

    const visibilityObserver = new IntersectionObserver(([entry]) => {
      if (entry) wall.dataset.paused = String(!entry.isIntersecting);
    });
    visibilityObserver.observe(wall);

    return () => {
      nearObserver.disconnect();
      visibilityObserver.disconnect();
    };
  }, []);

  return (
    <div ref={wallRef} aria-hidden="true" data-paused="true" className="wall absolute inset-0">
      {mounted && (
        <div className="wall-ring">
          {COLUMNS.map((col) => (
            <div key={col} className="wall-column" style={{ "--col": col } as React.CSSProperties}>
              {ROWS.map((row) => (
                <div key={row} className="wall-tile">
                  <Image
                    src={photoForTile(col, row)}
                    alt=""
                    fill
                    sizes="150px"
                    decoding="async"
                    className="object-cover"
                  />
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
