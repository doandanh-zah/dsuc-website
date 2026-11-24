"use client";

import Image from "next/image";
import { ApplyButton } from "@/components/site/apply-button";
import { LocaleToggle } from "@/components/site/locale-toggle";
import { Logo } from "@/components/site/logo";
import { GlobeIcon, XLogoIcon } from "@/components/ui/icons";
import { FooterNav } from "@/components/landing/section-nav";
import type { NavLink } from "@/lib/home/nav";
import { useLocale } from "@/lib/i18n";
import { getCommonCopy } from "@/lib/i18n/common";
import { EXTERNAL_LINK_PROPS, SOCIAL_LINKS } from "@/lib/links";

const COPYRIGHT_YEAR = 2026;

/** `navLinks` replaces the landing's section anchors in the "Điều hướng" column (signed-in pages). */
export function SiteFooter({ navLinks }: { navLinks?: NavLink[] } = {}) {
  const { locale } = useLocale();
  const copy = getCommonCopy(locale);
  const socials = [
    { href: SOCIAL_LINKS.x, label: copy.footer.xLabel, Icon: XLogoIcon },
    { href: SOCIAL_LINKS.fanpage, label: copy.footer.fanpageLabel, Icon: GlobeIcon },
  ];

  return (
    <footer className="relative overflow-clip bg-bg px-4 pt-6 md:px-8 md:pt-10">
      <div
        aria-hidden="true"
        className="halo left-1/2 -translate-x-1/2"
        style={{
          top: "calc(-120px - 100 * var(--fluid))",
          width: "calc(380px + 820 * var(--fluid))",
          height: "calc(260px + 200 * var(--fluid))",
        }}
      />

      <div className="relative isolate flex flex-col gap-6 overflow-clip rounded-xl border border-line px-5 py-7 shadow-glow-blue-s md:min-h-[620px] md:justify-between md:rounded-2xl md:px-[55px] md:pt-[55px] md:pb-5 md:shadow-glow-blue-m">
        {/* TEMPORARY illustration of Đà Nẵng (machine-made placeholder from the design file); replace with real artwork. */}
        <Image
          src="/images/danang-placeholder.jpg"
          alt=""
          fill
          sizes="(min-width: 768px) calc(100vw - 64px), calc(100vw - 32px)"
          className="-z-20 object-cover"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(0,0,0,0.9)_0%,rgba(0,0,0,0.55)_50%,rgba(0,0,0,0.9)_100%)] md:bg-[linear-gradient(180deg,rgba(0,0,0,0)_60%,rgba(0,0,0,0.85)_100%),linear-gradient(90deg,rgba(0,0,0,0.92)_0%,rgba(0,0,0,0.55)_55%,rgba(0,0,0,0.15)_100%)]"
        />

        <div className="flex max-w-[560px] flex-col items-start gap-6 md:gap-7">
          <Logo />
          <p className="type-slogan text-fg">{copy.footer.slogan}</p>
          <ul className="flex gap-[10px] md:gap-3">
            {socials.map(({ href, label, Icon }) => (
              <li key={href}>
                <a
                  href={href}
                  {...EXTERNAL_LINK_PROPS}
                  aria-label={`${label} ${copy.newTabSr}`}
                  title={label}
                  className="flex rounded-md border border-line bg-overlay p-[10px] text-fg transition-colors hover:border-accent hover:text-accent"
                >
                  <Icon />
                </a>
              </li>
            ))}
          </ul>
          <ApplyButton fullLabel className="max-md:w-full max-md:justify-start" />
        </div>

        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <FooterNav navLinks={navLinks} />
          <div className="flex flex-col items-start gap-3 md:items-end md:pb-[30px]">
            <LocaleToggle />
            <p className="type-micro text-soft md:text-right">
              © {COPYRIGHT_YEAR} DSUC ·<span className="max-md:hidden"> DUT Superteam University Club ·</span> {copy.footer.school}
            </p>
          </div>
        </div>
      </div>

      <div
        aria-hidden="true"
        className="overflow-hidden text-center"
        style={{ height: "calc(96px + 244 * var(--fluid))" }}
      >
        <p className="wordmark">DSUC</p>
      </div>
    </footer>
  );
}
