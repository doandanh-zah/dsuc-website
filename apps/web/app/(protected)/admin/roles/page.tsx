import { RoleRequestsAdmin } from "@/components/admin/roles/role-requests-admin";

// Rendered only after the client-side auth guard resolves, so it cannot be validated as instant.
export const instant = false;

export default function Page() {
  return <RoleRequestsAdmin />;
}
