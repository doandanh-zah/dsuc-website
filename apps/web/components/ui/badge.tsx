import type { Role } from "@/lib/api/types";
import { ROLE_LABELS, positionLabel } from "@/lib/members/labels";
import { ShieldIcon } from "./icons";

// Figma "Badge/Role" (5:259): community = grey, member = DSUC blue, mentor = violet. Always has text.
const ROLE_STYLES: Record<Role, string> = {
  community: "bg-[var(--role-community-bg)] text-[var(--role-community)]",
  member: "bg-[var(--role-member-bg)] text-[var(--role-member)]",
  mentor: "bg-[var(--role-mentor-bg)] text-[var(--role-mentor)]",
};

export function RoleBadge({ role, className = "" }: { role: Role; className?: string }) {
  return (
    <span
      className={`type-label-s inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 whitespace-nowrap ${ROLE_STYLES[role]} ${className}`}
    >
      <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
      {ROLE_LABELS[role]}
    </span>
  );
}

// Figma "Badge/Position" (5:276): only for members; the yellow shield marks the admin positions.
export function PositionBadge({ position, className = "" }: { position: string; className?: string }) {
  const label = positionLabel(position);
  if (!label) return null;
  return (
    <span
      className={`type-micro inline-flex shrink-0 items-center gap-1.5 rounded-sm border border-[var(--position-border)] px-2 py-1 whitespace-nowrap text-[var(--position)] ${className}`}
    >
      <ShieldIcon size={12} />
      {label.badge}
    </span>
  );
}
