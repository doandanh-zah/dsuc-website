"use client";

import Link from "next/link";
import { Suspense } from "react";
import { AcademySection } from "@/components/home/academy-section";
import { FeaturedMembers } from "@/components/home/featured-members";
import { HomeHero } from "@/components/home/home-hero";
import { OutboundCards } from "@/components/home/outbound-cards";
import { SeaSection } from "@/components/landing/sea-section";
import { useMemberHomeNav } from "@/components/landing/home-content";
import { HomePartners, HomeStats } from "@/components/landing/home-sections";
import { LoginIntent } from "@/components/site/login-intent";
import { SiteFooter } from "@/components/site/site-footer";
import { StickyHeader } from "@/components/site/sticky-header";
import { buttonClass } from "@/components/ui/button";
import { SECTION_IDS } from "@/lib/landing/nav";

const HERO_ID = "home";

/** HOME for signed-in users (Figma "HOME · Desktop" 45:2 / "HOME · Mobile" 45:1395). Same URL as the landing. */
export function SignedInHome() {
  const memberNav = useMemberHomeNav();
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
        <HomeStats id={SECTION_IDS.impact} />
        <AcademySection id="academy" />
        <FeaturedMembers id="member-noi-bat" />
        <OutboundCards />
        <HomePartners id={SECTION_IDS.partners} />
      </main>
      <SiteFooter navLinks={memberNav} />
    </>
  );
}
