"use client";

import type { ReactNode } from "react";
import { Logo } from "@/components/site/logo";
import { useDomainHost, useDomainPort } from "@/components/site/use-domain-host";
import { SocialAvatar } from "@/components/social/social-badges";
import { Button, buttonClass } from "@/components/ui/button";
import { LockIcon } from "@/components/ui/icons";
import { initials } from "@/lib/admin-nav";
import { API_WAKING_MESSAGE, useApiWaking } from "@/lib/api/use-api-waking";
import { useMe } from "@/lib/api/use-me";
import { useSession } from "@/lib/auth/session";
import { canAccessSocial } from "@/lib/social/permissions";
import { socialToPublicHref } from "@/lib/social-url";

/** Figma 80:5504 — Social · 403 Không có quyền. Standalone full-page view without sidebar. */
export function SocialForbiddenScreen({
  userName,
  userMeta,
  onLogout,
  publicHomeHref,
}: {
  userName: string;
  userMeta: string;
  onLogout: () => void;
  publicHomeHref: string;
}) {
  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-bg">
      <header className="flex items-center justify-between gap-4 border-b border-line-subtle bg-bg px-4 py-4 md:px-10">
        <div className="flex items-center gap-2.5">
          <Logo />
          <span className="type-micro rounded-sm border border-[var(--position-border)] px-1.5 py-0.5 text-[var(--position)]">
            Social
          </span>
        </div>
        <div className="inline-flex max-w-[65%] items-center gap-2.5 rounded-full border border-line bg-surface py-1 pr-3.5 pl-1.5">
          <SocialAvatar initials={initials(userName)} size={28} />
          <span className="type-label-s truncate text-soft">
            <strong className="font-medium text-fg">{userName}</strong>
            {userMeta ? ` · ${userMeta}` : ""}
          </span>
        </div>
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-6 py-16 text-center">
        <div
          aria-hidden="true"
          className="mb-5 flex size-14 items-center justify-center rounded-lg border border-line bg-surface text-accent"
        >
          <LockIcon size={24} />
        </div>
        <p className="type-micro mb-2 text-dim">403</p>
        <h1 className="type-h1 mb-4 text-fg">Không có quyền</h1>
        <p className="type-body-m mb-8 max-w-[520px] text-soft">
          DSUC Social chỉ dành cho team Media và Ban chủ nhiệm. Nếu bạn vừa được thêm vào ban Media, hãy đăng xuất rồi đăng nhập lại, hoặc nhắn trưởng ban Media.
        </p>
        <div className="flex w-full max-w-[360px] flex-col items-center justify-center gap-3 sm:w-auto sm:max-w-none sm:flex-row">
          <a href={publicHomeHref} className={buttonClass("primary", "m", "w-full sm:w-auto")}>
            Về dsuc.website
          </a>
          <Button variant="ghost" size="m" onClick={onLogout} className="w-full sm:w-auto">
            Đăng xuất
          </Button>
        </div>
      </main>
    </div>
  );
}

/**
 * UX guard for DSUC Social (Figma 98:2254 & 80:5504).
 * Backend still enforces RBAC on every /social/* endpoint.
 */
export function SocialGuard({ children }: { children: ReactNode }) {
  const { me, loading, error, refresh } = useMe();
  const { logout } = useSession();
  const waking = useApiWaking();
  const hostname = useDomainHost();
  const port = useDomainPort();

  if (loading) {
    return (
      <div aria-busy="true" className="flex min-h-dvh flex-1 items-center justify-center bg-bg p-6">
        <p className="type-body-s text-soft" role="status">
          {waking ? API_WAKING_MESSAGE : "Đang kiểm tra quyền truy cập DSUC Social…"}
        </p>
      </div>
    );
  }

  if (error && !me) {
    return (
      <div className="flex min-h-dvh flex-1 flex-col items-center justify-center gap-3 bg-bg p-6 text-center">
        <p className="type-body-s text-soft">Không tải được hồ sơ: {error.message}</p>
        <Button variant="secondary" size="s" onClick={refresh}>
          Thử lại
        </Button>
      </div>
    );
  }

  if (!canAccessSocial(me)) {
    const userName = me?.display_name?.trim() || me?.handle?.trim() || "Thành viên";
    const rolePart = me?.role === "member" ? "Member" : me?.role === "mentor" ? "Mentor" : "Community";
    const deptPart = me?.department ? ` · ${me.department}` : "";
    return (
      <SocialForbiddenScreen
        userName={userName}
        userMeta={`${rolePart}${deptPart}`}
        onLogout={() => void logout()}
        publicHomeHref={socialToPublicHref("/", hostname, port)}
      />
    );
  }

  return <>{children}</>;
}
