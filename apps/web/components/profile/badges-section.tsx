"use client";

import type { ComponentType } from "react";
import {
  AwardIcon,
  CodeIcon,
  LockIcon,
  SparkleIcon,
  StarIcon,
  UsersIcon,
  type IconProps,
} from "@/components/ui/icons";
import { useApiData } from "@/lib/api/use-api-data";
import { useLocale } from "@/lib/i18n";
import { getProfileCopy, type ProfileCopy } from "@/lib/i18n/profile";
import { formatBadgeDate, parseBadges, type Badge, type BadgeIcon } from "@/lib/profile/badges";

const ICONS: Record<BadgeIcon, ComponentType<IconProps>> = {
  award: AwardIcon,
  sparkle: SparkleIcon,
  users: UsersIcon,
  code: CodeIcon,
  star: StarIcon,
};

/** Locked badges shown before "Xem tất cả"; earned ones are always shown. */
const LOCKED_PREVIEW = 1;

function BadgeTile({ badge, copy }: { badge: Badge; copy: ProfileCopy["badges"] }) {
  const earned = Boolean(badge.earned_at);
  const Icon = ICONS[badge.icon];
  return (
    <li
      className={`flex flex-col items-start gap-3 rounded-lg border bg-surface p-4 ${earned ? "border-line" : "border-line-subtle"}`}
    >
      <span
        aria-hidden="true"
        className={`flex size-[48px] items-center justify-center overflow-hidden rounded-full border ${
          earned
            ? "border-blue-hover bg-[var(--blue-muted)] text-accent shadow-glow-blue-s"
            : "border-line-subtle bg-surface-hover text-dim"
        }`}
      >
        {earned && badge.icon_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={badge.icon_url} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
        ) : earned ? (
          <Icon size={22} />
        ) : (
          <LockIcon size={22} />
        )}
      </span>
      <p className={`type-label-s ${earned ? "text-fg" : "text-dim"}`}>{badge.name}</p>
      <p className={`type-micro ${earned ? "text-soft" : "text-dim"}`}>
        {earned ? (badge.description ?? formatBadgeDate(badge.earned_at!)) : copy.notEarned}
        <span className="sr-only">{earned ? copy.earnedSr : ""}</span>
      </p>
    </li>
  );
}

/** Figma "section/Huy hiệu" (49:1039): earned and not-yet-earned badges with a "3 / 12" count. */
export function BadgesSection() {
  const { locale } = useLocale();
  const copy = getProfileCopy(locale).badges;
  const { data, loading, error } = useApiData("/me/badges", parseBadges);
  const badges = data ?? [];
  const earned = badges.filter((b) => b.earned_at);
  const locked = badges.filter((b) => !b.earned_at);
  const shown = [...earned, ...locked.slice(0, Math.max(LOCKED_PREVIEW, 4 - earned.length))];

  return (
    <section aria-labelledby="badges-title" className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-4">
        <h2 id="badges-title" className="type-h2 text-fg">
          {copy.title}
        </h2>
        {badges.length > 0 && (
          <p className="type-micro text-dim">
            {earned.length} / {badges.length}
            <span className="sr-only">{copy.earnedSrCount}</span>
          </p>
        )}
      </div>
      {loading ? (
        <div aria-busy="true" aria-label={copy.loadingAria} className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-[150px] animate-pulse rounded-lg bg-skeleton" />
          ))}
        </div>
      ) : error ? (
        <p className="type-body-s rounded-lg border border-line-subtle bg-surface p-4 text-soft">
          {copy.error}
        </p>
      ) : badges.length === 0 ? (
        <p className="type-body-s rounded-lg border border-line-subtle bg-surface p-4 text-soft">
          {copy.empty}
        </p>
      ) : (
        <>
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {shown.map((b) => (
              <BadgeTile key={b.id} badge={b} copy={copy} />
            ))}
          </ul>
          {shown.length < badges.length && (
            <details className="group">
              <summary className="type-micro w-fit cursor-pointer list-none text-soft transition-colors hover:text-accent">
                <span className="group-open:hidden">{copy.viewAll(badges.length)}</span>
                <span className="hidden group-open:inline">{copy.collapse}</span>
              </summary>
              <ul className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
                {badges
                  .filter((b) => !shown.includes(b))
                  .map((b) => (
                    <BadgeTile key={b.id} badge={b} copy={copy} />
                  ))}
              </ul>
            </details>
          )}
        </>
      )}
    </section>
  );
}
