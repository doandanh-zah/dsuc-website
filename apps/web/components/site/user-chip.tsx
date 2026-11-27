"use client";

import Link from "next/link";
import { adminEntryHref, publicSiteHref } from "@/lib/admin-url";
import { useEffect, useId, useRef, useState } from "react";
import { useDomainHost, useDomainPort } from "@/components/site/use-domain-host";
import { Avatar } from "@/components/ui/avatar";
import { RoleBadge } from "@/components/ui/badge";
import { ChevronDownIcon, LogOutIcon, ShieldIcon, UserIcon } from "@/components/ui/icons";
import { WalletMenuEntry } from "@/components/wallet/wallet-menu-entry";
import { useMe } from "@/lib/api/use-me";
import { isAdmin } from "@/lib/auth/roles";
import { useSession } from "@/lib/auth/session";
import { shortAddress } from "@/lib/auth/wallet";
import { useLocale } from "@/lib/i18n";
import { getCommonCopy } from "@/lib/i18n/common";
import { displayName } from "@/lib/members/labels";

const itemClass =
  "type-label-s flex w-full items-center gap-2.5 rounded-md px-3 py-2.5 text-left text-soft transition-colors hover:bg-surface-hover hover:text-fg";

/**
 * Figma "Menu người dùng" (45:725): avatar, name, role badge and a small menu
 * (Hồ sơ, Admin for admins only, Đăng xuất). On mobile only the avatar and chevron show.
 * A disclosure, not an ARIA menu: Tab moves through the items, Esc and outside clicks close it.
 */
export function UserChip({
  className = "",
  active = false,
  showRole = true,
}: {
  className?: string;
  /** Yellow ring when the current page is the user's own profile (Figma 49:939). */
  active?: boolean;
  showRole?: boolean;
}) {
  const hostname = useDomainHost();
  const port = useDomainPort();
  const session = useSession();
  const { me, isAdmin: sessionIsAdmin } = useMe();
  const canAccessAdmin = sessionIsAdmin ?? isAdmin(me);
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const { locale } = useLocale();
  const copy = getCommonCopy(locale);
  const address = me?.solana_address ?? session.solanaAddress;
  const name = displayName(me, address ? shortAddress(address) : copy.accountFallback);
  const close = () => setOpen(false);

  return (
    <div
      ref={rootRef}
      className={`relative ${className}`}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(false);
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={copy.accountAria(name)}
        onClick={() => setOpen((o) => !o)}
        className={`flex max-w-[min(320px,80vw)] items-center gap-2.5 rounded-full border bg-overlay py-1 pr-3 pl-1 text-fg transition-colors hover:border-accent ${
          active ? "border-accent" : "border-line"
        }`}
      >
        <Avatar name={me?.display_name || me?.handle || null} src={me?.avatar_url} size={32} />
        <span className="type-label-s truncate max-md:hidden">{name}</span>
        {me && showRole && <RoleBadge role={me.role} className="max-md:hidden" />}
        <ChevronDownIcon size={16} className={`transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      <div
        id={panelId}
        hidden={!open}
        className="absolute top-[calc(100%+8px)] right-0 z-50 w-64 rounded-lg border border-line bg-raised p-1.5 shadow-modal"
      >
        {open && <WalletMenuEntry onOpen={close} />}
        <ul className="flex flex-col">
          <li>
            <Link href={publicSiteHref("/profile", hostname, port)} onClick={close} className={itemClass}>
              <UserIcon size={16} />
              {copy.profile}
            </Link>
          </li>
          {canAccessAdmin && (
            <li>
              <Link href={adminEntryHref(hostname)} onClick={close} className={itemClass}>
                <ShieldIcon size={16} />
                {copy.admin}
              </Link>
            </li>
          )}
          <li className="mt-1 border-t border-line-subtle pt-1">
            <button
              type="button"
              onClick={() => {
                close();
                void session.logout();
              }}
              className={itemClass}
            >
              <LogOutIcon size={16} />
              {copy.logout}
            </button>
          </li>
        </ul>
      </div>
    </div>
  );
}
