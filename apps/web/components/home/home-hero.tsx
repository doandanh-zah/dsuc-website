"use client";

import Image from "next/image";
import Link from "next/link";
import { DaNangClock } from "@/components/landing/clock";
import { ApplyButton } from "@/components/site/apply-button";
import { LocaleToggle } from "@/components/site/locale-toggle";
import { UserChip } from "@/components/site/user-chip";
import { buttonClass } from "@/components/ui/button";
import { ExternalLinkIcon } from "@/components/ui/icons";
import { useMe } from "@/lib/api/use-me";
import { useLocale } from "@/lib/i18n";
import { getCommonCopy } from "@/lib/i18n/common";
import { getHomeCopy } from "@/lib/i18n/home";
import { getLandingCopy } from "@/lib/i18n/landing";
import { EXTERNAL_LINK_PROPS } from "@/lib/links";
import { shortGreetingName } from "@/lib/members/labels";
import { useMemberHomeNav } from "@/components/landing/home-content";

const rule = "h-px min-w-0 flex-1 bg-line";

/** Vertical mono nav on the left of the hero (desktop only). "Trang chủ" is the current page. */
function MemberNav({ className = "" }: { className?: string }) {
  const { locale } = useLocale();
  const common = getCommonCopy(locale);
  const memberNav = useMemberHomeNav();
  const item = "type-micro inline-flex items-center gap-1.5 transition-colors hover:text-accent";
  return (
    <div className={`flex flex-col items-start gap-4 ${className}`}>
      <nav aria-label={common.navAria}>
        <ul className="flex flex-col items-start gap-[10px]">
          {memberNav.map((link) => (
            <li key={link.href} className="flex">
              {link.external ? (
                <a href={link.href} {...EXTERNAL_LINK_PROPS} className={`${item} text-soft`}>
                  {link.label}
                  <ExternalLinkIcon size={12} className="text-dim" />
                  <span className="sr-only">{common.newTabSr}</span>
                </a>
              ) : link.href.startsWith("#") ? (
                <a href={link.href} className={`${item} text-soft`}>
                  {link.label}
                </a>
              ) : (
                <Link
                  href={link.href}
                  aria-current={link.href === "/" ? "page" : undefined}
                  className={`${item} ${link.href === "/" ? "text-fg" : "text-soft"}`}
                >
                  {link.label}
                </Link>
              )}
            </li>
          ))}
        </ul>
      </nav>
      <LocaleToggle />
    </div>
  );
}

/** Figma "1 · Hero (đã đăng nhập)" (45:3): the guest hero with a greeting, the user chip and member nav. */
export function HomeHero({ id }: { id: string }) {
  const { me, loading } = useMe();
  const { locale } = useLocale();
  const common = getCommonCopy(locale);
  const copy = getHomeCopy(locale).hero;
  const landingHero = getLandingCopy(locale).hero;
  const name = shortGreetingName(me, copy.guestFallbackName);

  return (
    <section
      id={id}
      aria-labelledby="home-title"
      className="relative isolate flex min-h-[max(100svh,620px)] flex-col overflow-hidden bg-bg px-4 pt-5 pb-6 md:px-8 md:pt-7 md:pb-7"
    >
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        <div className="dot-grid" />
        <div
          className="halo top-[46%] left-1/2 -translate-x-1/2 -translate-y-1/2"
          style={{ width: "calc(520px + 580 * var(--fluid))", height: "calc(480px + 240 * var(--fluid))" }}
        />
        <div
          className="halo left-1/2 w-[120vw] -translate-x-1/2"
          style={{
            background: "var(--gradient-horizon)",
            height: "calc(280px + 140 * var(--fluid))",
            bottom: "calc(-140px - 80 * var(--fluid))",
          }}
        />
        <div className="absolute inset-x-0 bottom-0 h-[1.5px]" style={{ background: "var(--gradient-horizon-line)" }} />
      </div>

      <div className="flex items-center gap-3 md:gap-6">
        <span aria-hidden="true" className={rule} />
        <Link
          href="/"
          aria-label={common.logoAria}
          className="inline-flex min-w-0 max-w-full items-center gap-2"
        >
          <Image src="/dsuc-mark.png" alt="" width={26} height={26} className="size-[22px] shrink-0 object-contain sm:size-[26px]" />
          <span className="font-brand text-center text-[13px] leading-tight font-bold tracking-[0.01em] text-fg sm:text-[16px] sm:tracking-[0.02em] md:text-[19px] md:leading-none md:tracking-[0.04em]">
            DUT Superteam University Club
          </span>
        </Link>
        <span aria-hidden="true" className={rule} />
      </div>

      <div className="mt-[26px] flex justify-end">
        <UserChip />
      </div>

      <div className="relative flex flex-1 flex-col items-center justify-center pb-10 md:pb-12">
        <MemberNav className="absolute top-1/2 left-0 -translate-y-1/2 max-lg:hidden" />
        <h1
          id="home-title"
          className={`type-h1 max-w-[340px] text-center text-fg transition-opacity duration-300 md:max-w-[760px] ${
            loading ? "opacity-0" : "opacity-100"
          }`}
        >
          <span className="block">{copy.greeting(name)}</span>
          <span className="block">{copy.prompt}</span>
        </h1>
        <DaNangClock className="mt-5 lg:absolute lg:top-1/2 lg:right-0 lg:mt-0 lg:-translate-y-[calc(50%+38px)]" />
      </div>

      <div className="grid grid-cols-2 items-center gap-x-3 gap-y-4 md:flex md:gap-6">
        <Link href="/profile" className={buttonClass("secondary", "m", "max-md:order-2 max-md:justify-start")}>
          {copy.myProfile}
        </Link>
        <span aria-hidden="true" className={`${rule} max-md:hidden`} />
        <p className="text-center text-[13px] leading-[1.3] font-medium text-soft uppercase max-md:order-1 max-md:col-span-2 md:w-[520px] md:max-w-[46vw]">
          {landingHero.subtitleLead}
          <span className="max-md:hidden">{landingHero.subtitleTail}</span>
        </p>
        <span aria-hidden="true" className={`${rule} max-md:hidden`} />
        <ApplyButton className="max-md:order-3 max-md:justify-start" />
      </div>
    </section>
  );
}
