import { UsersAdmin } from "@/components/admin/users/users-admin";

// Rendered only after the client-side auth guard resolves, so it cannot be validated as instant.
export const instant = false;

export default function Page() {
  return <UsersAdmin />;
}
