"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";

const PHOTOS = Array.from({ length: 9 }, (_, i) => `/images/act-0${i + 1}.jpg`);
// Columns sit 10 degrees apart on the cylinder; -8..8 covers what the slow sway can bring into view.
const COLUMNS = Array.from({ length: 17 }, (_, i) => i - 8);
const ROWS = [0, 1, 2, 3];

/**
 * A curved wall of club photos: columns on the outside of a cylinder, drawn with CSS 3D,
 * swaying slowly. Decorative, so hidden from assistive tech. Paused while off screen;
 * with reduced motion it stands still (CSS).
 */
export function PhotoWall() {
  const wallRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const wall = wallRef.current;
    if (!wall) return;
    const observer = new IntersectionObserver(([entry]) => {
      wall.dataset.paused = String(!entry.isIntersecting);
    });
    observer.observe(wall);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={wallRef} aria-hidden="true" data-paused="true" className="wall absolute inset-0">
      <div className="wall-ring">
        {COLUMNS.map((col) => (
          <div key={col} className="wall-column" style={{ "--col": col } as React.CSSProperties}>
            {ROWS.map((row) => (
              <div key={row} className="wall-tile">
                <Image
                  src={PHOTOS[(((col + 8) * 3 + row) % 9 + 9) % 9]}
                  alt=""
                  fill
                  sizes="150px"
                  className="object-cover"
                />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
