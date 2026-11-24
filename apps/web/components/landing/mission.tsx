"use client";

import { useEffect, useMemo, useRef } from "react";
import { useLocale } from "@/lib/i18n";
import { getLandingCopy } from "@/lib/i18n/landing";
import { litWords, revealProgress } from "@/lib/landing/reveal";

/**
 * The mission statement lights up word by word, from ghost to white, as it scrolls
 * through the viewport. Without JavaScript, and with reduced motion, it is simply white.
 */
export function Mission({ id }: { id: string }) {
  const { locale } = useLocale();
  const copy = getLandingCopy(locale).mission;
  const words = useMemo(() => copy.statement.split(" "), [copy.statement]);
  const textRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const text = textRef.current;
    if (!text || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const spans = Array.from(text.querySelectorAll<HTMLElement>(".reveal-word"));

    let lit = -1;
    let raf = 0;
    const paint = () => {
      raf = 0;
      const next = litWords(revealProgress(text.getBoundingClientRect(), window.innerHeight), spans.length);
      if (next === lit) return;
      spans.forEach((word, i) => {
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
      spans.forEach((word) => (word.style.color = ""));
    };
  }, [words]);

  return (
    <section id={id} aria-label={copy.aria} className="relative overflow-clip bg-bg px-5 py-20 md:px-10 md:py-40 xl:px-40">
      <div
        aria-hidden="true"
        className="halo top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2"
        style={{ width: "calc(420px + 780 * var(--fluid))", height: "calc(320px + 300 * var(--fluid))" }}
      />
      <p ref={textRef} className="type-mission relative mx-auto max-w-[1120px] text-center text-fg">
        {words.map((word, i) => (
          <span key={i} className="reveal-word">
            {word}
            {i < words.length - 1 ? " " : ""}
          </span>
        ))}
      </p>
    </section>
  );
}
