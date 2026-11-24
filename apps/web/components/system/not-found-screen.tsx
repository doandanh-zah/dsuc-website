"use client";

import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { useDomainHost, useDomainPort } from "@/components/site/use-domain-host";
import { SystemHeader } from "@/components/system/system-header";
import { buttonClass } from "@/components/ui/button";
import { ArrowLeftIcon, BookOpenIcon } from "@/components/ui/icons";
import { publicSiteHref } from "@/lib/admin-url";
import { useLocale } from "@/lib/i18n";
import { getCommonCopy } from "@/lib/i18n/common";

function ErrorPath({ prefix }: { prefix: string }) {
  const pathname = usePathname();
  const hostname = useDomainHost();
  const port = useDomainPort();
  return <>{prefix} · {hostname}{port && `:${port}`}{pathname}</>;
}

/** System 404: 77:78 desktop / 77:121 mobile. No animation or account data in the error URL. */
export function NotFoundScreen() {
  const hostname = useDomainHost();
  const port = useDomainPort();
  const { locale } = useLocale();
  const copy = getCommonCopy(locale).system404;
  return (
    <div className="relative isolate min-h-[844px] flex-1 overflow-hidden bg-bg md:min-h-[900px]">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[484px] h-[360px] md:top-[480px] md:h-[420px]">
        <picture><source media="(min-width: 768px)" srcSet="/system/sea-desktop.jpg" /><img src="/system/sea-mobile.jpg" alt="" className="size-full object-cover" /></picture>
        <div className="absolute inset-0 bg-linear-to-b from-bg via-[rgba(7,9,12,0.3)] via-50% to-[rgba(7,9,12,0.6)]" />
      </div>
      <div aria-hidden="true" className="pointer-events-none absolute top-20 left-1/2 -translate-x-1/2 md:top-10"><picture><source media="(min-width: 768px)" srcSet="/system/halo-desktop.svg" /><img src="/system/halo-mobile.svg" alt="" className="max-w-none" /></picture></div>
      <SystemHeader />
      <main className="relative mx-auto flex w-[calc(100%_-_50px)] max-w-[820px] flex-col items-center gap-4 pt-[29px] pb-10 text-center md:gap-5 md:pt-[95px]">
        <p aria-hidden="true" className="type-chapter bg-linear-to-b from-fg to-(--role-member) bg-clip-text text-transparent drop-shadow-[0_0_24px_rgba(61,85,255,0.6)]">404</p>
        <h1 className="type-display-s w-full text-fg max-md:leading-[1.14]">{copy.title}</h1>
        <p className="type-body-l w-full max-w-[600px] !text-[18px] text-soft">{copy.description}</p>
        <div className="flex w-full flex-col gap-3 md:w-auto md:flex-row">
          <a href={publicSiteHref("/", hostname, port)} className={buttonClass("primary", "m", "!border-0 max-md:justify-start")}>
            {copy.backHome}<ArrowLeftIcon size={18} />
          </a>
          <a href={publicSiteHref("/academy", hostname, port)} className={buttonClass("secondary", "m", "max-md:justify-start")}>
            {copy.openAcademy}<BookOpenIcon size={18} />
          </a>
        </div>
        <p className="type-micro w-full break-words text-dim"><Suspense fallback={copy.codePrefix}><ErrorPath prefix={copy.codePrefix} /></Suspense></p>
      </main>
    </div>
  );
}
