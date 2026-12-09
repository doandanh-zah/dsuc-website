"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, useState } from "react";
import { LocaleToggle } from "@/components/site/locale-toggle";
import { Logo } from "@/components/site/logo";
import { SiteMenu } from "@/components/site/site-menu";
import { UserChip } from "@/components/site/user-chip";
import { buttonClass } from "@/components/ui/button";
import { ExternalLinkIcon, MenuIcon } from "@/components/ui/icons";
import { useMe } from "@/lib/api/use-me";
import { canAccessMeet } from "@/lib/auth/roles";
import { useLocale } from "@/lib/i18n";
import { getCommonCopy, getMemberNav } from "@/lib/i18n/common";
import { EXTERNAL_LINK_PROPS } from "@/lib/links";

/**
 * Figma "App header" (49:915) for signed-in pages: mono nav · logo · locale + user chip.
 * Under 1024px the nav and locale toggle move into the site menu.
 */
export function AppHeader() {
  const pathname = usePathname();
  const { locale } = useLocale();
  const { me } = useMe();
  const copy = getCommonCopy(locale);
  const memberNav = getMemberNav(locale, { meet: canAccessMeet(me) });
  const headerNav = memberNav.filter((l) => l.href !== "/profile");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const item = "type-micro inline-flex items-center gap-1.5 whitespace-nowrap transition-colors hover:text-accent";

  return (
    <>
      <header className="sticky top-0 z-40 grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-line-subtle bg-overlay px-4 py-3 backdrop-blur-[9px] md:gap-6 md:px-8 md:py-4">
        <nav aria-label={copy.navAria} className="justify-self-start">
          <ul className="flex items-center gap-6 max-lg:hidden">
            {headerNav.map((link) => {
              const current = link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);
              return (
                <li key={link.href} className="flex">
                  {link.external ? (
                    <a href={link.href} {...EXTERNAL_LINK_PROPS} className={`${item} text-soft`}>
                      {link.label}
                      <ExternalLinkIcon size={12} className="text-dim" />
                      <span className="sr-only">{copy.newTabSr}</span>
                    </a>
                  ) : (
                    <Link
                      href={link.href}
                      aria-current={current ? "page" : undefined}
                      className={`${item} ${current ? "text-fg" : "text-soft"}`}
                    >
                      {link.label}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            onClick={() => {
              dialogRef.current?.showModal();
              setMenuOpen(true);
            }}
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            aria-controls="site-menu"
            aria-label={copy.menuLabel}
            className={buttonClass("secondary", "s", "px-[9px] lg:hidden")}
          >
            <MenuIcon size={16} />
          </button>
        </nav>
        <Logo />
        <div className="flex items-center gap-3 justify-self-end">
          <LocaleToggle className="max-lg:hidden" />
          <UserChip active={pathname.startsWith("/profile")} showRole={false} />
        </div>
      </header>
      <SiteMenu dialogRef={dialogRef} onOpenChange={setMenuOpen} links={memberNav} />
    </>
  );
}
