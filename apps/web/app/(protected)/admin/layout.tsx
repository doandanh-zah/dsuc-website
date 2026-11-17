import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/admin-shell";
import { AdminGuard } from "@/components/auth/admin-guard";

// Waits for GET /me in the browser before deciding between the page and a 403.
export const instant = false;

export const metadata: Metadata = {
  title: "Quản trị",
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return (
    <AdminGuard>
      <AdminShell>{children}</AdminShell>
    </AdminGuard>
  );
}
