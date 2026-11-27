"use client";

import Link from "next/link";
import { Avatar } from "@/components/ui/avatar";
import { PositionBadge, RoleBadge } from "@/components/ui/badge";
import { ChevronRightIcon } from "@/components/ui/icons";
import { memberNumberLabel } from "@/lib/api/home";
import { useLocale } from "@/lib/i18n";
import { memberPath, type MemberSummary } from "@/lib/members/directory";
import { ROLE_LABELS, departmentLabel, displayName } from "@/lib/members/labels";
import { usePublicDepartmentNames } from "@/lib/profile/public-departments";

/** Figma "hàng member" (53:1628): the compact mobile row of the directory. */
export function MemberRow({
  member,
  departmentNames,
}: {
  member: MemberSummary;
  departmentNames?: Readonly<Record<string, string>>;
}) {
  const { locale } = useLocale();
  const cachedDepartmentNames = usePublicDepartmentNames(Boolean(departmentNames));
  const resolvedDepartmentNames = departmentNames ?? cachedDepartmentNames;
  const name = displayName(member, member.handle);
  return (
    <Link
      href={memberPath(member.handle)}
      className="flex items-center gap-3 rounded-lg border border-[rgba(255,255,255,0.32)] bg-surface p-3 transition-colors hover:border-accent"
    >
      <Avatar name={name} src={member.avatar_url} size={48} />
      <span className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
        <span className="type-h4 w-full truncate text-fg">{name}</span>
        <span className="flex max-w-full items-center gap-1.5 overflow-hidden">
          <RoleBadge role={member.role} />
          {member.role === "member" && member.position && <PositionBadge position={member.position} />}
        </span>
        <span className="type-micro text-dim">{departmentLabel(member.department, locale, resolvedDepartmentNames) ?? ROLE_LABELS[member.role]}</span>
      </span>
      <span className="type-micro text-dim">{memberNumberLabel(member.member_number)}</span>
      <ChevronRightIcon className="text-soft" />
    </Link>
  );
}
