"use client";

import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { AdminCountsProvider, useNavCount } from "@/components/admin/admin-counts";
import { AdminSidebar } from "@/components/admin/admin-sidebar";
import { Logo } from "@/components/site/logo";
import { ChevronDownIcon, MenuIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { currentAdminItem } from "@/lib/admin-nav";

/**
 * Frame shared by every admin screen: a fixed sidebar from 1024px up. Below that (Figma
 * "Admin top bar" + "Chọn mục"): logo, Admin tag and a menu button, then a row naming the
 * current section; both open the same sidebar in a side panel.
 */
export function AdminShell({ children }: { children: ReactNode }) {
  return (
    <AdminCountsProvider>
      <Frame>{children}</Frame>
    </AdminCountsProvider>
  );
}

function Frame({ children }: { children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const item = currentAdminItem(usePathname());
  const count = useNavCount(item?.href ?? "");

  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-bg lg:flex-row">
      <aside className="sticky top-0 hidden h-dvh w-[264px] shrink-0 border-r border-line-subtle lg:block">
        <AdminSidebar />
      </aside>

      <div className="sticky top-0 z-30 lg:hidden">
        <header className="flex items-center gap-[10px] border-b border-line-subtle bg-raised px-4 py-[10px]">
          <Logo />
          <span className="type-micro rounded-sm border border-(--position-border) px-[6px] py-[2px] text-(--position)">Admin</span>
          <span className="flex-1" />
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            aria-label="Menu quản trị"
            aria-haspopup="dialog"
            aria-expanded={menuOpen}
            className="flex rounded-sm border border-line bg-graphite p-2 text-fg transition-colors hover:border-accent hover:text-accent"
          >
            <MenuIcon size={18} />
          </button>
        </header>
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-haspopup="dialog"
          className="flex w-full items-center gap-2 border-b border-line-subtle bg-bg px-4 py-3 text-left"
        >
          <span className="sr-only">Chọn mục quản trị. Đang ở: </span>
          <span className="type-h4 min-w-0 flex-1 truncate text-fg">
            {item?.label ?? "Quản trị"}
            {count !== null && ` · ${count}`}
          </span>
          <ChevronDownIcon size={18} className="text-soft" />
        </button>
      </div>
      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} label="Menu quản trị" variant="left">
        <AdminSidebar onNavigate={() => setMenuOpen(false)} />
      </Sheet>

      <main className="flex min-w-0 flex-1 flex-col gap-4 px-4 pt-4 pb-8 md:gap-5 md:px-10 md:py-8">{children}</main>
    </div>
  );
}
