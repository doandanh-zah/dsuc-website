import Image from "next/image";
import type { ComponentType } from "react";
import { AwardIcon, CalendarIcon, ExternalLinkIcon, type IconProps } from "@/components/ui/icons";
import { EXTERNAL_LINK_PROPS, externalUrl } from "@/lib/links";

type Card = {
  href: "/events" | "/hackathon";
  link: "events" | "hackathon";
  eyebrow: string;
  title: string;
  body: string;
  image: string;
  Icon: ComponentType<IconProps>;
};

const CARDS: Card[] = [
  {
    href: "/events",
    link: "events",
    eyebrow: "Event",
    title: "Sự kiện của DSUC",
    body: "Meetup, workshop, buildathon. Đăng ký trên Luma.",
    image: "/images/home/event.jpg",
    Icon: CalendarIcon,
  },
  {
    href: "/hackathon",
    link: "hackathon",
    eyebrow: "Hackathon",
    title: "Bounty & hackathon",
    body: "Nhận việc thật, có thưởng, qua Superteam Earn.",
    image: "/images/home/hackathon.jpg",
    Icon: AwardIcon,
  },
];

/** "luma.com/superteamdut" from the configured URL. */
function displayUrl(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");
}

/** Figma "4 · Event & Hackathon" (45:1316): two big links that leave the site (new tab). */
export function OutboundCards() {
  return (
    <section aria-label="Event và Hackathon" className="bg-bg px-4 pb-16 md:px-[120px] md:pb-[120px]">
      <ul className="mx-auto grid max-w-[1200px] gap-4 md:grid-cols-2 md:gap-6">
        {CARDS.map(({ href, link, eyebrow, title, body, image, Icon }) => (
          <li key={href} className="flex">
            <a
              href={href}
              {...EXTERNAL_LINK_PROPS}
              className="group relative isolate flex w-full flex-col items-start gap-4 overflow-hidden rounded-xl border border-line p-5 shadow-glow-blue-s transition-[border-color,box-shadow] duration-200 hover:border-accent hover:shadow-glow-blue-m md:p-8"
            >
              <Image
                src={image}
                alt=""
                fill
                sizes="(min-width: 768px) 50vw, 100vw"
                className="-z-20 object-cover transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:transition-none"
              />
              <span aria-hidden="true" className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(0,0,0,0.55)_0%,rgba(0,0,0,0.92)_100%)]" />
              <span className="flex w-full items-center justify-between">
                <span className="type-micro flex items-center gap-2 text-[var(--accent-text)]">
                  <Icon />
                  {eyebrow}
                </span>
                <span aria-hidden="true" className="flex rounded-md border border-line bg-overlay p-2 text-fg group-hover:text-accent">
                  <ExternalLinkIcon />
                </span>
              </span>
              <span aria-hidden="true" className="h-16 md:h-[120px]" />
              <span className="type-display-s text-fg">{title}</span>
              <span className="type-body-m text-soft">{body}</span>
              <span className="type-code text-link">{displayUrl(externalUrl(link))}</span>
              <span className="sr-only">(mở tab mới)</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
