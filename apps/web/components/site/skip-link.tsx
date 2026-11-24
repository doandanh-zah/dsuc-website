"use client";

import type { MouseEvent } from "react";
import { useLocale } from "@/lib/i18n";

/** Id given to the page's <main> when the skip link moves focus there. */
const TARGET_ID = "noi-dung";

/**
 * "Bỏ qua tới nội dung" / "Skip to content": first focusable element of every page,
 * visible only on keyboard focus. Pages render their own <main>, so the link finds it
 * on click instead of relying on a fixed id.
 */
export function SkipLink() {
  const { locale } = useLocale();
  function onClick(event: MouseEvent<HTMLAnchorElement>) {
    const main = document.querySelector<HTMLElement>("main");
    if (!main) return;
    event.preventDefault();
    if (!main.id) main.id = TARGET_ID;
    if (!main.hasAttribute("tabindex")) main.setAttribute("tabindex", "-1");
    main.focus({ preventScroll: true });
    main.scrollIntoView({ block: "start" });
  }

  return (
    <a href={`#${TARGET_ID}`} onClick={onClick} className="skip-link type-label">
      {locale === "en" ? "Skip to content" : "Bỏ qua tới nội dung"}
    </a>
  );
}
