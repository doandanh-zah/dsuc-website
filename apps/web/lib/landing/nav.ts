import { getCommonCopy } from "@/lib/i18n/common";
import { getLandingCopy } from "@/lib/i18n/landing";
import type { Locale } from "@/lib/i18n/types";

export type SectionLink = { id: string; label: string };

/** In-page anchors. `impact` and `partners` only exist while their section has data. */
export const SECTION_IDS = {
  about: "ve-dsuc",
  mission: "su-menh",
  impact: "tac-dong",
  activities: "hoat-dong",
  partners: "doi-tac",
  faq: "hoi-dap",
} as const;

export function sectionLinks(show: { stats: boolean; partners: boolean }, locale: Locale = "vi"): SectionLink[] {
  const s = getLandingCopy(locale).sections;
  const links: (SectionLink | false)[] = [
    { id: SECTION_IDS.about, label: s.about },
    { id: SECTION_IDS.mission, label: s.mission },
    show.stats && { id: SECTION_IDS.impact, label: s.impact },
    { id: SECTION_IDS.activities, label: s.activities },
    show.partners && { id: SECTION_IDS.partners, label: s.partners },
    { id: SECTION_IDS.faq, label: s.faq },
  ];
  return links.filter((l): l is SectionLink => l !== false);
}

/** Links that leave the site, through the /events and /hackathon redirects. */
export const OUTBOUND_NAV: { href: "/events" | "/hackathon"; label: string; footerLabel: string }[] = [
  { href: "/events", label: "Event", footerLabel: "Event · Luma" },
  { href: "/hackathon", label: "Hackathon", footerLabel: "Hackathon · Earn" },
];

export function getOutboundNav(locale: Locale): { href: "/events" | "/hackathon"; label: string; footerLabel: string }[] {
  const n = getCommonCopy(locale).nav;
  return [
    { href: "/events", label: n.event, footerLabel: n.eventFooter },
    { href: "/hackathon", label: n.hackathon, footerLabel: n.hackathonFooter },
  ];
}
