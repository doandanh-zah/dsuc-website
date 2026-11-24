"use client";

import Link from "next/link";
import { Suspense } from "react";
import { AcademySection } from "@/components/home/academy-section";
import { FeaturedMembers } from "@/components/home/featured-members";
import { HomeHero } from "@/components/home/home-hero";
import { OutboundCards } from "@/components/home/outbound-cards";
import { SeaSection } from "@/components/landing/sea-section";
import { LoginIntent } from "@/components/site/login-intent";
import { SiteFooter } from "@/components/site/site-footer";
import { StickyHeader } from "@/components/site/sticky-header";
import { buttonClass } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import { getMemberNav } from "@/lib/i18n/common";

const HERO_ID = "home";

/** HOME for signed-in users (Figma "HOME · Desktop" 45:2 / "HOME · Mobile" 45:1395). Same URL as the landing. */
export function SignedInHome() {
  const { locale } = useLocale();
  const memberNav = getMemberNav(locale);
  return (
    <>
      <Suspense fallback={null}>
        <LoginIntent />
      </Suspense>
      <StickyHeader
        afterId={HERO_ID}
        menuLinks={memberNav}
        leading={
          <Link href="/academy" className={buttonClass("secondary", "s", "justify-self-start")}>
            Academy
          </Link>
        }
      />
      <main className="flex-1">
        <HomeHero id={HERO_ID} />
        <SeaSection id="bien-diem-sang" />
        <AcademySection id="academy" />
        <FeaturedMembers id="member-noi-bat" />
        <OutboundCards />
      </main>
      <SiteFooter navLinks={memberNav} />
    </>
  );
}
