"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, type ComponentType } from "react";
import { MemberCard } from "@/components/members/member-card";
import { BadgesSection } from "@/components/profile/badges-section";
import { LearningSection } from "@/components/profile/learning-section";
import { MyProjectsSection } from "@/components/profile/my-projects-section";
import { WalletLine } from "@/components/profile/wallet-line";
import { PositionBadge, RoleBadge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import {
  ExternalLinkIcon,
  GithubIcon,
  GlobeIcon,
  PencilIcon,
  SendIcon,
  XLogoIcon,
  type IconProps,
} from "@/components/ui/icons";
import { Toast } from "@/components/ui/toast";
import { useMe } from "@/lib/api/use-me";
import { useSession } from "@/lib/auth/session";
import { useLocale } from "@/lib/i18n";
import { getCommonCopy } from "@/lib/i18n/common";
import { getProfileCopy } from "@/lib/i18n/profile";
import { EXTERNAL_LINK_PROPS } from "@/lib/links";
import { departmentLabel, displayName } from "@/lib/members/labels";
import { socialUrl, type SocialKey } from "@/lib/profile/links";
import { HANDLE_PATTERN } from "@/lib/profile/profile";
import { usePublicDepartmentNames } from "@/lib/profile/public-departments";

const SOCIALS: { key: SocialKey; label: string; Icon: ComponentType<IconProps> }[] = [
  { key: "x", label: "X", Icon: XLogoIcon },
  { key: "github", label: "GitHub", Icon: GithubIcon },
  { key: "telegram", label: "Telegram", Icon: SendIcon },
  { key: "website", label: "Website", Icon: GlobeIcon },
];

function ProfileSkeleton({ label }: { label: string }) {
  return (
    <div aria-busy="true" aria-label={label} className="flex flex-col gap-8 md:flex-row md:items-center md:gap-14">
      <div className="mx-auto h-[433px] w-[260px] animate-pulse rounded-xl bg-skeleton md:mx-0" />
      <div className="flex flex-1 flex-col gap-4">
        <div className="h-4 w-28 animate-pulse rounded bg-skeleton" />
        <div className="h-14 w-3/4 animate-pulse rounded bg-skeleton" />
        <div className="h-5 w-1/2 animate-pulse rounded bg-skeleton" />
      </div>
    </div>
  );
}

/** Figma "Profile · Desktop" (49:914) / "Profile · Mobile" (49:1158), without the club year. */
export function ProfileView() {
  const { locale } = useLocale();
  const copy = getProfileCopy(locale);
  const common = getCommonCopy(locale);
  const { me, loading, error, refresh } = useMe();
  const departmentNames = usePublicDepartmentNames();
  const session = useSession();
  const searchParams = useSearchParams();
  const router = useRouter();
  const saved = searchParams.get("saved") === "1";
  const clearSaved = useCallback(() => router.replace("/profile", { scroll: false }), [router]);

  if (loading) return <ProfileSkeleton label={copy.loadingAria} />;
  if (error || !me) {
    return (
      <div className="rounded-xl border border-line-subtle bg-surface p-6">
        <h1 className="type-h4 text-fg">{copy.errorTitle}</h1>
        <p className="type-body-s mt-2 text-soft">{copy.errorFallback}</p>
        <button type="button" onClick={refresh} className={buttonClass("secondary", "s", "mt-4")}>
          {copy.retry}
        </button>
      </div>
    );
  }

  const name = displayName(me, copy.memberFallbackName);
  const isPublic = (me.role === "member" || me.role === "mentor") &&
    HANDLE_PATTERN.test(me.handle ?? "") && me.handle !== "featured" &&
    typeof me.member_number === "number" && Number.isInteger(me.member_number) && me.member_number > 0;
  const department = departmentLabel(me.department, locale, departmentNames);
  const socials = SOCIALS.flatMap((s) => {
    const url = socialUrl(s.key, me.socials?.[s.key]);
    return url ? [{ ...s, url }] : [];
  });

  return (
    <>
      <section aria-labelledby="profile-title" className="flex flex-col gap-8 md:flex-row md:items-center md:gap-14">
        <div className="mx-auto md:mx-0 lg:[zoom:1.15]">
          <MemberCard
            member={{
              handle: me.handle ?? "",
              display_name: me.display_name ?? null,
              avatar_url: me.avatar_url ?? null,
              nft_avatar_url: me.nft_avatar_url ?? null,
              nft_mint: me.nft_mint ?? null,
              role: me.role,
              position: me.position ?? null,
              department: me.department ?? null,
              member_number: me.member_number,
              socials: me.socials ?? null,
            }}
            href={isPublic ? `/members/${encodeURIComponent(me.handle!)}` : null}
            departmentNames={departmentNames}
            className="shadow-glow-blue-s"
          />
        </div>

        <div className="flex min-w-0 flex-1 flex-col items-start gap-4">
          <p className="type-micro text-[var(--accent-text)]">{copy.eyebrow}</p>
          <h1 id="profile-title" className="type-display-m w-full break-words text-fg">
            {name}
          </h1>
          {me.handle ? (
            <p className="type-code text-link">@{me.handle}</p>
          ) : (
            <p className="type-body-s text-dim">{copy.noHandleHint}</p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <RoleBadge role={me.role} />
            {me.role === "member" && me.position && <PositionBadge position={me.position} />}
            {department && <span className="type-body-s text-soft">{department}</span>}
          </div>
          {me.bio ? (
            <p className="type-body-l max-w-[760px] text-soft">{me.bio}</p>
          ) : (
            <p className="type-body-s text-dim">{copy.noBio}</p>
          )}
          {me.skills && me.skills.length > 0 && (
            <ul aria-label={copy.skillsAria} className="flex flex-wrap gap-2">
              {me.skills.map((skill) => (
                <li key={skill} className="type-label-s rounded-sm border border-line-subtle bg-surface-hover px-2 py-1 text-fg">
                  {skill}
                </li>
              ))}
            </ul>
          )}
          {socials.length > 0 && (
            <ul className="flex gap-[10px]">
              {socials.map(({ key, label, Icon, url }) => (
                <li key={key}>
                  <a
                    href={url}
                    {...EXTERNAL_LINK_PROPS}
                    aria-label={`${label} ${common.newTabSr}`}
                    title={label}
                    className="flex rounded-md border border-line bg-surface p-[10px] text-fg transition-colors hover:border-accent hover:text-accent"
                  >
                    <Icon />
                  </a>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-3 pt-1">
            <Link href="/profile/edit" className={buttonClass("primary", "m")}>
              {copy.editProfile}
              <PencilIcon />
            </Link>
            {isPublic && (
              <Link href={`/members/${encodeURIComponent(me.handle!)}`} className={buttonClass("secondary", "m")}>
                {copy.publicPage}
                <ExternalLinkIcon />
              </Link>
            )}
          </div>
          <WalletLine address={me.solana_address ?? session.solanaAddress} />
        </div>
      </section>

      <div className="mt-16 grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:gap-8">
        <div className="flex min-w-0 flex-col gap-12">
          <MyProjectsSection />
          <BadgesSection />
        </div>
        <div className="min-w-0">
          <LearningSection />
        </div>
      </div>

      <Toast message={saved ? copy.savedToast : null} onDone={clearSaved} />
    </>
  );
}
