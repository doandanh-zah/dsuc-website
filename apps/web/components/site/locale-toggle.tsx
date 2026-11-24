"use client";

import { useLocale } from "@/lib/i18n/locale-provider";
import type { Locale } from "@/lib/i18n/types";

const OPTIONS: { code: Locale; label: string; title: string }[] = [
  { code: "vi", label: "VI", title: "Tiếng Việt" },
  { code: "en", label: "EN", title: "English" },
];

/**
 * Compact VI | EN locale switcher built strictly with DSUC surface/line/text tokens.
 * Intentionally non-accent so every screen keeps at most one primary yellow CTA.
 */
export function LocaleToggle({ className = "" }: { className?: string }) {
  const { locale, setLocale } = useLocale();

  return (
    <div
      role="group"
      aria-label={locale === "en" ? "Language" : "Ngôn ngữ"}
      className={`inline-flex shrink-0 items-center rounded-sm border border-line bg-surface p-0.5 ${className}`}
    >
      {OPTIONS.map((option) => {
        const active = locale === option.code;
        return (
          <button
            key={option.code}
            type="button"
            lang={option.code}
            title={option.title}
            aria-pressed={active}
            onClick={() => setLocale(option.code)}
            className={`type-micro cursor-pointer rounded-[4px] px-2 py-1 leading-none transition-colors ${
              active
                ? "bg-surface-selected text-fg"
                : "text-dim hover:text-fg"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
