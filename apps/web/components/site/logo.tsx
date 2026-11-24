"use client";

import Image from "next/image";
import Link from "next/link";
import { useLocale } from "@/lib/i18n";
import { getCommonCopy } from "@/lib/i18n/common";

/** DSUC logo: 26px mark + wordmark. Links to the home page. */
export function Logo({ className = "", href = "/" }: { className?: string; href?: string }) {
  const { locale } = useLocale();
  return (
    <Link href={href} aria-label={getCommonCopy(locale).logoAria} className={`inline-flex shrink-0 items-center gap-2 ${className}`}>
      <Image src="/dsuc-mark.png" alt="" width={26} height={26} className="size-[26px] object-contain" />
      <span className="font-brand text-[19px] leading-none font-bold tracking-[0.04em] text-fg">DSUC</span>
    </Link>
  );
}
