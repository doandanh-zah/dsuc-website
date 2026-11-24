"use client";

import Link from "next/link";
import { Button, buttonClass, type ButtonSize } from "@/components/ui/button";
import { useMe } from "@/lib/api/use-me";
import { useSession } from "@/lib/auth/session";
import { shortAddress } from "@/lib/auth/wallet";
import { useLocale } from "@/lib/i18n";
import { getCommonCopy } from "@/lib/i18n/common";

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
  const { locale } = useLocale();
  const copy = getCommonCopy(locale);

  if (!session.configured) {
    return (
      <Button variant="secondary" size={size} className={className} disabled title={copy.loginUnavailable}>
        {copy.login}
      </Button>
    );
  }

  if (!session.ready) {
    return (
      <Button variant="secondary" size={size} className={className} disabled aria-busy="true" title={copy.loadingEllipsis}>
        {copy.login}
      </Button>
    );
  }

  if (!session.authenticated) {
    return (
      <Button variant="secondary" size={size} className={className} onClick={session.login}>
        {copy.login}
      </Button>
    );
  }

  const address = me?.solana_address ?? session.solanaAddress;
  const name = me?.display_name?.trim() || me?.handle?.trim() || (address ? shortAddress(address) : copy.accountFallback);

  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <Link
        href={profileHref}
        onClick={onNavigate}
        title={copy.yourProfileTitle}
        className={buttonClass("secondary", size, "max-w-[12rem] min-w-0 flex-1 !justify-start overflow-hidden")}
      >
        <span className="truncate">{name}</span>
      </Link>
      {!compact && (
        <Button variant="secondary" size={size} onClick={() => void session.logout()}>
          {copy.logout}
        </Button>
      )}
    </span>
  );
}
