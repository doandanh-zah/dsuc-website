"use client";

import Link from "next/link";
import { MemberCard } from "@/components/members/member-card";
import { buttonClass } from "@/components/ui/button";
import { ArrowRightIcon } from "@/components/ui/icons";
import { HOME_PATHS, parseFeaturedMembers, type FeaturedMember } from "@/lib/api/home";
import { useApiData } from "@/lib/api/use-api-data";
import { useLocale } from "@/lib/i18n";
import { getHomeCopy } from "@/lib/i18n/home";

/** Below this many cards in a row there is nothing to scroll: the row just sits centred. */
const MIN_MARQUEE = 4;

// Figma "Khối spotlight" (45:930): DSUC blue from the top left fading to yellow light at the bottom right.
const SPOTLIGHT_BG =
  "radial-gradient(ellipse 62% 62% at 68% 77%, rgba(249,254,77,0.55) 0%, rgba(249,254,77,0.18) 35%, rgba(249,254,77,0) 70%), " +
  "linear-gradient(135deg, rgba(1,29,228,0.8) 14%, rgba(74,64,209,0.15) 50%, rgba(0,0,0,0) 86%), var(--surface)";

function CardRow({ members, reverse }: { members: FeaturedMember[]; reverse?: boolean }) {
  if (members.length < MIN_MARQUEE) {
    return (
      <ul className="flex flex-wrap justify-center gap-6 px-4">
        {members.map((m) => (
          <li key={m.id} className="flex">
            <MemberCard member={m} />
          </li>
        ))}
      </ul>
    );
  }
  // The second copy makes the loop seamless; it is hidden from assistive tech and from Tab.
  return (
    <div className="marquee">
      <div
        className="marquee-track"
        data-reverse={reverse ? "true" : undefined}
        style={{ ["--marquee-duration" as string]: `${members.length * 7}s` }}
      >
        {[false, true].map((copy) => (
          <ul key={String(copy)} aria-hidden={copy || undefined} className="flex shrink-0 gap-6 pr-6">
            {members.map((m) => (
              <li key={m.id} className="flex">
                <MemberCard member={m} tabbable={!copy} />
              </li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  );
}

/** Figma "3 · Member nổi bật" (45:929). Hidden when there are no featured members or the API fails. */
export function FeaturedMembers({ id }: { id: string }) {
  const { locale } = useLocale();
  const copy = getHomeCopy(locale).featured;
  const { data, loading } = useApiData(HOME_PATHS.featuredMembers, parseFeaturedMembers);
  const members = data ?? [];
  if (!loading && members.length === 0) return null;

  // Two rows; alternate so leads, members and mentors mix in both.
  const rows = members.length >= MIN_MARQUEE * 2 ? [members.filter((_, i) => i % 2 === 0), members.filter((_, i) => i % 2 === 1)] : [members];

  return (
    <section id={id} aria-labelledby="home-members-title" className="bg-bg px-4 pt-6 pb-16 md:px-8 md:pt-10 md:pb-[120px]">
      <div
        className="flex flex-col items-center gap-8 overflow-hidden rounded-xl border border-line-subtle py-12 md:gap-10 md:rounded-2xl md:py-20"
        style={{ background: SPOTLIGHT_BG }}
      >
        <div className="flex w-full min-w-0 flex-col items-center gap-4 text-center md:w-auto md:gap-10 md:px-4">
          <h2 id="home-members-title" className="type-display-l max-w-full break-words text-fg">
            {copy.title}
          </h2>
          <p className="type-body-l max-w-[640px] px-4 text-soft md:px-0">{copy.description}</p>
        </div>

        {loading ? (
          <div aria-busy="true" aria-label={copy.loadingAria} className="flex w-full justify-center gap-6 overflow-hidden px-4">
            {[0, 1, 2, 3, 4].map((i) => (
              <div key={i} className="h-[433px] w-[260px] shrink-0 animate-pulse rounded-xl bg-skeleton" />
            ))}
          </div>
        ) : (
          <div className="flex w-full flex-col gap-6 md:gap-10">
            {rows.map((row, i) => (
              <CardRow key={i} members={row} reverse={i === 1} />
            ))}
          </div>
        )}

        <Link href="/members" className={buttonClass("secondary", "m")}>
          {copy.viewAll}
          <ArrowRightIcon />
        </Link>
      </div>
    </section>
  );
}
