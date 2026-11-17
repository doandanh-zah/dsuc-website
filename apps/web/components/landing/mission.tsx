"use client";

import { useEffect, useRef } from "react";
import { litWords, revealProgress } from "@/lib/landing/reveal";

const MISSION =
  "CLB sinh viên Solana của Đại học Bách khoa – Đại học Đà Nẵng, nơi sinh viên học, build và ship sản phẩm thật, rồi cùng nhau đi xa hơn.";
const WORDS = MISSION.split(" ");

/**
 * The mission statement lights up word by word, from ghost to white, as it scrolls
 * through the viewport. Without JavaScript, and with reduced motion, it is simply white.
 */
export function Mission({ id }: { id: string }) {
  const textRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const text = textRef.current;
    if (!text || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const words = Array.from(text.querySelectorAll<HTMLElement>(".reveal-word"));

    let lit = -1;
    let raf = 0;
    const paint = () => {
      raf = 0;
      const next = litWords(revealProgress(text.getBoundingClientRect(), window.innerHeight), words.length);
      if (next === lit) return;
      words.forEach((word, i) => {
        word.style.color = i < next ? "" : "var(--ghost)";
      });
      lit = next;
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(paint);
    };

    paint();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      words.forEach((word) => (word.style.color = ""));
    };
  }, []);

  return (
    <section id={id} aria-label="Sứ mệnh" className="relative overflow-clip bg-bg px-5 py-20 md:px-10 md:py-40 xl:px-40">
      <div
        aria-hidden="true"
        className="halo top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
        style={{ width: "calc(420px + 780 * var(--fluid))", height: "calc(320px + 300 * var(--fluid))" }}
      />
      <p ref={textRef} className="type-mission relative mx-auto max-w-[1120px] text-center text-fg">
        {WORDS.map((word, i) => (
          <span key={i} className="reveal-word">
            {word}
            {i < WORDS.length - 1 ? " " : ""}
          </span>
        ))}
      </p>
    </section>
  );
}
