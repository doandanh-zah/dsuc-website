import { Suspense } from "react";
import { Activities } from "@/components/landing/activities";
import { Chapters } from "@/components/landing/chapters";
import { Faq } from "@/components/landing/faq";
import { Hero } from "@/components/landing/hero";
import { HomeContentProvider } from "@/components/landing/home-content";
import { HomePartners, HomeStats } from "@/components/landing/home-sections";
import { Mission } from "@/components/landing/mission";
import { SeaSection } from "@/components/landing/sea-section";
import { LoginIntent } from "@/components/site/login-intent";
import { SiteFooter } from "@/components/site/site-footer";
import { StickyHeader } from "@/components/site/sticky-header";
import { SECTION_IDS } from "@/lib/landing/nav";

const HERO_ID = "hero";

// Guest landing. Signed-in users see it too until their own home page exists.
export default function Home() {
  return (
    <HomeContentProvider>
      <Suspense fallback={null}>
        <LoginIntent />
      </Suspense>
      <StickyHeader afterId={HERO_ID} />
      <main className="flex-1">
        <Hero id={HERO_ID} />
        <SeaSection id={SECTION_IDS.about} />
        <Mission id={SECTION_IDS.mission} />
        <Chapters />
        <HomeStats id={SECTION_IDS.impact} />
        <Activities id={SECTION_IDS.activities} />
        <HomePartners id={SECTION_IDS.partners} />
        <Faq id={SECTION_IDS.faq} />
      </main>
      <SiteFooter />
    </HomeContentProvider>
  );
}
