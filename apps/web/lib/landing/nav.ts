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

export function sectionLinks(show: { stats: boolean; partners: boolean }): SectionLink[] {
  const links: (SectionLink | false)[] = [
    { id: SECTION_IDS.about, label: "Về DSUC" },
    { id: SECTION_IDS.mission, label: "Sứ mệnh" },
    show.stats && { id: SECTION_IDS.impact, label: "Tác động" },
    { id: SECTION_IDS.activities, label: "Hoạt động" },
    show.partners && { id: SECTION_IDS.partners, label: "Đối tác" },
    { id: SECTION_IDS.faq, label: "Hỏi đáp" },
  ];
  return links.filter((l): l is SectionLink => l !== false);
}

/** Links that leave the site, through the /events and /hackathon redirects. */
export const OUTBOUND_NAV: { href: "/events" | "/hackathon"; label: string; footerLabel: string }[] = [
  { href: "/events", label: "Event", footerLabel: "Event · Luma" },
  { href: "/hackathon", label: "Hackathon", footerLabel: "Hackathon · Earn" },
];
