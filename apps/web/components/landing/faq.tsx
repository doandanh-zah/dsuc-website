"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { ChevronDownIcon, CloseIcon } from "@/components/ui/icons";
import { useLocale } from "@/lib/i18n";
import { getLandingCopy } from "@/lib/i18n/landing";
import { faqFocusTarget, toggleFaq, type FaqItem } from "@/lib/landing/faq";

/**
 * Accordion: every question is a button with aria-expanded, one answer open at a
 * time (the first by default). Arrow keys, Home and End move between questions.
 */
export function FaqList({ items, defaultOpenId }: { items?: FaqItem[]; defaultOpenId?: string | null }) {
  const { locale } = useLocale();
  const list = items ?? getLandingCopy(locale).faq.items;
  const [openId, setOpenId] = useState<string | null>(
    defaultOpenId === undefined ? (list[0]?.id ?? null) : defaultOpenId,
  );
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const target = faqFocusTarget(e.key, index, list.length);
    if (target === null) return;
    e.preventDefault();
    buttons.current[target]?.focus();
  };

  return (
    <div className="flex w-full flex-col gap-3 md:gap-4">
      {list.map((item, index) => {
        const open = item.id === openId;
        return (
          <div
            key={item.id}
            className={`rounded-lg border px-4 py-4 transition-[background-color,border-color,box-shadow] duration-200 md:px-6 md:py-[22px] ${
              open ? "border-blue-hover bg-surface shadow-glow-blue-s" : "border-line hover:border-soft"
            }`}
          >
            <h3>
              <button
                ref={(el) => {
                  buttons.current[index] = el;
                }}
                type="button"
                id={`faq-q-${item.id}`}
                aria-expanded={open}
                aria-controls={`faq-a-${item.id}`}
                onClick={() => setOpenId((current) => toggleFaq(current, item.id))}
                onKeyDown={(e) => onKeyDown(e, index)}
                className="type-body-l flex w-full items-center justify-between gap-4 rounded-sm text-left text-fg"
              >
                {item.question}
                {open ? <CloseIcon className="text-soft" /> : <ChevronDownIcon className="text-soft" />}
              </button>
            </h3>
            <div
              id={`faq-a-${item.id}`}
              role="region"
              aria-labelledby={`faq-q-${item.id}`}
              data-open={open}
              inert={!open}
              className="faq-panel"
            >
              <div>
                <p className="type-body-s md:type-body-m pt-3 text-soft md:pt-4">{item.answer}</p>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Faq({ id }: { id: string }) {
  const { locale } = useLocale();
  const copy = getLandingCopy(locale).faq;
  return (
    <section id={id} aria-labelledby="faq-title" className="cv-auto relative overflow-clip bg-bg px-4 py-16 md:py-[120px]">
      <div
        aria-hidden="true"
        className="halo halo-soft left-1/2 -translate-x-1/2"
        style={{
          top: "calc(20px + 40 * var(--fluid))",
          width: "calc(400px + 700 * var(--fluid))",
          height: "calc(360px + 280 * var(--fluid))",
        }}
      />
      <div className="relative mx-auto flex max-w-[768px] flex-col items-center gap-3 md:gap-14">
        <h2 id="faq-title" className="type-display-l text-center text-fg">
          <span className="lg:block lg:whitespace-nowrap">{copy.titleLine1}</span>
          <span className="lg:block lg:whitespace-nowrap">{copy.titleLine2}</span>
        </h2>
        <FaqList />
      </div>
    </section>
  );
}
