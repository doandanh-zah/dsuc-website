"use client";

import { ApplyButton } from "@/components/site/apply-button";
import { LoginControl } from "@/components/site/login-control";
import { Logo } from "@/components/site/logo";
import { DaNangClock } from "@/components/landing/clock";
import { HeroNav } from "@/components/landing/section-nav";
import { useLocale } from "@/lib/i18n";
import { getLandingCopy } from "@/lib/i18n/landing";

const rule = "h-px min-w-0 flex-1 bg-line";

export function Hero({ id }: { id: string }) {
  const { locale } = useLocale();
  const copy = getLandingCopy(locale).hero;
  return (
    <section
      id={id}
      aria-labelledby="hero-title"
      className="relative isolate flex min-h-[max(100svh,620px)] flex-col overflow-hidden bg-bg px-4 pt-5 pb-6 md:px-8 md:pt-7 md:pb-7"
    >
      {/* Light: dot grid, halo behind the headline, horizon glow and line that lead into the sea. */}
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

      <div className="flex items-center gap-6">
        <span aria-hidden="true" className={rule} />
        <Logo />
        <span aria-hidden="true" className={rule} />
      </div>

      <div className="relative flex flex-1 flex-col items-center justify-center pt-[70px] pb-10 md:pt-0 md:pb-12">
        <HeroNav className="absolute top-1/2 left-0 -translate-y-1/2 max-lg:hidden" />
        <h1 id="hero-title" className="type-h1 max-w-[340px] text-center text-fg md:max-w-none">
          <span className="md:block">{copy.line1}</span>
          <span className="md:block">{copy.line2}</span>
        </h1>
        <DaNangClock className="mt-5 lg:absolute lg:top-1/2 lg:right-0 lg:mt-0 lg:-translate-y-[calc(50%+38px)]" />
      </div>

      <div className="grid grid-cols-2 items-center gap-x-3 gap-y-4 md:flex md:gap-6">
        <div className="flex max-md:order-2 max-md:[&_a]:justify-start max-md:[&_button]:justify-start max-md:[&>*]:flex-1">
          <LoginControl />
        </div>
        <span aria-hidden="true" className={`${rule} max-md:hidden`} />
        <p className="text-center text-[13px] leading-[1.3] font-medium text-soft uppercase max-md:order-1 max-md:col-span-2 md:w-[520px] md:max-w-[46vw]">
          {copy.subtitleLead}
          <span className="max-md:hidden">{copy.subtitleTail}</span>
        </p>
        <span aria-hidden="true" className={`${rule} max-md:hidden`} />
        <ApplyButton className="max-md:order-3 max-md:justify-start" />
      </div>
    </section>
  );
}
