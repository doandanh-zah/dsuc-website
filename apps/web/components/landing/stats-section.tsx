"use client";

import Image from "next/image";
import type { CSSProperties } from "react";
import type { SiteStat } from "@/lib/api/types";
import { useLocale } from "@/lib/i18n";
import { getLandingCopy } from "@/lib/i18n/landing";

/**
 * "Tác động": the stats the board entered in Admin. Renders nothing without at least
 * one visible row. One row of cells on desktop, a two-column grid on mobile.
 */
export function StatsSection({ id, stats }: { id: string; stats: SiteStat[] }) {
  const { locale } = useLocale();
  if (stats.length === 0) return null;
  const copy = getLandingCopy(locale).stats;

  return (
    <section
      id={id}
      aria-labelledby="impact-title"
      className="relative flex flex-col items-center gap-6 overflow-clip px-4 pt-20 pb-16 md:gap-0 md:px-10 md:pt-[120px] md:pb-40"
      style={{ backgroundImage: "var(--gradient-impact)" }}
    >
      <h2 id="impact-title" className="type-display-l text-center text-fg">
        {copy.title}
      </h2>
      <p className="type-body-l max-w-[760px] text-center text-soft md:mt-5">
        {copy.description}
      </p>

      {/* Decorative outline of Viet Nam with Hoàng Sa and Trường Sa; the yellow dot is Đà Nẵng. */}
      <div aria-hidden="true" className="relative aspect-[512/560] w-full max-w-[358px] md:mt-20 md:max-w-[512px]">
        <Image src="/images/map-vietnam.svg" alt="" fill unoptimized className="object-contain" />
        <span className="type-micro absolute top-[43.4%] left-[42%] -translate-y-1/2 whitespace-nowrap text-accent">
          {copy.cityLabel}
        </span>
      </div>

      <dl
        className="grid w-full max-w-[1200px] grid-cols-2 gap-x-4 gap-y-8 md:mt-[60px] md:grid-cols-[repeat(var(--cols),minmax(0,1fr))]"
        style={{ "--cols": stats.length } as CSSProperties}
      >
        {stats.map((stat) => (
          <div key={stat.id} className="flex flex-col items-center gap-2 text-center text-fg md:gap-3">
            <dt className="type-micro order-2">
              {locale === "en" ? stat.label_en?.trim() || stat.label_vi : stat.label_vi}
            </dt>
            <dd className="type-stat order-1 max-w-full break-words">{stat.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
