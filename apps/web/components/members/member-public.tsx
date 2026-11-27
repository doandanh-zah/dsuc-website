"use client";

import Link from "next/link";
import { notFound, usePathname } from "next/navigation";
import { useEffect, useState, type ComponentType } from "react";
import { MemberCard } from "@/components/members/member-card";
import { ProjectCard } from "@/components/members/project-card";
import { WalletLine } from "@/components/profile/wallet-line";
import { PositionBadge, RoleBadge } from "@/components/ui/badge";
import { Button, ButtonLink } from "@/components/ui/button";
import { Tag } from "@/components/ui/chip";
import {
  ArrowLeftIcon,
  AwardIcon,
  CodeIcon,
  ExternalLinkIcon,
  GithubIcon,
  GlobeIcon,
  SendIcon,
  SparkleIcon,
  StarIcon,
  UsersIcon,
  XLogoIcon,
  type IconProps,
} from "@/components/ui/icons";
import { apiFetch, ApiError } from "@/lib/api/client";
import { useLocale } from "@/lib/i18n";
import { getCommonCopy } from "@/lib/i18n/common";
import { getMembersCopy } from "@/lib/i18n/members";
import { memberPath, parseMemberDetail, type MemberDetail } from "@/lib/members/directory";
import { ROLE_LABELS, departmentLabel, displayName } from "@/lib/members/labels";
import { EXTERNAL_LINK_PROPS } from "@/lib/links";
import type { BadgeIcon } from "@/lib/profile/badges";
import { socialUrl, type SocialKey } from "@/lib/profile/links";
import { usePublicDepartmentNames } from "@/lib/profile/public-departments";

const SOCIALS: { key: SocialKey; label: string; Icon: ComponentType<IconProps> }[] = [
  { key: "x", label: "X", Icon: XLogoIcon },
  { key: "github", label: "GitHub", Icon: GithubIcon },
  { key: "telegram", label: "Telegram", Icon: SendIcon },
  { key: "website", label: "Website", Icon: GlobeIcon },
];

const BADGE_ICONS: Record<BadgeIcon, ComponentType<IconProps>> = {
  award: AwardIcon,
  sparkle: SparkleIcon,
  users: UsersIcon,
  code: CodeIcon,
  star: StarIcon,
};

type State = { handle: string; status: "ready"; member: MemberDetail } | { handle: string; status: "missing" | "error"; message?: string };

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-5">
      <h2 className="type-h2 text-fg">{title}</h2>
      {children}
    </section>
  );
}

function Skeleton({ label }: { label: string }) {
  return (
    <div aria-busy="true" aria-label={label} className="flex flex-col gap-8 md:flex-row md:items-center md:gap-14">
      <div className="mx-auto h-[433px] w-[260px] animate-pulse rounded-xl bg-skeleton md:mx-0" />
      <div className="flex flex-1 flex-col gap-4">
        <div className="h-4 w-20 animate-pulse rounded bg-skeleton" />
        <div className="h-14 w-2/3 animate-pulse rounded bg-skeleton" />
        <div className="h-5 w-1/2 animate-pulse rounded bg-skeleton" />
      </div>
    </div>
  );
}

function Profile({ m }: { m: MemberDetail }) {
  const { locale } = useLocale();
  const copy = getMembersCopy(locale);
  const common = getCommonCopy(locale);
  const departmentNames = usePublicDepartmentNames();
  const name = displayName(m, m.handle);
  const socials = SOCIALS.flatMap((s) => {
    const url = socialUrl(s.key, m.socials?.[s.key]);
    return url ? [{ ...s, url }] : [];
  });
  const x = socials.find((s) => s.key === "x");
  const meta = [m.title, departmentLabel(m.department, locale, departmentNames)].filter(Boolean).join(" · ");

  return (
    <>
      <section aria-labelledby="member-title" className="flex flex-col gap-8 md:flex-row md:items-center md:gap-14">
        <div className="mx-auto md:mx-0 lg:[zoom:1.15]">
          <MemberCard member={m} href={null} departmentNames={departmentNames} className="shadow-glow-blue-s" />
        </div>
        <div className="flex min-w-0 flex-1 flex-col items-start gap-4">
          <p className="type-micro text-[var(--accent-text)]">{ROLE_LABELS[m.role]}</p>
          <h1 id="member-title" className="type-display-m w-full break-words text-fg">
            {name}
          </h1>
          <p className="type-code text-link">@{m.handle}</p>
          <div className="flex flex-wrap items-center gap-2">
            <RoleBadge role={m.role} />
            {m.role === "member" && m.position && <PositionBadge position={m.position} />}
            {meta && <span className="type-body-s text-soft">{meta}</span>}
          </div>
          {m.bio && <p className="type-body-l max-w-[760px] text-soft">{m.bio}</p>}
          {socials.length > 0 && (
            <ul className="flex flex-wrap gap-[10px]">
              {socials.map(({ key, label, Icon, url }) => (
                <li key={key}>
                  <a
                    href={url}
                    {...EXTERNAL_LINK_PROPS}
                    className="type-label-s flex items-center gap-2 rounded-md border border-line bg-surface px-3 py-2.5 text-fg transition-colors hover:border-accent hover:text-accent"
                  >
                    <Icon size={16} />
                    {label}
                    <ExternalLinkIcon size={12} className="text-dim" />
                    <span className="sr-only">{common.newTabSr}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
          {m.solana_address && <WalletLine address={m.solana_address} readOnly />}
        </div>
      </section>

      <div className="mt-12 grid gap-12 md:mt-16 lg:grid-cols-[minmax(0,768px)_minmax(0,400px)] lg:justify-between">
        <Section title={copy.projectsTitle}>
          {m.projects.length > 0 ? (
            <ul className="grid gap-4 sm:grid-cols-2">
              {m.projects.map((p) => (
                <li key={p.id}>
                  <ProjectCard project={p} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="type-body-s rounded-lg border border-line-subtle bg-surface p-5 text-soft">{copy.noProjects(name)}</p>
          )}
        </Section>

        <div className="flex flex-col gap-8">
          {m.skills.length > 0 && (
            <Section title={copy.skillsTitle}>
              <ul className="flex flex-wrap gap-2">
                {m.skills.map((s) => (
                  <li key={s}>
                    <Tag>{s}</Tag>
                  </li>
                ))}
              </ul>
            </Section>
          )}
          {m.badges.length > 0 && (
            <Section title={copy.badgesTitle}>
              <ul className="flex flex-wrap gap-3">
                {m.badges.map((b) => {
                  const Icon = BADGE_ICONS[b.icon];
                  return (
                    <li key={b.id} className="flex items-center gap-[10px] rounded-lg border border-line bg-surface px-3 py-[10px]">
                      <span aria-hidden="true" className="flex rounded-full border border-blue-hover bg-[var(--blue-muted)] p-2 text-accent">
                        <Icon size={16} />
                      </span>
                      <span className="type-label-s text-fg">{b.name}</span>
                    </li>
                  );
                })}
              </ul>
            </Section>
          )}
          <Section title={copy.contactTitle}>
            <div className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-5 shadow-glow-blue-s">
              <p className="type-body-s text-soft">
                {copy.contactNote(m.role === "mentor" ? "mentor" : "member")}
              </p>
              {x ? (
                <ButtonLink href={x.url} {...EXTERNAL_LINK_PROPS} variant="secondary" icon={<ExternalLinkIcon />} className="w-full !justify-start">
                  {copy.messageOnX}<span className="sr-only"> {common.newTabSr}</span>
                </ButtonLink>
              ) : socials.length === 0 ? (
                <p className="type-body-s text-dim">{copy.noContact(name)}</p>
              ) : null}
            </div>
          </Section>
        </div>
      </div>
    </>
  );
}

/** "/members/thuha" → "thuha"; "" for any other path. */
export function handleFromPath(path: string): string {
  const m = /^\/members\/([^/]+)\/?$/.exec(path);
  if (!m) return "";
  try {
    return decodeURIComponent(m[1]);
  } catch {
    return "";
  }
}

/** Figma "Member · Hồ sơ" (55:1717 / 55:1915). No learning progress here; 404 for unknown or community users. */
export function MemberPublic() {
  const { locale } = useLocale();
  const copy = getMembersCopy(locale);
  const common = getCommonCopy(locale);
  // Served through a rewrite: the browser URL (/members/<handle>) holds the handle. It is read after
  // mount, because the prerendered HTML was made for the rewrite destination, not this URL.
  const pathname = usePathname();
  const [handle, setHandle] = useState<string | null>(null);
  const [state, setState] = useState<State | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the URL is only known in the browser
    setHandle(handleFromPath(window.location.pathname));
  }, [pathname]);

  useEffect(() => {
    if (!handle) return;
    let cancelled = false;
    apiFetch<unknown>(memberPath(handle)).then(
      (raw) => {
        if (cancelled) return;
        const member = parseMemberDetail(raw);
        setState(member ? { handle, status: "ready", member } : { handle, status: "missing" });
      },
      (e: unknown) => {
        if (!cancelled) setState({ handle, status: e instanceof ApiError && e.status === 404 ? "missing" : "error", message: e instanceof ApiError ? e.message : undefined });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [handle, nonce]);

  const current = handle !== null && state?.handle === handle ? state : null;
  if (handle === "" || current?.status === "missing") notFound();

  return (
    <div className="flex flex-col gap-8 md:gap-14">
      <Link href="/members" className="type-micro inline-flex w-fit items-center gap-2 text-soft hover:text-accent">
        <ArrowLeftIcon size={16} />
        {copy.backToDirectory}
      </Link>
      {!current ? (
        <Skeleton label={copy.loadingProfileAria} />
      ) : current.status === "error" ? (
        <div className="rounded-xl border border-line-subtle bg-surface p-6">
          <h1 className="type-h4 text-fg">{copy.profileErrorTitle}</h1>
          <p className="type-body-s mt-2 text-soft">{current.message ?? copy.errorFallback}</p>
          <Button variant="secondary" size="s" onClick={() => setNonce((n) => n + 1)} className="mt-4">
            {common.guards.retry}
          </Button>
        </div>
      ) : current.status === "ready" ? (
        <div>
          <Profile m={current.member} />
        </div>
      ) : null}
    </div>
  );
}
