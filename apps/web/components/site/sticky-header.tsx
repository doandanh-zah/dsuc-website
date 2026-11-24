"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { LocaleToggle } from "@/components/site/locale-toggle";
import { LoginControl } from "@/components/site/login-control";
import { Logo } from "@/components/site/logo";
import { SiteMenu } from "@/components/site/site-menu";
import { buttonClass } from "@/components/ui/button";
import { MenuIcon } from "@/components/ui/icons";
import type { NavLink } from "@/lib/home/nav";
import { useLocale } from "@/lib/i18n";
import { getCommonCopy } from "@/lib/i18n/common";

/**
 * Floating header: Đăng nhập · logo · Locale + Menu. It appears once the element with
 * `afterId` (the hero) has scrolled out, so the hero keeps its own minimal header.
 */
export function StickyHeader({
  afterId,
  leading,
  menuLinks,
}: {
  afterId: string;
  /** Left slot; defaults to the login control. */
  leading?: ReactNode;
  /** Menu entries for signed-in pages; defaults to the landing's sections. */
  menuLinks?: NavLink[];
}) {
  const { locale } = useLocale();
  const copy = getCommonCopy(locale);
  const [shown, setShown] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const target = document.getElementById(afterId);
    if (!target) return;
    const observer = new IntersectionObserver(([entry]) => setShown(!entry.isIntersecting), {
      // Count the hero as gone when only its last 96px are left on screen.
      rootMargin: "-96px 0px 0px 0px",
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [afterId]);

  const openMenu = () => {
    dialogRef.current?.showModal();
    setMenuOpen(true);
  };
  const onOpenChange = useCallback((open: boolean) => setMenuOpen(open), []);

  return (
    <>
      <header
        inert={!shown}
        className={`pointer-events-none fixed inset-x-0 top-3 z-40 px-4 transition-[opacity,translate] duration-300 md:top-6 md:px-6 ${
          shown ? "translate-y-0 opacity-100" : "-translate-y-4 opacity-0"
        }`}
      >
        <div
          className={`mx-auto grid max-w-[1248px] grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-lg border border-line-subtle bg-overlay px-2 py-2 backdrop-blur-[9px] md:gap-6 md:px-6 md:py-[14px] ${
            shown ? "pointer-events-auto" : ""
          }`}
        >
          {leading ?? <LoginControl size="s" compact className="justify-self-start" />}
          <Logo />
          <div className="flex items-center gap-2 justify-self-end md:gap-3">
            <LocaleToggle className="max-md:hidden" />
            <button
              type="button"
              onClick={openMenu}
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              aria-controls="site-menu"
              aria-label={copy.menuLabel}
              className={buttonClass("secondary", "s", "max-md:px-[9px]")}
            >
              <span className="max-md:hidden">{copy.menuLabel}</span>
              <MenuIcon size={16} />
            </button>
          </div>
        </div>
      </header>
      <SiteMenu dialogRef={dialogRef} onOpenChange={onOpenChange} links={menuLinks} />
    </>
  );
}
