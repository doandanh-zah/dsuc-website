import type { Metadata } from "next";
import { Suspense } from "react";
import { Activities } from "@/components/landing/activities";
import { Chapters } from "@/components/landing/chapters";
import { AUTH_HINT_SCRIPT, GUEST_LANDING_ID, HomeGate } from "@/components/home/home-gate";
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
import { jsonLdScript, organizationJsonLd } from "@/lib/seo/organization";

const HERO_ID = "hero";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
  robots: { index: true, follow: true },
};

/** "/": the guest landing, or the member home once a signed-in session is ready (same URL). */
export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdScript(organizationJsonLd()) }} />
      <HomeContentProvider>
        <HomeGate
          guest={
            <div id={GUEST_LANDING_ID} data-guest-only className="contents" suppressHydrationWarning>
              <script dangerouslySetInnerHTML={{ __html: AUTH_HINT_SCRIPT }} />
              <Suspense fallback={null}>
                <LoginIntent />
              </Suspense>
              <StickyHeader afterId={HERO_ID} />
              <main id="noi-dung" tabIndex={-1} className="flex-1">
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
            </div>
          }
        />
      </HomeContentProvider>
    </>
  );
}
