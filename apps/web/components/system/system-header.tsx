"use client";

import { useRef, useState } from "react";
import { useDomainHost, useDomainPort } from "@/components/site/use-domain-host";
import { LocaleToggle } from "@/components/site/locale-toggle";
import { Logo } from "@/components/site/logo";
import { LoginControl } from "@/components/site/login-control";
import { SiteMenu } from "@/components/site/site-menu";
import { UserChip } from "@/components/site/user-chip";
import { buttonClass } from "@/components/ui/button";
import { ExternalLinkIcon, MenuIcon } from "@/components/ui/icons";
import { publicSiteHref } from "@/lib/admin-url";
import { useSession } from "@/lib/auth/session";
import { useLocale } from "@/lib/i18n";
import { getCommonCopy, getMemberNav } from "@/lib/i18n/common";
import { EXTERNAL_LINK_PROPS } from "@/lib/links";

/** System frames 77:5 / 77:52 / 77:81 / 77:124: existing navigation, with the mobile logo on the left. */
export function SystemHeader() {
  const hostname = useDomainHost();
  const port = useDomainPort();
  const { locale } = useLocale();
  const copy = getCommonCopy(locale);
  const links = getMemberNav(locale).filter((link) => link.href !== "/profile").map((link) => ({
    ...link, href: link.external ? link.href : publicSiteHref(link.href, hostname, port),
  }));
  const session = useSession();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <header className="relative z-20 grid min-h-[121px] grid-cols-[auto_1fr_auto_auto] items-center gap-3 border-b border-line-subtle bg-overlay px-4 py-[10px] backdrop-blur-[9px] lg:min-h-[75px] lg:grid-cols-[1fr_auto_1fr] lg:gap-6 lg:px-8 lg:py-4">
        <nav aria-label={copy.navAria} className="hidden lg:col-start-1 lg:row-start-1 lg:block">
          <ul className="flex items-center gap-6">
            {links.map((link) => (
              <li key={link.href}>
                <a href={link.href} {...(link.external ? EXTERNAL_LINK_PROPS : {})} className="type-micro inline-flex items-center gap-1.5 text-soft transition-colors hover:text-accent">
                  {link.label}
                  {link.external && <><ExternalLinkIcon size={12} /><span className="sr-only">{copy.newTabSr}</span></>}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="col-start-1 row-start-1 lg:col-start-2"><Logo href={publicSiteHref("/", hostname, port)} /></div>
        <div className="col-start-3 row-start-1 flex items-center gap-3 justify-self-end">
          <LocaleToggle className="max-lg:hidden" />
          {session.authenticated ? <UserChip active showRole={false} className="max-lg:[&>button]:border-0 max-lg:[&>button]:bg-transparent max-lg:[&>button]:p-0 max-lg:[&>button>svg]:hidden" /> : <LoginControl compact size="s" />}
        </div>
        <button type="button" aria-label={copy.menuLabel} aria-haspopup="dialog" aria-expanded={open} aria-controls="site-menu" className={buttonClass("secondary", "s", "col-start-4 row-start-1 !p-2 lg:hidden")} onClick={() => { dialogRef.current?.showModal(); setOpen(true); }}><MenuIcon size={18} /></button>
      </header>
      <SiteMenu dialogRef={dialogRef} onOpenChange={setOpen} links={links} homeHref={publicSiteHref("/", hostname, port)} profileHref={publicSiteHref("/profile", hostname, port)} />
    </>
  );
}
