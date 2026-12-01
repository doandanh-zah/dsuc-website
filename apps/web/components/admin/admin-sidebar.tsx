"use client";

import { AdminLink as Link } from "@/components/admin/admin-link";
import { publicSiteHref, adminInternalPath } from "@/lib/admin-url";
import { usePathname } from "next/navigation";
import { useDomainHost, useDomainPort } from "@/components/site/use-domain-host";
import { Logo } from "@/components/site/logo";
import {
  ArrowLeftIcon,
  AwardIcon,
  BookOpenIcon,
  CodeIcon,
  FileTextIcon,
  MailIcon,
  ShieldIcon,
  SparkleIcon,
  UsersIcon,
  VideoIcon,
  ZapIcon,
  type IconProps,
} from "@/components/ui/icons";
import { useNavCount } from "@/components/admin/admin-counts";
import { ADMIN_NAV, initials, POSITION_LABELS, type AdminNavItem } from "@/lib/admin-nav";
import { useMe } from "@/lib/api/use-me";
import { useSession } from "@/lib/auth/session";
import { shortAddress } from "@/lib/auth/wallet";

const ICONS: Record<AdminNavItem["icon"], (props: IconProps) => React.ReactNode> = {
  shield: ShieldIcon,
  users: UsersIcon,
  file: FileTextIcon,
  book: BookOpenIcon,
  code: CodeIcon,
  video: VideoIcon,
  award: AwardIcon,
  sparkle: SparkleIcon,
  mail: MailIcon,
  zap: ZapIcon,
};

/** Admin navigation (Figma "Admin/Sidebar"). `onNavigate` lets the mobile panel close itself. */
export function AdminSidebar({ onNavigate }: { onNavigate?: () => void }) {
  const hostname = useDomainHost();
  const port = useDomainPort();
  const pathname = adminInternalPath(usePathname());
  const { me } = useMe();
  const session = useSession();

  const address = me?.solana_address ?? session.solanaAddress;
  const name = me?.display_name?.trim() || me?.handle?.trim() || (address ? shortAddress(address) : "Admin");
  const position = me?.position ? POSITION_LABELS[me.position] : undefined;

  return (
    <div className="flex h-full flex-col gap-1 bg-raised px-4 py-6">
      <div className="flex items-center gap-[10px] px-2 pb-5">
        <Logo />
        <span className="type-micro rounded-sm border border-(--position-border) px-[6px] py-[2px] text-(--position)">
          Admin
        </span>
      </div>

      <nav aria-label="Quản trị" className="flex flex-col gap-1">
        {ADMIN_NAV.map((item) => (
          <NavLink
            key={item.href}
            item={item}
            active={pathname === item.href || pathname.startsWith(`${item.href}/`)}
            onNavigate={onNavigate}
          />
        ))}
      </nav>

      <div className="min-h-4 flex-1" />

      <Link
        href={publicSiteHref("/", hostname, port)}
        onClick={onNavigate}
        className="type-label-s flex items-center gap-[10px] rounded-md px-3 py-[10px] text-dim transition-colors hover:text-fg"
      >
        <ArrowLeftIcon />
        Về trang chủ
      </Link>

      <div className="flex items-center gap-[10px] rounded-lg bg-surface p-3">
        <span
          aria-hidden="true"
          className="type-label-s flex size-8 shrink-0 items-center justify-center rounded-full border border-line bg-(--blue-muted) text-(--role-member)"
        >
          {initials(name)}
        </span>
        <div className="flex min-w-0 flex-1 flex-col items-start gap-[2px]">
          <p className="type-label-s max-w-full truncate text-fg">{name}</p>
          {position && (
            <span className="type-micro inline-flex items-center gap-[6px] rounded-sm border border-(--position-border) px-2 py-1 text-(--position)">
              <ShieldIcon size={12} />
              {position}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function NavLink({ item, active, onNavigate }: { item: AdminNavItem; active: boolean; onNavigate?: () => void }) {
  const Icon = ICONS[item.icon];
  const count = useNavCount(item.href);
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={`type-label-s flex items-center gap-3 rounded-md px-3 py-[10px] transition-colors ${
        active ? "bg-surface-selected text-fg shadow-[inset_0_0_0_1px_var(--line)]" : "text-soft hover:bg-surface-hover hover:text-fg"
      }`}
    >
      <Icon className={active ? "text-accent" : ""} />
      <span className="min-w-0 flex-1">{item.label}</span>
      {count !== null && (
        <span className="type-micro flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-accent px-1.5 tracking-normal text-on-accent">
          {count}
          <span className="sr-only"> đang chờ</span>
        </span>
      )}
    </Link>
  );
}
