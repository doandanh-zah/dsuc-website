"use client";

import { useDomainHost, useDomainPort } from "@/components/site/use-domain-host";
import { SystemHeader } from "@/components/system/system-header";
import { buttonClass } from "@/components/ui/button";
import { ArrowLeftIcon, UserIcon } from "@/components/ui/icons";
import { publicSiteHref } from "@/lib/admin-url";
import type { Me } from "@/lib/api/types";
import { useLocale } from "@/lib/i18n";
import { getCommonCopy } from "@/lib/i18n/common";

export type ForbiddenScreenProps = {
  /** Signed-in user profile; when present, the message reflects their current role. */
  me?: Pick<Me, "role"> | null;
  /** Optional custom heading for reuse outside Admin 403. */
  title?: string;
  /** Optional custom description for reuse outside Admin 403. */
  description?: string;
  /** Optional custom micro error line. */
  codeLine?: string;
};

/** System 403: Figma 77:2 desktop (1440x900) / 77:49 mobile (390x844). */
export function ForbiddenScreen({ me, title, description, codeLine }: ForbiddenScreenProps) {
  const hostname = useDomainHost();
  const port = useDomainPort();
  const { locale } = useLocale();
  const copy = getCommonCopy(locale).system403;

  const heading = title ?? copy.title;
  const body = description ?? (me ? copy.descriptionWithRole(me.role) : copy.descriptionGeneric);

  return (
    <div className="relative isolate min-h-[844px] flex-1 overflow-hidden bg-bg md:min-h-[900px]">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-[484px] h-[360px] md:top-[480px] md:h-[420px]">
        <picture>
          <source media="(min-width: 768px)" srcSet="/system/sea-desktop.jpg" />
          <img src="/system/sea-mobile.jpg" alt="" className="size-full object-cover" />
        </picture>
        <div className="absolute inset-0 bg-linear-to-b from-bg via-[rgba(7,9,12,0.3)] via-50% to-[rgba(7,9,12,0.6)]" />
      </div>
      <div aria-hidden="true" className="pointer-events-none absolute top-20 left-1/2 -translate-x-1/2 md:top-10">
        <picture>
          <source media="(min-width: 768px)" srcSet="/system/halo-desktop.svg" />
          <img src="/system/halo-mobile.svg" alt="" className="max-w-none" />
        </picture>
      </div>
      <SystemHeader />
      <main className="relative mx-auto flex w-[calc(100%_-_50px)] max-w-[820px] flex-col items-center gap-4 pt-[29px] pb-10 text-center md:gap-5 md:pt-[95px]">
        <p aria-hidden="true" className="type-chapter bg-linear-to-b from-fg to-(--role-member) bg-clip-text text-transparent drop-shadow-[0_0_24px_rgba(61,85,255,0.6)]">
          403
        </p>
        <h1 className="type-display-s w-full text-fg max-md:leading-[1.14]">{heading}</h1>
        <p className="type-body-l w-full max-w-[600px] !text-[18px] text-soft">{body}</p>
        <div className="flex w-full flex-col gap-3 md:w-auto md:flex-row">
          <a href={publicSiteHref("/", hostname, port)} className={buttonClass("primary", "m", "!border-0 max-md:justify-start")}>
            {copy.backHome}
            <ArrowLeftIcon size={18} />
          </a>
          <a href={publicSiteHref("/profile", hostname, port)} className={buttonClass("secondary", "m", "max-md:justify-start")}>
            {copy.viewProfile}
            <UserIcon size={18} />
          </a>
        </div>
        <p className="type-micro w-full break-words text-dim">{codeLine ?? copy.codeLine}</p>
      </main>
    </div>
  );
}
