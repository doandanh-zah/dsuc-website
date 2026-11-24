"use client";

import { useEffect, useState } from "react";
import { useLocale } from "@/lib/i18n";
import { getLandingCopy } from "@/lib/i18n/landing";
import { daNangTime, msToNextMinute } from "@/lib/landing/clock";

/** "ĐÀ NẴNG 09:41 (GMT+7)", ticking on the minute. Server HTML shows --:-- so it never mismatches. */
export function DaNangClock({ className = "" }: { className?: string }) {
  const { locale } = useLocale();
  const [time, setTime] = useState<string | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const now = new Date();
      setTime(daNangTime(now));
      timer = setTimeout(tick, msToNextMinute(now) + 50);
    };
    tick();
    return () => clearTimeout(timer);
  }, []);

  return (
    <p className={`type-micro whitespace-nowrap text-dim ${className}`}>
      {getLandingCopy(locale).hero.cityLabel} <time suppressHydrationWarning>{time ?? "--:--"}</time> (GMT+7)
    </p>
  );
}
