"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { Logo } from "@/components/site/logo";
import { SiteMenu } from "@/components/site/site-menu";
import { UserChip } from "@/components/site/user-chip";
import { buttonClass } from "@/components/ui/button";
import { ExternalLinkIcon, MenuIcon } from "@/components/ui/icons";
import { MEMBER_NAV } from "@/lib/home/nav";
import { EXTERNAL_LINK_PROPS } from "@/lib/links";

/** Nav in the header: "Hồ sơ của tôi" lives in the user chip instead (Figma 49:915). */
const HEADER_NAV = MEMBER_NAV.filter((l) => l.href !== "/profile");

/**
 * Figma "App header" (49:915) for signed-in pages: mono nav · logo · user chip.
 * Under 1024px the nav moves into the site menu.
 */
export function AppHeader() {
  const pathname = usePathname();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const onOpenChange = useCallback((open: boolean) => setMenuOpen(open), []);
  const item = "type-micro inline-flex items-center gap-1.5 transition-colors hover:text-accent";

  return (
    <>
      <header className="sticky top-0 z-40 grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-line-subtle bg-overlay px-4 py-3 backdrop-blur-[9px] md:gap-6 md:px-8 md:py-4">
        <nav aria-label="Điều hướng" className="justify-self-start">
          <ul className="flex items-center gap-6 max-lg:hidden">
            {HEADER_NAV.map((link) => {
              const current = link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);
              return (
                <li key={link.href} className="flex">
                  {link.external ? (
                    <a href={link.href} {...EXTERNAL_LINK_PROPS} className={`${item} text-soft`}>
                      {link.label}
                      <ExternalLinkIcon size={12} className="text-dim" />
                      <span className="sr-only">(mở tab mới)</span>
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
            aria-label="Menu"
            className={buttonClass("secondary", "s", "px-[9px] lg:hidden")}
          >
            <MenuIcon size={16} />
          </button>
        </nav>
        <Logo />
        <UserChip className="justify-self-end" active={pathname.startsWith("/profile")} showRole={false} />
      </header>
      <SiteMenu dialogRef={dialogRef} onOpenChange={onOpenChange} links={MEMBER_NAV} />
    </>
  );
}
