"use client";

import Link from "next/link";
import { ExternalLinkIcon } from "@/components/ui/icons";
import type { NavLink } from "@/lib/home/nav";
import { useSectionLinks } from "@/components/landing/home-content";
import { OUTBOUND_NAV } from "@/lib/landing/nav";
import { EXTERNAL_LINK_PROPS, SOCIAL_LINKS } from "@/lib/links";

/** Vertical mono nav on the left of the hero (desktop only). */
export function HeroNav({ className = "" }: { className?: string }) {
  const links = useSectionLinks();
  const item = "type-micro inline-flex items-center gap-1.5 text-soft transition-colors hover:text-accent";
  return (
    <nav aria-label="Mục lục" className={className}>
      <ul className="flex flex-col items-start gap-[10px]">
        {links.map((link) => (
          <li key={link.id} className="flex">
            <a href={`#${link.id}`} className={item}>
              {link.label}
            </a>
          </li>
        ))}
        {OUTBOUND_NAV.map((link) => (
          <li key={link.href} className="flex">
            <a href={link.href} {...EXTERNAL_LINK_PROPS} className={item}>
              {link.label}
              <ExternalLinkIcon size={12} className="text-dim" />
              <span className="sr-only">(mở tab mới)</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const footerHeading = "type-micro text-dim";
const footerItem = "type-body-s inline-flex items-center gap-1.5 text-fg transition-colors hover:text-accent";

/** The two link columns of the footer card. */
export function FooterNav({ className = "", navLinks }: { className?: string; navLinks?: NavLink[] }) {
  const links = useSectionLinks();
  const resources = [
    ...OUTBOUND_NAV.map((l) => ({ href: l.href as string, label: l.footerLabel })),
    { href: SOCIAL_LINKS.fanpage, label: "Fanpage" },
    { href: SOCIAL_LINKS.x, label: "X" },
  ];
  return (
    <div className={`flex gap-8 md:gap-16 ${className}`}>
      <nav aria-label="Điều hướng cuối trang" className="w-[140px] md:w-auto">
        <p className={footerHeading}>Điều hướng</p>
        <ul className="mt-[10px] flex flex-col items-start gap-[10px]">
          {navLinks
            ? navLinks
                .filter((link) => !link.external)
                .map((link) => (
                  <li key={link.href} className="flex">
                    <Link href={link.href} className={footerItem}>
                      {link.label}
                    </Link>
                  </li>
                ))
            : links.map((link) => (
                <li key={link.id} className="flex">
                  <a href={`#${link.id}`} className={footerItem}>
                    {link.label}
                  </a>
                </li>
              ))}
        </ul>
      </nav>
      <nav aria-label="Tài nguyên">
        <p className={footerHeading}>Tài nguyên</p>
        <ul className="mt-[10px] flex flex-col items-start gap-[10px]">
          {resources.map((link) => (
            <li key={link.href} className="flex">
              <a href={link.href} {...EXTERNAL_LINK_PROPS} className={footerItem}>
                {link.label}
                <ExternalLinkIcon size={12} className="text-dim" />
                <span className="sr-only">(mở tab mới)</span>
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
