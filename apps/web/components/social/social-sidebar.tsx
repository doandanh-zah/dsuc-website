"use client";

import { usePathname } from "next/navigation";
import { Logo } from "@/components/site/logo";
import { useDomainHost, useDomainPort } from "@/components/site/use-domain-host";
import { SocialAvatar, SocialEyeIcon } from "@/components/social/social-badges";
import { SocialLink } from "@/components/social/social-link";
import { useSocialWorkspace } from "@/components/social/social-workspace-context";
import {
  ArrowLeftIcon,
  CalendarIcon,
  CheckCircleIcon,
  ExternalLinkIcon,
  FileTextIcon,
  GlobeIcon,
  PencilIcon,
  SparkleIcon,
  UploadIcon,
  type IconProps,
} from "@/components/ui/icons";
import { useMe } from "@/lib/api/use-me";
import { SOCIAL_NAV, type SocialNavIcon, type SocialNavItem } from "@/lib/social/nav";
import { isSocialApprover } from "@/lib/social/permissions";
import { socialInternalPath, socialToPublicHref } from "@/lib/social-url";

const ICONS: Record<SocialNavIcon, (props: IconProps) => React.ReactNode> = {
  eye: SocialEyeIcon,
  file: FileTextIcon,
  calendar: CalendarIcon,
  pencil: PencilIcon,
  upload: UploadIcon,
  "check-circle": CheckCircleIcon,
  sparkle: SparkleIcon,
  globe: GlobeIcon,
};

function sidebarRoleText(me: ReturnType<typeof useMe>["me"]): { text: string; approver: boolean } {
  if (!me) return { text: "MEMBER · MEDIA", approver: false };
  if (me.position === "president") return { text: "CHỦ NHIỆM", approver: true };
  if (me.position === "vice_president") return { text: "PHÓ CHỦ NHIỆM", approver: true };
  if (me.position === "media_lead") return { text: "TRƯỞNG BAN MEDIA", approver: true };
  if (me.position === "corelead") return { text: "CORE LEAD", approver: false };
  return { text: "MEMBER · MEDIA", approver: false };
}

/** Figma Social/Sidebar (70:94). `onNavigate` closes the mobile drawer. */
export function SocialSidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = socialInternalPath(usePathname());
  const hostname = useDomainHost();
  const port = useDomainPort();
  const { me } = useMe();
  const {
    workspace,
    actor,
    pendingApprovalCount,
    runningAgentCount,
    totalAgentCount,
  } = useSocialWorkspace();

  const approver = isSocialApprover(me);
  const roleInfo = sidebarRoleText(me);
  const workItems = SOCIAL_NAV.filter((i) => i.group === "work");
  const opsItems = SOCIAL_NAV.filter((i) => i.group === "ops" && (!i.approverOnlyNav || approver));

  const isActive = (href: string) =>
    href === "/social"
      ? pathname === "/social" || pathname === "/social/"
      : pathname === href || pathname.startsWith(`${href}/`);

  const allPaused = runningAgentCount === 0;

  return (
    <div className="flex h-full flex-col gap-5 bg-raised px-4 pt-6 pb-5">
      <div className="flex items-center gap-2 px-2">
        <Logo />
        <span className="type-micro rounded-sm border border-[var(--position-border)] px-1.5 py-0.5 text-[var(--position)]">
          Social
        </span>
      </div>

      <nav aria-label="Điều hướng DSUC Social" className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <p className="type-micro px-3 pb-1 text-dim">Làm việc</p>
          {workItems.map((item) => (
            <NavRow
              key={item.href}
              item={item}
              active={isActive(item.href)}
              onNavigate={onNavigate}
            />
          ))}
        </div>

        <div className="flex flex-col gap-1">
          <p className="type-micro px-3 pb-1 text-dim">Điều hành</p>
          {opsItems.map((item) => (
            <NavRow
              key={item.href}
              item={item}
              active={isActive(item.href)}
              count={item.href === "/social/approvals" && pendingApprovalCount > 0 ? pendingApprovalCount : null}
              onNavigate={onNavigate}
            />
          ))}
        </div>
      </nav>

      <div className="min-h-4 flex-1" />

      <SocialLink
        href="/social/agents"
        onClick={onNavigate}
        className="flex flex-col gap-1.5 rounded-lg border border-line-subtle bg-surface p-3 transition-colors hover:border-line"
      >
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className={`size-2 shrink-0 rounded-full ${
              allPaused ? "bg-danger" : runningAgentCount < totalAgentCount ? "bg-[var(--warning)]" : "bg-success"
            }`}
          />
          <span className="type-label-s text-fg">
            {runningAgentCount}/{totalAgentCount} agent đang chạy
          </span>
        </div>
        <p className="type-micro text-dim">
          {workspace?.emergency_paused
            ? "Tạm dừng khẩn cấp"
            : `Kế tiếp · ${workspace?.next_publish_label ?? "18:00 hôm nay"}`}
        </p>
      </SocialLink>

      <a
        href={socialToPublicHref("/", hostname, port)}
        onClick={onNavigate}
        className="type-label-s flex items-center gap-2 rounded-md px-3 py-2 text-soft transition-colors hover:text-fg"
      >
        <ArrowLeftIcon size={16} />
        <span>Về dsuc.website</span>
        <ExternalLinkIcon size={14} className="text-dim" />
      </a>

      <div className="flex items-center gap-3 rounded-lg bg-surface p-3">
        <SocialAvatar initials={actor.initials} size={32} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <p className="type-label-s truncate text-fg">{actor.name}</p>
          <p className={`type-micro truncate ${roleInfo.approver ? "text-[var(--position)]" : "text-dim"}`}>
            {roleInfo.text}
          </p>
        </div>
      </div>
    </div>
  );
}

function NavRow({
  item,
  active,
  count = null,
  onNavigate,
}: {
  item: SocialNavItem;
  active: boolean;
  count?: number | null;
  onNavigate?: () => void;
}) {
  const Icon = ICONS[item.icon];
  return (
    <SocialLink
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={`type-label-s flex h-10 items-center gap-3 rounded-md px-3 transition-colors ${
        active
          ? "bg-surface-selected text-fg shadow-[inset_0_0_0_1px_var(--line)]"
          : "text-soft hover:bg-surface-hover hover:text-fg"
      }`}
    >
      <Icon size={18} className={active ? "text-fg" : "text-soft"} />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {count !== null && (
        <span className="type-micro flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-accent px-1.5 tracking-normal text-on-accent">
          {count}
          <span className="sr-only"> mục chờ duyệt</span>
        </span>
      )}
    </SocialLink>
  );
}
