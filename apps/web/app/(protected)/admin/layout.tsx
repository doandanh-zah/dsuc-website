import { AdminGuard } from "@/components/auth/admin-guard";

// Waits for GET /me in the browser before deciding between the page and a 403.
export const instant = false;

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return <AdminGuard>{children}</AdminGuard>;
}
