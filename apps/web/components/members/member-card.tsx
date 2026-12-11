"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, type ComponentType } from "react";
import { Avatar } from "@/components/ui/avatar";
import { PositionBadge, RoleBadge } from "@/components/ui/badge";
import { GithubIcon, GlobeIcon, SendIcon, XLogoIcon, type IconProps } from "@/components/ui/icons";
import { memberNumberLabel, type FeaturedMember, type SocialLinks } from "@/lib/api/home";
import { useLocale, type Locale } from "@/lib/i18n";
import { getMembersCopy } from "@/lib/i18n/members";
import {
  ROLE_LABELS,
  departmentLabel,
  displayName,
  memberKind,
  positionLabel,
  type MemberKind,
} from "@/lib/members/labels";
import { EXTERNAL_LINK_PROPS } from "@/lib/links";
import { socialUrl } from "@/lib/profile/links";
import { usePublicDepartmentNames } from "@/lib/profile/public-departments";

// Figma "MemberCard" (10:587): a trading card. Colour by kind (option B, docs/DECISIONS.md 2026-11-17):
// member = blue, mentor = pink-violet, lead (board) = bronze gold, community = graphite. Colours are the
// --card-<kind> / --card-<kind>-end tokens in globals.css. The whole card links to the member's page.
// The club year ("K22…") is intentionally not shown (docs/DECISIONS.md, 2026-11-17).

const KIND_BACKGROUND: Record<MemberKind, string> = {
  lead: "linear-gradient(180deg, var(--card-lead) 0%, var(--card-lead-end) 100%)",
  member: "linear-gradient(180deg, var(--card-member) 0%, var(--card-member-end) 100%)",
  mentor: "linear-gradient(180deg, var(--card-mentor) 0%, var(--card-mentor-end) 100%)",
  community: "linear-gradient(180deg, var(--card-community) 0%, var(--card-community-end) 100%)",
};

const SOCIALS: { key: keyof SocialLinks; label: string; Icon: ComponentType<IconProps> }[] = [
  { key: "x", label: "X", Icon: XLogoIcon },
  { key: "github", label: "GitHub", Icon: GithubIcon },
  { key: "telegram", label: "Telegram", Icon: SendIcon },
  { key: "website", label: "Website", Icon: GlobeIcon },
];

export type MemberCardData = Pick<
  FeaturedMember,
  "handle" | "display_name" | "avatar_url" | "position" | "department" | "socials"
> & { role: import("@/lib/api/types").Role; member_number?: number | null };

/** Subtitle under the name: the lead's title, else the department, else the role. */
function subtitle(
  m: MemberCardData,
  kind: MemberKind,
  locale: Locale,
  departmentNames?: Readonly<Record<string, string>>,
): string {
  if (kind === "lead") return positionLabel(m.position, locale)?.title ?? ROLE_LABELS[m.role];
  return departmentLabel(m.department, locale, departmentNames) ?? ROLE_LABELS[m.role];
}

export function MemberCard({
  member,
  href = `/members/${encodeURIComponent(member.handle)}`,
  className = "",
  tabbable = true,
  fluid = false,
  departmentNames,
}: {
  member: MemberCardData;
  /** Null renders the card without a link (e.g. a community user's own card). */
  href?: string | null;
  className?: string;
  /** False for decorative copies (the second half of a marquee). */
  tabbable?: boolean;
  /** Fill the parent's width (directory grid) instead of the fixed 260px. */
  fluid?: boolean;
  /** Optional department key → display name map; falls back to the shared GET /departments cache. */
  departmentNames?: Readonly<Record<string, string>>;
}) {
  const { locale } = useLocale();
  const copy = getMembersCopy(locale);
  const cachedDepartmentNames = usePublicDepartmentNames(Boolean(departmentNames));
  const resolvedDepartmentNames = departmentNames ?? cachedDepartmentNames;
  const kind = memberKind(member);
  const name = displayName(member, copy.memberFallbackName);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const avatarUrl = member.avatar_url?.trim() || null;
  const showPhoto = Boolean(avatarUrl && failedSrc !== avatarUrl);
  const socials = SOCIALS.flatMap((s) => {
    const url = socialUrl(s.key, member.socials?.[s.key]);
    return url ? [{ ...s, url }] : [];
  });
  const tabIndex = tabbable ? undefined : -1;

  return (
    <article
      className={`group relative flex h-full ${fluid ? "w-full" : "w-[260px]"} shrink-0 flex-col gap-[14px] rounded-xl border border-line px-4 pt-4 pb-5 transition-[border-color,box-shadow] duration-200 has-[a.card-link:hover]:border-accent has-[a.card-link:focus-visible]:border-accent has-[a.card-link:hover]:shadow-glow-blue-s has-[a.card-link:focus-visible]:outline-2 has-[a.card-link:focus-visible]:outline-offset-2 has-[a.card-link:focus-visible]:outline-accent ${className}`}
      style={{
        backgroundImage: KIND_BACKGROUND[kind],
      }}
    >
      <div className="flex items-center justify-between">
        <span className="type-label flex items-center gap-1.5 text-fg">
          <Image src="/dsuc-mark.png" alt="" width={18} height={18} className="size-[18px] object-contain" />
          DSUC
        </span>
        <span className="type-micro rounded-sm border border-line bg-skeleton px-2 py-0.5 text-fg">
          {memberNumberLabel(member.member_number)}
        </span>
      </div>
      <div aria-hidden="true" className="h-px bg-line" />
      <div className="flex h-[200px] items-center justify-center overflow-hidden rounded-lg bg-skeleton">
        {showPhoto && avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={avatarUrl}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setFailedSrc(avatarUrl)}
            className="h-full w-full object-cover"
          />
        ) : (
          <Avatar name={name} src={null} size={96} />
        )}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        <RoleBadge role={member.role} />
        {member.role === "member" && member.position && <PositionBadge position={member.position} />}
      </div>
      <div className="flex flex-col items-center gap-1 text-center">
        <h3 className="type-h4 w-full truncate text-fg">
          {href ? (
            <Link
              href={href}
              tabIndex={tabIndex}
              className="card-link outline-none after:absolute after:inset-0 after:rounded-xl after:content-['']"
            >
              {name}
            </Link>
          ) : (
            name
          )}
        </h3>
        <p className="type-micro text-soft">{subtitle(member, kind, locale, resolvedDepartmentNames)}</p>
      </div>
      <div aria-hidden="true" className="mt-auto h-px bg-line" />
      <ul className="relative z-10 flex min-h-4 items-center justify-center gap-4">
        {socials.map(({ key, label, Icon, url }) => (
          <li key={key} className="flex">
            <a
              href={url}
              {...EXTERNAL_LINK_PROPS}
              tabIndex={tabIndex}
              aria-label={copy.socialAria(label, name)}
              className="flex text-fg transition-colors hover:text-accent"
            >
              <Icon size={16} />
            </a>
          </li>
        ))}
      </ul>
    </article>
  );
}
