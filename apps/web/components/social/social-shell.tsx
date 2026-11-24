"use client";

import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Logo } from "@/components/site/logo";
import { SocialAvatar } from "@/components/social/social-badges";
import { SocialLink } from "@/components/social/social-link";
import { SocialSidebar } from "@/components/social/social-sidebar";
import { useSocialWorkspace } from "@/components/social/social-workspace-context";
import { ArrowLeftIcon, MenuIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { Toast } from "@/components/ui/toast";
import { socialInternalPath } from "@/lib/social-url";

/**
 * Shared frame for DSUC Social (desktop 264px sidebar >= 1024px; mobile sticky header < 1024px
 * matching Figma 82:2062, 82:2155, 82:2283, 82:2378).
 */
export function SocialShell({ children }: { children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const rawPathname = usePathname();
  const internalPath = socialInternalPath(rawPathname);
  const { actor, toast, clearToast } = useSocialWorkspace();

  const isPostDetail = /^\/social\/posts\/[^/]+/.test(internalPath) || internalPath === "/social/post-view";
  const isPlanDetail = /^\/social\/plans\/[^/]+/.test(internalPath) || internalPath === "/social/plan-view";

  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-bg lg:flex-row">
      <aside className="sticky top-0 hidden h-dvh w-[264px] shrink-0 overflow-y-auto border-r border-line-subtle lg:block">
        <SocialSidebar />
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-line-subtle bg-bg/95 px-4 py-3 backdrop-blur-sm lg:hidden">
        {isPostDetail ? (
          <SocialLink href="/social/posts" className="type-label-s inline-flex items-center gap-2 text-fg">
            <ArrowLeftIcon size={18} />
            <span>Bài đăng</span>
          </SocialLink>
        ) : isPlanDetail ? (
          <SocialLink href="/social/plans" className="type-label-s inline-flex items-center gap-2 text-fg">
            <ArrowLeftIcon size={18} />
            <span>Kế hoạch</span>
          </SocialLink>
        ) : (
          <div className="flex items-center gap-2">
            <Logo />
            <span className="type-micro rounded-sm border border-[var(--position-border)] px-1.5 py-0.5 text-[var(--position)]">
              Social
            </span>
          </div>
        )}

        <div className="flex items-center gap-2.5">
          <SocialAvatar initials={actor.initials} size={32} />
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Menu DSUC Social"
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            className="flex size-9 items-center justify-center rounded-sm border border-line bg-surface text-fg transition-colors hover:border-accent hover:text-accent"
          >
            <MenuIcon size={18} />
          </button>
        </div>
      </header>

      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} label="Menu DSUC Social" variant="left">
        <SocialSidebar onNavigate={() => setMenuOpen(false)} />
      </Sheet>

      <main className="flex min-w-0 flex-1 flex-col gap-5 px-4 pt-5 pb-6 lg:px-10 lg:py-8 lg:pb-12">
        {children}
      </main>

      <Toast message={toast} onDone={clearToast} />
    </div>
  );
}
