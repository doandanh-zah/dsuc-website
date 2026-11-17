"use client";

import Image from "next/image";
import { useEffect, useRef } from "react";

const CHAPTERS = [
  { word: "Học", image: "/images/act-03.jpg", alt: "Thành viên DSUC chụp ảnh sau một buổi workshop", caption: "Workshop, mentor và lộ trình Academy từ con số 0." },
  { word: "Build", image: "/images/act-07.jpg", alt: "Ba thành viên cùng làm việc trên laptop", caption: "Làm dự án thật cùng team Technical, Business, Media." },
  { word: "Ship", image: "/images/act-09.jpg", alt: "Các đội nhận giải trên sân khấu một cuộc thi hackathon", caption: "Demo ở hackathon, buildathon trong và ngoài nước." },
  { word: "Kết nối", image: "/images/act-05.jpg", alt: "Ảnh tập thể tại Solana Summit", caption: "Mạng lưới Superteam Vietnam: bounty, grant, thực tập." },
] as const;

// Background lights, alternating left / right down the section (top as % of its height).
const BLOBS = ["8%", "30.7%", "53.4%", "76.1%", "98.9%"];

/**
 * Four chapters: HỌC / BUILD / SHIP / KẾT NỐI. Each word is dim and lights up while
 * its chapter sits in the middle of the screen (all lit without JavaScript or with reduced motion).
 */
export function Chapters() {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) (entry.target as HTMLElement).dataset.lit = String(entry.isIntersecting);
      },
      { rootMargin: "-35% 0px -35% 0px" },
    );
    const chapters = root.querySelectorAll<HTMLElement>(".chapter");
    chapters.forEach((el) => observer.observe(el));
    return () => {
      observer.disconnect();
      chapters.forEach((el) => (el.dataset.lit = "true"));
    };
  }, []);

  return (
    <section aria-label="DSUC làm gì" className="relative overflow-clip bg-bg px-4 pt-6 pb-20 md:pt-16 md:pb-40">
      {BLOBS.map((top, i) => (
        <div
          key={top}
          aria-hidden="true"
          className="halo rounded-full"
          style={{
            top,
            width: "calc(360px + 400 * var(--fluid))",
            height: "calc(360px + 400 * var(--fluid))",
            [i % 2 === 0 ? "left" : "right"]: "calc(-162px - 180 * var(--fluid))",
          }}
        />
      ))}

      <div ref={rootRef} className="relative flex flex-col gap-20 md:gap-40">
        {CHAPTERS.map((chapter, i) => (
          <article key={chapter.word} data-lit="true" className="chapter mx-auto flex w-full max-w-[640px] flex-col items-center gap-6 md:gap-12">
            <h2 className="type-chapter chapter-title">
              <span aria-hidden="true" className="text-bright">
                {chapter.word}
              </span>
              {chapter.word}
            </h2>
            <div className="flex w-full flex-col gap-4">
              <div className="relative aspect-[3/2] w-full rounded-lg shadow-glow-blue-s md:aspect-[8/5] md:shadow-glow-blue-m">
                <Image
                  src={chapter.image}
                  alt={chapter.alt}
                  fill
                  sizes="(min-width: 672px) 640px, calc(100vw - 32px)"
                  className="rounded-lg object-cover"
                />
              </div>
              <div className="type-micro flex items-start justify-between gap-3">
                <p className="max-w-[280px] text-soft md:max-w-[460px]">{chapter.caption}</p>
                <p className="text-dim">{String(i + 1).padStart(2, "0")}</p>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
