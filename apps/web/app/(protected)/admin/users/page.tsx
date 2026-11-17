import { AdminComingSoon } from "@/components/admin/admin-page-header";

// Rendered only after the client-side auth guard resolves, so it cannot be validated as instant.
export const instant = false;

export default function Page() {
  return <AdminComingSoon title="Người dùng & ban" />;
}
