import type { ComponentType } from "react";
import { AwardIcon, CodeIcon, SparkleIcon, StarIcon, UsersIcon, type IconProps } from "@/components/ui/icons";
import type { BadgeTone } from "@/lib/admin/badges";
import type { BadgeIcon } from "@/lib/profile/badges";

export const BADGE_ICON_COMPONENTS: Record<BadgeIcon, ComponentType<IconProps>> = {
  award: AwardIcon,
  sparkle: SparkleIcon,
  users: UsersIcon,
  code: CodeIcon,
  star: StarIcon,
};

/** Medallion fill per tone (gradient tokens in globals.css). */
export const TONE_BACKGROUND: Record<BadgeTone, string> = {
  blue: "linear-gradient(180deg, var(--card-member) 0%, var(--card-member-end) 100%)",
  purple: "linear-gradient(180deg, var(--card-mentor) 0%, var(--card-mentor-end) 100%)",
  gold: "linear-gradient(180deg, var(--card-lead) 0%, var(--card-lead-end) 100%)",
  teal: "linear-gradient(180deg, var(--badge-teal) 0%, var(--badge-teal-end) 100%)",
  graphite: "linear-gradient(180deg, #3a3d44 0%, var(--card-community-end) 100%)",
};

/**
 * Round badge icon (Figma "Badge medallion"): the uploaded image when there is one, else the
 * built-in icon on the tone gradient. Decorative: the badge name is always next to it.
 */
export function BadgeMedallion({
  icon,
  iconUrl,
  tone,
  size = 56,
}: {
  icon: BadgeIcon;
  iconUrl: string | null;
  tone: BadgeTone;
  size?: number;
}) {
  const Icon = BADGE_ICON_COMPONENTS[icon];
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, background: TONE_BACKGROUND[tone] }}
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-line-strong text-fg"
    >
      {iconUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={iconUrl} alt="" className="size-full object-cover" />
      ) : (
        <Icon size={Math.round(size * 0.42)} />
      )}
    </span>
  );
}

/** "Tự động" (blue) / "Thủ công" (yellow) tag of a badge. */
export function BadgeModeTag({ mode }: { mode: "auto" | "manual" }) {
  return mode === "auto" ? (
    <span className="type-micro inline-flex items-center rounded-sm bg-(--blue-muted) px-2 py-[3px] text-(--role-member)">Tự động</span>
  ) : (
    <span className="type-micro inline-flex items-center rounded-sm bg-[rgba(249,254,77,0.12)] px-2 py-[3px] text-(--accent-text)">
      Thủ công
    </span>
  );
}
