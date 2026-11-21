"use client";

import Link from "next/link";
import { Button, buttonClass, type ButtonSize } from "@/components/ui/button";
import { useMe } from "@/lib/api/use-me";
import { useSession } from "@/lib/auth/session";
import { shortAddress } from "@/lib/auth/wallet";

/**
 * "Đăng nhập" for guests; once signed in, the account (name or short wallet address,
 * linking to the profile) and, unless `compact`, "Đăng xuất".
 */
export function LoginControl({
  size = "m",
  compact = false,
  className = "",
  onNavigate,
  profileHref = "/profile",
}: {
  size?: ButtonSize;
  compact?: boolean;
  className?: string;
  profileHref?: string;
  /** Called when the account link is followed (the menu uses it to close itself). */
  onNavigate?: () => void;
}) {
  const session = useSession();
  const { me } = useMe();

  if (!session.configured) {
    return (
      <Button variant="secondary" size={size} className={className} disabled title="Đăng nhập tạm thời không khả dụng">
        Đăng nhập
      </Button>
    );
  }

  if (!session.ready) {
    return (
      <Button variant="secondary" size={size} className={className} disabled aria-busy="true" title="Đang tải…">
        Đăng nhập
      </Button>
    );
  }

  if (!session.authenticated) {
    return (
      <Button variant="secondary" size={size} className={className} onClick={session.login}>
        Đăng nhập
      </Button>
    );
  }

  const address = me?.solana_address ?? session.solanaAddress;
  const name = me?.display_name?.trim() || me?.handle?.trim() || (address ? shortAddress(address) : "Tài khoản");

  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <Link
        href={profileHref}
        onClick={onNavigate}
        title="Hồ sơ của bạn"
        className={buttonClass("secondary", size, "max-w-[12rem] min-w-0 flex-1 !justify-start overflow-hidden")}
      >
        <span className="truncate">{name}</span>
      </Link>
      {!compact && (
        <Button variant="secondary" size={size} onClick={() => void session.logout()}>
          Đăng xuất
        </Button>
      )}
    </span>
  );
}
