"use client";

import Link from "next/link";
import { useEffect, type MouseEvent, type RefObject } from "react";
import { ApplyButton } from "@/components/site/apply-button";
import { LocaleToggle } from "@/components/site/locale-toggle";
import { LoginControl } from "@/components/site/login-control";
import { Logo } from "@/components/site/logo";
import { Button } from "@/components/ui/button";
import { CloseIcon, ExternalLinkIcon } from "@/components/ui/icons";
import { useSectionLinks } from "@/components/landing/home-content";
import type { NavLink } from "@/lib/home/nav";
import { useLocale } from "@/lib/i18n";
import { getCommonCopy } from "@/lib/i18n/common";
import { getOutboundNav } from "@/lib/landing/nav";
import { EXTERNAL_LINK_PROPS, SOCIAL_LINKS } from "@/lib/links";

const rowClass =
  "type-label flex items-center justify-between gap-3 border-b border-line-subtle py-4 text-soft transition-colors hover:text-fg";

/**
 * Site menu as a modal <dialog>: the browser traps focus inside it, closes it on Esc
 * and gives focus back to the button that opened it. Page scroll is locked in CSS.
 */
export function SiteMenu({
  dialogRef,
  onOpenChange,
  links: appLinks,
  homeHref = "/",
  profileHref = "/profile",
}: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  onOpenChange: (open: boolean) => void;
  /** Replaces the landing's section anchors and outbound links (signed-in pages). */
  links?: NavLink[];
  homeHref?: string;
  profileHref?: string;
}) {
  const { locale } = useLocale();
  const copy = getCommonCopy(locale);
  const links = useSectionLinks();
  const outbound = getOutboundNav(locale);
  const close = () => dialogRef.current?.close();

  // `close` fires for the button, Esc and link clicks alike.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const onClose = () => onOpenChange(false);
    dialog.addEventListener("close", onClose);
    return () => dialog.removeEventListener("close", onClose);
  }, [dialogRef, onOpenChange]);

  // A click on the backdrop lands on the <dialog> itself, not on its content.
  const onBackdrop = (e: MouseEvent<HTMLDialogElement>) => {
    if (e.target === e.currentTarget) close();
  };

  return (
    <dialog ref={dialogRef} id="site-menu" aria-label={copy.menuLabel} className="site-menu" onClick={onBackdrop}>
      <div className="flex h-full flex-col overflow-y-auto px-4 py-3 md:px-8 md:py-6">
        <div className="flex items-center justify-between gap-4 py-2">
          <Logo href={homeHref} />
          <Button variant="secondary" size="s" onClick={close} autoFocus icon={<CloseIcon size={16} />}>
            {copy.close}
          </Button>
        </div>

        <nav aria-label={copy.navAria} className="mt-6 flex flex-col">
          {appLinks?.map((link) =>
            link.external ? (
              <a key={link.href} href={link.href} {...EXTERNAL_LINK_PROPS} onClick={close} className={rowClass}>
                {link.label}
                <ExternalLinkIcon size={14} className="text-dim" />
              </a>
            ) : link.href.startsWith("#") ? (
              <a key={link.href} href={link.href} onClick={close} className={rowClass}>
                {link.label}
              </a>
            ) : (
              <Link key={link.href} href={link.href} onClick={close} className={rowClass}>
                {link.label}
              </Link>
            ),
          )}
          {!appLinks && links.map((link) => (
            <a key={link.id} href={`#${link.id}`} onClick={close} className={rowClass}>
              {link.label}
            </a>
          ))}
          {!appLinks && outbound.map((link) => (
            <a key={link.href} href={link.href} {...EXTERNAL_LINK_PROPS} onClick={close} className={rowClass}>
              {link.label}
              <ExternalLinkIcon size={14} className="text-dim" />
            </a>
          ))}
          <a href={SOCIAL_LINKS.fanpage} {...EXTERNAL_LINK_PROPS} onClick={close} className={rowClass}>
            Fanpage
            <ExternalLinkIcon size={14} className="text-dim" />
          </a>
          <a href={SOCIAL_LINKS.x} {...EXTERNAL_LINK_PROPS} onClick={close} className={rowClass}>
            X
            <ExternalLinkIcon size={14} className="text-dim" />
          </a>
        </nav>

        <div className="mt-auto flex flex-col gap-3 pt-8 pb-2">
          <div className="flex items-center justify-between gap-3 border-t border-line-subtle pt-4">
            <span className="type-micro text-dim">{copy.footer.languageLabel}</span>
            <LocaleToggle />
          </div>
          <LoginControl profileHref={profileHref} className="w-full [&>button]:flex-1" onNavigate={close} />
          <ApplyButton fullLabel className="w-full" />
        </div>
      </div>
    </dialog>
  );
}
