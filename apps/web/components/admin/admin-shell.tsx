"use client";

import { useState, type ReactNode } from "react";
import { AdminSidebar } from "@/components/admin/admin-sidebar";
import { Logo } from "@/components/site/logo";
import { buttonClass } from "@/components/ui/button";
import { MenuIcon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";

/**
 * Frame shared by every admin screen: a fixed sidebar from 1024px up; below that a
 * top bar whose Menu button opens the same sidebar in a side panel.
 */
export function AdminShell({ children }: { children: ReactNode }) {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-bg lg:flex-row">
      <aside className="sticky top-0 hidden h-dvh w-[264px] shrink-0 border-r border-line-subtle lg:block">
        <AdminSidebar />
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-line-subtle bg-raised px-4 py-3 lg:hidden">
        <Logo />
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-haspopup="dialog"
          aria-expanded={menuOpen}
          className={buttonClass("secondary", "s")}
        >
          Menu
          <MenuIcon size={16} />
        </button>
      </header>
      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} label="Menu quản trị" variant="left">
        <AdminSidebar onNavigate={() => setMenuOpen(false)} />
      </Sheet>

      <main className="flex min-w-0 flex-1 flex-col gap-6 px-4 py-6 md:px-10 md:py-8">{children}</main>
    </div>
  );
}
